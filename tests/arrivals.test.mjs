import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, D, H, call, enter, setup } from './kit.mjs';
import { credit, gains } from '../web/credit.mjs';
import { hourly, people, readArrivals } from '../web/arrivals.mjs';
import { build } from '../web/analytics.mjs';
import { account } from '../web/demo.mjs';

const T = Math.floor((NOW - 10 * D) / H) * H, none = () => 0;
const post = (id, ts, views, follows = null) => ({ id, ts, follows, curve: [[ts, 0], [NOW, views]] });
/** ts부터 몇 시간 동안 시간마다 n명 */
const come = (ts, hours, n) => Array.from({ length: hours }, (_, i) => [ts / H + i, n, 0]);

test('조회수가 같아도 팔로워가 몰린 때에 맞는 글에 더 준다', () => {
  const posts = [post('car', T, 50000), post('me', T + 2 * D, 5000)], points = [[T, 0], [T + 5 * D, 66]];
  const arrivals = { hours: [...come(T, 6, 1), ...come(T + 2 * D, 6, 10)] };
  const exact = credit(posts, points, none, { arrivals, replies: [{ ts: T + 4 * D, views: 10 }] });
  assert.ok(exact.byPost.get('me') > 45 && exact.byPost.get('car') < 10, JSON.stringify([...exact.byPost]));
  // 모두 더하면 온 사람 수와 같다
  assert.ok(Math.abs(exact.steps.reduce((s, x) => s + x[2] + x[3] + x[4], 0) - 66) < 1e-6);
});
test('답글이 데려온 사람은 글에 붙이지 않고, 내가 먼저 팔로우한 사람은 따로 센다', () => {
  const posts = [post('a', T, 3000)], hours = [...come(T, 3, 1), ...come(T + 3 * D, 5, 12)];
  hours[4][2] = 6;
  const r = credit(posts, [], none, { arrivals: { hours }, replies: [{ ts: T + 3 * D, views: 9000 }] });
  assert.ok(r.byPost.get('a') < 6);
  assert.ok(r.steps.reduce((s, x) => s + x[3], 0) > 40);
  assert.ok(r.steps[4][4] >= 6);
});
test('앱에서 본 값은 그대로 쓰되, 적은 뒤에 훨씬 늘었으면 추정으로 바꾼다', () => {
  const arrivals = { hours: come(T, 10, 8) }, run = follows => credit([post('a', T, 5000, follows)], [], none, { arrivals, replies: [] });
  assert.deepEqual([...run(70).stale], []);
  assert.deepEqual([...run(5).stale], ['a']);
  const d = account(false, NOW), p = d.posts.find(p => p.id === 'hot'), h = Math.floor(p.ts / H);
  p.follows = 3; d.arrivals = { hours: Array.from({ length: 12 }, (_, i) => [h + i, 20, 0]) };
  const hot = build(d, NOW).posts.find(p => p.id === 'hot');
  assert.ok(hot.follows_old && hot.fans > 100);
});
test('파일이 끝난 뒤는 팔로워 수로 이어 세고, 겹친 때는 두 번 세지 않는다', () => {
  const g = gains([[T - 2 * H, 100], [T + 2 * H, 110], [T + 4 * H, 117]], { hours: come(T, 3, 3) });
  assert.deepEqual(g.slice(0, 1).concat(g.slice(-1)), [[T, T + H, 3, 0], [T + 3 * H, T + 4 * H, 4]]);
  assert.equal(g.reduce((s, x) => s + x[2], 0), 13);
  assert.deepEqual(gains([[T, 5], [T + D, 3]], null), []);
  assert.deepEqual(credit([post('a', T, 10)], [], none).steps, []);
});
test('파일이 끝난 뒤의 맞팔은 마지막 두 주의 속도만큼 글 몫에서 뺀다', () => {
  // 두 주 동안 한 시간에 한 명씩 맞팔만 왔고, 파일이 끝난 뒤에도 같은 속도로 늘었다. 그동안 글도 하나 올렸다.
  const from = T - 14 * D, end = T, run = back => {
    const hours = Array.from({ length: 14 * 24 }, (_, i) => [from / H + i, 1, back]);
    return credit([post('a', end + H, 3000)], [[end, 1000], ...Array.from({ length: 48 }, (_, i) => [end + (i + 1) * H, 1001 + i])], none, { arrivals: { hours }, replies: [] });
  };
  const known = run(1), blind = run(0), all = r => r.steps.reduce((s, x) => s + x[2] + x[3] + x[4], 0);
  assert.ok(known.byPost.get('a') < 5, String(known.byPost.get('a')));
  // 빼는 몫은 그 밖으로 가고 사람 수는 그대로다
  assert.ok(Math.abs(all(known) - all(blind)) < 1e-6);
  const flood = credit([post('a', end + H, 3000)], [[end, 1000], [end + 6 * H, 1200]], none, { arrivals: { hours: Array.from({ length: 14 * 24 }, (_, i) => [from / H + i, 1, 1]) }, replies: [] });
  assert.ok(flood.byPost.get('a') > 150, '글이 데려온 사람까지 빼지는 않는다');
});

/** 압축하지 않은 zip. 이름과 내용만 맞으면 된다. */
function zip(files) {
  const enc = new TextEncoder(), local = [], dir = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name), b = enc.encode(text), a = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    a.setUint32(0, 0x04034b50, true); a.setUint32(18, b.length, true); a.setUint32(22, b.length, true); a.setUint16(26, n.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint32(20, b.length, true); c.setUint32(24, b.length, true); c.setUint16(28, n.length, true); c.setUint32(42, at, true);
    local.push(new Uint8Array(a.buffer), n, b); dir.push(new Uint8Array(c.buffer), n); at += 30 + n.length + b.length;
  }
  const e = new DataView(new ArrayBuffer(22)), size = dir.reduce((s, x) => s + x.length, 0);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, dir.length / 2, true); e.setUint16(10, dir.length / 2, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return Buffer.concat([...local, ...dir, new Uint8Array(e.buffer)]);
}
const row = (name, when) => `<h2>이름</h2><div><div><a target="_blank" href="https://www.threads.com/${name}">${name}</a></div><div>${when}</div></div>`;

test('zip에서 쓰레드 팔로우 시각만 세고 계정 이름은 남기지 않는다', async () => {
  const hours = await readArrivals(zip({
    'me/threads/followers.html': row('Mina_1', 'Dec 01, 2026 2:10 am') + row('joon.2', 'Dec 01, 2026 2:50 am') + row('sol', 'Dec 01, 2026 4:00 am'),
    'me/threads/following.html': row('mina_1', 'Dec 01, 2026 1:00 am') + row('sol', 'Dec 02, 2026 1:00 am'),
    'me/instagram/followers.html': row('other', 'Dec 01, 2026 2:10 am'),
    '__MACOSX/me/threads/._followers.html': '깨진 것', 'me/messages/inbox/a.html': '비밀',
  }));
  const h = Date.parse('2026-12-01T10:00:00Z') / 36e5;  // 파일의 시각은 UTC-8이다
  assert.deepEqual(hours, [[h, 2, 1], [h + 2, 1, 0]]);
  await assert.rejects(readArrivals(zip({ 'me/threads/profile.html': 'x' })), /팔로워 기록이 없습니다/);
  assert.deepEqual(hourly(people({ kind: 'json', data: { x: [{ string_list_data: [{ value: 'a', timestamp: 7200 }] }] } }), []), [[2, 1, 0]]);
});
test('팔로우 시각은 로그인해야 넣고, 모양이 틀리면 거절하고, 지울 수 있다', async () => {
  const env = setup(), cookie = await enter(env), h = Math.floor(Date.now() / 36e5) - 50, hours = [[h, 3, 1], [h + 2, 1, 0]];
  assert.equal((await call(env, '/api/arrivals', { hours })).status, 401);
  for (const bad of [[], 'x', [[h, 0, 0]], [[h, 1, 2]], [[h + 2, 1, 0], [h, 1, 0]], [[h, 1, 0, 'name']], [['name', 1, 0]], [[h + 1000, 1, 0]]]) assert.equal((await call(env, '/api/arrivals', { hours: bad }, { cookie })).status, 400, JSON.stringify(bad));
  assert.deepEqual((await call(env, '/api/arrivals', { hours }, { cookie })).data, { reload: true });
  assert.deepEqual((await call(env, '/api/data', undefined, { cookie })).data.arrivals.hours, hours);
  // 두 해 치도 한 번에 넣는다
  assert.equal((await call(env, '/api/arrivals', { hours: Array.from({ length: 17000 }, (_, i) => [h - 17000 + i, 12, 1]) }, { cookie })).status, 200);
  await call(env, '/api/arrivals', { remove: true }, { cookie });
  assert.equal((await call(env, '/api/data', undefined, { cookie })).data.arrivals, null);
});
