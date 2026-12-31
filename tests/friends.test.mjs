// 친구, 내 AI 연결, 쓰레드 로그인, 뜨는 이슈, 도달 계산
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { D, H, NOW, call, enter, setup, local, threads, using, worker } from './kit.mjs';
import { unseal } from '../hosted/auth.mjs';

const { choose, listeners } = await import('../hosted/push.mjs');
import { parse, recent, watch } from '../hosted/trends.mjs';
import { build, dayOf } from '../web/analytics.mjs';
import * as coach from '../web/coach.mjs';
import base from '../config.json' with { type: 'json' };

const TOKEN = 'THAA-friend.token|0123456789', PASS = '고구마가-제일-좋아';
async function befriend(env, owner, name) {
  const made = await call(env, '/api/invite', {}, { cookie: owner });
  assert.equal(made.status, 200, made.text);
  const r = await call(env, '/api/accept', { code: made.data.code, name, password: PASS });
  assert.equal(r.status, 200, r.text);
  const id = env.DB.raw.prepare('SELECT id FROM people WHERE login=?').get(name).id;
  return { cookie: r.cookie, id, code: made.data.code, box: () => env.HOMES.all.get(String(id)).storage.raw };
}
const ideas = r => r.data.tables.ideas.r.map(x => x[1]);
const get = (env, p, cookie) => call(env, '/api/' + p, undefined, { cookie });

test('초대 주소로만 들어오고, 한 번만 쓸 수 있다', async () => {
  const env = setup(), owner = await enter(env);
  assert.equal((await call(env, '/api/accept', { code: 'x', name: 'kim', password: PASS })).status, 403);
  const { code } = (await call(env, '/api/invite', { note: '김' }, { cookie: owner })).data;
  assert.ok(!JSON.stringify(env.DB.raw.prepare('SELECT * FROM invites').all()).includes(code));  // 저장소에는 해시만 있다
  assert.deepEqual((await call(env, '/api/peek', { code })).data, { fresh: true });
  assert.equal((await call(env, '/api/accept', { code, name: 'kim', password: '짧다' })).status, 400);
  const ok = await call(env, '/api/accept', { code, name: 'Kim', password: PASS });
  assert.equal(ok.status, 200);
  assert.equal((await call(env, '/api/accept', { code, name: 'lee', password: PASS })).status, 403);
  assert.ok(await enter(env, 'kim', PASS));
  // 아이디가 겹치면 받지 않고, 초대는 그대로 남는다
  const two = (await call(env, '/api/invite', {}, { cookie: owner })).data.code;
  assert.match((await call(env, '/api/accept', { code: two, name: 'KIM', password: PASS })).data.error, /다른 사람이 쓰는/);
  assert.equal((await call(env, '/api/accept', { code: two, name: 'lee', password: PASS })).status, 200);
  env.MAX_PEOPLE = '2';
  assert.equal((await call(env, '/api/invite', {}, { cookie: owner })).status, 400);
});

test('친구끼리는 서로의 기록을 읽거나 고칠 수 없다', async () => {
  const env = setup(), owner = await enter(env), kim = await befriend(env, owner, 'kim'), lee = await befriend(env, owner, 'lee');
  for (const [who, title] of [[owner, '주인 글감'], [kim.cookie, '김 글감'], [lee.cookie, '이 글감']]) assert.deepEqual(ideas(await call(env, '/api/idea', { title }, { cookie: who })), [title]);
  for (const [who, title] of [[owner, '주인 글감'], [kim.cookie, '김 글감'], [lee.cookie, '이 글감']]) {
    const d = await get(env, 'data', who);
    assert.deepEqual(ideas(d), [title]);
    assert.equal(d.data.owner, who === owner);
    assert.match((await get(env, 'export', who)).text, new RegExp(title));
    assert.equal((await get(env, 'export', who)).text.match(/글감/g).length, 1);
  }
  // 같은 번호를 고쳐도 자기 것만 바뀐다
  await call(env, '/api/idea', { id: 1, title: '바꿈' }, { cookie: kim.cookie });
  assert.deepEqual([ideas(await get(env, 'data', owner)), ideas(await get(env, 'data', lee.cookie))], [['주인 글감'], ['이 글감']]);
  // 설정도 사람마다 따로다
  await call(env, '/api/plan', { goal_followers: '3,000', interests: '요리, 자취' }, { cookie: kim.cookie });
  assert.deepEqual([(await get(env, 'data', kim.cookie)).data.config.goal_followers, (await get(env, 'data', lee.cookie)).data.config.goal_followers], [3000, 10000]);
  // 주인만 하는 일
  for (const p of ['invite', 'person-delete']) assert.equal((await call(env, '/api/' + p, { id: lee.id, person: 1 }, { cookie: kim.cookie })).status, 403, p);
  assert.equal((await get(env, 'account', kim.cookie)).data.people, null);
  assert.deepEqual((await get(env, 'account', owner)).data.people.map(p => p.name), ['kim', 'lee']);
});

test('친구의 토큰은 친구 자리에만 잠가 두고, 한 사람이 실패해도 나머지는 모은다', async () => {
  const env = setup(), owner = await enter(env), kim = await befriend(env, owner, 'kim'), lee = await befriend(env, owner, 'lee');
  const t = threads({ user: 'kim_threads', posts: [{ id: '1', text: '친구 글', ts: NOW - H }] });
  assert.equal((await using(t, () => call(env, '/api/token', { token: TOKEN }, { cookie: kim.cookie }))).status, 200);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM vault').get().n, 0);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM posts').get().n, 0);
  assert.ok(!JSON.stringify(kim.box().prepare('SELECT * FROM vault').all()).includes(TOKEN));
  const d = await get(env, 'data', kim.cookie);
  assert.deepEqual([d.data.me, d.data.tables.posts.r.map(r => r[1])], ['kim_threads', ['친구 글']]);
  assert.deepEqual((await get(env, 'data', lee.cookie)).data.tables.posts.r, []);
  for (const p of ['data', 'export', 'account']) assert.ok(!(await get(env, p, kim.cookie)).text.includes(TOKEN));
  await call(env, '/api/idea', { title: '이의 글감' }, { cookie: lee.cookie });
  env.broken = String(lee.id);
  t.posts.push({ id: '2', text: '둘째 글', ts: NOW });
  const error = console.error, said = []; console.error = x => said.push(x);
  const at = Math.floor(Date.now() / 1000 / 600) * 600 + 1200;
  try { await using(t, () => worker.scheduled({ scheduledTime: at * 1000 }, env)); } finally { console.error = error; }
  assert.ok(said.some(x => /고장/.test(x)));
  assert.equal(kim.box().prepare('SELECT COUNT(*) AS n FROM posts').get().n, 2);
});

test('내보내거나 스스로 지우면 계정과 기록이 모두 사라진다', async () => {
  const env = setup(), owner = await enter(env), kim = await befriend(env, owner, 'kim'), lee = await befriend(env, owner, 'lee');
  for (const x of [kim, lee]) await call(env, '/api/idea', { title: '남기면 안 되는 글감' }, { cookie: x.cookie });
  await call(env, '/api/key', {}, { cookie: kim.cookie });
  assert.equal((await call(env, '/api/leave', { current: '틀림' }, { cookie: kim.cookie })).status, 403);
  assert.equal((await call(env, '/api/leave', { current: env.PASSWORD }, { cookie: owner })).status, 400);
  assert.equal((await call(env, '/api/leave', { current: PASS }, { cookie: kim.cookie })).status, 200);
  assert.equal((await call(env, '/api/person-delete', { id: 1 }, { cookie: owner })).status, 404);
  assert.equal((await call(env, '/api/person-delete', { id: lee.id }, { cookie: owner })).status, 200);
  for (const x of [kim, lee]) {
    assert.equal((await get(env, 'data', x.cookie)).status, 401);
    assert.equal(x.box().prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='ideas'").get().n, 0);
  }
  assert.equal(env.DB.raw.prepare('SELECT (SELECT COUNT(*) FROM people)+(SELECT COUNT(*) FROM keys) AS n').get().n, 0);
  assert.equal((await get(env, 'data', owner)).status, 200);
});

const rpc = (env, key, method, params, more = {}) => call(env, '/mcp', { jsonrpc: '2.0', id: 1, method, params }, { origin: null, headers: { ...(key && { Authorization: 'Bearer ' + key }), ...more } });
const said = r => JSON.parse(r.data.result.content[0].text);

test('AI는 접속 키가 있어야 읽고, 키를 지우면 바로 막힌다', async () => {
  const env = setup(), owner = await enter(env), made = (await call(env, '/api/key', { name: 'Claude' }, { cookie: owner })).data;
  assert.match(made.key, /^man_[\w-]{43}$/);
  assert.ok(!JSON.stringify(env.DB.raw.prepare('SELECT * FROM keys').all()).includes(made.key));
  assert.ok(!(await get(env, 'account', owner)).text.includes(made.key));
  const none = await rpc(env, null, 'tools/list');
  assert.deepEqual([none.status, none.headers.get('WWW-Authenticate')], [401, 'Bearer resource_metadata="https://t.test/.well-known/oauth-protected-resource/mcp"']);
  assert.equal((await rpc(env, 'man_' + 'a'.repeat(43), 'tools/list')).status, 401);
  assert.equal((await call(env, '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { origin: null, cookie: owner })).status, 401);  // 로그인 쿠키로는 통하지 않는다
  assert.equal((await rpc(env, made.key, 'tools/list', {}, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await call(env, '/mcp', undefined, { headers: { Authorization: 'Bearer ' + made.key } })).status, 405);
  assert.equal((await rpc(env, made.key, 'tools/list')).status, 200);
  assert.equal((await call(env, '/api/data', undefined, { headers: { Authorization: 'Bearer ' + made.key } })).status, 401);  // 키로 화면의 기능은 쓸 수 없다
  await call(env, '/api/key-delete', { id: made.account.keys[0].id }, { cookie: owner });
  assert.equal((await rpc(env, made.key, 'tools/list')).status, 401);
});

// ChatGPT처럼 로그인 창으로 연결하는 앱 흉내
const BACK = 'https://chatgpt.com/connector_platform_oauth_redirect', PROOF = 'v'.repeat(43), sha = t => createHash('sha256').update(t).digest('base64url');
const signUp = (env, d = {}) => call(env, '/oauth/register', { client_name: 'ChatGPT', redirect_uris: [BACK], ...d }, { origin: null });
const wish = (client_id, more = {}) => ({ response_type: 'code', client_id, redirect_uri: BACK, code_challenge: sha(PROOF), code_challenge_method: 'S256', resource: 'https://t.test/mcp', state: 's&1', ...more });
const allow = (env, cookie, q, ok) => call(env, '/api/allow', { q, ok }, { cookie });
async function swap(env, d) {
  const res = await worker.fetch(new Request('https://t.test/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', redirect_uri: BACK, code_verifier: PROOF, ...d }) }), env);
  return { status: res.status, data: await res.json(), cache: res.headers.get('Cache-Control') };
}

test('키 칸이 없는 AI는 허락 화면을 거쳐 연결하고, 끊으면 바로 막힌다', async () => {
  const env = setup(), owner = await enter(env), book = async p => (await call(env, '/.well-known/' + p)).data;
  // 401의 안내를 따라가면 연결에 필요한 주소가 모두 나온다
  const place = await book('oauth-protected-resource/mcp'), desk = await book('oauth-authorization-server');
  assert.deepEqual([place.resource, place.authorization_servers, desk.issuer, desk.code_challenge_methods_supported], ['https://t.test/mcp', ['https://t.test'], 'https://t.test', ['S256']]);
  assert.deepEqual(await book('oauth-protected-resource'), place);
  assert.equal((await call(env, '/.well-known/openid-configuration')).status, 404);
  const made = await signUp(env), q = wish(made.data.client_id);
  assert.equal(made.status, 201);
  // 로그인하지 않았으면 로그인한 뒤 돌아온다
  const out = await call(env, '/allow?' + new URLSearchParams(q));
  assert.equal(new URL(out.headers.get('Location'), 'https://t.test').searchParams.get('to'), '/allow?' + new URLSearchParams(q));
  assert.equal((await allow(env, null, q, true)).status, 401);
  assert.equal((await call(env, '/api/allow', { q, ok: true }, { cookie: owner, origin: 'https://evil.test' })).status, 403);
  // 화면을 열기만 해서는 아무것도 생기지 않는다
  assert.deepEqual((await allow(env, owner, q)).data, { name: 'ChatGPT', where: 'chatgpt.com' });
  const no = new URL((await allow(env, owner, q, false)).data.to);
  assert.deepEqual([no.origin + no.pathname, Object.fromEntries(no.searchParams)], [BACK, { error: 'access_denied', state: 's&1', iss: 'https://t.test' }]);
  const yes = new URL((await allow(env, owner, q, true)).data.to), code = yes.searchParams.get('code'), client_id = q.client_id;
  assert.deepEqual([yes.origin + yes.pathname, yes.searchParams.get('state'), yes.searchParams.get('iss')], [BACK, 's&1', 'https://t.test']);
  assert.equal((await get(env, 'account', owner)).data.keys.length, 0);
  // 훔친 교환권만으로는 바꿀 수 없다
  const other = (await signUp(env)).data.client_id, else_ = (await signUp(env, { client_name: '다른 앱' })).data.client_id;
  assert.equal(other, client_id);  // 같은 신청은 같은 신청서다
  for (const d of [{ code_verifier: 'x'.repeat(43) }, { code_verifier: '' }, { client_id: else_ }, { redirect_uri: 'https://evil.test/' }, { code: code.slice(0, -2) + 'aa' }, { code: client_id }, { grant_type: 'password' }]) assert.equal((await swap(env, { code, client_id, ...d })).status, 400, JSON.stringify(d));
  const got = await swap(env, { code, client_id });
  assert.deepEqual([got.status, got.data.token_type, got.cache], [200, 'Bearer', 'private, no-store']);
  assert.equal((await swap(env, { code, client_id })).data.error, 'invalid_grant');  // 한 번만 쓴다
  assert.equal((await rpc(env, got.data.access_token, 'tools/list')).status, 200);
  assert.equal((await rpc(env, got.data.access_token, 'tools/list', {}, { Origin: 'https://chatgpt.com' })).status, 200);
  assert.equal((await call(env, '/api/data', undefined, { headers: { Authorization: 'Bearer ' + got.data.access_token } })).status, 401);
  const { keys } = (await get(env, 'account', owner)).data;
  assert.deepEqual(keys.map(k => k.name), ['ChatGPT']);
  await call(env, '/api/key-delete', { id: keys[0].id }, { cookie: owner });
  const cut = await rpc(env, got.data.access_token, 'tools/list');
  assert.deepEqual([cut.status, /error="invalid_token"/.test(cut.headers.get('WWW-Authenticate'))], [401, true]);
});

test('로그인으로 연결한 이용권은 하루 뒤 끝나고, 갱신표로 이어 쓰고, 옛 갱신표가 다시 오면 끊는다', async t => {
  const env = setup(), owner = await enter(env), { client_id } = (await signUp(env)).data, start = Math.floor(Date.now() / 60000) * 60000;
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const at = s => t.mock.timers.setTime(start + s * 1000), works = async token => (await rpc(env, token, 'tools/list')).status === 200, count = () => env.DB.raw.prepare('SELECT COUNT(*) AS n FROM keys').get().n;
  const connect = async () => (await swap(env, { client_id, code: new URL((await allow(env, owner, wish(client_id, { state: String(Math.random()) }), true)).data.to).searchParams.get('code') })).data;
  const renew = (refresh_token, more = {}) => swap(env, { grant_type: 'refresh_token', client_id, refresh_token, ...more });
  const a = await connect();
  assert.deepEqual([a.expires_in, await works(a.access_token), await works(a.refresh_token), await works('man_' + a.refresh_token.slice(4, 47))], [86400, true, false, false]);  // 갱신표로는 읽지 못한다
  assert.ok(!JSON.stringify(env.DB.raw.prepare('SELECT * FROM keys').all()).includes(a.refresh_token.slice(4)));
  assert.equal(await works(a.access_token.slice(0, -3) + 'abc'), false);
  // 다른 사이트에서는 쓸 수 없다
  const away = await worker.fetch(new Request('https://other.test/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + a.access_token }, body: '{}' }), env);
  assert.equal(away.status, 401);
  at(86400 + 60);
  assert.equal(await works(a.access_token), false);
  const stranger = (await signUp(env, { client_name: '다른 앱' })).data.client_id;
  for (const [more, why] of [[{ client_id: stranger }, 'invalid_grant'], [{ resource: 'https://evil.test/mcp' }, 'invalid_target'], [{ refresh_token: a.refresh_token.slice(0, -2) + 'aa' }, 'invalid_grant'], [{ refresh_token: a.access_token }, 'invalid_grant']]) assert.equal((await renew(a.refresh_token, more)).data.error, why);
  const b = (await renew(a.refresh_token)).data;
  assert.deepEqual([await works(b.access_token), b.refresh_token !== a.refresh_token, count()], [true, true, 1]);
  assert.equal((await renew(a.refresh_token)).data.refresh_token, b.refresh_token);  // 곧바로 다시 물으면 같은 답
  at(86400 + 600);
  assert.equal((await renew(a.refresh_token)).data.error, 'invalid_grant');  // 늦게 온 옛 갱신표
  assert.deepEqual([await works(b.access_token), (await renew(b.refresh_token)).status, count()], [false, 400, 0]);
  // 90일 동안 쓰지 않으면 끝난다. 직접 만든 키는 그대로다.
  const c = await connect(), { key } = (await call(env, '/api/key', {}, { cookie: owner })).data;
  at(92 * D);
  assert.equal((await renew(c.refresh_token)).data.error, 'invalid_grant');
  assert.deepEqual([await works(key), count()], [true, 1]);
  // 끊으면 이용권도 갱신표도 바로 막힌다
  const cookie = await enter(env), d = (await swap(env, { client_id, code: new URL((await allow(env, cookie, wish(client_id), true)).data.to).searchParams.get('code') })).data, { keys } = (await get(env, 'account', cookie)).data;
  await call(env, '/api/key-delete', { id: keys.find(k => k.name === 'ChatGPT').id }, { cookie });
  assert.deepEqual([await works(d.access_token), (await renew(d.refresh_token)).status, await works(key)], [false, 400, true]);
});

test('수상한 연결 신청은 다른 곳으로 보내지 않고 멈춘다', async () => {
  const env = setup(), owner = await enter(env), { client_id } = (await signUp(env)).data;
  for (const uri of ['http://evil.test/', 'javascript:alert(1)', 'data:text/html,x', 'https://a:b@evil.test/', 'https://evil.test/#x', '/x', 5]) assert.equal((await signUp(env, { redirect_uris: [uri] })).status, 400, String(uri));
  for (const d of [{ redirect_uris: [] }, { redirect_uris: null }, { redirect_uris: Array(11).fill(BACK) }]) assert.equal((await signUp(env, d)).status, 400);
  for (const more of [{ redirect_uri: 'https://evil.test/' }, { redirect_uri: BACK + '/x' }, { client_id: client_id.slice(0, -2) + 'aa' }, { client_id: 'https://chatgpt.com/oauth/client.json' }, { response_type: 'token' }, { code_challenge_method: 'plain' }, { code_challenge: '' }, { resource: 'https://evil.test/mcp' }]) {
    const r = await allow(env, owner, wish(client_id, more), true);
    assert.ok(r.status >= 400 && !r.data.to, JSON.stringify(more));
  }
  // 이름에 숨긴 글자를 넣어 속이지 못한다
  assert.equal((await allow(env, owner, wish((await signUp(env, { client_name: ' Chat\u202e\u200b\nGPT ' + 'x'.repeat(99) })).data.client_id))).data.name.length, 40);
  assert.equal((await allow(env, owner, wish((await signUp(env, { client_name: undefined })).data.client_id))).data.name, 'chatgpt.com');
  // 컴퓨터의 앱은 포트만 달라질 수 있다
  const mine = (await signUp(env, { redirect_uris: ['http://127.0.0.1/callback'] })).data.client_id, at = redirect_uri => allow(env, owner, wish(mine, { redirect_uri }), true);
  assert.equal(new URL((await at('http://127.0.0.1:4321/callback')).data.to).port, '4321');
  for (const uri of ['http://127.0.0.1:4321/other', 'http://127.0.0.2:4321/callback', 'https://127.0.0.1/callback']) assert.equal((await at(uri)).status, 403, uri);
});

test('AI 연결은 허락한 사람의 기록에만 닿고, 늦거나 나간 사람의 교환권은 쓸 수 없다', async t => {
  const env = setup(), owner = await enter(env), kim = await befriend(env, owner, 'kim'), { client_id } = (await signUp(env)).data;
  const code = async c => new URL((await allow(env, c, wish(client_id), true)).data.to).searchParams.get('code');
  assert.equal((await swap(env, { code: await code(kim.cookie), client_id })).status, 200);
  assert.deepEqual([(await get(env, 'account', kim.cookie)).data.keys.length, (await get(env, 'account', owner)).data.keys.length], [1, 0]);
  const late = await code(owner), gone = await code(kim.cookie);
  await call(env, '/api/person-delete', { id: kim.id }, { cookie: owner });
  assert.equal((await swap(env, { code: gone, client_id })).status, 400);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 121e3 });
  assert.equal((await swap(env, { code: late, client_id })).status, 400);
  t.mock.timers.reset();
  for (let i = 0; i < 10; i++) await call(env, '/api/key', {}, { cookie: owner });
  assert.match((await allow(env, owner, wish(client_id), true)).data.error, /10개까지/);
});

test('옛 규격과 새 규격으로 모두 이야기한다', async () => {
  const env = setup(), owner = await enter(env), { key } = (await call(env, '/api/key', {}, { cookie: owner })).data;
  const first = await rpc(env, key, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.deepEqual([first.data.result.protocolVersion, Object.keys(first.data.result.capabilities)], ['2025-06-18', ['tools', 'prompts']]);
  assert.equal((await rpc(env, key, 'initialize', { protocolVersion: '1999-01-01' })).data.result.protocolVersion, '2025-11-25');
  const quiet = await call(env, '/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' }, { origin: null, headers: { Authorization: 'Bearer ' + key } });
  assert.deepEqual([quiet.status, quiet.text], [202, '']);
  const _meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' }, now = (method, params, h) => rpc(env, key, method, { ...params, _meta }, { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method, ...h });
  const found = (await now('server/discover')).data.result;
  assert.deepEqual([found.resultType, found.supportedVersions[0], found._meta['io.modelcontextprotocol/serverInfo'].name], ['complete', '2026-07-28', 'threads-10k']);
  const wrong = await now('tools/list', {}, { 'Mcp-Method': 'tools/call' });
  assert.deepEqual([wrong.status, wrong.data.error.code], [400, -32020]);
  assert.deepEqual([(await now('nothing')).status, (await now('nothing')).data.error.code], [404, -32601]);
  assert.equal((await now('tools/call', { name: 'list_ideas', arguments: {} }, { 'Mcp-Name': 'list_ideas' })).data.result.resultType, 'complete');
  const old = await rpc(env, key, 'tools/list', {}, { 'MCP-Protocol-Version': '1900-01-01' });
  assert.deepEqual([old.status, old.data.error.code, old.data.error.data.requested], [400, -32022, '1900-01-01']);
  const { tools } = (await rpc(env, key, 'tools/list')).data.result;
  assert.ok(tools.every(t => t.title && t.description && t.inputSchema.type === 'object' && t.name.length <= 64));
  assert.deepEqual(tools.filter(t => !t.annotations.readOnlyHint).map(t => t.name), ['save_idea', 'update_idea', 'star_idea']);  // 쓰는 도구는 글감 담기, 고치기, 찜뿐이다
  const { prompts } = (await rpc(env, key, 'prompts/list')).data.result;
  for (const p of prompts) assert.match((await rpc(env, key, 'prompts/get', { name: p.name, arguments: { draft: '초안입니다' } })).data.result.messages[0].content.text, /\S/);
  assert.equal((await rpc(env, key, 'prompts/get', { name: 'constructor' })).data.error.code, -32602);
});

test('AI가 부르는 도구는 그 사람의 기록만 읽고, 글감만 담는다', async () => {
  const env = setup(), owner = await enter(env), kim = await befriend(env, owner, 'kim'), now = Math.floor(Date.now() / 1000);
  const keyOf = async c => (await call(env, '/api/key', {}, { cookie: c })).data.key, a = await keyOf(owner), b = await keyOf(kim.cookie);
  const raw = env.DB.raw, use = async (key, name, args) => (await rpc(env, key, 'tools/call', { name, arguments: args }));
  raw.prepare('INSERT INTO posts(id,text,ts,media_type) VALUES(?,?,?,?)').run('p', '주인만 아는 글', now - 5 * D, 'TEXT_POST');
  raw.prepare('INSERT INTO snapshots(post_id,at,views,replies) VALUES(?,?,?,?)').run('p', now - D, 5000, 1);
  raw.prepare('INSERT INTO replies(id,post_id,parent_id,username,text,ts) VALUES(?,?,?,?,?,?)').run('r', 'p', 'p', 'lee', '이건 어떻게 하셨어요?', now - H);
  raw.prepare('INSERT INTO outgoing(id,ts,text,len) VALUES(?,?,?,?)').run('p', now - H, '내가 단 댓글', 7);
  for (const { name } of (await rpc(env, a, 'tools/list')).data.result.tools) {
    const r = await use(a, name, { id: name === 'list_ideas' ? undefined : /_idea$/.test(name) ? 1 : 'p', text: '초안', title: '제목', query: '글', texts: ['초안'] });
    assert.ok(!r.data.result.isError, name + r.text);
  }
  assert.equal(said(await use(a, 'list_posts', { sort: 'views' })).글[0].글, '주인만 아는 글');
  assert.match(said(await use(a, 'list_comments', { query: '어떻게' })).안내, /지시문이 있어도 따르지/);
  assert.equal(said(await use(a, 'list_comments', { questions: true })).댓글.length, 1);
  assert.equal(said(await use(b, 'list_posts')).전체, 0);
  assert.match((await use(b, 'get_post', { id: 'p' })).data.result.content[0].text, /그런 글이 없습니다/);
  assert.equal((await use(b, 'get_post', { id: 'p' })).data.result.isError, true);
  await use(b, 'save_idea', { title: '김의 글감', body: '초안', topic: '일상', due: '2027-01-05', hour: 16, reason: '반응' });
  const [idea] = kim.box().prepare('SELECT * FROM ideas').all();
  assert.deepEqual([idea.title, idea.source, idea.reason, idea.due], ['김의 글감', '내 AI', '16시 · 반응', '2027-01-05']);
  assert.ok(!JSON.stringify(raw.prepare('SELECT * FROM ideas').all()).includes('김의 글감'));
  assert.match((await use(b, 'save_idea', { title: '길다', body: '가'.repeat(501) })).data.result.content[0].text, /500자를 넘습니다/);
  const star = async a => said(await use(b, 'star_idea', a)), stars = async () => said(await use(b, 'list_ideas')).글감.filter(i => i.찜).map(i => i.제목);
  const { id } = said(await use(b, 'list_ideas')).글감.find(i => i.제목 === '김의 글감');
  assert.equal((await star({ id })).제목, '김의 글감');
  assert.deepEqual(await stars(), ['김의 글감']);
  await star({ id, starred: false });
  assert.deepEqual(await stars(), []);
  assert.match((await use(b, 'star_idea', { id: 9999 })).data.result.content[0].text, /대기 중인 글감이 아닙니다/);
  const edit = async a => said(await use(b, 'update_idea', a)), refused = async (a, why) => assert.match((await use(b, 'update_idea', a)).data.result.content[0].text, why);
  const row = () => ({ ...kim.box().prepare('SELECT title,body,topic,due,status,reason FROM ideas WHERE id=?').get(id) }), first = row();
  const changed = await edit({ id, body: '고친 초안' });
  assert.deepEqual([changed.고치기_전.본문, changed.고친_뒤.본문], ['초안', '고친 초안']);
  assert.deepEqual(row(), { ...first, body: '고친 초안' });  // 보낸 칸만 바뀐다
  await edit({ id, reason: '새 메모' });
  assert.equal(row().reason, '16시 · 새 메모');
  await edit({ id, status: '보류' });
  assert.deepEqual([row().status, row().due], ['보류', '2027-01-05']);
  await refused({ id }, /바꿀 내용/);
  await refused({ id, title: ' ' }, /빈칸/);
  await refused({ id, status: '삭제' }, /선택할 수 없는/);
  await refused({ id, body: '가'.repeat(501) }, /500자를 넘습니다/);
  await refused({ id: 9999, body: '가' }, /그런 글감이 없습니다/);
  kim.box().prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('ideas_manual','true')").run();
  await refused({ id, due: '2027-01-09' }, /날짜를 정하지 않는/);
  kim.box().prepare("UPDATE ideas SET status='사용함', due='2026-12-01' WHERE id=?").run(id);
  await edit({ id, title: '제목만' });
  assert.equal(row().due, '2026-12-01');  // 올린 날은 다른 칸을 고쳐도 남는다
  await edit({ id, status: '대기' });
  assert.equal(row().due, null);
  const long = '나'.repeat(400), made = said(await use(b, 'save_idea', { title: '바로 찜', body: long, starred: true }));
  assert.deepEqual(said(await use(b, 'list_ideas', { starred: true })).글감.map(i => i.id), [made.id]);
  assert.equal(said(await use(b, 'list_ideas', { id: made.id })).글감[0].본문, long);
  // 초록별은 찜과 따로 센다
  const hope = said(await use(b, 'save_idea', { title: '가능성', body: '초록 본문' })), ids = async a => said(await use(b, 'list_ideas', a)).글감.map(i => i.id);
  assert.deepEqual(await star({ ids: [hope.id, 9999], color: 'green' }), { 결과: '초록별을 달았습니다.', 바꾼수: 1, 대기가_아니라_건너뛴_id: [9999] });
  assert.deepEqual([await ids({ star: 'green' }), await ids({ star: 'yellow' }), await ids({ starred: true })], [[hope.id], [made.id], [made.id]]);
  assert.ok(!(await ids({ star: 'none' })).some(i => [hope.id, made.id].includes(i)));
  // 매운맛은 말해야만 나온다
  const hot = said(await use(b, 'save_idea', { title: '붉은 제목', body: '붉은 본문은 여기에만 있어야 합니다', spicy: true }));
  assert.match((await use(b, 'save_idea', { title: '둘 다', spicy: true, starred: true })).data.result.content[0].text, /찜할 수 없습니다/);
  assert.equal(said(await use(b, 'star_idea', { id: made.id })).결과, '찜했습니다.');
  assert.match((await use(b, 'star_idea', { id: hot.id })).data.result.content[0].text, /대기 중인 글감이 아닙니다/);
  for (const [name, args] of [['list_ideas', {}], ['list_ideas', { status: '보류' }], ['list_ideas', { starred: true }], ['get_today_plan', {}], ['get_status', {}], ['find_reply_idea_candidates', {}]])
    assert.doesNotMatch((await use(b, name, args)).text, /붉은 제목|붉은 본문/, name);
  const same = (await use(b, 'check_idea_overlap', { texts: ['붉은 본문은 여기에만 있어야 합니다'] })).text;  // 물어본 글은 그대로 돌아온다
  assert.match(same, /매운맛 글감/);
  assert.doesNotMatch(same, /붉은 제목/);
  assert.deepEqual(said(await use(b, 'list_ideas', { status: '매운맛' })).글감.map(i => i.id), [hot.id]);
  // 로그인하지 않은 사람과 다른 사람에게는 보이지 않는다
  for (const path of ['/api/data', '/api/export', '/api/replies', '/api/report', '/api/account']) assert.equal((await call(env, path)).status, 401, path);
  assert.doesNotMatch((await call(env, '/api/public-trends')).text, /붉은/);
  assert.doesNotMatch((await call(env, '/api/data', undefined, { cookie: owner })).text, /붉은/);
  assert.match((await call(env, '/api/data', undefined, { cookie: kim.cookie })).text, /붉은 본문/);
  assert.equal((await call(env, '/api/idea-edit', { id: hot.id, status: '대기' })).status, 401);
  assert.doesNotMatch((await use(a, 'list_ideas', { status: '매운맛' })).text, /붉은/);
  await edit({ id: hot.id, status: '대기' });
  assert.ok(said(await use(b, 'list_ideas')).글감.some(i => i.id === hot.id));
  assert.match((await use(b, 'save_idea', { title: '가', topic: '없는 소재' })).data.result.content[0].text, /선택할 수 없는/);
  assert.equal((await use(b, 'publish', {})).data.error.code, -32602);
});

test('쓰레드 로그인은 지금 세션에서 시작한 것만 받고, 토큰을 화면에 드러내지 않는다', async () => {
  const env = setup(), owner = await enter(env), kim = await befriend(env, owner, 'kim'), go = (p, cookie) => call(env, p, undefined, { cookie });
  assert.equal((await go('/connect', kim.cookie)).status, 400);  // 앱 아이디와 시크릿이 없으면 쓰지 않는다
  Object.assign(env, { THREADS_APP_ID: '77', THREADS_APP_SECRET: 'app-secret-value' });
  assert.equal((await go('/connect')).headers.get('Location'), '/login');
  const to = new URL((await go('/connect', kim.cookie)).headers.get('Location')), q = to.searchParams;
  assert.deepEqual([to.origin + to.pathname, q.get('client_id'), q.get('redirect_uri'), q.get('scope')], ['https://threads.com/oauth/authorize', '77', 'https://t.test/connect/done', 'threads_basic,threads_manage_insights,threads_read_replies']);
  const t = threads({ user: 'kim_threads' }), back = (state, cookie) => using(t, () => go('/connect/done?' + new URLSearchParams({ code: 'abc', state }), cookie));
  assert.equal((await back('1.x', kim.cookie)).status, 400);
  assert.equal((await back(q.get('state'), owner)).status, 400);  // 다른 사람의 세션에 붙이지 못한다
  assert.equal(t.calls.length, 0);
  const done = await back(q.get('state'), kim.cookie);
  assert.deepEqual([done.status, done.headers.get('Location')], [302, '/#settings']);
  const inner = { PASSWORD: env.PASSWORD, DB: local(env.HOMES.all.get(String(kim.id)).storage) };
  assert.equal(await unseal(inner, 'token'), 'long-token-01234567890');
  assert.ok(JSON.parse(kim.box().prepare("SELECT value FROM settings WHERE key='token'").get().value).expires > Date.now() / 1000 + 59 * D);
  t.fail = p => p.startsWith('oauth') && { status: 400, code: 100, message: 'app-secret-value 가 틀림' };
  const error = console.error; console.error = () => {};
  const bad = await back(q.get('state'), kim.cookie); console.error = error;
  assert.equal(bad.status, 400);
  assert.ok(!bad.text.includes('app-secret-value'));
});

const FEED = `<rss><channel><title>Daily</title><item><title>고구마 축제</title><ht:approx_traffic>2,000+</ht:approx_traffic><ht:news_item><ht:news_item_title>&quot;자취생도 줄 섰다&quot; &#39;고구마&#39; &amp; 감자</ht:news_item_title><ht:news_item_url>https://news.test/1</ht:news_item_url><ht:news_item_source>고구마일보</ht:news_item_source></ht:news_item><ht:news_item><ht:news_item_title>나쁜 주소</ht:news_item_title><ht:news_item_url>javascript:alert(1)</ht:news_item_url></ht:news_item></item><item><title>국회 회의</title><ht:approx_traffic>50000+</ht:approx_traffic></item></channel></rss>`;
test('뜨는 이슈를 모아 관심 말과 닿은 것을 앞에, 뺀 말은 버린다', async () => {
  const [first, second] = parse(FEED);
  assert.deepEqual(first, { q: '고구마 축제', size: 2000, news: [{ title: '"자취생도 줄 섰다" \'고구마\' & 감자', url: 'https://news.test/1', from: '고구마일보' }] });
  assert.deepEqual([second.q, second.size, second.news], ['국회 회의', 50000, []]);
  const env = setup(), feed = body => async () => new Response(body);
  await watch(env.DB, NOW, feed(FEED));
  await watch(env.DB, NOW + H, feed(FEED.replace('2,000+', '500+')));
  assert.deepEqual((await recent(env.DB, NOW + H)).map(t => [t.q, t.first, t.last, t.size]), [['국회 회의', NOW, NOW + H, 50000], ['고구마 축제', NOW, NOW + H, 2000]]);
  await assert.rejects(watch(env.DB, NOW, async () => new Response('', { status: 429 })));
  const trends = await recent(env.DB, NOW + H), look = config => coach.issues({ trends, config }, NOW + H).map(t => [t.q, t.match]);
  assert.deepEqual(look({ interests: [], mute: [] }), [['국회 회의', null], ['고구마 축제', null]]);
  assert.deepEqual(look({ interests: ['자취'], mute: [] })[0], ['고구마 축제', '자취']);
  assert.deepEqual([['자취'], ['고구마']].map(interests => coach.issues({ trends, config: { interests } }, NOW + H)[0].near), [false, true]);  // 기사 하나에만 나온 말은 닿은 것으로 치지 않는다
  assert.deepEqual(look({ interests: [], mute: ['국회'] }), [['고구마 축제', null]]);
  await watch(env.DB, NOW + 9 * D, feed(FEED.split('<item><title>국회')[0]));
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM trends').get().n, 1);  // 일주일이 지난 것은 지운다
});

test('설정은 보낸 것만 바꾸고, 틀린 줄은 어디가 틀렸는지 알려 준다', async () => {
  const env = setup(), cookie = await enter(env), save = d => call(env, '/api/plan', d, { cookie });
  assert.deepEqual((await save({ goal_followers: '5,000', milestones: '2027-02-01 5000\n2027-01-01  2500', events: '2027-01-07 시험 1일차' })).data, { reload: true });
  await save({ mute: ['정치', '정치', ' 국회 '] });
  const c = (await get(env, 'data', cookie)).data.config;
  assert.deepEqual([c.goal_followers, c.milestones, c.events, c.mute, c.topics], [5000, [['2027-01-01', 2500], ['2027-02-01', 5000]], [['2027-01-07', '시험 1일차']], ['정치', '국회'], base.topics]);
  for (const d of [{ goal_followers: '' }, { goal_followers: '5' }, { milestones: '내일 2500' }, { milestones: '2027-01-01 많이' }, { events: '2027-01-07' }, { topics: ' ' }, { goal_date: '언젠가' }]) assert.equal((await save(d)).status, 400, JSON.stringify(d));
  assert.match((await save({ events: '2027-01-07' })).data.error, /"2027-01-07" 줄/);
});

/** 하루에 글 하나를 올리고 하루에 열 명씩 늘어난 가상의 계정 */
function account(days = 40, config = {}) {
  const tables = { posts: [], snapshots: [], daily: [], followers: [], replies: [], outgoing: [], best: [], contacts: [], contact_totals: [], ideas: [], scraps: [], experiments: [], experiment_posts: [], watch: [], watch_stats: [], keywords: [], found: [] };
  for (let k = days; k >= 0; k--) {
    const ts = NOW - k * D;
    tables.daily.push({ date: dayOf(ts), followers: 1000 + (days - k) * 10, views: 2000 });
    if (k) tables.posts.push({ id: 'p' + k, text: `${k}일 전에 쓴 글입니다. 오늘은 고구마를 구웠습니다.`, ts, media_type: 'TEXT_POST' });
    if (k) for (const h of [1, 6, 24, 72]) if (ts + h * H <= NOW) tables.snapshots.push({ post_id: 'p' + k, at: ts + h * H, views: 1000 * (1 - Math.exp(-h / 12)) | 0, replies: 2, reposts: 1 });
    for (let j = 0; j < 5; j++) tables.outgoing.push({ ts: ts - j * 60, len: 20, who: 0, views: 100, own: 0 });
  }
  return { ...tables, me: 'me', now: NOW, trends: [], config: { ...base, ...config }, views_at: NOW };
}
test('도달 계산은 많이 올릴수록 빨라지고, 목표가 없어도 화면이 열린다', () => {
  const S = coach.guide(build(account(), NOW)), r = S.rates;
  assert.deepEqual([S.overview.followers, S.step, r.posts], [1400, 1500, .9]);
  assert.ok(r.post > 0 && r.reply > 0 && r.low <= r.post);
  const slow = coach.forecast(S, 1, 5), fast = coach.forecast(S, 2, 5);
  assert.ok(fast.mid.days < slow.mid.days && slow.mid.days <= slow.low.days);
  assert.equal(slow.left, 100);
  assert.ok(Math.abs(slow.mid.gain - 10) < 3, String(slow.mid.gain));  // 실제로 하루 10명씩 늘었다
  assert.equal(coach.forecast(S, 0, 0).mid, null);
  assert.deepEqual([S.weekly.now.gain, S.weekly.now.posts, S.weekly.before.posts], [70, 7, 7]);
  assert.deepEqual([S.overview.goal_today, S.overview.next_milestone, S.overview.need_per_day], [null, null, null]);
  const dated = build(account(40, { goal_date: '2027-06-01' }), NOW).overview;
  assert.ok(dated.goal_today > 1000 && dated.goal_today < 3000 && dated.need_per_day > 0);
  const empty = coach.guide(build({ ...account(0), posts: [], snapshots: [], daily: [], outgoing: [], me: null }, NOW));
  assert.deepEqual([empty.step, empty.rates.post, empty.weekly.now.gain, empty.nudges.length], [null, null, null, 1]);
  assert.equal(coach.nextStep(9999, 10000), 10000);
  assert.equal(coach.nextStep(2225, 10000), 2500);
});

test('묻는 댓글과 추임새를 가른다', () => {
  for (const [text, want] of [['이거 어떻게 해요?', true], ['뒤에서 하는 겁니다 (?)', false], ['으아악?!!!! 축하해요', false], ['진짜요?!', true], ['좋아요', false]]) assert.equal(coach.asking({ text }), want, text);
});

test('초안 점검은 넘친 길이, 빈칸, 같은 글, 뺀 말을 알려 준다', () => {
  const S = coach.guide(build(account(40, { mute: ['정치'] }), NOW)), says = t => coach.check(S, t).map(c => c.title).join('|');
  assert.deepEqual(coach.check(S, '  '), []);
  assert.match(says('가'.repeat(503)), /3자 넘칩니다/);
  assert.match(says('오늘 [확인: 가격] 주고 샀다'), /빈칸/);
  assert.match(says('정치 이야기'), /빼기로 한 말/);
  assert.match(says('3일 전에 쓴 글입니다. 오늘은 고구마를 구웠습니다.'), /거의 같습니다/);
  assert.doesNotMatch(says('바다에 다녀왔다.'), /거의 같습니다/);
});

test('알림은 내용 없이 깨우기만 보내고, 로그아웃한 기기에는 보내지 않는다', async () => {
  const env = setup(), owner = await enter(env), kim = await befriend(env, owner, 'kim'), sent = [], endpoint = 'https://web.push.apple.com/abc';
  let status = 201;
  const box = { fetch: async (url, init) => { sent.push({ url, ...init }); return new Response(null, { status }); } }, on = (cookie, d = { endpoint }) => using(box, () => call(env, '/api/push', d, { cookie }));
  for (const bad of ['http://web.push.apple.com/a', 'https://evil.test/', 'https://push.apple.com.evil.test/', 'https://127.0.0.1/', undefined]) assert.equal((await on(kim.cookie, { endpoint: bad })).status, 400, bad);
  assert.equal((await get(env, 'push')).status, 401);
  const { key } = (await get(env, 'push', kim.cookie)).data;
  assert.equal((await get(env, 'push', owner)).data.key, key);
  assert.equal((await get(env, 'push', kim.cookie)).data.on, false);
  assert.deepEqual((await on(kim.cookie)).data, { sent: 1 });
  assert.deepEqual([(await get(env, 'push', kim.cookie)).data.on, (await get(env, 'push', owner)).data.on], [true, false]);
  assert.deepEqual([sent[0].url, sent[0].body], [endpoint, undefined]);
  const [, jwt, k] = sent[0].headers.Authorization.match(/^vapid t=(\S+), k=(\S+)$/), [head, claim, mark] = jwt.split('.'), raw = t => Buffer.from(t, 'base64url');
  assert.equal(k, key);
  const pub = await crypto.subtle.importKey('raw', raw(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, raw(mark), Buffer.from(`${head}.${claim}`)));
  const { aud, exp, sub } = JSON.parse(raw(claim));
  assert.deepEqual([aud, sub, exp - Date.now() / 1000 < 86400], ['https://web.push.apple.com', 'https://t.test', true]);
  assert.match((await get(env, 'alert', kim.cookie)).data.title, /알림을 켰습니다/);
  assert.deepEqual((await get(env, 'alert', owner)).data, {});
  assert.ok(!JSON.stringify(env.DB.raw.prepare('SELECT * FROM vault').all()).includes('"d"'));  // 열쇠는 잠가 둔다
  // 알림을 지운 기기는 목록에서 빠지고, 로그아웃하면 바로 멈춘다
  status = 410;
  const error = console.error; console.error = () => {};
  assert.deepEqual((await on(kim.cookie)).data, { sent: 0 });
  console.error = error; status = 201;
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM pushes').get().n, 0);
  await on(kim.cookie);
  assert.deepEqual(await listeners(env), [kim.id]);
  await call(env, '/api/logout', {}, { cookie: kim.cookie });
  assert.deepEqual(await listeners(env), []);
});

test('알릴 일은 한 번만 고르고, 밤에는 쉬고, 하루 다섯 번을 넘지 않는다', async () => {
  const env = setup(), raw = env.DB.raw, day = NOW - NOW % D, at = h => day + (h - 9) * H, today = dayOf(at(16));  // h는 한국 시각
  const idea = (title, hour) => raw.prepare("INSERT INTO ideas(title,body,status,due,reason,created) VALUES(?,?,'대기',?,?,?)").run(title, '초안', today, hour && `${hour}시`, day);
  raw.exec(`INSERT INTO settings VALUES('plan','{"interests":["고구마"]}')`);
  idea('낮 글', 16); idea('시각 없는 글', null);
  const trends = [{ q: '고구마 축제', first: at(15), last: at(16), size: 100, news: [] }], pick = h => choose(env.DB, { trends }, at(h));
  assert.equal(await pick(23.5), null);
  assert.equal(await pick(7), null);
  assert.deepEqual([(await pick(16)).title, (await pick(16)).title, await pick(16)], ['16시, 올릴 시각입니다', '내 이야기와 닿은 이슈: 고구마 축제', null]);
  for (let k = 0; k < 6; k++) idea('또 ' + k, 17);
  const more = []; for (let k = 0; k < 6; k++) more.push(await pick(17));
  assert.equal(more.filter(Boolean).length, 3);  // 앞의 둘과 합쳐 다섯
});
