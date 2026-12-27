// 1만까지 가는 길을 돕는 계산. 화면과 AI 연결(MCP)이 함께 쓴다. 모두 내 기록에서 나온 값이고 추정은 추정이라고 적는다.
import { DAY, HOUR, dayOf, features, median } from './analytics.mjs';

// 화면에서는 lang.js의 번역을 쓰고, 서버와 SDK에서는 원문 그대로 둔다
const plain = (x, ...v) => Array.isArray(x) ? String.raw({ raw: x }, ...v) : x, _ = (...a) => (globalThis._ ?? plain)(...a);
const sum = a => a.reduce((x, y) => x + y, 0), mean = a => a.length ? sum(a) / a.length : null;
const round = (v, k = 0) => v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** k) / 10 ** k;
const num = v => Number(v).toLocaleString(globalThis.LOCALE ?? 'ko-KR');

/** 띄어쓰기를 뺀 두 글이 얼마나 같은지(0~1). 이어진 두 글자 묶음을 센다. */
export const alike = (a, b) => near(bag(a), bag(b)).same;
/** 이어진 두 글자 묶음. 여러 글과 견줄 때 한 번만 만들어 쓴다. */
export function bag(t) {
  const s = (t || '').replace(/\s+/g, ''), m = new Map(), n = Math.max(0, s.length - 1);
  for (let i = 0; i < n; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); }
  return { m, n };
}
/** same은 두 글이 같은 정도, inside는 짧은 쪽이 긴 쪽에 들어 있는 정도 */
export function near(x, y) {
  if (x.n > y.n) [x, y] = [y, x];
  let both = 0;
  for (const [k, n] of x.m) both += Math.min(n, y.m.get(k) || 0);
  return { same: x.n + y.n ? 2 * both / (x.n + y.n) : 0, inside: x.n ? both / x.n : 0 };
}

/* 댓글: 물어본 댓글이 먼저고, 이모지나 짧은 인사, 링크를 건 홍보는 답할 일로 세지 않는다 */
const promo = r => /https?:|www\.|\.(com|kr|net|io)\b/i.test(r.text);
// "(?)"와 "?!!"는 묻는 말이 아니라 추임새로 본다
export const asking = r => /[?？]/.test(r.text.replace(/\([?？]\)|[?？]!{2,}/g, '')) && r.text.length <= 100 && !promo(r);
export const light = r => !asking(r) && (promo(r) || r.text.replace(/[^가-힣a-z0-9]/gi, '').length < 10);

/* ---------- 뜨는 이슈 ---------- */

const has = (text, words) => words.find(w => w && text.toLowerCase().includes(w.toLowerCase()));
/** 내 관심 말이 들어간 이슈가 앞에 온다. 빼고 볼 말이 들어간 이슈는 버린다. */
export function issues(D, now) {
  const { interests = [], mute = [] } = D.config;
  return (D.trends || []).map(t => {
    // 검색어 자체나 기사 둘에 관심 말이 있으면 닿았다고 본다. 기사 하나에만 있으면 스친 것이라 권하지 않는다.
    const lines = [t.q, ...t.news.map(n => n.title)], hits = lines.filter(x => has(x, interests)), why = hits[0];
    return { ...t, match: why ? has(why, interests) : null, why, near: why === t.q || hits.length > 1, muted: !!has(lines.join('\n'), mute), hours: Math.max(0, Math.round((now - t.first) / HOUR)), hot: now - t.last < 2 * HOUR };
  }).filter(t => !t.muted).sort((a, b) => b.near - a.near || !!b.match - !!a.match || b.hot - a.hot || b.size - a.size);
}

/* ---------- 도달 계산 ---------- */

/** 다음에 넘을 숫자 */
export const nextStep = (n, goal) => [100, 300, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 7000, 8000, 9000, 10000].filter(s => s < goal).concat(goal).find(s => s > n) ?? goal;

/**
 * 글 하나와 답글 하나가 데려온 팔로워. 크게 터진 글 몇 개가 평균을 끌어올리므로,
 * 가장 잘된 10%를 뺀 낮은 값(low)도 함께 준다.
 */
export function rates(S) {
  const { now } = S, done = S.posts.filter(p => !p.is_quote && p.fans != null && p.age_h >= 72 && p.age_h < 24 * 60).map(p => Math.max(0, p.fans)).sort((a, b) => b - a);
  const mine = d => S.posts.filter(p => now - p.ts < d * DAY && !p.is_quote).length, went = d => (S.outgoing || []).filter(r => !r.own && now - r.ts < d * DAY).length;
  return {
    n: done.length, post: done.length >= 5 ? round(mean(done), 1) : null, low: done.length >= 5 ? round(mean(done.slice(Math.ceil(done.length / 10))), 1) : null,
    reply: went(28) >= 30 ? round(Math.max(0, S.month.fans.replies) / went(28), 3) : null,
    other: round((S.month.fans.other ?? 0) / 28, 1),  // 맞팔과 프로필처럼 글과 답글로 설명되지 않는, 하루에 오는 사람
    posts: round(mine(14) / 14, 1), replies: round(went(14) / 14),  // 요즘 하루에 올리는 수
  };
}
/** 하루에 글과 답글을 이만큼 올리면 며칠 걸리는지. 숫자를 바꿔 보는 계산이지 예측이 아니다. */
export function forecast(S, posts, replies, target = S.step ?? S.overview.goal) {
  const r = S.rates, left = Math.max(0, target - (S.overview.followers ?? 0));
  if (r.post == null || S.overview.followers == null) return null;
  const at = each => { const made = posts * each + replies * (r.reply ?? 0), gain = made > 0 ? made + r.other : 0; return gain > 0 ? { gain: round(gain, 1), days: Math.ceil(left / gain), date: dayOf(S.now + Math.min(3650, left / gain) * DAY) } : null; };
  return { left, mid: at(r.post), low: at(r.low) };
}

/* ---------- 지난주와 이번 주 ---------- */

export function weekly(S) {
  const { now } = S, at = t => S.points.findLast(p => p[0] <= t)?.[1] ?? null;
  const days = S.overview.view_series.filter(d => !d.open).slice(-14);
  const span = k => {
    const from = now - (k + 1) * 7 * DAY, to = now - k * 7 * DAY, inside = x => x.ts >= from && x.ts < to;
    const a = at(from), b = at(to), part = k ? days.slice(0, -7) : days.slice(-7);
    return { gain: a == null || b == null ? null : b - a, views: part.length === 7 ? sum(part.map(d => d.views)) : null,
      posts: S.posts.filter(p => inside(p) && !p.is_quote).length, replies: (S.outgoing || []).filter(r => !r.own && inside(r)).length };
  };
  const best = S.posts.filter(p => now - p.ts < 7 * DAY && p.now.views != null && !p.is_quote).sort((a, b) => (b.fans ?? 0) - (a.fans ?? 0) || b.now.views - a.now.views).slice(0, 3);
  return { now: span(0), before: span(1), best };
}

/* ---------- 이어 쓸 글 ---------- */

/** 최근 45일 안에 평소보다 많은 팔로워를 데려온 글과, 거기 달린 질문 */
export function sequels(S) {
  const recent = S.posts.filter(p => p.age_h >= 24 && p.age_h < 24 * 45 && !p.is_quote && p.text && p.fans != null), usual = median(recent.map(p => p.fans)) ?? 0;
  const asked = Map.groupBy(S.replies.filter(r => !r.mine && r.username !== S.me && !r.hidden && asking(r)), r => r.post_id);
  return recent.filter(p => p.fans >= Math.max(3, usual * 1.5)).sort((a, b) => b.fans - a.fans).slice(0, 5)
    .map(p => ({ post: p, asked: (asked.get(p.id) || []).sort((a, b) => b.ts - a.ts).slice(0, 3) }));
}

/* ---------- 초안 점검 ---------- */

export const LIMIT = 500;
/** 올리기 전에 볼 것. 옛 글과 견준 경향이지 결과를 맞히는 것이 아니다. */
export function check(S, text) {
  text = (text || '').trim();
  const out = [], add = (kind, title, note) => out.push({ kind, title, note });
  if (!text) return out;
  const size = [...text].length, blanks = text.match(/\[[^\]\n]*\]/g);
  if (size > LIMIT) add('danger', _`${num(size - LIMIT)}자 넘칩니다`, _`쓰레드 글 하나는 ${LIMIT}자까지입니다.`);
  if (blanks) add('warn', _('아직 빈칸이 있습니다'), blanks.join(' '));
  if (has(text, S.config.mute || [])) add('warn', _('빼기로 한 말이 있습니다'), has(text, S.config.mute));
  if ((text.match(/https?:\/\//g) || []).length) add('info', _('링크가 있습니다'), _('링크는 첫 댓글에 두는 방법도 있습니다. 어느 쪽이 나은지는 내 기록으로 견주어 보세요.'));
  const near = S.posts.filter(p => p.text).map(p => ({ p, k: alike(text, p.text) })).sort((a, b) => b.k - a.k);
  if (near[0]?.k > .6) add('warn', _('이미 올린 글과 거의 같습니다'), near[0].p.text.slice(0, 60));
  const kin = near.filter(x => x.k > .18 && x.p.now.views != null).slice(0, 3);
  if (kin.length) add('info', _`닮은 옛 글은 조회 ${kin.map(x => num(x.p.now.views)).join(', ')}회`, kin.map(x => x.p.text.replace(/\s+/g, ' ').slice(0, 40)).join(' / '));
  const mine = features({ text, ts: S.now });
  for (const name of [_('첫 문장'), _('문체'), _('길이')]) {
    const rows = S.patterns.find(p => p.name === name)?.rows.filter(r => r.n >= 5 && r.value !== '기타') || [], me = rows.find(r => r.value === mine[name]), top = rows[0];
    if (!me || rows.length < 2) continue;
    add(me === top ? 'ok' : top.views > me.views * 1.5 ? 'warn' : 'info', `${_(name)}: ${_(mine[name])}`, me === top ? _`내 글에서 가장 잘된 쪽입니다. 조회수 중앙값 ${num(me.views)}회.` : _`조회수 중앙값 ${num(me.views)}회. 가장 잘된 쪽은 ${_(top.value)}(${num(top.views)}회)입니다.`);
  }
  return out;
}

/* ---------- 지금 가장 도움이 되는 일 ---------- */

export function nudges(S) {
  const out = [], hot = S.rising.find(p => p.age_h < 72), r = S.rates;
  if (hot) out.push({ title: _`평소의 ${hot.boost}배로 퍼지는 글이 있습니다`, note: _('새 댓글에 먼저 답하고, 뒷이야기를 이어 써 보세요.'), post: hot.id });
  const mine = S.issues.filter(t => t.near && t.hot);
  if (mine.length) out.push({ title: _`내 이야기와 닿은 이슈: ${mine[0].q}`, note: mine[0].why === mine[0].q ? _('지금 도는 글에 내 경험 한 줄을 보태 보세요.') : mine[0].why, to: 'issues' });
  if (!S.ideasManual && S.agenda.ready < 3) out.push({ title: _`준비된 글이 ${S.agenda.ready}개입니다`, note: _('사흘 치는 미리 써 두는 편이 편합니다.'), to: 'ideas' });
  const base = S.step && forecast(S, r.posts, r.replies)?.mid, more = base && [[forecast(S, r.posts + 1, r.replies)?.mid, _('글을 하나')], [r.reply && forecast(S, r.posts, r.replies + 10)?.mid, _('답글을 10개')]].filter(([x]) => x && x.days < base.days).sort((a, b) => a[0].days - b[0].days)[0];
  if (more) out.push({ title: _`하루에 ${more[1]} 더 올리면 ${num(S.step)}명까지 ${num(base.days)}일이 ${num(more[0].days)}일로`, note: _('지금까지의 평균으로 셈한 값입니다.'), to: 'road' });
  return out;
}

/** build()가 만든 값에 덧붙인다 */
export function guide(S) {
  S.issues = issues(S, S.now);
  S.rates = rates(S);
  S.step = S.overview.followers == null || S.overview.followers >= S.overview.goal ? null : nextStep(S.overview.followers, S.overview.goal);
  S.weekly = weekly(S);
  S.sequels = sequels(S);
  S.nudges = nudges(S);
  return S;
}
