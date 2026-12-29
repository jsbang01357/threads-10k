import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, D, H, setup, enter, call } from './kit.mjs';
import { build, dayOf } from '../web/analytics.mjs';
import { guide } from '../web/coach.mjs';
import { followUp, pick, posted, replyPlan, review, topics, words } from '../web/growth.mjs';
import { account } from '../web/demo.mjs';
import { tool } from '../hosted/tools.mjs';

const made = (change = () => {}, en = false) => { const d = account(en, NOW); change(d); return guide(build(d, NOW)); };

test('소재 성적으로 오늘 글을 고르고, 날짜가 지나면 틀리는 글과 못 올릴 글은 뺀다', () => {
  const S = made(), first = pick(S).list;
  assert.equal(new Set(first.map(x => x.idea.topic)).size, first.length);
  assert.ok(topics(S).get('요리 실패담').score > topics(S).get('책 이야기').score);
  const only = body => pick(made(d => { d.ideas = [{ ...d.ideas[0], body }]; })).list.length;
  assert.equal(only('냄비를 또 태웠습니다. 냄비가 저를 싫어합니다.'), 1);
  for (const bad of ['시험 이틀 남은 지금 냄비를 태움', '새해 첫 끼로 냄비를 태움', '냄비 [확인: 몇 개]', '가'.repeat(501), '']) assert.equal(only(bad), 0, bad);
  // 그날로 정해 둔 글은 날짜 말이 있어도 올릴 수 있다
  assert.equal(pick(made(d => { d.ideas = [{ ...d.ideas[0], body: '새해 첫 끼로 냄비를 태움', due: dayOf(NOW) }]; })).list.length, 1);
  // 이미 올린 글과 같으면 권하지 않는다
  assert.equal(pick(made(d => { d.ideas = [{ ...d.ideas[0], body: d.posts.at(-1).text }]; })).list.length, 0);
  assert.equal(pick(made(d => { d.config.mute = ['고양이']; })).list.some(x => x.idea.id === 1), false);
});
test('글감 없이 올린 글은 사용함에 한 번만 나온다', () => {
  const S = made(d => { const [a, b, c] = d.posts; d.ideas = [{ ...d.ideas[0], id: 1, status: '사용함', post_id: a.id }, { ...d.ideas[0], id: 2, status: '사용함', post_id: null, body: b.text }, { ...d.ideas[0], id: 3, status: '대기', body: c.text, post_id: null }]; });
  const [a, b, c] = account(false, NOW).posts, out = posted(S), ids = out.map(i => i.post_id);
  assert.ok(!ids.includes(a.id) && !ids.includes(b.id) && ids.includes(c.id));
  assert.equal(ids.length, new Set(ids).size);
  assert.ok(out.every(i => i.id === null && i.status === '사용함' && /^\d{4}-\d\d-\d\d$/.test(i.due)));
});
test('퍼지는 글에는 질문을 먼저 놓고, 없으면 아무것도 주지 않는다', () => {
  const f = followUp(made());
  assert.equal(f.post.id, 'hot');
  assert.deepEqual(f.asks.map(r => r.id), ['r1', 'r3', 'r2']);
  assert.ok(f.ideas.length && f.ideas.every(i => i.topic === '요리 실패담'));
  assert.equal(followUp(made(d => { d.posts = d.posts.filter(p => p.id !== 'hot'); d.snapshots = d.snapshots.filter(s => s.post_id !== 'hot'); })), null);
});
test('답글 수는 퍼진 비율로 정하고, 기록이 적으면 정하지 않는다. 시간대는 권하지 않는다', () => {
  const r = replyPlan(made());
  assert.ok(r.daily >= 3 && r.daily <= 15 && r.rate > 0);
  assert.ok(r.tips.every(t => t.name !== '단 시각'));
  assert.equal(replyPlan(made(d => { d.outgoing = d.outgoing.slice(0, 40); })), null);
  assert.equal(replyPlan(made(d => { for (const o of d.outgoing) o.views = 5; })).daily, 15);
});
test('주간 점검은 바꿀 것을 하나만 준다. 기록이 없어도 멈추지 않는다', () => {
  const w = review(made());
  assert.equal(w.worked.post.id, 'hot');
  assert.deepEqual([w.change.kind, w.change.from.topic, w.change.to.topic], ['topic', '책 이야기', '요리 실패담']);
  const none = made(d => { for (const k of ['posts', 'snapshots', 'outgoing', 'ideas', 'followers', 'daily', 'replies']) d[k] = []; });
  assert.deepEqual([pick(none).list, followUp(none), replyPlan(none), review(none).worked, review(none).change.kind], [[], null, null, null, 'posts']);
  for (const en of [false, true]) for (const k of ['worked', 'change', 'judge']) assert.doesNotMatch(String(words(en)[k](review(none))), /NaN|undefined/);
});
test('영어 체험판에는 한글이 섞이지 않는다', () => {
  const S = made(undefined, true), say = words(true), w = review(S);
  assert.ok(pick(S).list.every(x => x.past.fans > 0));  // 가상 계정에서도 글이 팔로워를 데려온다
  const text = [...pick(S).list.map(say.why), say.replies(replyPlan(S)), say.worked(w), say.change(w), say.judge(w), JSON.stringify(followUp(S).ideas.map(i => [i.title, i.body, i.topic]))].join('\n');
  assert.doesNotMatch(text, /[가-힣]|NaN|undefined/);
});
test('AI 도구가 같은 계산을 주고, 체험판은 로그인 없이 열린다', async () => {
  const env = setup();
  const out = await tool(env.DB, { name: 'get_today_plan', args: {} }, NOW);
  assert.deepEqual([out.추천글, out.퍼지는글, out.답글], [[], null, null]);
  assert.ok(out.주간점검.바꿀것);
  for (const p of ['/demo', '/demo.mjs', '/growth.mjs']) assert.equal((await call(env, p)).status, 200, p);
  assert.match((await call(env, '/demo')).headers.get('Content-Security-Policy'), /connect-src 'none'/);
});
