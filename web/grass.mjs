// Public, 100% browser-local Threads Activity Grass generator.
// Parses Meta Threads export (.zip or .json) or Threads 10k backup (.json) with zero server uploads.

const DAY = 86400;
const KST = 9 * 3600;
const MIN_TS = 1672531200; // 2023-01-01T00:00:00Z (Threads launched Jul 2023)
const MAX_TS = 4102444800; // 2100-01-01T00:00:00Z

const dayIndex = s => Math.floor((s + KST) / DAY);
const dateStr = d => new Date(d * DAY * 1000).toISOString().slice(0, 10);
const yearOf = s => new Date((s + KST) * 1000).getUTCFullYear();
const fmtNum = (x, en = true) => Number(x).toLocaleString(en ? 'en-US' : 'ko-KR');

const PALETTES = [
  ['#d2e2ff', '#98b9ff', '#5486fa', '#214bd1'], // Cobalt
  ['#b1edc2', '#67cd85', '#28a65e', '#116939'], // Green
  ['#e6d8fb', '#c3a5f3', '#9a6be0', '#6326b5'], // Purple
];

const IGNORE_FILE = /(?:^|[_/.-])(liked|saved|followers|following|blocked|viewed|drafts?|personal_information|search|login|profile|notifications?|messages?|inbox|settings|ads?|advertis\w*)(?:[_/.-]|$)/i;
const KEEP_FILE = /(threads_and_replies|threads?_?posts?|text_post_app|posts?(_\d+)?|replies?(_\d+)?|threads(_\d+)?)\.json$/i;
const KEEP_HTML = /(?:^|\/)threads_and_replies(?:_\d+)?\.html?$/i;

function shouldReadZipEntry(name) {
  const lower = name.toLowerCase();
  if (lower.includes('__macosx/') || lower.includes('/messages/') || lower.startsWith('messages/')) return false;
  if (KEEP_HTML.test(lower)) return true;
  if (!lower.endsWith('.json')) return false;
  if (IGNORE_FILE.test(lower)) return false;
  const base = lower.split('/').pop() || lower;
  return KEEP_FILE.test(base) || /(threads|repl|post)/i.test(lower);
}

/**
 * Pure-JS ZIP extractor for browser & Node 22+ (zero dependencies).
 * Reads sizes from the Central Directory so streaming ZIPs with data descriptors work.
 * Extracts both Meta default HTML (threads_and_replies*.html) and JSON files.
 */
export async function extractZipEntries(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 22) throw new Error('Invalid ZIP file.');

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the tail.
  let eocd = -1;
  const minOffset = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('Could not find ZIP directory.');

  const totalEntries = view.getUint16(eocd + 10, true);
  let cdOffset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder('utf-8');
  const results = [];

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > bytes.byteLength || view.getUint32(cdOffset, true) !== 0x02014b50) {
      throw new Error('Corrupted ZIP central directory.');
    }
    const flags = view.getUint16(cdOffset + 8, true);
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);
    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (!shouldReadZipEntry(name) || name.endsWith('/')) continue;
    if (flags & 1) throw new Error(`Encrypted ZIP entry is not supported: ${name}`);
    if (localOffset + 30 > bytes.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`Corrupted ZIP entry header: ${name}`);
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > bytes.byteLength) throw new Error(`Truncated ZIP entry: ${name}`);
    const payload = bytes.subarray(dataStart, dataStart + compSize);

    let raw;
    if (method === 0) {
      raw = payload;
    } else if (method === 8) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('This browser does not support deflate decompression.');
      }
      const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      raw = new Uint8Array(await new Response(stream).arrayBuffer());
    } else {
      continue;
    }

    const text = decoder.decode(raw);
    if (/\.html?$/i.test(name)) {
      results.push({ name, kind: 'html', data: text });
    } else {
      try {
        results.push({ name, kind: 'json', data: JSON.parse(text) });
      } catch {
        // Skip non-JSON or malformed entries inside otherwise valid archives
      }
    }
  }
  return results;
}

/** Backward-compatible JSON-only ZIP extractor. */
export async function extractZipJson(buffer) {
  return (await extractZipEntries(buffer)).filter(e => e.kind === 'json');
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const META_PST_OFFSET = 8 * 3600; // Meta HTML exports format timestamps in fixed UTC-8 (PST) year-round.

/** Parse Meta HTML export timestamps (English or Korean locale) into UTC epoch seconds. */
export function parseMetaHtmlDate(str) {
  if (typeof str !== 'string') return null;
  const s = str.trim().replace(/\s+/g, ' ');
  let year, month, day, hour, minute, ampm;

  // English: "Sep 08, 2026 8:48 pm" or "Dec 26, 2026 1:52 am"
  let m = s.match(/^([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (m) {
    month = MONTHS[m[1].toLowerCase()];
    if (month == null) return null;
    day = Number(m[2]);
    year = Number(m[3]);
    hour = Number(m[4]);
    minute = Number(m[5]);
    ampm = m[6].toLowerCase();
  } else {
    // Korean: "2026년 9월 8일 오후 8:48"
    m = s.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)\s*(\d{1,2}):(\d{2})$/);
    if (m) {
      year = Number(m[1]);
      month = Number(m[2]) - 1;
      day = Number(m[3]);
      ampm = m[4] === '오후' ? 'pm' : 'am';
      hour = Number(m[5]);
      minute = Number(m[6]);
    } else {
      // Alternate Korean: "9월 8, 2026 8:48 오후"
      m = s.match(/^(\d{1,2})월\s*(\d{1,2}),\s*(\d{4})\s+(\d{1,2}):(\d{2})\s*(오전|오후)$/);
      if (!m) return null;
      month = Number(m[1]) - 1;
      day = Number(m[2]);
      year = Number(m[3]);
      hour = Number(m[4]);
      minute = Number(m[5]);
      ampm = m[6] === '오후' ? 'pm' : 'am';
    }
  }

  let h24 = hour % 12;
  if (ampm === 'pm') h24 += 12;
  const utcSec = Math.floor(Date.UTC(year, month, day, h24, minute) / 1000) + META_PST_OFFSET;
  return utcSec >= MIN_TS && utcSec <= MAX_TS ? utcSec : null;
}

/**
 * Parse Meta's default Threads HTML export (`threads/threads_and_replies.html`).
 * Extracts only timestamps and post-vs-reply flags — never retains text or usernames.
 */
export function parseHtmlExport(html, filename = '') {
  if (typeof html !== 'string' || !html.trim()) throw new Error('Empty HTML file.');
  const marker = '<div class="pam _3-95 _2ph- _a6-g uiBoxWhite noborder">';
  let cards = html.split(marker).slice(1);
  if (!cards.length) cards = html.split('uiBoxWhite noborder">').slice(1);

  const posts = [];
  const replies = [];
  const postIds = [];
  const replyIds = [];
  const prefix = filename ? filename.replace(/[^\w.-]+/g, '_') + ':' : 'h:';

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const dm = card.match(/<div class="_3-94 _a6-o">([^<]+)<\/div>/);
    if (!dm) continue;
    const ts = parseMetaHtmlDate(dm[1]);
    if (ts == null) continue;
    const isReply =
      /<div class="_a6-q">(?:Is reply|답글 여부)<\/div><div><div class="_a6-q">true<\/div>/i.test(card) ||
      /<div class="_a6-q">(?:In reply to|답글 대상)<\/div>/i.test(card);
    const id = `${prefix}${i}`;
    if (isReply) {
      replies.push(ts);
      replyIds.push(id);
    } else {
      posts.push(ts);
      postIds.push(id);
    }
  }

  if (!posts.length && !replies.length) {
    throw new Error('No Threads posts or replies found in this HTML file.');
  }
  return { posts, replies, postIds, replyIds, splitKnown: true, source: 'meta-html' };
}

function normalizeTs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const sec = value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
    return sec >= MIN_TS && sec <= MAX_TS ? sec : null;
  }
  if (typeof value === 'string' && value.trim()) {
    const asNum = Number(value);
    if (Number.isFinite(asNum)) return normalizeTs(asNum);
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return normalizeTs(parsed);
  }
  return null;
}

function extractItemMeta(item) {
  if (!item || typeof item !== 'object') return null;
  const firstMedia = Array.isArray(item.media) && item.media[0] && typeof item.media[0] === 'object' ? item.media[0] : null;
  const mapTime = item.string_map_data?.Time?.timestamp ?? item.string_map_data?.['Creation Timestamp']?.timestamp;
  const listTime = Array.isArray(item.string_list_data) ? item.string_list_data[0]?.timestamp : null;

  const ts = normalizeTs(
    item.creation_timestamp ??
    firstMedia?.creation_timestamp ??
    item.timestamp ??
    mapTime ??
    listTime
  );
  if (ts == null) return null;

  const rawId = item.id ?? firstMedia?.id ?? item.pk ?? firstMedia?.pk ?? null;
  const id = rawId != null && String(rawId) ? String(rawId) : null;

  const checkReply = obj => {
    if (!obj || typeof obj !== 'object') return false;
    if (obj.is_reply === true) return true;
    if (obj.reply_to != null || obj.replied_to != null || obj.parent_post_id != null || obj.root_post_id != null) return true;
    if (obj.text_post_app_reply_info != null || obj.reply_control === 'reply') return true;
    const meta = obj.media_metadata?.text_post_app_info ?? obj.text_post_app_info;
    if (meta && (meta.is_reply === true || meta.reply_to_author != null || meta.root_post_id != null || meta.parent_post_id != null)) return true;
    return false;
  };
  const isReply = checkReply(item) || checkReply(firstMedia);
  return { ts, id, isReply };
}

/**
 * Parse a Threads 10k backup JSON or a Meta Threads JSON export.
 * Returns { posts: number[], replies: number[], postIds, replyIds, splitKnown, source }.
 */
export function parseExport(raw, filename = '') {
  if (!raw || typeof raw !== 'object') throw new Error('JSON must be an object or array.');
  const now = Math.floor(Date.now() / 1000);

  // Format 1: Threads 10k backup JSON ({ posts: [...], outgoing: [...] })
  if (Array.isArray(raw.posts) && Array.isArray(raw.outgoing)) {
    const lost = new Set((Array.isArray(raw.lost) ? raw.lost : []).map(r => String(r?.id ?? '')));
    const take = (list, isPost) => {
      const seen = new Set();
      const tsList = [];
      const ids = [];
      for (const r of list) {
        if (!r || typeof r !== 'object') continue;
        const id = r.id != null ? String(r.id) : '';
        if (id && seen.has(id)) continue;
        if (id) seen.add(id);
        if (r.hidden || r.gone || r.lost || (!isPost && id && lost.has(id))) continue;
        const ts = normalizeTs(r.ts);
        if (ts == null || ts > now + DAY) continue;
        tsList.push(ts);
        ids.push(id || String(ts));
      }
      return { tsList, ids };
    };
    const p = take(raw.posts, true);
    const o = take(raw.outgoing, false);
    return { posts: p.tsList, replies: o.tsList, postIds: p.ids, replyIds: o.ids, splitKnown: true, source: 'threads-10k' };
  }

  // Format 2: Meta Threads JSON export (threads_and_replies.json, etc.)
  const posts = [];
  const replies = [];
  const postIds = [];
  const replyIds = [];
  let sawExplicitSplit = false;
  const fileIsReply = /repl/i.test(filename);

  const pushItems = (list, forceReply, sawFromKey) => {
    if (!Array.isArray(list)) return;
    if (sawFromKey) sawExplicitSplit = true;
    for (const item of list) {
      const meta = extractItemMeta(item);
      if (!meta || meta.ts > now + DAY) continue;
      const key = meta.id || String(meta.ts);
      if (forceReply || meta.isReply) {
        if (meta.isReply) sawExplicitSplit = true;
        replies.push(meta.ts);
        replyIds.push(key);
      } else {
        posts.push(meta.ts);
        postIds.push(key);
      }
    }
  };

  if (Array.isArray(raw)) {
    pushItems(raw, fileIsReply, fileIsReply);
  } else {
    let matchedKey = false;
    if (Array.isArray(raw.text_post_app_text_posts)) {
      pushItems(raw.text_post_app_text_posts, false, false);
      matchedKey = true;
    }
    if (Array.isArray(raw.text_post_app_replies)) {
      pushItems(raw.text_post_app_replies, true, true);
      matchedKey = true;
    }
    if (!matchedKey && Array.isArray(raw.threads_and_replies)) {
      pushItems(raw.threads_and_replies, false, false);
      matchedKey = true;
    }
    if (!matchedKey) {
      // Fallback: check top-level arrays holding timestamped items
      for (const [k, v] of Object.entries(raw)) {
        if (!Array.isArray(v) || IGNORE_FILE.test(k)) continue;
        if (/(post|thread|repl)/i.test(k)) {
          const isRepKey = /repl/i.test(k);
          pushItems(v, isRepKey, isRepKey);
          matchedKey = true;
        }
      }
    }
    if (!matchedKey) throw new Error('No Threads posts or replies found in this JSON.');
  }

  return {
    posts,
    replies,
    postIds,
    replyIds,
    splitKnown: sawExplicitSplit || (replies.length > 0),
    source: 'meta',
  };
}

/** Merge multiple parsed exports while deduplicating by (kind, id/ts). */
export function mergeExports(parsedList) {
  const seenPosts = new Set();
  const seenReplies = new Set();
  const posts = [];
  const replies = [];
  let splitKnown = false;
  let source = 'meta';

  for (const p of parsedList) {
    if (!p) continue;
    if (p.splitKnown) splitKnown = true;
    if (p.source === 'threads-10k') source = 'threads-10k';
    else if (p.source === 'meta-html' && source !== 'threads-10k') source = 'meta-html';
    p.posts.forEach((ts, i) => {
      const key = p.postIds?.[i] ?? `${ts}`;
      if (seenPosts.has(key)) return;
      seenPosts.add(key);
      posts.push(ts);
    });
    p.replies.forEach((ts, i) => {
      const key = p.replyIds?.[i] ?? `${ts}`;
      if (seenReplies.has(key)) return;
      seenReplies.add(key);
      replies.push(ts);
    });
  }
  return { posts, replies, splitKnown, source };
}

/** Returns sorted descending KST years present in posts/replies. */
export function availableYears(posts = [], replies = []) {
  const years = new Set();
  for (const ts of posts) years.add(yearOf(ts));
  for (const ts of replies) years.add(yearOf(ts));
  return [...years].sort((a, b) => b - a);
}

/** Compute streak and peak stats from a contiguous daily counts array. */
export function computeStats(counts, startDay) {
  let total = 0;
  let activeDays = 0;
  let longestStreak = 0;
  let currentStreak = 0;
  let bestCount = 0;
  let bestDay = null;

  for (let i = 0; i < counts.length; i++) {
    const n = counts[i];
    total += n;
    if (n > 0) {
      activeDays++;
      currentStreak++;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
      if (n > bestCount) {
        bestCount = n;
        bestDay = startDay + i;
      }
    } else {
      currentStreak = 0;
    }
  }
  return {
    total,
    activeDays,
    longestStreak,
    bestCount,
    bestDate: bestDay != null ? dateStr(bestDay) : null,
  };
}

/** Build the 870×228 Threads activity graph SVG (no raw text or usernames ever). */
export function buildGrassSvg({ posts = [], replies = [], mode = 0, theme = 0, now = Math.floor(Date.now() / 1000), year = null, sample = false }) {
  const safeMode = [0, 1, 2].includes(mode) ? mode : 0;
  const safeTheme = [0, 1, 2].includes(theme) ? theme : 0;

  let start;
  let end;
  if (year != null && Number.isInteger(year)) {
    const jan1 = Math.floor(Date.UTC(year, 0, 1) / 1000 / DAY);
    const dec31 = Math.floor(Date.UTC(year, 11, 31) / 1000 / DAY);
    // Align grid start to Sunday of the week containing Jan 1
    const sunOffset = (jan1 + 4) % 7;
    start = jan1 - sunOffset;
    end = Math.min(dec31, dayIndex(now));
    if (end < start) end = dec31;
  } else {
    end = dayIndex(now);
    start = end - ((end + 4) % 7) - 364;
  }

  const counts = Array(end - start + 1).fill(0);
  const items = safeMode === 1 ? posts : safeMode === 2 ? replies : [...posts, ...replies];
  for (const ts of items) {
    const d = dayIndex(ts);
    if (d >= start && d <= end) counts[d - start]++;
  }

  const stats = computeStats(counts, start);
  const colors = ['#e9eef5', ...PALETTES[safeTheme]];
  const label = ['Posts + replies', 'Posts', 'Replies'][safeMode];
  const headerRight = `${fmtNum(stats.total)}${stats.total === 1 ? ' action' : ' actions'}    ·    ${fmtNum(stats.activeDays)}${stats.activeDays === 1 ? ' active day' : ' active days'}`;
  const text = (x, y, t, size = 12, bold = 500) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold}">${t}</text>`;
  const box = (x, y, c, title = '') => `<rect x="${x}" y="${y}" width="12" height="12" rx="3" fill="${colors[c]}">${title ? `<title>${title}</title>` : ''}</rect>`;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 870 228" width="870" height="228" role="img" aria-label="Threads activity"><rect width="870" height="228" rx="14" fill="#f9fbff"/><g font-family="system-ui,-apple-system,sans-serif" fill="#142649">`;
  svg += text(23, 32, `Threads  /  ${label}${sample ? '   ·   SAMPLE' : ''}`, 18, 750);
  svg += `<text x="846" y="31" text-anchor="end" font-size="15" font-weight="650">${headerRight}</text>`;

  for (let i = 0; i < counts.length; i++) {
    const x = 54 + 15 * Math.floor(i / 7);
    const y = 70 + (i % 7) * 15;
    const n = counts[i];
    const d = new Date((start + i) * DAY * 1000);
    if (i % 7 === 0 && d.getUTCDate() <= 7 && x < 831) {
      svg += text(x, 60, d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }));
    }
    const level = n >= 10 ? 4 : n >= 5 ? 3 : n >= 2 ? 2 : n > 0 ? 1 : 0;
    svg += box(x, y, level, `${dateStr(start + i)} · ${n}`);
  }
  ['Mon', 'Wed', 'Fri'].forEach((v, i) => { svg += text(16, 95 + i * 30, v, 11); });
  svg += text(23, 207, `${dateStr(start)}  —  ${dateStr(end)}  KST     /     Threads 10k`);
  svg += text(685, 207, 'Less') + text(813, 207, 'More');
  colors.forEach((_, i) => { svg += box(728 + i * 16, 196, i); });
  svg += '</g></svg>';

  return { svg, stats, startDate: dateStr(start), endDate: dateStr(end) };
}

/** Deterministic synthetic sample so visitors see how the graph looks immediately. */
export function sampleData(now = Math.floor(Date.now() / 1000)) {
  let seed = 718;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
  const posts = [];
  const replies = [];
  for (let i = 0; i < 360; i++) {
    if (random() < 0.35) continue;
    const ts = now - i * DAY - 3600;
    const replyCount = Math.floor(random() * (i < 130 ? 13 : 7));
    for (let n = 0; n < replyCount; n++) replies.push(ts + n * 60);
    if (random() >= 0.48) posts.push(ts);
  }
  return { posts, replies, splitKnown: true, source: 'sample' };
}

/* ---------- Browser UI ---------- */

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function downloadPng(svg, filename) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1740;
        canvas.height = 456;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#f9fbff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = filename;
        document.body.append(a);
        a.click();
        a.remove();
        resolve();
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Could not render PNG.'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

function mount() {
  const $ = id => document.getElementById(id);
  const asked = new URLSearchParams(location.search).get('lang');
  let en = asked ? asked === 'en' : !navigator.language.startsWith('ko');
  const t = (ko, english) => (en ? english : ko);

  let state = sampleData();
  let isSample = true;
  let currentSvg = '';
  let loadSeq = 0;

  const setStatus = (msg, isError = false) => {
    const el = $('status');
    el.textContent = msg;
    el.className = isError ? 'status-err' : 'muted';
  };

  function syncLang() {
    document.documentElement.lang = en ? 'en' : 'ko';
    document.title = t('쓰레드 활동 잔디 만들기 · Threads 10k', 'Threads Activity Grass · Threads 10k');
    $('lang').textContent = en ? '한국어' : 'English';
    $('hero-title').textContent = t('쓰레드에도 잔디를 심어 볼까?', 'Generate your Threads activity grass');
    $('hero-sub').textContent = t(
      '로그인도, 서버 전송도 없습니다. Meta에서 기본값으로 내려받은 Threads .zip 파일(또는 threads_and_replies.html / .json)을 이 브라우저 안에서만 읽어 KST 잔디 이미지로 만듭니다.',
      'No sign-in, no uploads. Drop your default Meta Threads .zip export (or threads_and_replies.html / .json) to generate a KST activity graph right inside your browser.'
    );
    $('drop-title').textContent = t('여기에 Meta .zip 파일을 그대로 끌어다 놓으세요', 'Drop your Meta .zip export here');
    $('drop-sub').textContent = t('압축을 풀지 않아도 됩니다. threads_and_replies.html 또는 .json 파일도 바로 올릴 수 있어요.', 'No need to unzip — default HTML and JSON exports both work. You can also drop threads_and_replies.html or .json directly.');
    $('pick-btn').textContent = t('파일 선택', 'Choose file');
    $('reset-btn').textContent = t('예제로 돌아가기', 'Reset sample');
    $('label-mode').textContent = t('활동', 'Activity');
    $('label-theme').textContent = t('색상', 'Theme');
    $('label-period').textContent = t('기간', 'Period');
    $('save-png').textContent = t('PNG 저장 (쓰레드용)', 'Save PNG (for Threads)');
    $('save-svg').textContent = t('SVG 저장 (GitHub용)', 'Save SVG (for GitHub)');

    const modeSel = $('mode');
    modeSel.options[0].text = t('글 + 내가 쓴 댓글', 'Posts + replies');
    modeSel.options[1].text = t('내 글만', 'Posts only');
    modeSel.options[2].text = t('내가 쓴 댓글만', 'Replies only');
    const themeSel = $('theme');
    themeSel.options[0].text = t('코발트', 'Cobalt');
    themeSel.options[1].text = t('그린', 'Green');
    themeSel.options[2].text = t('퍼플', 'Purple');

    $('guide-title').textContent = t('Meta에서 내 쓰레드 .zip 받는 법 (약 2분 · 기본값 그대로)', 'How to download your Threads .zip from Meta (~2 min · default settings)');
    $('guide-steps').replaceChildren(
      ...t([
        '쓰레드 앱 또는 웹 → 설정 → 계정 → 내 정보 다운로드 (Meta 계정 센터로 이동)',
        '정보 내보내기 → 기기로 내보내기 → Threads 계정 선택',
        '정보 맞춤 설정에서 Threads만 체크 (형식은 기본값 HTML 그대로 두셔도 됩니다. JSON도 지원해요)',
        '준비 알림이 오면 내려받은 .zip 파일을 압축 풀지 말고 위 칸에 그대로 올려주세요. (이미 압축을 푸셨다면 threads/threads_and_replies.html만 올리셔도 됩니다)',
      ], [
        'Threads app or web → Settings → Account → Download your information (opens Meta Accounts Center)',
        'Export your information → Export to device → select your Threads profile',
        'Customize information → select Threads only (default HTML format works out of the box; JSON is also supported)',
        'Once ready, drop the downloaded .zip straight into the box above without unzipping (or drop threads/threads_and_replies.html if already unzipped).',
      ]).map(line => {
        const li = document.createElement('li');
        li.textContent = line;
        return li;
      })
    );
    $('privacy-note').textContent = t(
      '이 페이지는 네트워크 요청을 원천 차단(connect-src none)하고 있습니다. 파일과 본문은 어디에도 전송되지 않으며, 결과 이미지에도 글 내용이나 계정 이름은 들어가지 않습니다.',
      'This page blocks all network requests (connect-src none). Your file never leaves your device, and the generated image contains only daily counts — no text or usernames.'
    );
    $('footer-title').textContent = t('내 계정 기록을 자동으로 모으고 싶다면', 'Want automatic tracking & AI reply mining?');
    $('footer-sub').textContent = t(
      '오픈소스 Threads 10k를 내 Cloudflare 무료 계정에 설치하면 10분마다 자동 수집, GitHub 자동 갱신 잔디, ChatGPT·Claude 연결까지 무료로 쓸 수 있습니다.',
      'Self-host Threads 10k on Cloudflare Workers Free Tier ($0/mo) for 10-minute auto-sync, live GitHub README graphs, and 18 MCP tools for Claude & ChatGPT.'
    );
    $('demo-link').href = en ? '/demo?lang=en' : '/demo';
    $('demo-link').textContent = t('체험판 보기', 'Live demo');
    $('explore-link').href = en ? '/explore?lang=en' : '/explore';
    $('explore-link').textContent = t('무료 글쓰기', 'Writing editor');
    rebuildPeriods();
    render();
  }

  function rebuildPeriods() {
    const sel = $('period');
    const prev = sel.value;
    const years = availableYears(state.posts, state.replies);
    sel.replaceChildren();
    const rolling = document.createElement('option');
    rolling.value = '';
    rolling.textContent = t('최근 52주', 'Last 52 weeks');
    sel.append(rolling);
    for (const y of years) {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = en ? `${y}` : `${y}년`;
      sel.append(opt);
    }
    if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
  }

  function render() {
    const modeSel = $('mode');
    const splitDisabled = !state.splitKnown;
    modeSel.options[1].disabled = splitDisabled;
    modeSel.options[2].disabled = splitDisabled;
    if (splitDisabled && modeSel.selectedIndex !== 0) modeSel.selectedIndex = 0;

    $('split-note').hidden = !splitDisabled;
    $('split-note').textContent = t(
      '올리신 Meta 파일은 글과 댓글을 한 목록으로 묶어 두어 합계(글 + 댓글)만 표시합니다.',
      'Your Meta export groups posts and replies together, so only total activity is shown.'
    );

    const periodVal = $('period').value;
    const year = periodVal ? Number(periodVal) : null;
    const now = Math.floor(Date.now() / 1000);
    const { svg, stats, startDate, endDate } = buildGrassSvg({
      posts: state.posts,
      replies: state.replies,
      mode: modeSel.selectedIndex,
      theme: $('theme').selectedIndex,
      now,
      year,
      sample: isSample,
    });
    currentSvg = svg;
    $('preview').innerHTML = svg;

    const cards = [
      [t('전체 활동', 'Total actions'), fmtNum(stats.total, en)],
      [t('활동한 날', 'Active days'), t(`${fmtNum(stats.activeDays, en)}일`, `${fmtNum(stats.activeDays, en)} days`)],
      [t('최장 연속', 'Longest streak'), t(`${fmtNum(stats.longestStreak, en)}일`, `${fmtNum(stats.longestStreak, en)} days`)],
      [t('가장 많이 한 날', 'Peak day'), stats.bestDate ? `${fmtNum(stats.bestCount, en)} (${stats.bestDate.slice(5)})` : '—'],
    ];
    $('stats').replaceChildren(...cards.map(([label, val]) => {
      const box = document.createElement('div');
      box.className = 'stat-box';
      const k = document.createElement('span');
      k.className = 'muted';
      k.textContent = label;
      const v = document.createElement('strong');
      v.textContent = val;
      box.append(k, v);
      return box;
    }));

    if (isSample) {
      setStatus(t('가상 데이터 미리보기입니다. 내 파일을 올리면 바로 바뀝니다.', 'Showing sample data. Drop your export to see your real graph.'));
    } else {
      const label = state.source === 'threads-10k' ? 'Threads 10k backup' : state.source === 'meta-html' ? 'Meta HTML (KST)' : 'Meta JSON (KST)';
      setStatus(t(
        `${label} 불러옴 · ${startDate} ~ ${endDate} (글 ${fmtNum(state.posts.length, en)} / 댓글 ${fmtNum(state.replies.length, en)})`,
        `Loaded ${label} · ${startDate} – ${endDate} (${fmtNum(state.posts.length, en)} posts / ${fmtNum(state.replies.length, en)} replies)`
      ));
    }
  }

  async function handleFiles(fileList) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const seq = ++loadSeq;
    setStatus(t('파일을 읽는 중입니다…', 'Reading your file locally…'));
    try {
      const parsed = [];
      for (const file of files) {
        if (/\.zip$/i.test(file.name)) {
          const entries = await extractZipEntries(await file.arrayBuffer());
          for (const entry of entries) {
            try {
              parsed.push(entry.kind === 'html' ? parseHtmlExport(entry.data, entry.name) : parseExport(entry.data, entry.name));
            } catch {
              // Skip unrelated files in archive
            }
          }
        } else if (/\.html?$/i.test(file.name)) {
          parsed.push(parseHtmlExport(await file.text(), file.name));
        } else {
          const json = JSON.parse(await file.text());
          parsed.push(parseExport(json, file.name));
        }
      }
      if (seq !== loadSeq) return;
      const merged = mergeExports(parsed);
      if (!merged.posts.length && !merged.replies.length) {
        throw new Error(t(
          '글이나 댓글 기록을 찾지 못했습니다. Meta에서 받은 Threads .zip 또는 threads_and_replies.html / .json 파일인지 확인해 주세요.',
          'No Threads posts or replies found. Make sure you dropped your Meta Threads .zip or threads_and_replies.html / .json file.'
        ));
      }
      state = merged;
      isSample = false;
      $('mode').selectedIndex = 0;
      $('period').value = '';
      rebuildPeriods();
      render();
    } catch (err) {
      if (seq !== loadSeq) return;
      setStatus(
        err?.message || t('파일을 읽지 못했습니다. Meta Threads JSON 또는 .zip 파일을 확인해 주세요.', 'Could not read file. Please check your Meta Threads JSON or .zip export.'),
        true
      );
    }
  }

  $('lang').onclick = () => {
    en = !en;
    history.replaceState(null, '', '?lang=' + (en ? 'en' : 'ko'));
    syncLang();
  };
  $('pick-btn').onclick = () => $('file').click();
  $('file').onchange = () => handleFiles($('file').files);
  $('reset-btn').onclick = () => {
    loadSeq++;
    $('file').value = '';
    state = sampleData();
    isSample = true;
    $('mode').selectedIndex = 0;
    $('period').value = '';
    rebuildPeriods();
    render();
  };
  $('mode').onchange = $('theme').onchange = $('period').onchange = render;

  $('save-png').onclick = async () => {
    if (!currentSvg) return;
    try {
      await downloadPng(currentSvg, 'threads-activity.png');
    } catch {
      setStatus(t('PNG 변환에 실패했습니다. SVG 저장을 이용해 주세요.', 'Could not export PNG. Please use Save SVG instead.'), true);
    }
  };
  $('save-svg').onclick = () => {
    if (!currentSvg) return;
    downloadBlob(new Blob([currentSvg], { type: 'image/svg+xml;charset=utf-8' }), 'threads-activity.svg');
  };

  const zone = $('dropzone');
  ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => {
    e.preventDefault();
    zone.classList.add('is-over');
  }));
  ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => {
    e.preventDefault();
    zone.classList.remove('is-over');
  }));
  zone.addEventListener('drop', e => handleFiles(e.dataTransfer?.files));

  syncLang();
}

if (globalThis.document) mount();
