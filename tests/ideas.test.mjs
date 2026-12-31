import test from 'node:test';
import assert from 'node:assert/strict';
import { filterIdeas } from '../web/analytics.mjs';

import { setup, enter, call } from './kit.mjs';

const ideas = [
  { title: '빛', topic: '사진', status: '대기', source: '노트' },
  { title: '밤', topic: '사진', status: '사용함' },
  { title: '말', topic: '옛 주제', status: '보류' },
  { title: '공부', topic: null, body: '문제 AI', status: '대기' }
];
const pick = (topic = '', query = '') => filterIdeas(ideas, ['사진', '교육'], topic, query);

test('대기 수를 표시하며 보류, 사용함, 미분류도 고를 수 있다', () => {
  assert.deepEqual(pick().options, [['', '전체 · 2'], ['사진', '사진 · 1'], ['옛 주제', '옛 주제 · 0'], ['미분류', '미분류 · 1']]);
  assert.deepEqual(pick('사진').list, ideas.slice(0, 2));
  assert.deepEqual(pick('옛 주제').list, [ideas[2]]);
  assert.deepEqual(pick('미분류').list, [ideas[3]]);
  assert.deepEqual(pick('삭제됨'), pick());
});
test('주제 안에서 제목과 본문, 출처로 찾는다', () => {
  assert.deepEqual(pick('사진', '밤').list, [ideas[1]]);
  assert.deepEqual(pick('사진', 'ai').list, []);
  assert.deepEqual(pick('', ' ai ').list, [ideas[3]]);
  assert.deepEqual(pick('', '노트'.normalize('NFD')).list, [ideas[0]]);
});

test('찜은 대기 글감에만 저장되고 다른 별과 원고를 보존한다', async () => {
  const env = setup(), cookie = await enter(env), db = env.DB.raw;
  db.exec("INSERT INTO ideas(title,body,status,created) VALUES('첫','원고','대기',1),('둘','','대기',2),('셋','','사용함',3)");
  const all = () => db.prepare('SELECT * FROM ideas ORDER BY id').all();
  const before = all(), star = (id, starred) => call(env, '/api/idea-star', { id, starred }, { cookie });
  assert.equal((await call(env, '/api/idea-star', { id: 1, starred: true })).status, 401);
  assert.equal((await star(1, 'false')).status, 400);
  assert.equal((await star(3, true)).status, 404);
  assert.equal((await star(4, true)).status, 404);
  assert.ok((await star(1, true)).data.ideaStars[1]);
  assert.deepEqual(Object.keys((await star(2, true)).data.ideaStars), ['1', '2']);
  await star(1, false);
  const read = await call(env, '/api/data', undefined, { cookie });
  assert.deepEqual(Object.keys(read.data.ideaStars), ['2']);
  const paint = d => call(env, '/api/idea-star', { starred: true, ...d }, { cookie });
  assert.ok((await paint({ id: 2, color: 'green' })).data.ideaStars[2] < 0);  // 초록별이 노란별을 바꾼다
  const both = (await paint({ ids: [1, 2, 3, 99], color: 'green' })).data.ideaStars;
  assert.deepEqual(Object.keys(both), ['1', '2']);  // 대기가 아닌 글감은 건너뛴다
  assert.ok((await paint({ id: 1, color: 'yellow' })).data.ideaStars[1] > 0);
  assert.equal((await paint({ id: 1, color: 'blue' })).status, 400);
  assert.equal((await paint({ ids: [] })).status, 400);
  assert.equal((await paint({ ids: [1, 'x'] })).status, 400);
  assert.deepEqual(all(), before);
});

test('수동 선택 계정은 글감을 쓰거나 고쳐도 날짜와 시각을 배정하지 않는다', async () => {
  const env = setup(), cookie = await enter(env), db = env.DB.raw;
  db.exec("INSERT INTO settings VALUES('ideas_manual','true')");
  const write = x => call(env, '/api/idea', { title: '메모', reason: '근거', due: '2030-05-05', hour: 16, ...x }, { cookie });
  assert.equal((await write({})).status, 200);
  assert.equal((await write({ id: 1, body: '한 줄' })).status, 200);
  assert.deepEqual({ ...db.prepare('SELECT body,reason,due FROM ideas').get() }, { body: '한 줄', reason: '근거', due: null });
  assert.equal((await call(env, '/api/data', undefined, { cookie })).data.ideasManual, true);
});

test('글감 개별·일괄 삭제는 mined 근거와 찜을 함께 정리하고 올린 글과 다른 계정은 보존한다', async () => {
  const env = setup(), owner = await enter(env), db = env.DB.raw;
  const now = Math.floor(Date.now() / 1000);
  db.prepare("INSERT INTO posts(id,text,ts) VALUES('p1','이미 올린 원글',?)").run(now - 3600);
  db.prepare("INSERT INTO outgoing(id,ts,text,len,views) VALUES('r1',?,'이 댓글은 나중에 꼭 한 편으로 써 보고 싶은 긴 이야기입니다 ㅋㅋ',34,500)").run(now - 1800);
  db.prepare("INSERT INTO ideas(title,body,status,created,post_id) VALUES('첫','본문1','대기',1,'p1'),('둘','본문2','대기',2,NULL),('셋','본문3','보류',3,NULL),('넷','본문4','대기',4,NULL)").run();
  db.exec(`INSERT INTO mined(idea_id,reply_ids,format) VALUES(1,'["r1"]','썰'),(2,'[]','드립'),(4,'[]','정보')`);
  await call(env, '/api/idea-star', { id: 1, starred: true }, { cookie: owner });
  await call(env, '/api/idea-star', { id: 2, starred: true }, { cookie: owner });
  await call(env, '/api/idea-star', { id: 4, starred: true }, { cookie: owner });

  // 인증·입력 검증
  assert.equal((await call(env, '/api/idea-delete', { id: 1 })).status, 401);
  for (const bad of [{}, { id: 0 }, { id: 'abc' }, { ids: [] }, { ids: [0] }, { ids: '1' }]) {
    assert.equal((await call(env, '/api/idea-delete', bad, { cookie: owner })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await call(env, '/api/idea-delete', { id: 999 }, { cookie: owner })).status, 404);

  // 삭제 전 r1은 mined에 묶여 dailyPicks에서 제외된다
  const beforePicks = (await call(env, '/api/mine', { daily: true }, { cookie: owner })).data.picks;
  assert.ok(!beforePicks.some(r => r.id === 'r1'));

  // 개별 삭제: ideas, mined, idea_stars 정리 + posts 보존
  const one = await call(env, '/api/idea-delete', { id: 1 }, { cookie: owner });
  assert.equal(one.status, 200, one.text);
  assert.deepEqual(one.data.tables.ideas.r.map(r => r[0]).sort(), [2, 3, 4]);
  assert.deepEqual(one.data.tables.mined.r.map(r => r[0]).sort(), [2, 4]);
  assert.deepEqual(Object.keys(one.data.ideaStars).sort(), ['2', '4']);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM posts WHERE id='p1'").get().n, 1);

  // 삭제 후 r1은 다시 dailyPicks 후보에 등장할 수 있다
  const afterPicks = (await call(env, '/api/mine', { daily: true }, { cookie: owner })).data.picks;
  assert.ok(afterPicks.some(r => r.id === 'r1'));

  // 일괄 삭제: 2, 3 동시 삭제 시 4번 글감과 4번 찜은 유지
  const many = await call(env, '/api/idea-delete', { ids: [2, 3] }, { cookie: owner });
  assert.equal(many.status, 200, many.text);
  assert.deepEqual(many.data.tables.ideas.r.map(r => r[0]), [4]);
  assert.deepEqual(many.data.tables.mined.r.map(r => r[0]), [4]);
  assert.deepEqual(Object.keys(many.data.ideaStars), ['4']);

  // 친구 격리: 친구가 자기 id 1을 지워도 주인의 글감은 건드리지 않는다
  const invite = (await call(env, '/api/invite', {}, { cookie: owner })).data;
  const friend = (await call(env, '/api/accept', { code: invite.code, name: 'kim', password: '고구마가-제일-좋아' })).cookie;
  await call(env, '/api/idea', { title: '친구 글감' }, { cookie: friend });
  const fDel = await call(env, '/api/idea-delete', { id: 1 }, { cookie: friend });
  assert.equal(fDel.status, 200, fDel.text);
  assert.deepEqual(fDel.data.tables.ideas.r, []);
  assert.deepEqual(db.prepare('SELECT id FROM ideas').all().map(r => r.id), [4]);
});
