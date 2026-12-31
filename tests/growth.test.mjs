import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, D, H, setup, enter, call } from './kit.mjs';
import { build, dayOf, early, ranked } from '../web/analytics.mjs';
import { guide } from '../web/coach.mjs';
import { fit, followUp, pick, posted, replyPlan, review, topics, words } from '../web/growth.mjs';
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
test('오늘로 잡은 글, 노란별, 초록별, 나머지 순서로 권하고 소재 점수는 같은 칸 안에서만 쓴다', () => {
  const set = (stars, due) => pick(made(d => { d.ideas = d.ideas.slice(0, 3).map(i => ({ ...i, due: i.id === due ? dayOf(NOW) : null })); d.ideaStars = stars; })).list.map(x => x.idea.id);
  assert.equal(set({})[0], 1);  // 별이 없으면 소재 성적 순
  assert.deepEqual(set({ 3: -5 }), [3, 1, 2]);
  assert.deepEqual(set({ 3: -5, 2: 5 }), [2, 3, 1]);
  assert.deepEqual(set({ 3: -5, 2: 5 }, 1), [1, 2, 3]);
  assert.deepEqual(set({ 1: 5, 2: 6, 3: 7 })[0], 1);
});
test('소재가 요즘 글에 맞지 않으면 그렇다고 적고, 소재를 바꾸라고 하지 않는다', () => {
  const S = made(), bad = made(d => { const names = d.config.topics; d.posts.forEach((p, i) => { p.topic = names[(i * 7 + (i >> 2)) % 4]; }); });
  assert.ok(fit(S) > .5, String(fit(S)));
  assert.doesNotMatch(words(false).why(pick(S).list[0]), /잘 안 갈리니/);
  assert.ok(fit(bad) < .2, String(fit(bad)));
  assert.match(words(false).why(pick(bad).list[0]), /잘 안 갈리니/);
  assert.notEqual(review(bad).change.kind, 'topic');
  assert.equal(fit(made(d => { d.posts = d.posts.slice(0, 10); })), null);
  assert.deepEqual([ranked([[1, 1], [2, 2], [3, 3]]), ranked([[1, 3], [2, 2], [3, 1]]), ranked([[1, 1], [1, 2]])], [1, -1, 0]);
});
test('첫 1시간이 최근 글의 상위 1/3이면 비슷했던 글의 실제 개수와 함께 알린다', () => {
  const p = (id, age_h, first, views) => ({ id, age_h, at: { 1: first }, now: { views }, is_quote: 0 });
  const old = Array.from({ length: 30 }, (_, i) => p('o' + i, 40 + i, 10 * (i + 1), i === 29 ? 50 : 100 * (i + 1)));
  const e = early([p('new', 2, 250, 300), p('slow', 2, 200, 300), p('late', 9, 900, 900), ...old]);
  assert.deepEqual([e.cut, e.big, e.n, e.hits, e.list.map(x => x.id)], [210, 2000, 10, 9, ['new']]);
  assert.deepEqual(early([p('new', 2, 250, 300), ...old.slice(0, 10)]).list, []);
  // 첫 1시간이 결과와 상관없던 계정에는 알리지 않는다
  assert.deepEqual(early([p('new', 2, 900, 900), ...old.map((x, i) => p(x.id, x.age_h, 10 * (i + 1), 100 * (30 - i)))]).list, []);
  assert.match(words(false).early(e, e.list[0]), /첫 1시간에 250회.*글 10개 중 9개가 2,000회/);
  assert.doesNotMatch(words(true).early(e, e.list[0]), /[가-힣]|undefined|NaN/);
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
