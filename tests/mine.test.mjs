// 내가 쓴 댓글 전부 읽기, 찾기, 통계, 글감 후보, 겹침 보기. 댓글은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { D, H, NOW, call, enter, setup, threads, using } from './kit.mjs';
import { collect } from '../hosted/collect.mjs';

const PASS = '고구마가-제일-좋아';
const rpc = (env, key, method, params) => call(env, '/mcp', { jsonrpc: '2.0', id: 1, method, params }, { origin: null, headers: key ? { Authorization: 'Bearer ' + key } : {} });
const keyOf = async (env, cookie) => (await call(env, '/api/key', {}, { cookie })).data.key;
/** 도구를 부르고 답을 풀어 준다. 오류면 { 오류 }로 돌려준다. */
const user = (env, key) => async (name, args = {}) => {
  const { result } = (await rpc(env, key, 'tools/call', { name, arguments: args })).data, text = result.content[0].text;
  return result.isError ? { 오류: text } : JSON.parse(text);
};
async function owner() { const env = setup(), cookie = await enter(env), key = await keyOf(env, cookie); return { env, cookie, key, raw: env.DB.raw, use: user(env, key) }; }
async function friend(env, cookie, name) {
  const { code } = (await call(env, '/api/invite', {}, { cookie })).data, r = await call(env, '/api/accept', { code, name, password: PASS });
  await call(env, '/api/data', undefined, { cookie: r.cookie });  // 자리를 처음 연다
  const id = String(env.DB.raw.prepare('SELECT id FROM people WHERE login=?').get(name).id), key = await keyOf(env, r.cookie);
  return { cookie: r.cookie, key, raw: env.HOMES.all.get(id).storage.raw, use: user(env, key) };
}
/** 댓글을 넣는다. 적지 않은 값은 평범한 것으로 채운다. */
function put(raw, list) {
  const st = raw.prepare('INSERT INTO outgoing(id,ts,text,permalink,post_id,len,views,likes,at,next) VALUES(?,?,?,?,?,?,?,?,?,?)');
  raw.exec('BEGIN');
  list.forEach((r, i) => { const x = { id: 'c' + i, ts: NOW - i * H, text: '댓글 ' + i, post_id: null, views: 10, likes: 0, next: null, ...r }; st.run(x.id, x.ts, x.text, 'https://www.threads.com/@me/post/' + x.id, x.post_id, [...x.text].length, x.views, x.likes, x.views == null ? null : x.ts + D, x.next); });
  raw.exec('COMMIT');
}
async function readAll(use, args, name = 'list_replies') {
  const ids = [], pages = [];
  for (let cursor; ;) {
    const r = await use(name, cursor ? { cursor, limit: args.limit, compact: args.compact } : args);
    assert.ok(!r.오류, r.오류);
    pages.push(r); ids.push(...r.댓글.map(x => args.compact ? x[0] : x.id));
    assert.equal(r.지금까지, ids.length);
    assert.equal(r.has_more, r.next_cursor != null);
    if (!r.has_more) return { ids, pages };
    cursor = r.next_cursor;
  }
}

test('댓글 5,203개를 빠짐도 겹침도 없이 끝까지 읽는다. 같은 시각에 쓴 댓글이 섞여 있어도 그렇다', async () => {
  const { env, cookie, use, raw } = await owner(), kim = await friend(env, cookie, 'kim'), N = 5203;
  // 7개씩 같은 시각, 조회수는 다섯 가지 값과 모름만 있어 정렬 값이 크게 겹친다
  const many = Array.from({ length: N }, (_, i) => ({ id: String((i * 7919) % N).padStart(5, '0'), ts: NOW - Math.floor(i / 7) * 60, views: i % 6 ? i % 6 : null, likes: i % 3 }));
  for (const [who, box] of [[use, raw], [kim.use, kim.raw]]) {
    put(box, many);
    for (const args of [{ limit: 200, compact: true }, { limit: 200, compact: true, sort_order: 'asc' }, { limit: 200, compact: true, sort_by: 'views' }, { limit: 200, compact: true, sort_by: 'views', sort_order: 'asc' }, { limit: 200, compact: true, sort_by: 'likes' }]) {
      const { ids, pages } = await readAll(who, args);
      assert.deepEqual([ids.length, new Set(ids).size, pages[0].전체일치, pages.length], [N, N, N, 27], JSON.stringify(args));
      assert.ok(pages[0].수집 && !pages[1].수집);  // 같은 말을 쪽마다 되풀이하지 않는다
    }
  }
  const byTime = (await readAll(use, { limit: 200, compact: true })).pages.flatMap(p => p.댓글.map(r => r[1]));
  assert.deepEqual(byTime, [...byTime].sort().reverse());
  const some = await readAll(use, { limit: 200, include_unknown_metrics: false });
  assert.equal(some.ids.length, many.filter(r => r.views != null).length);
});

test('답이 너무 길면 나누어 보내고, 그래도 빠지지 않는다', async () => {
  const { use, raw } = await owner();
  put(raw, Array.from({ length: 300 }, (_, i) => ({ text: String(i).padStart(4, '0') + '가나다라마'.repeat(99) })));
  const { ids, pages } = await readAll(use, { limit: 200 });
  assert.equal(new Set(ids).size, 300);
  assert.ok(pages.length > 5 && pages.every(p => JSON.stringify(p.댓글).length < 32000));
});

test('한국어와 여러 낱말로 찾고, 조회수가 없거나 낮은 댓글도 찾는다', async () => {
  const { use, raw } = await owner();
  raw.prepare('INSERT INTO posts(id,text,ts) VALUES(?,?,?)').run('P', '내 글', NOW - 9 * D);
  put(raw, [{ id: 'a', text: '운전면허시험을 두 번 떨어졌어요', views: null, next: NOW }, { id: 'b', text: '시험 끝나고 라면 먹기', views: 3 }, { id: 'c', text: '라면 물은 550ml', views: 900, likes: 5, post_id: 'P' }, { id: 'd', text: 'GPT한테 100% 맡김', views: 0 }, { id: 'e', text: '물 라면은 별로', views: 40, ts: NOW - 40 * D }]);
  const find = async a => (await use('search_replies', { sort_order: 'asc', ...a })).댓글?.map(r => r.id).sort().join('');
  assert.equal(await find({ query: '시험' }), 'ab');  // 두 글자 말, 낱말 가운데 든 말
  assert.equal(await find({ query: '라면 물' }), 'ce');
  assert.equal(await find({ query: '라면 시험', match: 'any' }), 'abce');
  assert.equal(await find({ query: '라면 물', match: 'phrase' }), 'c');
  assert.equal(await find({ query: '"라면 물" 550' }), 'c');
  assert.equal(await find({ query: 'gpt' }), 'd');
  assert.equal(await find({ query: '%' }), 'd');  // 특별한 글자도 그대로 찾는다
  assert.equal(await find({ query: "' OR 1=1 --" }), '');
  assert.equal(await find({ query: '라면', date_from: '2026-12-01', scope: 'others_posts' }), 'b');
  assert.equal(await find({ query: '라면', scope: 'own_posts' }), 'c');
  assert.equal(await find({ query: '라면', min_views: 40 }), 'ce');
  assert.equal(await find({ query: '시험', min_views: 3 }), 'b');
  assert.equal(await find({ query: '시험', min_views: 3, include_unknown_metrics: true }), 'ab');
  assert.equal(await find({ query: '시험', min_length: 13 }), 'a');
  const [a] = (await use('search_replies', { query: '면허' })).댓글;
  assert.deepEqual([a.조회수, a.좋아요 ?? null, a.지표, a.내글], [null, 0, '아직 재지 않음', null]);  // 0으로 바꾸지 않는다
  assert.equal((await use('list_replies', { date_from: '2026-12-24', date_to: '2026-12-24' })).전체일치, 4);
});

test('잘못된 입력과 cursor는 까닭을 말하고 멈춘다', async () => {
  const { use, raw } = await owner();
  put(raw, Array.from({ length: 5 }, () => ({})));
  const wrong = async (name, a, why) => assert.match((await use(name, a)).오류 ?? '(오류 없음)', why, JSON.stringify(a));
  const { next_cursor: cursor } = await use('list_replies', { limit: 2, scope: 'others_posts' });
  await wrong('list_replies', { cursor: '엉뚱한 값' }, /cursor가 맞지 않습니다/);
  await wrong('list_replies', { cursor: cursor.slice(0, -4) }, /cursor가 맞지 않습니다/);
  await wrong('list_replies', { cursor: Buffer.from('{"v":1}').toString('base64url') }, /cursor가 맞지 않습니다/);
  await wrong('list_replies', { cursor, scope: 'all' }, /scope 조건이 다릅니다/);
  const forged = Buffer.from(JSON.stringify({ v: 1, a: { sort_by: 'ts; DROP TABLE outgoing' }, k: 1, i: 'c', n: 1, s: 0 })).toString('base64url');
  await wrong('list_replies', { cursor: forged }, /sort_by에는 date, views, likes/);
  for (const [a, why] of [[{ date_from: '2026-02-30' }, /date_from/], [{ date_to: '어제' }, /date_to/], [{ date_from: '2026-12-02', date_to: '2026-12-01' }, /늦습니다/], [{ sort_by: 'text' }, /sort_by/], [{ scope: 'x' }, /scope/], [{ min_views: -1 }, /min_views/], [{ min_likes: 'a' }, /min_likes/], [{ limit: 0 }, /limit/]]) await wrong('list_replies', a, why);
  await wrong('search_replies', {}, /query 값이 필요/);
  await wrong('search_replies', { query: '가 나 다 라 마 바 사 아 자 차 카' }, /10개까지/);
  await wrong('find_reply_idea_candidates', { mode: 'best' }, /mode/);
  await wrong('get_reply_context', { id: 'nope' }, /그런 댓글이 없습니다/);
  await wrong('check_idea_overlap', { texts: [] }, /texts 값이 필요/);
  assert.equal((await use('list_replies', { limit: 99999 })).이번반환, 5);
  assert.equal((await use('list_replies', { cursor, limit: 10 })).이번반환, 3);
});

test('댓글의 맥락은 있는 것만 보여 주고 없는 것은 비워 둔다', async () => {
  const { use, raw } = await owner(), talk = raw.prepare('INSERT INTO replies(id,post_id,parent_id,username,text,ts,mine,hidden) VALUES(?,?,?,?,?,?,?,?)');
  raw.prepare('INSERT INTO posts(id,text,ts) VALUES(?,?,?)').run('P', '냄비 이야기', NOW - 2 * D);
  talk.run('q', 'P', 'P', 'stranger', '몇 분 끓여요?', NOW - D, 0, 0); talk.run('m', 'P', 'q', 'me', '3분이요', NOW - D + 60, 1, 0); talk.run('z', 'P', 'm', 'stranger', '고마워요', NOW - D + 120, 0, 0); talk.run('h', 'P', 'm', 'x', '가린 댓글', NOW - D + 180, 0, 1);
  put(raw, [{ id: 'm', text: '3분이요', post_id: 'P' }, { id: 'o', text: '남의 글에 쓴 것' }, { id: 'lone', text: '부모를 모름', post_id: 'P' }]);
  const m = await use('get_reply_context', { id: 'm' });
  assert.deepEqual([m.원본게시물.글, m.부모댓글.댓글, m.부모댓글.누가, m.이어진답글.map(x => x.댓글), m.맥락완전, m.빠진것], ['냄비 이야기', '몇 분 끓여요?', '다른 사람', ['고마워요'], true, []]);
  assert.ok(!JSON.stringify(m).includes('stranger'));  // 남의 계정 이름은 내보내지 않는다
  const o = await use('get_reply_context', { id: 'o' });
  assert.deepEqual([o.원본게시물, o.부모댓글, o.이어진답글, o.맥락완전], [null, null, null, false]);
  assert.match(o.빠진것[0], /알려 주지 않습니다/);
  assert.match((await use('get_reply_context', { id: 'lone' })).빠진것[0], /부모 댓글/);
});

test('통계는 전체를 세고, 못 잰 것은 0으로 치지 않는다', async () => {
  const { use, raw } = await owner();
  put(raw, Array.from({ length: 200 }, (_, i) => ({ ts: NOW - Math.round(i ** 1.08 * 6) * H, views: i < 100 ? i : i < 150 ? 1000 : null, next: i >= 175 ? NOW : null, text: i % 2 ? '짧음' : '물어봐도 되나요? '.repeat(4), post_id: i % 4 ? null : 'P' })));
  const s = await use('get_reply_stats'), sum = l => l.reduce((x, y) => x + y.댓글, 0);
  assert.deepEqual(s.분석범위, { 읽은댓글: 200, 전체저장: 200, 전수: true, 지표없음: 50, 지표누락률: 25 });
  assert.deepEqual([s.수집.지표있음, s.수집.아직재지않음, s.수집.재지못함, s.수집.내글에단것], [150, 25, 25, 50]);
  assert.deepEqual([s.성과.잰것, s.성과.중앙조회, s.성과.평균조회], [150, 74.5, 366.3]);
  assert.deepEqual([sum(s.성과.시간대별), sum(s.활동량.월별), sum(s.성과.길이별), sum(s.성과.분포), sum(s.활동량.어디에)], [200, 200, 200, 150, 200]);
  assert.deepEqual(s.성과.상위.map(x => [x.댓글, x.조회수기준]), [[2, 1000], [8, 1000], [15, 1000]]);
  assert.equal(s.팔로워와함께보기.순위상관, undefined);  // 팔로워 기록이 없으면 셈하지 않는다
  const day = raw.prepare('INSERT INTO daily(date,followers) VALUES(?,?)');
  for (let i = 0; i < 40; i++) day.run(new Date((NOW - (40 - i) * D) * 1000).toISOString().slice(0, 10), 1000 + i * i);
  const f = (await use('get_reply_stats')).팔로워와함께보기;
  assert.ok(f.견준날 === 38 && f.순위상관 != null && /뜻이 아닙니다/.test(f.참고));
  const part = await use('get_reply_stats', { date_from: '2026-12-20' });
  assert.deepEqual([part.분석범위.전수, part.분석범위.전체저장, part.분석범위.읽은댓글 < 20], [false, 200, true]);
});

const STORY = '첫 자취방에서 세탁기를 처음 돌리다 실패했어요. 제가 세제 대신 섬유유연제만 넣고 석 달을 살았는데, 결국 엄마가 와서 알게 됐습니다.';
test('조회수가 높은 것만 고르지 않고, 묻힌 이야기와 이미 쓴 이야기를 가려낸다', async () => {
  const { use, raw } = await owner(), month = 30 * D;
  put(raw, [
    { id: 'hit', text: '이 집 김밥은 줄 서도 됩니다', views: 90000, likes: 80 },
    { id: 'low', text: STORY, views: 2, ts: NOW - 2 * month }, { id: 'blank', text: '저는 새벽 시장에서 일했던 적이 있는데 원래 생선은 비 온 다음 날 사면 손해라고 배웠어요', views: null, ts: NOW - month },
    { id: 'joke', text: '알고 보니 제 우산이었음ㅋㅋ', views: 5 }, { id: 'long', text: '긴 이야기입니다 '.repeat(30), views: 30 },
    ...Array.from({ length: 8 }, (_, i) => ({ id: 'rad' + i, text: [`라디오를 ${i}년째 듣는 중`, `라디오가 ${i}시에 제일 재밌음`, `밤에는 라디오 ${i}번`, `라디오는 ${i}도 못 이김`][i % 4], ts: NOW - i * 3 * D })),
    ...Array.from({ length: 60 }, (_, i) => ({ id: 'thx' + i, text: '와주셔서 감사합니다 ' + '!'.repeat(i % 5) + i, views: 20, ts: NOW - i * D })), { id: 'dup1', text: STORY + '!!', views: 3, ts: NOW - 3 * month }]);
  const ids = async a => { const r = await use('find_reply_idea_candidates', a); assert.ok(!r.오류, r.오류); return r.후보.map(c => c.id); };
  const gems = await use('find_reply_idea_candidates', { mode: 'hidden_gems' });
  assert.deepEqual(gems.후보.map(c => c.id).sort(), ['blank', 'low']);
  assert.doesNotMatch(gems.후보.find(c => c.id === 'blank').고른까닭, /낮지만/);
  assert.ok(gems.후보.every(c => c.댓글 && c.고른까닭 && 'id' in c && '조회수' in c));
  assert.deepEqual([gems.분석범위.읽은댓글, gems.분석범위.전수, gems.분석범위.지표없음, gems.분석범위.같은말이라뺌], [74, true, 1, 1]);
  assert.equal((await ids({ mode: 'high_performing' }))[0], 'hit');
  assert.equal((await ids({ mode: 'long_form' })).includes('long'), true);
  assert.deepEqual(await ids({ mode: 'short_humor' }), ['joke']);
  const all = await ids({ mode: 'balanced' });
  for (const id of ['hit', 'low', 'blank', 'joke', 'long']) assert.ok(all.includes(id), id);
  assert.ok(!all.some(id => id.startsWith('thx')) && new Set(all).size === all.length);
  const topic = await use('find_reply_idea_candidates', { mode: 'unexplored' });
  assert.deepEqual([topic.묶음[0].말, topic.묶음[0].댓글], ['라디오', 8]);
  raw.prepare('INSERT INTO posts(id,text,ts) VALUES(?,?,?)').run('P', '라디오를 좋아하는 사람들의 밤', NOW - D);
  assert.ok(!(await use('find_reply_idea_candidates', { mode: 'unexplored' })).묶음.some(g => g.말 === '라디오'));
  assert.equal((await use('find_reply_idea_candidates', { mode: 'recurring_topics' })).묶음[0].이말이나온글과글감, 1);
  // 글감으로 담은 댓글은 다음 발굴에서 빠지고, 근거가 남는다
  assert.ok(!(await use('save_idea', { title: '세탁기 석 달', body: '초안', reason: '실패담', format: '썰', reply_ids: ['low'] })).오류);
  assert.ok(!(await ids({ mode: 'hidden_gems' })).includes('low'));
  assert.ok((await ids({ mode: 'hidden_gems', include_used: true })).includes('low'));
  assert.deepEqual((await use('get_reply_context', { id: 'low' })).이댓글로만든글감.map(i => i.제목), ['세탁기 석 달']);
  assert.match((await use('save_idea', { title: '없는 근거', reply_ids: ['남의것'] })).오류, /내 댓글에 없는 id/);
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM ideas').get().n, 1);  // 근거가 틀리면 글감도 담지 않는다
});

test('이미 쓴 이야기를 글, 글감, 쓴 댓글 전부에서 찾는다', async () => {
  const { use, raw } = await owner(), idea = raw.prepare('INSERT INTO ideas(title,body,status,created) VALUES(?,?,?,?)');
  raw.prepare('INSERT INTO posts(id,text,ts) VALUES(?,?,?)').run('P', '냉장고를 정리하다가 삼 년 된 고추장을 찾았다.\n버리려다 찌개를 끓였는데 맛있었음.', NOW - 300 * D);
  for (let i = 0; i < 260; i++) idea.run('평범한 메모 ' + i, `아무 말 ${i}`, '대기', NOW);  // list_ideas는 200개까지만 준다
  idea.run('세탁소', '세탁소 사장님이 셔츠 단추를 몰래 달아 주셨다', '보류', NOW - 400 * D);
  put(raw, [{ id: 'low', text: STORY }]);
  await use('save_idea', { title: '자취', reply_ids: ['low'] });
  const r = await use('check_idea_overlap', { texts: ['냉장고를 정리하다가 삼 년 된 고추장을 찾았다. 버리려다 찌개를 끓였는데 맛있었음.', '삼 년 된 고추장을 찾았다. 버리려다 찌개를 끓였어요', '동네 세탁소 사장님과 셔츠에 얽힌 이야기', '섬유유연제만 넣고 석 달을 살았는데 결국 엄마가 와서', '화성에 감자를 심는 방법'] });
  assert.deepEqual([r.견준것['올린 글'], r.견준것['대기 글감'], r.견준것['보류한 글감'], r.견준것['글감에 쓴 댓글']], [1, 261, 1, 1]);
  const [exact, phrase, topic, used, none] = r.결과;
  assert.deepEqual([exact.똑같은글[0].id, phrase.표현이겹침[0].id, topic.소재가비슷함[0].글.slice(0, 3), used.똑같은글[0]?.종류 ?? used.표현이겹침[0].종류], ['P', 'P', '세탁소', '글감에 쓴 댓글']);
  assert.deepEqual([none.똑같은글, none.표현이겹침, none.소재가비슷함], [[], [], []]);
  assert.match(r.안내, /겹치지 않는다는 뜻은 아닙니다/);
});

test('댓글이 없는 새 계정과 옛 댓글을 받는 중인 계정에서도 솔직하게 답한다', async () => {
  const { env, cookie, raw, use } = await owner(), kim = await friend(env, cookie, 'kim');
  for (const [name, a] of [['list_replies'], ['search_replies', { query: '가' }], ['get_reply_stats'], ['check_idea_overlap', { texts: ['새 이야기'] }], ...['balanced', 'high_performing', 'hidden_gems', 'long_form', 'short_humor', 'recurring_topics', 'unexplored'].map(mode => ['find_reply_idea_candidates', { mode }])]) assert.ok(!(await kim.use(name, a)).오류, name);
  const none = await kim.use('list_replies');
  assert.deepEqual([none.전체일치, none.댓글, none.has_more, none.수집.수집완료], [0, [], false, false]);
  put(raw, [{ id: 'mine' }]);
  raw.exec(`INSERT OR REPLACE INTO settings VALUES('replies_back','"abc"')`);
  const { 수집: half } = await use('get_reply_stats');
  assert.deepEqual([half.옛댓글수집, half.수집완료, /아직 다 받지 못했습니다/.test(half.주의)], ['진행 중', false, true]);
  raw.exec(`UPDATE settings SET value='"done"' WHERE key='replies_back'`);
  assert.deepEqual([(await use('get_reply_stats')).수집.수집완료, (await use('get_status')).내가쓴댓글.전체저장], [true, 1]);
});

test('다른 사람의 댓글은 도구로도 화면으로도 읽을 수 없고, 지운 키는 바로 막힌다', async () => {
  const { env, cookie, key, raw, use } = await owner(), kim = await friend(env, cookie, 'kim');
  put(raw, [{ id: 'secret', text: '주인만 아는 댓글' }]); put(kim.raw, [{ id: 'k', text: '김의 댓글' }]);
  assert.deepEqual((await kim.use('list_replies')).댓글.map(r => r.id), ['k']);
  assert.equal((await kim.use('search_replies', { query: '주인' })).전체일치, 0);
  assert.match((await kim.use('get_reply_context', { id: 'secret' })).오류, /없습니다/);
  assert.match((await kim.use('save_idea', { title: '훔치기', reply_ids: ['secret'] })).오류, /내 댓글에 없는/);
  const web = (body, c) => call(env, '/api/mine', body, { cookie: c });
  assert.deepEqual((await web({}, kim.cookie)).data.댓글.map(r => r.id), ['k']);
  assert.deepEqual((await web({ ids: ['secret', 'k'] }, kim.cookie)).data.댓글.map(r => r.id), ['k']);
  assert.equal((await web({ sum: true }, cookie)).data.수집.전체저장, 1);
  assert.equal((await web({}, undefined)).status, 401);
  assert.equal((await call(env, '/api/mine', {}, { cookie, origin: 'https://evil.test' })).status, 403);
  // 다른 사람이 받은 cursor를 넣어도 자기 기록만 보인다
  put(raw, Array.from({ length: 5 }, (_, i) => ({ id: 's' + i, ts: NOW - D - i })));
  const { next_cursor } = await use('list_replies', { limit: 1 });
  assert.ok((await kim.use('list_replies', { cursor: next_cursor })).댓글.every(r => r.id === 'k'));
  assert.equal((await rpc(env, 'man_' + 'x'.repeat(43), 'tools/call', { name: 'list_replies', arguments: {} })).status, 401);
  const { keys } = (await call(env, '/api/account', undefined, { cookie })).data;
  await call(env, '/api/key-delete', { id: keys[0].id }, { cookie });
  assert.equal((await rpc(env, key, 'tools/call', { name: 'list_replies', arguments: {} })).status, 401);
});

test('있던 도구와 요청문은 이름과 입력이 그대로이고, 새 요청문도 읽힌다', async () => {
  const { env, key } = await owner(), { tools } = (await rpc(env, key, 'tools/list')).data.result, props = n => Object.keys(tools.find(t => t.name === n).inputSchema.properties);
  assert.deepEqual(tools.map(t => t.name).filter(n => !/repl(y|ies)|overlap/.test(n) || n === 'list_best_replies'), ['get_today_plan', 'get_growth_report', 'get_status', 'list_posts', 'get_post', 'compare_formats', 'list_comments', 'list_best_replies', 'list_trends', 'list_ideas', 'check_draft', 'save_idea', 'update_idea', 'star_idea']);
  for (const k of ['title', 'body', 'topic', 'due', 'hour', 'reason']) assert.ok(props('save_idea').includes(k));
  assert.deepEqual(props('list_ideas'), ['id', 'starred', 'star', 'status', 'limit', 'topic', 'cursor']);
  for (const t of tools) assert.ok(t.annotations.readOnlyHint === !['save_idea', 'update_idea', 'star_idea'].includes(t.name) && t.description && t.inputSchema.type === 'object', t.name);
  const { prompts } = (await rpc(env, key, 'prompts/list')).data.result;
  assert.deepEqual(prompts.map(p => p.name), ['find_ideas', 'weekly_review', 'polish_draft', 'mine_reply_ideas', 'learn_voice']);
  const read = async (name, args) => (await rpc(env, key, 'prompts/get', { name, arguments: args })).data.result.messages[0].content.text;
  const text = await read('mine_reply_ideas', { count: '30개', range: '전부' });
  assert.ok(text.includes('개수: 30개') && text.includes('읽을 범위: 전부') && !text.includes('undefined'));
  // 요청문과 안내에 적은 도구가 실제로 있어야 한다
  const names = new Set(tools.map(t => t.name)), guide = (await rpc(env, key, 'initialize', { protocolVersion: '2025-06-18' })).data.result.instructions;
  for (const t of [guide, text, await read('learn_voice', {}), await read('find_ideas', {}), await read('weekly_review', {}), await read('polish_draft', { draft: '가' })]) for (const [n] of t.matchAll(/\b(get|list|find|search|check|save)_[a-z_]+/g)) assert.ok(names.has(n) || n === 'find_ideas', n);
});

test('옛 댓글은 끊긴 자리부터 이어 받고, 오래 쉬었으면 빈 곳을 메우고, 사라진 댓글을 가려낸다', async () => {
  const mine = n => Array.from({ length: n }, (_, i) => ({ id: 'r' + (n - 1 - i), text: '댓글', ts: NOW - 30 * D + (n - 1 - i) * 60 })), t = threads({ replies: mine(900) });
  const env = setup(), cookie = await enter(env), raw = env.DB.raw, one = (sql, ...a) => Object.values(raw.prepare(sql).get(...a))[0], tick = at => using(t, () => collect(env, at));
  await using(t, () => call(env, '/api/token', { token: 'THAA-pasted.token|0123456789' }, { cookie }));
  assert.ok(one('SELECT COUNT(*) FROM outgoing') < 900);  // 한 번에 다 받지 않는다
  const pages = () => t.calls.filter(c => c.path === 'v1.0/me/replies' && c.url.includes('after=')).map(c => new URL(c.url).searchParams.get('after'));
  for (let i = 1; i < 8; i++) await tick(NOW + i * 600);
  assert.deepEqual([one('SELECT COUNT(*) FROM outgoing'), one("SELECT value FROM settings WHERE key='replies_back'")], [900, '"done"']);
  assert.equal(new Set(pages()).size, pages().length);  // 같은 쪽을 두 번 받지 않는다
  // 이어 읽을 자리가 만료되면 처음부터 다시 받되 겹쳐 담지 않는다
  raw.exec(`DELETE FROM outgoing WHERE id IN ('r5','r6'); UPDATE settings SET value='"old"' WHERE key='replies_back'`);
  t.fail = null; const real = t.fetch;
  t.fetch = (url, init) => String(url).includes('after=old') ? Promise.resolve(Response.json({ error: { message: '만료', code: 100 } }, { status: 400 })) : real(url, init);
  for (let i = 10; i < 18; i++) await tick(NOW + i * 600);
  assert.deepEqual([one('SELECT COUNT(*) FROM outgoing'), one("SELECT value FROM settings WHERE key='replies_back'")], [900, '"done"']);
  // 쉬는 동안 230개를 더 썼다. 최근 50개만 받고 끝내지 않는다.
  t.replies = mine(1130);
  for (let i = 20; i < 24; i++) await tick(NOW + i * 600);
  assert.deepEqual([one('SELECT COUNT(*) FROM outgoing'), one("SELECT value FROM settings WHERE key='replies_back'")], [1130, '"done"']);
  // 최근 목록에서 빠진 댓글은 지우지 않고 사라졌다고 적는다. 다시 보이면 되돌린다.
  const whole = t.replies; t.replies = whole.filter(r => r.id !== 'r1120');
  await tick(NOW + 30 * 600);
  assert.deepEqual([one('SELECT COUNT(*) FROM outgoing'), raw.prepare('SELECT id FROM lost').all().map(r => r.id)], [1130, ['r1120']]);
  const use = user(env, await keyOf(env, cookie));
  assert.equal((await use('get_reply_context', { id: 'r1120' })).내댓글.지표, '쓰레드에서 사라짐');
  t.replies = whole; await tick(NOW + 31 * 600);
  assert.equal(one('SELECT COUNT(*) FROM lost'), 0);
});

test('연결하기 전에 올린 옛글도 끝까지 받아, 이미 쓴 이야기인지 볼 때 견준다', async () => {
  const mine = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + (n - 1 - i), text: n - 1 - i === 0 ? '이모네 가게에서 두부를 태운 날의 기록을 남긴다' : `글 ${n - 1 - i}`, ts: NOW - 300 * D + (n - 1 - i) * 3600 })), t = threads({ posts: mine(260) });
  const env = setup(), cookie = await enter(env), raw = env.DB.raw, count = () => raw.prepare('SELECT COUNT(*) AS n FROM posts').get().n, back = () => raw.prepare("SELECT value FROM settings WHERE key='posts_back'").get().value, tick = at => using(t, () => collect(env, at));
  await using(t, () => call(env, '/api/token', { token: 'THAA-pasted.token|0123456789' }, { cookie }));
  const use = user(env, await keyOf(env, cookie)), text = '이모네 가게에서 두부를 태운 날의 기록을 남긴다';
  assert.ok(count() < 260);
  assert.match((await use('check_idea_overlap', { texts: [text] })).주의, /옛글을 아직/);
  // 연결이 끊긴 날에도 새 글과 댓글은 받는다
  const real = t.fetch;
  t.fetch = (url, init) => String(url).includes('me/threads?') && String(url).includes('after=') ? Promise.resolve(Response.json({ error: { message: '잠깐 멈춤', code: 2 } }, { status: 500 })) : real(url, init);
  await tick(NOW + 600);
  assert.equal(JSON.parse(raw.prepare("SELECT value FROM settings WHERE key='last_sync'").get().value).problem, null);
  t.fetch = real;
  for (let i = 2; i < 6; i++) await tick(NOW + i * 600);
  assert.deepEqual([count(), back()], [260, '"done"']);
  const found = await use('check_idea_overlap', { texts: [text] });
  assert.deepEqual([found.주의, found.결과[0].똑같은글[0].id], [undefined, 'p0']);
  // 다 받은 뒤에는 더 묻지 않는다. 쉬는 동안 40개를 올렸으면 그 사이를 다시 채운다.
  const asked = () => t.calls.filter(c => c.path === 'v1.0/me/threads' && c.url.includes('after=')).length, before = asked();
  await tick(NOW + 7 * 600);
  assert.equal(asked(), before);
  t.posts = mine(300);
  for (let i = 8; i < 13; i++) await tick(NOW + i * 600);
  assert.deepEqual([count(), back()], [300, '"done"']);
});

test('옛 저장소에 새 표를 더해도 기록은 그대로다', async () => {
  const { DatabaseSync } = await import('node:sqlite'), { readFileSync } = await import('node:fs'), schema = readFileSync(new URL('../hosted/schema.sql', import.meta.url), 'utf8');
  const raw = new DatabaseSync(':memory:'), NEW = /^CREATE (INDEX IF NOT EXISTS outgoing_(ts|views)|TABLE IF NOT EXISTS (lost|mined))/;
  const old = schema.replace(/--.*$/gm, '').split(';').map(x => x.trim()).filter(x => x && !NEW.test(x));
  raw.exec(old.join(';\n') + ';');
  assert.ok(!raw.prepare("SELECT name FROM sqlite_master WHERE name IN ('lost','mined','outgoing_ts','outgoing_views')").all().length);
  put(raw, Array.from({ length: 500 }, (_, i) => ({ views: i % 3 ? i : null })));
  raw.prepare('INSERT INTO ideas(title,created) VALUES(?,?)').run('옛 글감', NOW);
  const look = () => JSON.stringify([raw.prepare('SELECT * FROM outgoing ORDER BY id').all(), raw.prepare('SELECT * FROM ideas').all()]), before = look();
  raw.exec(schema); raw.exec(schema);  // 두 번 돌려도 괜찮다
  assert.equal(look(), before);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('lost','mined','outgoing_ts','outgoing_views')").get().n, 4);
});
