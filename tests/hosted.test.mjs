import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { D, H, NOW, call, enter, setup, threads, using } from './kit.mjs';
import { collect } from '../hosted/collect.mjs';
import { alike } from '../web/coach.mjs';
import { session, unseal } from '../hosted/auth.mjs';

const TOKEN = 'THAA-pasted.token|0123456789';
const rows = (env, sql, ...a) => env.DB.raw.prepare(sql).all(...a).map(r => ({ ...r }));
async function linked(t, now = NOW, plan = {}) {
  const env = setup(), cookie = await enter(env);
  env.DB.raw.prepare("INSERT INTO settings VALUES('plan',?)").run(JSON.stringify(plan));
  const r = await using(t, () => call(env, '/api/token', { token: TOKEN }, { cookie }));
  assert.equal(r.status, 200, r.text);
  env.DB.raw.exec("DELETE FROM snapshots; DELETE FROM followers; UPDATE settings SET value='null' WHERE key IN ('views_at','last_sync'); UPDATE outgoing SET views=NULL, next=0");
  return { env, cookie, tick: (at = now, force) => using(t, () => collect(env, at, force)) };
}

test('공개 홈과 로그인 외에는 계정 자료를 인증 없이 열 수 없다', async () => {
  const env = setup();
  const home = await call(env, '/');
  assert.deepEqual([home.status, home.headers.get('Location')], [302, '/explore']);
  for (const p of ['/app.js', '/api/export', '/api/ideas', '/map.js', '/api/data', '/api/replies', '/api/account', '/config.json']) assert.equal((await call(env, p)).status, 401, p);
  for (const p of ['/dev', '/dev.css', '/dev.mjs', '/sdk.mjs', '/sample.mjs', '/mock.mjs', '/analytics.mjs', '/coach.mjs', '/reproduce.mjs', '/graph.mjs', '/login', '/login.js', '/jds.css', '/explore', '/explore.js', '/cards.mjs', '/harvest.mjs', '/explore.css']) assert.equal((await call(env, p)).status, 200, p);
  for (const p of ['/api/idea', '/api/idea-delete', '/api/sync', '/api/token', '/api/account', '/api/logout']) assert.equal((await call(env, p, {})).status, 401, p);
  assert.match(home.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
});

test('로그인은 정해진 아이디와 비밀번호로만 되고, 다른 사이트의 요청은 막는다', async () => {
  const env = setup();
  assert.equal((await call(env, '/api/login', { name: 'me', password: 'x' })).status, 401);
  assert.equal((await call(env, '/api/login', { name: 'other', password: env.PASSWORD })).status, 401);
  assert.equal((await call(env, '/api/login', {})).status, 401);
  const cookie = await enter(env, ' Me ');  // 자판이 바꾼 대문자와 띄어쓰기는 봐준다
  assert.match(cookie, /^__Host-session=[\w-]{43}$/);
  assert.equal((await call(env, '/api/data', undefined, { cookie })).status, 200);
  assert.equal((await call(env, '/api/keyword', { q: '가' }, { cookie, origin: 'https://evil.test' })).status, 403);
  assert.equal((await call(env, '/api/keyword', { q: '가' }, { cookie, origin: null })).status, 403);
  assert.equal((await call(env, '/api/keyword', { q: '가' }, { cookie, type: 'text/plain' })).status, 403);
  assert.equal((await call(env, '/api/login', { name: 'me', password: env.PASSWORD }, { origin: 'https://evil.test' })).status, 403);
  assert.equal(rows(env, 'SELECT COUNT(*) AS n FROM keywords')[0].n, 0);
  env.allow = 0;
  assert.equal((await call(env, '/api/login', { name: 'me', password: env.PASSWORD })).status, 429);
});

test('비밀값을 넣기 전에는 빈 비밀번호로도 들어올 수 없다', async () => {
  const env = setup(); env.PASSWORD = undefined;
  for (const password of ['', undefined, 'undefined']) assert.equal((await call(env, '/api/login', { name: 'me', password })).status, 503);
});

test('아이디와 비밀번호를 바꾸면 옛것은 막히고 다른 기기는 로그아웃된다', async () => {
  const env = setup(), here = await enter(env), other = await enter(env);
  const change = d => call(env, '/api/account', { current: env.PASSWORD, name: '구름', password: '고구마가-제일-좋아', ...d }, { cookie: here });
  assert.equal((await change({ current: '틀림' })).status, 403);
  assert.equal((await change({ password: '여덟자예요좋아요' })).status, 400);
  assert.equal((await change({ password: '나는구름이가좋아요정말' })).status, 400);
  assert.equal((await change({ name: '띄어 쓰기' })).status, 400);
  const done = await change();
  assert.deepEqual([done.status, done.data.name, done.data.devices.length, done.data.devices[0].here], [200, '구름', 1, true]);
  assert.equal((await call(env, '/api/data', undefined, { cookie: here })).status, 200);
  assert.equal((await call(env, '/api/data', undefined, { cookie: other })).status, 401);
  assert.equal(await enter(env), undefined);
  assert.ok(await enter(env, '구름', '고구마가-제일-좋아'));
  assert.equal(await enter(env, '구름', env.PASSWORD), undefined);
  assert.equal((await change()).status, 403);  // 이제 지금 비밀번호는 새 비밀번호다
  assert.equal((await change({ current: '고구마가-제일-좋아', password: '', name: '감자' })).data.name, '감자');
  assert.ok(await enter(env, '감자', '고구마가-제일-좋아'));  // 아이디만 바꿀 수도 있다
  assert.ok(!JSON.stringify(rows(env, 'SELECT * FROM people')).includes('고구마'));
});

test('비밀번호를 잊으면 일회용 주소로 새로 정한다', async () => {
  const env = setup(), old = await enter(env), now = Math.floor(Date.now() / 1000), code = 'one-time-code';
  const give = until => env.DB.raw.prepare('INSERT OR REPLACE INTO invites(hash,person,until) VALUES(?,1,?)').run(createHash('sha256').update(code).digest('base64url'), until);
  const reset = d => call(env, '/api/accept', { code, name: '감자', password: '고구마가-제일-좋아', ...d });
  assert.equal((await reset()).status, 403);  // 만든 적이 없으면 아무 코드도 통하지 않는다
  assert.equal((await reset({ code: '' })).status, 403);
  give(now - 1);
  assert.equal((await reset()).status, 403);
  give(now + 600);
  assert.deepEqual((await call(env, '/api/peek', { code })).data, { fresh: false });
  assert.equal((await reset({ code: 'wrong' })).status, 403);
  assert.equal((await reset({ password: '짧다' })).status, 400);  // 틀리게 적어도 코드는 살아 있다
  assert.equal((await call(env, '/api/accept', { code, name: '감자', password: '고구마가-제일-좋아' }, { origin: 'https://evil.test' })).status, 403);
  const done = await reset(), cookie = done.cookie;
  assert.equal(done.status, 200);
  assert.equal((await call(env, '/api/data', undefined, { cookie })).status, 200);
  assert.equal((await call(env, '/api/data', undefined, { cookie: old })).status, 401);
  assert.equal((await reset()).status, 403);  // 한 번만 쓸 수 있다
  assert.equal(await enter(env), undefined);
  assert.ok(await enter(env, '감자', '고구마가-제일-좋아'));
});

test('로그아웃과 오래된 세션', async () => {
  const env = setup(), cookie = await enter(env), second = await enter(env), now = Math.floor(Date.now() / 1000);
  const req = new Request('https://t.test/', { headers: { Cookie: cookie } });
  assert.equal((await session(req, env, now + 80 * D)).person, 1);
  assert.ok(await session(req, env, now + 160 * D));  // 쓰는 동안은 이어진다
  assert.equal(await session(req, env, now + 260 * D), null);
  const out = await call(env, '/api/logout', {}, { cookie: second });
  assert.match(out.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal((await call(env, '/api/data', undefined, { cookie: second })).status, 401);
  assert.ok(!rows(env, 'SELECT id FROM sessions').some(s => cookie.includes(s.id)));  // 저장소에는 해시만 있다
});

test('토큰은 내 계정 것만 받고, 잠가서 보관하고, 어디로도 내보내지 않는다', async () => {
  const env = setup(), cookie = await enter(env), t = threads();
  const give = (over, token = TOKEN) => using(threads(over), () => call(env, '/api/token', { token }, { cookie }));
  assert.equal((await give({}, '짧음')).status, 400);
  assert.match((await give({ user: 'someone' })).data.error, /@me의 토큰이 아닙니다/);
  assert.match((await give({ fail: p => p.endsWith('threads_insights') && { status: 403, code: 10, message: 'no' } })).data.error, /threads_manage_insights/);
  assert.match((await give({ fail: () => ({ status: 400, code: 190, message: 'bad ' + TOKEN }) })).data.error, /새로 발급/);
  assert.equal(rows(env, 'SELECT * FROM vault').length, 0);
  assert.equal((await using(t, () => call(env, '/api/token', { token: ` ${TOKEN}\n` }, { cookie }))).status, 200);
  assert.equal(await unseal(env, 'token'), TOKEN);
  assert.ok(t.calls.every(c => c.auth === 'Bearer ' + TOKEN && !c.url.includes(TOKEN)));
  for (const p of ['/api/data', '/api/replies?part=0', '/api/account']) {
    const { text } = await call(env, p, undefined, { cookie });
    for (const s of [rows(env, 'SELECT value FROM vault')[0].value, TOKEN, ...rows(env, 'SELECT id FROM sessions').map(r => r.id)]) assert.ok(!text.includes(s), p);
  }
  assert.ok(!JSON.stringify(rows(env, 'SELECT * FROM vault')).includes(TOKEN));
  await call(env, '/api/token-delete', {}, { cookie });
  assert.equal(await unseal(env, 'token'), null);
});

test('새 글, 댓글, 팔로워, 조회수, 내 답글을 모으고 때가 된 것만 다시 잰다', async () => {
  const t = threads({
    posts: [{ id: '11', text: '새 글', ts: NOW - H }, { id: '10', text: '지난 글', ts: NOW - 20 * D }, { id: '9', text: '', ts: NOW, media_type: 'REPOST_FACADE' }],
    talk: { 11: [{ id: 'a', text: '질문이요', username: 'kim', ts: NOW - 1800, replied_to: { id: '11' } }, { id: 'b', text: '답', username: 'me', ts: NOW - 900, replied_to: { id: 'a' } }] },
    replies: [{ id: 'r1', text: '저도 요리사이에요', ts: NOW - 2 * H }, { id: 'r2', text: '답', ts: NOW - 900, root_post: { id: '11' } }],
    views: { 11: { views: 340 }, r1: { views: 1200 } }, daily: { '2026-12-23': 5000, '2026-12-24': 800 } });
  const { env, tick } = await linked(t, NOW, { identity: ['요리'] });
  await tick();
  assert.deepEqual(rows(env, 'SELECT id,text FROM posts ORDER BY id'), [{ id: '10', text: '지난 글' }, { id: '11', text: '새 글' }]);
  assert.deepEqual(rows(env, 'SELECT post_id,at,views FROM snapshots ORDER BY post_id'), [{ post_id: '10', at: NOW, views: 100 }, { post_id: '11', at: NOW, views: 340 }]);
  assert.deepEqual(rows(env, 'SELECT id,parent_id,mine FROM replies ORDER BY id'), [{ id: 'a', parent_id: '11', mine: 0 }, { id: 'b', parent_id: 'a', mine: 1 }]);
  assert.deepEqual(rows(env, 'SELECT at,n FROM followers'), [{ at: NOW, n: 2224 }]);
  assert.deepEqual(rows(env, 'SELECT date,views FROM daily WHERE views IS NOT NULL ORDER BY date'), [{ date: '2026-12-23', views: 5000 }, { date: '2026-12-24', views: 800 }]);
  assert.deepEqual(rows(env, 'SELECT id,post_id,who,views FROM outgoing ORDER BY id'), [{ id: 'r1', post_id: null, who: 1, views: 1200 }, { id: 'r2', post_id: '11', who: 0, views: 100 }]);
  const asked = async (at, force) => { t.calls.length = 0; await tick(at, force); return t.calls.map(c => c.path.split('/').slice(1).join('/')); };
  assert.deepEqual(await asked(NOW + 10 * 60), ['me/threads', 'me/replies']);
  assert.deepEqual(await asked(NOW + 20 * 60), ['me/threads', '11/insights', 'me/replies']);  // 댓글 수가 그대로면 대화는 다시 읽지 않는다
  assert.deepEqual(await asked(NOW + 25 * 60, true), ['me/threads', '11/insights', 'me/threads_insights', 'me/threads_insights', 'me/replies']);
  assert.ok(!(await asked(NOW + 2 * D)).includes('10/insights'));  // 2주가 지난 글은 일주일에 한 번
  assert.ok((await asked(NOW + 7 * D)).includes('10/insights'));
});

test('한 번에 바깥 요청 50번을 넘기지 않고, 못 한 일은 다음에 이어 한다', async () => {
  const t = threads({ posts: Array.from({ length: 25 }, (_, i) => ({ id: 'p' + i, text: '글 ' + i, ts: NOW - i * H })), replies: Array.from({ length: 330 }, (_, i) => ({ id: 'r' + i, text: '답글', ts: NOW - 10 * D - i })) });
  const { env, tick } = await linked(t);
  env.DB.raw.exec("DELETE FROM outgoing; UPDATE settings SET value='null' WHERE key='replies_back'");
  for (let i = 0; i < 24; i++) { t.calls.length = 0; await tick(NOW + i * 600); assert.ok(t.calls.length <= 45, `${i}번째 ${t.calls.length}번`); }
  assert.equal(rows(env, 'SELECT COUNT(DISTINCT post_id) AS n FROM snapshots')[0].n, 25);
  assert.deepEqual(rows(env, 'SELECT COUNT(*) AS n, COUNT(views) AS v, COUNT(next) AS w FROM outgoing'), [{ n: 330, v: 330, w: 0 }]);
});

test('올린 글은 글감과 저절로 이어진다', async () => {
  const body = '이사가 열흘 남았는데 사업 아이템이 생각남.', t = threads(), { env, tick } = await linked(t);
  const add = env.DB.raw.prepare("INSERT INTO ideas(title,body,created) VALUES(?,?,?)");
  add.run('올림', body, NOW - H); add.run('참고만 함', '책상 정리하다가 하루가 다 갔음. 넓었음.', NOW); add.run('빈 글감', '', NOW);
  t.posts = [{ id: '5', text: '이사가 열흘 남았는데\n자꾸 사업 아이템이 생각남.', ts: NOW - 60 }, { id: '4', text: '책상 정리하다가 하루가 다 갔음. 넓었음.', ts: NOW - 3 * D }];
  await tick();
  assert.deepEqual(rows(env, 'SELECT status,due,post_id FROM ideas ORDER BY id'), [{ status: '사용함', due: '2026-12-24', post_id: '5' }, { status: '대기', due: null, post_id: null }, { status: '대기', due: null, post_id: null }]);
  assert.ok(alike(body, '전혀 다른 이야기를 하는 글입니다') < .3);
});

test('토큰이 죽으면 멈추고 이유를 남기고, 만료 전에 스스로 늘린다', async () => {
  const t = threads({ posts: [{ id: '1', text: '글', ts: NOW - H }] }), { env, tick } = await linked(t);
  await tick();
  t.fail = p => p.endsWith('/threads') && { status: 401, code: 190, message: `만료 ${TOKEN}` };
  await tick(NOW + H);
  const s = JSON.parse(rows(env, "SELECT value FROM settings WHERE key='last_sync'")[0].value);
  assert.deepEqual([s.at, s.tried, s.problem], [NOW, NOW + H, { message: '만료 ***', expired: true }]);
  t.fail = null; t.calls.length = 0;
  env.DB.raw.prepare("UPDATE settings SET value=? WHERE key='token'").run(JSON.stringify({ saved: NOW - 26 * H, expires: NOW + 20 * D }));
  await tick(NOW + 2 * H);
  assert.equal(await unseal(env, 'token'), 'renewed-token-0123456789');
  assert.equal(t.calls[1].auth, 'Bearer renewed-token-0123456789');
  assert.equal(JSON.parse(rows(env, "SELECT value FROM settings WHERE key='token'")[0].value).expires, NOW + 2 * H + 60 * D);
});

test('Meta가 막으면 바로 멈추고 할 일을 알려 주고, 풀리면 다시 모은다', async () => {
  const t = threads({ posts: [1, 2, 3, 4, 5, 6, 7].map(i => ({ id: '' + i, text: '글 ' + i, ts: NOW - i * H })) }), { env, tick } = await linked(t);
  await tick();
  const sync = () => JSON.parse(rows(env, "SELECT value FROM settings WHERE key='last_sync'")[0].value);
  const waiting = () => rows(env, 'SELECT id,next FROM outgoing ORDER BY id'), before = waiting();
  const block = { status: 400, code: 200, subcode: 5258005, message: 'API access blocked.' };
  t.fail = () => block; t.calls.length = 0;
  await tick(NOW + 5 * H);
  assert.deepEqual([t.calls.length, sync().at, sync().problem.blocked, sync().problem.expired], [1, NOW, true, false]);
  assert.match(sync().problem.message, /Meta 개발자 사이트/);
  t.fail = p => p.endsWith('/insights') && block; t.calls.length = 0;  // 모으는 도중에 막혀도 남은 것을 계속 묻지 않는다
  await tick(NOW + 5 * H);
  assert.ok(t.calls.filter(c => c.path.endsWith('/insights')).length <= 5);
  assert.deepEqual([sync().problem.blocked, waiting()], [true, before]);
  t.fail = null;
  await tick(NOW + 6 * H);
  assert.deepEqual([sync().problem, sync().at], [null, NOW + 6 * H]);
});

test('글감과 기록을 고친다', async () => {
  const env = setup(), cookie = await enter(env), send = (p, d) => call(env, '/api/' + p, d, { cookie });
  const table = r => Object.fromEntries(Object.entries(r.data.tables).map(([k, { c, r }]) => [k, r.map(x => Object.fromEntries(c.map((n, i) => [n, x[i]])))]));
  let r = await send('idea', { title: '새 글', body: '하나\n둘', due: '2026-12-25', hour: '16' });
  assert.equal(r.status, 200, r.text);
  let [i] = table(r).ideas;
  assert.deepEqual([i.title, i.body, i.due, i.reason, i.source, i.status], ['새 글', '하나\n둘', '2026-12-25', '16시', '직접', '대기']);
  env.DB.raw.exec("UPDATE ideas SET reason='16시 · 주제 태그 요리사', post_id='x'");
  [i] = table(await send('idea', { ...i, hour: '20', status: '사용함' })).ideas;
  assert.deepEqual([i.reason, i.status, i.post_id], ['20시 · 주제 태그 요리사', '사용함', 'x']);
  [i] = table(await send('idea', { id: i.id, title: '새 글', status: '대기' })).ideas;
  assert.deepEqual([i.reason, i.status, i.post_id, i.body], ['20시 · 주제 태그 요리사', '대기', null, '']);
  for (const [p, d] of [['idea', { title: '' }], ['idea', { title: '가', due: '내일' }], ['idea', { title: '가', hour: '77' }], ['idea', { title: '가', topic: '없는 소재' }], ['scrap', { url: 'javascript:alert(1)' }], ['daily', { followers: '-3' }], ['daily', {}], ['contact', { username: '../x' }]]) assert.equal((await send(p, d)).status, 400, p);
  assert.equal((await send('idea', { id: 999, title: '없는 글' })).status, 404);
  assert.equal((await send('nothing', {})).status, 404);
  assert.equal((await send('daily', { followers: '2,231' })).data.tables.daily.r[0][1], 2231);
  assert.equal((await call(env, '/api/idea', { title: '가'.repeat(21000) }, { cookie })).status, 400);
});

test('화면 자료는 가볍게 보내고, 지난 댓글은 나눠 보낸다', async () => {
  const env = setup(), cookie = await enter(env), now = Math.floor(Date.now() / 1000), raw = env.DB.raw;
  raw.prepare('INSERT INTO posts(id,text,ts) VALUES(?,?,?)').run('p', '글 "따옴표"\n둘째 줄', now - 90 * D);
  const reply = raw.prepare('INSERT INTO replies(id,post_id,username,text,ts) VALUES(?,?,?,?,?)'), snap = raw.prepare('INSERT INTO snapshots(post_id,at,views) VALUES(?,?,?)');
  for (let i = 0; i < 4100; i++) reply.run('r' + i, 'p', 'kim', '댓글', now - (4100 - i) * 600);
  const day = Math.floor(now / D) * D;
  for (let i = 0; i < 24; i++) { snap.run('p', day - 60 * D + i * H, i); snap.run('p', day - 2 * D + i * H, 100 + i); }
  const get = async p => (await call(env, '/api/' + p, undefined, { cookie })).data, d = await get('data');
  assert.deepEqual([d.parts, d.tables.replies.r.length, d.tables.posts.r[0][1]], [3, 14 * 24 * 6 - 1, '글 "따옴표"\n둘째 줄']);
  assert.deepEqual(d.tables.snapshots.r.sort((a, b) => a[1] - b[1]).map(r => r[2]), [23, ...Array.from({ length: 24 }, (_, i) => 100 + i)]);  // 옛 조회수는 그날 마지막 값만
  const parts = await Promise.all([0, 1, 2].map(k => get('replies?part=' + k)));
  assert.equal(new Set(parts.flatMap(p => p.tables.replies.r.map(r => r[0]))).size, 4100);
  assert.deepEqual((await get('replies?part=9')).tables.replies.r, []);
});

test('자주 읽는 표는 색인으로 읽고, 내 댓글은 넘칠 때만 따로 센다', async () => {
  const env = setup(), cookie = await enter(env), raw = env.DB.raw, now = Math.floor(Date.now() / 1000), seen = [], prepare = env.DB.prepare;
  env.DB.prepare = q => { seen.push(q); return prepare(q); };
  const add = raw.prepare('INSERT INTO outgoing(id,ts,text,views) VALUES(?,?,?,?)'), get = async () => (await call(env, '/api/data', undefined, { cookie })).data, counts = () => seen.filter(q => q === 'SELECT COUNT(*) AS n FROM outgoing').length;
  for (let i = 0; i < 4999; i++) add.run('o' + i, now - i, '댓글', i);
  assert.deepEqual([(await get()).written, counts()], [4999, 0]);
  const plan = q => raw.prepare('EXPLAIN QUERY PLAN ' + q).all().map(r => r.detail).join();
  assert.match(plan(seen.find(q => /FROM replies WHERE ts>/.test(q))), /SEARCH replies USING INDEX replies_ts/);
  assert.match(plan(seen.find(q => /views>=300/.test(q))), /SEARCH outgoing USING INDEX outgoing_best/);
  assert.match(plan("SELECT text FROM replies WHERE parent_id='x' AND hidden=0 ORDER BY ts,id LIMIT 20"), /SEARCH replies USING INDEX replies_parent/);
  for (let i = 4999; i < 5003; i++) add.run('o' + i, now - i, '댓글', i);
  const d = await get();
  assert.deepEqual([d.written, d.tables.outgoing.r.length, counts()], [5003, 5000, 1]);
});

test('지운 글은 더 재지 않고, 연장에 실패해도 수집은 계속한다', async () => {
  const post = (id, h) => ({ id, text: '글 ' + id, ts: NOW - h * H }), t = threads({ posts: [post('3', 1), post('2', 2), post('1', 3)] }), { env, cookie, tick } = await linked(t);
  await tick();
  t.posts = [post('3', 1), post('1', 3)];
  await tick(NOW + H);
  const shown = async () => (await call(env, '/api/data', undefined, { cookie })).data.tables.posts.r.map(r => r[0]).sort();
  assert.deepEqual(await shown(), ['1', '3']);
  t.calls.length = 0;
  t.fail = p => p === 'refresh_access_token' && { status: 400, code: 1, message: '잠시 안 됨' };
  env.DB.raw.prepare("UPDATE settings SET value=? WHERE key='token'").run(JSON.stringify({ saved: NOW - 26 * H, expires: NOW + 20 * D }));
  await tick(NOW + 5 * H);
  const s = JSON.parse(rows(env, "SELECT value FROM settings WHERE key='last_sync'")[0].value);
  assert.deepEqual([s.problem, s.at, s.errors.length], [null, NOW + 5 * H, 1]);
  assert.ok(!t.calls.some(c => c.path.includes('/2/')) && t.calls.some(c => c.path.includes('/3/')));
  t.posts.push(post('2', 2));
  await tick(NOW + 6 * H);
  assert.deepEqual(await shown(), ['1', '2', '3']);
});
