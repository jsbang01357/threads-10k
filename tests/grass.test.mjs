import test from 'node:test';
import assert from 'node:assert/strict';
import { call, enter, setup } from './kit.mjs';
import {
  THEMES,
  availableYears,
  buildGrassSvg,
  buildShareText,
  buildThreadsIntentUrl,
  computeStats,
  extractZipEntries,
  extractZipJson,
  mergeExports,
  parseExport,
  parseHtmlExport,
  parseMetaHtmlDate,
  sampleData,
  sanitizeHandle,
} from '../web/grass.mjs';

const enc = new TextEncoder();

/** Build a valid ZIP archive (supports method 0 stored and method 8 deflate-raw). */
async function buildZip(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const { name, content, deflate = false } of entries) {
    const nameBytes = enc.encode(name);
    const raw = typeof content === 'string' ? enc.encode(content) : content;
    let payload = raw;
    let method = 0;
    if (deflate) {
      const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      payload = new Uint8Array(await new Response(stream).arrayBuffer());
      method = 8;
    }

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);
    localParts.push(lfh, payload);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);
    cdParts.push(cdh);

    offset += lfh.length + payload.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of [...localParts, ...cdParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out.buffer;
}

test('공개 /grass 화면과 모듈은 로그인 없이 열리고 네트워크를 차단한다', async () => {
  const env = setup();
  const page = await call(env, '/grass');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('X-Robots-Tag'), null);
  assert.match(page.headers.get('Content-Security-Policy'), /connect-src 'none'/);
  assert.equal(page.headers.get('Cache-Control'), 'public, no-transform, no-cache');
  const mod = await call(env, '/grass.mjs');
  assert.equal(mod.status, 200);
});

test('Meta threads_and_replies.json 파싱: 루트/미디어 시각, ms 정규화, 분리 여부', () => {
  const t1 = Math.floor(Date.parse('2026-09-01T01:00:00Z') / 1000);
  const t2 = Math.floor(Date.parse('2026-09-02T01:00:00Z') / 1000);
  const grouped = parseExport({
    text_post_app_text_posts: [
      { id: '1', creation_timestamp: t1, title: 'SECRET_POST_TEXT' },
      { media: [{ id: '2', creation_timestamp: t2 * 1000, title: 'SECRET_MEDIA_TEXT' }] },
    ],
  }, 'threads_and_replies.json');
  assert.equal(grouped.source, 'meta');
  assert.equal(grouped.splitKnown, false);
  assert.deepEqual(grouped.posts, [t1, t2]);
  assert.deepEqual(grouped.replies, []);

  const split = parseExport({
    text_post_app_text_posts: [
      { id: 'p1', creation_timestamp: t1 },
      { id: 'r1', creation_timestamp: t2, media_metadata: { text_post_app_info: { is_reply: true } } },
    ],
    text_post_app_replies: [
      { id: 'r2', creation_timestamp: t2 + 60 },
    ],
  }, 'threads_and_replies.json');
  assert.equal(split.splitKnown, true);
  assert.deepEqual(split.posts, [t1]);
  assert.deepEqual(split.replies, [t2, t2 + 60]);
});

test('Threads 10k 백업 JSON 파싱: gone/hidden/lost 제외 및 분리 지원', () => {
  const t1 = Math.floor(Date.parse('2026-10-01T00:00:00Z') / 1000);
  const parsed = parseExport({
    posts: [
      { id: 'p1', ts: t1, text: 'PRIVATE_BODY' },
      { id: 'p1', ts: t1 }, // duplicate
      { id: 'p2', ts: t1 + 60, gone: 1 },
      { id: 'p3', ts: t1 + 120, hidden: 1 },
    ],
    outgoing: [
      { id: 'r1', ts: t1 + 10 },
      { id: 'r2', ts: t1 + 20 },
    ],
    lost: [{ id: 'r2' }],
  }, 'threads-10k.json');
  assert.equal(parsed.source, 'threads-10k');
  assert.equal(parsed.splitKnown, true);
  assert.deepEqual(parsed.posts, [t1]);
  assert.deepEqual(parsed.replies, [t1 + 10]);
});

test('extractZipJson: stored(0)와 deflate-raw(8) 압축을 풀고 무관한 파일은 무시한다', async () => {
  const t1 = Math.floor(Date.parse('2026-11-10T05:00:00Z') / 1000);
  const t2 = Math.floor(Date.parse('2026-11-11T05:00:00Z') / 1000);
  const zip = await buildZip([
    {
      name: 'your_instagram_activity/threads/threads_and_replies_1.json',
      content: JSON.stringify({ text_post_app_text_posts: [{ id: 'a', creation_timestamp: t1 }] }),
      deflate: true,
    },
    {
      name: 'your_instagram_activity/threads/threads_and_replies_2.json',
      content: JSON.stringify({ text_post_app_text_posts: [{ id: 'b', creation_timestamp: t2 }] }),
      deflate: false,
    },
    {
      name: 'your_instagram_activity/threads/liked_threads.json',
      content: JSON.stringify({ text_post_app_liked_threads: [{ creation_timestamp: t1 }] }),
      deflate: true,
    },
  ]);

  const entries = await extractZipJson(zip);
  assert.deepEqual(
    entries.map(e => e.name),
    [
      'your_instagram_activity/threads/threads_and_replies_1.json',
      'your_instagram_activity/threads/threads_and_replies_2.json',
    ]
  );
  const merged = mergeExports(entries.map(e => parseExport(e.data, e.name)));
  assert.deepEqual(merged.posts, [t1, t2]);
});

test('buildGrassSvg, computeStats, availableYears: 통계·연도 필터·원문 미포함 확인', () => {
  const now = Math.floor(Date.parse('2026-12-26T05:00:00Z') / 1000);
  const d1 = Math.floor(Date.parse('2026-12-20T05:00:00Z') / 1000);
  const d2 = Math.floor(Date.parse('2026-12-21T05:00:00Z') / 1000);
  const old = Math.floor(Date.parse('2025-05-10T05:00:00Z') / 1000);
  const parsed = parseExport({
    text_post_app_text_posts: [
      { id: '1', creation_timestamp: d1, title: 'NEVER_IN_SVG' },
      { id: '2', creation_timestamp: d2, title: 'secret_user' },
      { id: '3', creation_timestamp: d2 + 60 },
      { id: '4', creation_timestamp: old },
    ],
  }, 'threads_and_replies.json');

  assert.deepEqual(availableYears(parsed.posts, parsed.replies), [2026, 2025]);
  const res = buildGrassSvg({ posts: parsed.posts, replies: parsed.replies, now, year: 2026 });
  assert.equal(res.stats.total, 3);
  assert.equal(res.stats.activeDays, 2);
  assert.equal(res.stats.longestStreak, 2);
  assert.equal(res.stats.bestCount, 2);
  assert.equal(res.stats.bestDate, '2026-12-21');
  assert.ok(!res.svg.includes('NEVER_IN_SVG') && !res.svg.includes('secret_user'));

  const s = computeStats([0, 2, 1, 5, 0, 1], 20000);
  assert.deepEqual({ total: s.total, activeDays: s.activeDays, longestStreak: s.longestStreak, bestCount: s.bestCount },
    { total: 9, activeDays: 4, longestStreak: 3, bestCount: 5 });

  const sample = sampleData(now);
  assert.ok(sample.posts.length > 0 && sample.replies.length > 0);
});

test('parseHtmlExport: Meta 기본 HTML 파싱, UTC-8→KST 보정, 글/댓글 분리, 같은 분 중복 보존', () => {
  assert.equal(parseMetaHtmlDate('Sep 08, 2026 8:48 pm'), Math.floor(Date.parse('2026-09-09T04:48:00Z') / 1000));
  assert.equal(parseMetaHtmlDate('Dec 26, 2026 1:52 am'), Math.floor(Date.parse('2026-12-26T09:52:00Z') / 1000));
  assert.equal(parseMetaHtmlDate('2026년 9월 8일 오후 8:48'), Math.floor(Date.parse('2026-09-09T04:48:00Z') / 1000));

  const html = `<html><body>
    <div class="pam _3-95 _2ph- _a6-g uiBoxWhite noborder">
      <h2 class="_3-95 _2pim _a6-h _a6-i">PRIVATE_POST_BODY</h2>
      <div class="_3-95 _a6-p"><table><tr><td><div class="_a6-q">Who can reply and quote?</div><div><div class="_a6-q">everyone</div></div></td></tr></table></div>
      <div class="_3-94 _a6-o">Sep 08, 2026 8:48 pm</div>
    </div>
    <div class="pam _3-95 _2ph- _a6-g uiBoxWhite noborder">
      <h2 class="_3-95 _2pim _a6-h _a6-i">PRIVATE_REPLY_1</h2>
      <div class="_3-95 _a6-p"><table><tr><td><div class="_a6-q">Is reply</div><div><div class="_a6-q">true</div></div></td></tr><tr><td><div class="_a6-q">In reply to</div><div><div class="_a6-q">secret_person</div></div></td></tr></table></div>
      <div class="_3-94 _a6-o">Dec 26, 2026 1:52 am</div>
    </div>
    <div class="pam _3-95 _2ph- _a6-g uiBoxWhite noborder">
      <h2 class="_3-95 _2pim _a6-h _a6-i">PRIVATE_REPLY_2_SAME_MINUTE</h2>
      <div class="_3-95 _a6-p"><table><tr><td><div class="_a6-q">Is reply</div><div><div class="_a6-q">true</div></div></td></tr></table></div>
      <div class="_3-94 _a6-o">Dec 26, 2026 1:52 am</div>
    </div>
  </body></html>`;

  const parsed = parseHtmlExport(html, 'threads/threads_and_replies.html');
  assert.equal(parsed.source, 'meta-html');
  assert.equal(parsed.splitKnown, true);
  assert.equal(parsed.posts.length, 1);
  assert.equal(parsed.replies.length, 2);

  const merged = mergeExports([parsed]);
  assert.equal(merged.posts.length, 1);
  assert.equal(merged.replies.length, 2); // same-minute replies preserved

  const now = Math.floor(Date.parse('2026-12-26T10:00:00Z') / 1000);
  const res = buildGrassSvg({ posts: merged.posts, replies: merged.replies, now });
  assert.equal(res.stats.total, 3);
  assert.equal(res.stats.activeDays, 2);
  assert.equal(res.stats.bestDate, '2026-12-26'); // Dec 26 01:52 PST = Dec 26 18:52 KST
  assert.ok(!res.svg.includes('PRIVATE_POST_BODY') && !res.svg.includes('secret_person'));
});

test('extractZipEntries: Meta 기본 HTML .zip에서 threads_and_replies.html만 추출하고 DM/팔로워는 무시한다', async () => {
  const sampleHtml = `<div class="pam _3-95 _2ph- _a6-g uiBoxWhite noborder"><h2>hi</h2><div class="_3-94 _a6-o">Dec 25, 2026 11:00 pm</div></div>`;
  const zip = await buildZip([
    { name: 'threads/threads_and_replies.html', content: sampleHtml, deflate: true },
    { name: 'threads/followers.html', content: '<html>followers</html>', deflate: true },
    { name: 'threads/liked_threads.html', content: '<html>liked</html>', deflate: true },
    { name: 'messages/inbox/alice_123/message_1.html', content: '<html>dm</html>', deflate: true },
    { name: 'index.html', content: '<html>index</html>', deflate: false },
  ]);
  const entries = await extractZipEntries(zip);
  assert.deepEqual(entries.map(e => [e.name, e.kind]), [['threads/threads_and_replies.html', 'html']]);
  const parsed = parseHtmlExport(entries[0].data, entries[0].name);
  assert.equal(parsed.posts.length, 1);
});

test('10개 테마, 다년 포스터 모드, 핸들 살균, 쓰레드 공유 문구/인텐트 검증', async () => {
  assert.equal(THEMES.length, 10);
  const now = Math.floor(Date.parse('2026-12-26T10:00:00Z') / 1000);
  const d2026 = Math.floor(Date.parse('2026-12-20T05:00:00Z') / 1000);
  const d2025 = Math.floor(Date.parse('2025-08-15T05:00:00Z') / 1000);

  // All 10 themes + numeric 0/1/2 compatibility
  for (const th of THEMES) {
    const out = buildGrassSvg({ posts: [d2026], replies: [], theme: th.id, now });
    assert.ok(out.svg.includes(`fill="${th.bg}"`), th.id);
    assert.equal(out.bg, th.bg);
  }
  assert.equal(buildGrassSvg({ posts: [d2026], theme: 1, now }).bg, THEMES[1].bg);

  // Multi-year stacked poster
  const poster = buildGrassSvg({ posts: [d2026, d2025], replies: [], allYears: true, theme: 'dracula', now });
  assert.ok(poster.height > 228);
  assert.ok(poster.svg.includes('>2026<') && poster.svg.includes('>2025<'));
  assert.equal(poster.stats.total, 2);

  // Handle sanitization prevents SVG/XML injection
  assert.equal(sanitizeHandle('<script>bad@user_1.2</script>'), '@scriptbaduser_1.2script');
  const withHandle = buildGrassSvg({ posts: [d2026], handle: '<b>my.name_1</b>', now });
  assert.ok(withHandle.svg.includes('@bmy.name_1b'));
  assert.ok(!withHandle.svg.includes('<b>'));

  // 3-month and 6-month rolling windows + inline SVG text styles
  const dOld4m = Math.floor(Date.parse('2026-08-15T05:00:00Z') / 1000);
  const w3m = buildGrassSvg({ posts: [d2026, dOld4m, d2025], months: 3, theme: 'githubDark', now });
  const w6m = buildGrassSvg({ posts: [d2026, dOld4m, d2025], months: 6, theme: 'cobalt', now });
  assert.equal(w3m.stats.total, 1); // excludes 4m-old and 2025 posts
  assert.equal(w6m.stats.total, 2); // includes 4m-old, excludes 2025
  assert.ok(w3m.width < 870 && w6m.width < 870);
  assert.match(w3m.svg, /style="fill:#e6edf3;font-size:18px;font-weight:750"/);

  // Regression check: grass.html must not reuse #explore-link (collides with app.css block rule)
  const fs = await import('node:fs');
  const htmlSrc = fs.readFileSync(new URL('../web/grass.html', import.meta.url), 'utf8');
  assert.ok(!htmlSrc.includes('id="explore-link"'));

  // Share text & Threads intent URL
  const koText = buildShareText({ stats: { total: 4220, activeDays: 66, longestStreak: 20 }, handle: 'demo_user', en: false });
  assert.match(koText, /4,220/);
  assert.match(koText, /https:\/\/threads\.jisong\.dev\/grass/);
  const enText = buildShareText({ stats: { total: 4220, activeDays: 66, longestStreak: 20 }, handle: 'demo_user', en: true });
  assert.ok(!/[가-힣]/.test(enText));
  assert.match(enText, /https:\/\/threads\.jisong\.dev\/grass\?lang=en/);
  const intent = buildThreadsIntentUrl(enText);
  assert.ok(intent.startsWith('https://www.threads.net/intent/post?text='));
});

test('잘못된 JSON과 ZIP은 안전하게 오류를 던진다', async () => {
  assert.throws(() => parseExport({ hello: 'world' }));
  assert.throws(() => parseExport(null));
  assert.throws(() => parseHtmlExport('<html><body>nothing</body></html>'));
  await assert.rejects(() => extractZipJson(new Uint8Array([1, 2, 3]).buffer));
});

test('공유 활동 요약 JSON(/activity/:id/:uuid.json)은 공개 집계만 반환하고 키가 틀리면 404를 준다', async () => {
  const env = setup();
  const cookie = await enter(env);
  const now = Math.floor(Date.now() / 1000);
  env.DB.raw.prepare('INSERT INTO followers(at, n) VALUES(?, ?)').run(now - 60, 2412);
  env.DB.raw.prepare("INSERT INTO posts(id, text, ts) VALUES('p1', 'SECRET_BODY', ?)").run(now - 120);
  env.DB.raw.prepare("INSERT INTO outgoing(id, ts, text) VALUES('r1', ?, 'SECRET_REPLY')").run(now - 100);

  const share = await call(env, '/api/grass-share', { action: 'on', mode: 0, theme: 0 }, { cookie });
  assert.equal(share.status, 200);
  const jsonPath = share.data.path.replace(/\.svg$/, '.json');

  const res = await call(env, jsonPath);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=300');
  assert.equal(res.data.followers, 2412);
  assert.equal(res.data.actions, 2);
  assert.equal(res.data.activeDays, 1);
  assert.ok(!res.text.includes('SECRET_BODY') && !res.text.includes('SECRET_REPLY'));

  const svgRes = await call(env, share.data.path);
  assert.equal(svgRes.status, 200);
  assert.match(svgRes.text, /<svg/);

  const badKey = await call(env, '/activity/1/00000000-0000-0000-0000-000000000000.json');
  assert.equal(badKey.status, 404);

  await call(env, '/api/grass-share', { action: 'off' }, { cookie });
  const offRes = await call(env, jsonPath);
  assert.equal(offRes.status, 404);
});
