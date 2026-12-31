// 쓰레드 결산: 서버가 세는 값, 기간 고르기, 원 모으기
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, enter, setup } from './kit.mjs';
import { recap } from '../hosted/recap.mjs';
import { count, pack, periods, usual } from '../web/recap.mjs';

const at = s => Date.parse(s + '+09:00') / 1000;
function filled() {
  const env = setup(), db = env.DB.raw;
  db.prepare("INSERT INTO posts(id,ts,text) VALUES('p',?,'글')").run(at('2026-11-01T10:00'));
  const out = db.prepare('INSERT INTO outgoing(id,ts,text,post_id,views) VALUES(?,?,?,?,?)'), rep = db.prepare('INSERT INTO replies(id,post_id,parent_id,username,text,ts,mine,hidden) VALUES(?,?,?,?,?,?,?,?)');
  out.run('a', at('2026-11-30T23:59'), 'ㅋㅋㅋ 김밥 김밥 비밀문장', 'p', 10);
  out.run('b', at('2026-12-01T00:00'), 'ㅋ', null, null);
  out.run('c', at('2026-11-01T00:00'), 'ㅠㅠ', null, 5);
  out.run('d', at('2026-11-02T00:00'), 'ㅋㅋㅋㅋ', null, 900);
  db.exec("INSERT INTO lost VALUES('d',1)");
  rep.run('1', 'p', 'p', 'Friend', '안녕', at('2026-11-03T10:00'), 0, 0);
  rep.run('2', 'p', '1', 'me', '네', at('2026-11-03T11:00'), 1, 0);
  rep.run('3', 'p', 'p', 'silent', '안녕', at('2026-11-03T12:00'), 0, 0);  // 내가 답하지 않았다
  rep.run('4', 'p', 'p', 'hidden', '안녕', at('2026-11-03T12:00'), 0, 1);
  rep.run('5', 'p', 'p', 'Me', '내 말', at('2026-11-03T12:00'), 0, 0);
  rep.run('6', 'p', 'p', 'friend', '또 왔어요', at('2026-12-03T12:00'), 0, 0);
  return env;
}
test('한국 날짜로 끊어 세고, 사라진 댓글과 숨긴 댓글은 빼고, 원문은 보내지 않는다', async () => {
  const { DB } = filled(), r = await recap(DB, { from: '2026-11-01', to: '2026-11-30', words: ['김밥', '없는말', ' '] });
  assert.deepEqual([r.replies.total, r.replies.own, r.replies.views, r.replies.days], [2, 1, 15, { '2026-11-01': 1, '2026-11-30': 1 }]);
  assert.deepEqual([r.replies.hours[0], r.replies.hours[23]], [1, 1]);
  assert.deepEqual(r.words, [['ㅋ', 3], ['ㅠ', 2], ['김밥', 2]]);
  assert.deepEqual({ ...r.received }, { n: 2, people: 2 });
  assert.deepEqual(r.pals, ['Friend']);
  assert.doesNotMatch(JSON.stringify(r), /비밀문장|안녕/);
  const none = await recap(DB, { from: '2025-01-01', to: '2025-01-31' });
  assert.deepEqual([none.replies.total, none.words, none.pals], [0, [], []]);
});
test('기간이 잘못되면 받지 않고, 로그인한 사람에게만 준다', async () => {
  const env = filled(), cookie = await enter(env), get = q => call(env, '/api/recap?' + q, undefined, { cookie });
  assert.equal((await call(env, '/api/recap?from=2026-11-01&to=2026-11-30')).status, 401);
  assert.equal((await call(env, '/recap.mjs')).status, 401);
  for (const q of ['', 'from=2026-11-31&to=2026-12-01', 'from=2026-12-01&to=2026-11-01', 'from=2020-01-01&to=2026-01-01', 'from=2026-11-01&to=2026-11-30&' + 'word=a&'.repeat(6)]) assert.equal((await get(q)).status, 400, q);
  assert.deepEqual((await get('from=2026-11-01&to=2026-11-30&word=' + encodeURIComponent('김밥'))).data.words.at(-1), ['김밥', 2]);
});
test('해와 달을 고르고, 새해 첫 두 주에는 지난해를 먼저 보여 준다', () => {
  const S = { now: at('2027-01-03T09:00'), posts: [{ ts: at('2026-11-20T09:00'), text: '첫 줄\n둘째', id: 'p', now: { views: 7 } }], overview: { followers: 12 }, arrivals: null };
  const list = periods(S);
  assert.deepEqual(list.map(p => p.key), ['2027', '2026', '2027-01', '2026-12', '2026-11']);
  assert.deepEqual([list[2].end, list[3].to, list[4].to], ['2027-01-03', '2026-12-31', '2026-11-30']);
  assert.deepEqual(['2027-01-03', '2026-12-20', '2026-11-20'].map(d => usual(list, d)), ['2026', '2026', '2026-11']);
  const D = { daily: [], followers: [{ at: at('2026-12-01T00:00'), n: 2 }, { at: at('2026-12-02T00:00'), n: 10 }] };
  const R = { replies: { days: { '2026-12-01': 3 }, views: 5 } }, got = count(S, D, R, list[1]);
  assert.deepEqual([got.days[0].d, got.days.length, got.views, got.posts[0].title, got.followers], ['2026-11-20', 42, 12, '첫 줄', 10]);
  assert.deepEqual(got.days.filter(d => d.came).map(d => [d.d, d.came]), [['2026-12-01', 8]]);
});
test('원은 서로 겹치지 않는다', () => {
  const list = pack([90, 60, 60, 31, 30, 12, 12, 12, 5, 4, 4, 4, 4]);
  for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r - 1e-3);
});
