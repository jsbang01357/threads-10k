import test from 'node:test';
import assert from 'node:assert/strict';
import { filterIdeas } from '../web/analytics.mjs';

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
