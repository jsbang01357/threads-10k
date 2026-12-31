// 저장된 기록으로 지표를 계산한다. 웹과 맥 화면이 함께 쓴다. 추정한 값은 이름에 est를 붙인다.
import { credit } from './credit.mjs';
export const HOUR = 3600, DAY = 86400;
const KST = 9 * HOUR;
// 목표 시점(시간)과 허용 오차. 이 안에 측정값이 없으면 비워 둔다.
const CHECKPOINTS = { 1: .75, 6: 1.5, 24: 4, 72: 12 };
const MIN_ARM = 5;
// 관계망: 이 기간 안에 왔으면 최근, 댓글이 이만큼이면 단골로 본다.
const RECENT = 7 * DAY, REGULAR = 4;
// 조회수는 올린 직후에 몰린다. 90일 일별 조회수와 가장 잘 맞은 속도다.
const TAU = 12 * HOUR;
// 답글이 이만큼 보이면 퍼졌다고 본다.
export const SPREAD = 300;
export const KINDS = ['썰', '짧은 개그', '정보', '교훈', '공지인사', '홍보', '미담', '일상기록', '성취', '질문'];

/** 서버가 보낸 표(열 이름과 줄)를 객체 목록으로 푼다 */
export const unpack = ({ c, r }) => r.map(v => Object.fromEntries(c.map((k, i) => [k, v[i]])));

const sum = a => a.reduce((x, y) => x + y, 0);
/** [값, 값] 줄의 순위상관(-1~1). 같은 값은 순위를 나눠 갖고, 한쪽이 모두 같으면 0이다. */
export function ranked(rows) {
  const [a, b] = [0, 1].map(k => rows.map(r => rows.reduce((s, x) => s + (x[k] < r[k]) + (x[k] === r[k]) / 2, 0) - rows.length / 2));
  const dot = (x, y) => x.reduce((s, v, i) => s + v * y[i], 0), size = Math.sqrt(dot(a, a) * dot(b, b));
  return size ? dot(a, b) / size : 0;
}
export const median = a => {
  const v = [...a].sort((x, y) => x - y), k = v.length;
  return k ? (v[(k - 1) >> 1] + v[k >> 1]) / 2 : null;
};
const round = (v, k = 0) => v == null ? null : Math.round(v * 10 ** k) / 10 ** k;
const bump = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
const last = (a, f) => a.findLast(f);

// 날짜
export const dayOf = ts => new Date((ts + KST) * 1000).toISOString().slice(0, 10);
export const dayNo = d => Date.parse(d + 'T00:00:00Z') / 864e5;
export const shift = (d, k) => new Date((dayNo(d) + k) * 864e5).toISOString().slice(0, 10);
export const dayStart = d => dayNo(d) * DAY - KST;
const koreanEnd = d => dayStart(d) + DAY;
const laHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' });
const ends = new Map();
/** 쓰레드 통계의 하루는 한국 시각이 아니라 미국 서부 시각으로 끊긴다. 서머타임이면 한 시간 이르다. */
export function pacificEnd(d) {
  if (!ends.has(d)) {
    const t = (dayNo(d) + 1) * DAY + 8 * HOUR;
    ends.set(d, laHour.format(t * 1000) === '00' ? t : t - HOUR);
  }
  return ends.get(d);
}

const curveOf = p => [[p.ts, 0], ...p.snaps.filter(s => s.views != null && s.at > p.ts).map(s => [s.at, s.views])];

/** 시각 t까지 쌓인 조회수. 재지 않은 구간은 올린 직후에 몰리는 곡선으로 채운다. */
export function viewsAt(points, t) {
  let lo = 0, hi = points.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (points[mid][0] <= t) lo = mid + 1; else hi = mid; }
  if (!lo) return 0;
  if (lo === points.length) return points[lo - 1][1];
  const [t0, v0] = points[lo - 1], [t1, v1] = points[lo];
  const seen = x => -Math.expm1((points[0][0] - x) / TAU), span = seen(t1) - seen(t0);
  return v0 + Math.max(0, v1 - v0) * (span > 1e-6 ? (seen(t) - seen(t0)) / span : (t - t0) / (t1 - t0));
}
const gained = (p, t0, t1) => viewsAt(p.curve, t1) - viewsAt(p.curve, t0);

function checkpoint(p, h) {
  const target = p.ts + h * HOUR;
  const near = p.snaps.reduce((a, s) => !a || Math.abs(s.at - target) < Math.abs(a.at - target) ? s : a, null);
  return near && Math.abs(near.at - target) <= CHECKPOINTS[h] * HOUR ? near.views : null;
}

/** [시각, 팔로워 수, 날짜]. 웹이 직접 재기 시작한 뒤로는 그 값만 쓴다. */
export function followerPoints(D) {
  const live = (D.followers || []).map(f => [f.at, f.n, dayOf(f.at)]);
  return [...D.daily.filter(d => d.followers != null)
    .map(d => [d.views != null ? pacificEnd(d.date) : koreanEnd(d.date), d.followers, d.date])
    .filter(p => !live.length || p[0] < live[0][0]), ...live].sort((a, b) => a[0] - b[0]);
}

/** 마지막 기록까지 하루 평균 몇 명씩 늘었는지 */
export function pace(points, days, end = points.at(-1)) {
  const old = end && last(points, p => end[0] - p[0] >= days * DAY);
  return old ? round((end[1] - old[1]) * DAY / (end[0] - old[0]), 1) : null;
}

/** 계정 전체 조회수(글과 답글). 아직 끝나지 않은 날은 잰 시각까지로 본다. */
export function accountViews(D) {
  const until = D.views_at || Infinity;
  const spans = D.daily.filter(d => d.views != null).map(d => [pacificEnd(shift(d.date, -1)), Math.min(pacificEnd(d.date), until), d.views]);
  return (t0, t1) => sum(spans.map(([a, b, v]) => b > a ? v * Math.max(0, Math.min(t1, b) - Math.max(t0, a)) / (b - a) : 0));
}

/** 글에서 자동으로 읽어 낸 형식 */
export function features(p) {
  const text = p.text.trim();
  const lines = text.split(/\r\n|[\n\r\u2028\u2029]/).map(x => x.trim()).filter(Boolean);
  if (!lines.length) lines.push('');
  const title = /^[[【<].+[\]】>]$/.test(lines[0]);
  const first = (title && lines.length > 1 ? lines[1] : lines[0]).split(/(?<=[.!?…])\s/)[0];
  const tails = (title ? lines.slice(1) : lines).join('\n').split(/[.!?\n]+/).filter(x => x.trim()).map(x => x.replace(/[^가-힣]+$/, ''));
  const polite = tails.filter(x => /(요|니다|니까|시오|세요|죠)$/.test(x)).length;
  const eum = tails.filter(x => x && (x.charCodeAt(x.length - 1) - 0xAC00) % 28 === 16).length;
  const size = [...text].length, hour = Math.floor((p.ts + KST) % DAY / HOUR);
  return {
    제목: title ? '대괄호 제목' : '바로 본문',
    '첫 문장': first.endsWith('?') ? '질문형' : '단정형',
    길이: size < 150 ? '150자 미만' : size < 350 ? '150~349자' : '350자 이상',
    문체: polite && polite * 2 >= tails.length ? '존댓말' : eum && eum * 2 >= tails.length ? '음슴체' : '기타',
    ...(p.media_type ? { 이미지: p.media_type === 'TEXT_POST' ? '텍스트만' : '사진·영상' } : {}),
    '게시 시간': hour < 6 ? '새벽 0~6시' : hour < 11 ? '아침 6~11시' : hour < 14 ? '점심 11~14시' : hour < 18 ? '오후 14~18시' : '저녁 18~24시',
    결말: text.endsWith('?') ? '질문' : '질문 아님',
  };
}

/**
 * [좋아요, 좋아요율]. API가 앱 화면보다 훨씬 적은 좋아요를 주기 시작한 날(short)을 정해 두면 그 뒤의 글은 앱에서 옮긴 값만 쓴다.
 * API로 잰 기록에는 리포스트 수가 있고, 앱에서 옮긴 기록에는 없다.
 */
function likes(p, short) {
  const s = last(p.snaps, s => !short || dayOf(p.ts) < short || s.reposts == null) || {};
  return [s.likes ?? null, s.views && s.likes != null ? round(100 * s.likes / s.views, 2) : null];
}

/** 최근 글이 같은 나이였을 때의 조회수 중앙값. 재지 않은 시점은 곡선으로 채운다. */
function usual(posts, p, age) {
  const others = posts.filter(q => q.id !== p.id && !q.is_quote && q.curve.length > 1 && q.curve.at(-1)[0] - q.ts >= Math.min(age, DAY) && q.ts < p.ts).slice(0, 20);
  return others.length >= 5 ? median(others.map(q => viewsAt(q.curve, q.ts + age))) : null;
}

// 나누는 셈은 무거워서 글감이나 설정만 바뀌었을 때는 지난 답을 쓴다
let kept = {};
function origins(D, posts, points, account) {
  const key = JSON.stringify([points.length, points.at(-1), D.views_at, D.daily.length, posts.map(p => [p.id, p.follows, p.curve.length, p.curve.at(-1)])]);
  if (kept.key !== key || kept.outgoing !== D.outgoing || kept.arrivals !== D.arrivals)
    kept = { key, outgoing: D.outgoing, arrivals: D.arrivals, est: credit(posts, points, account, { replies: (D.outgoing || []).filter(r => !r.own), arrivals: D.arrivals }) };
  return kept.est;
}

function enrich(D, now, points, account) {
  const snaps = Map.groupBy([...D.snapshots].sort((a, b) => a.at - b.at), s => s.post_id);
  const posts = D.posts.map(p => ({ ...p, snaps: snaps.get(p.id) || [] })).sort((a, b) => b.ts - a.ts);
  for (const p of posts) p.curve = curveOf(p);
  const est = origins(D, posts, points, account);
  for (const p of posts) {
    const s = p.snaps.at(-1) || {}, v = s.views || 0;
    const rate = (...k) => v && k.some(x => s[x] != null) ? round(100 * sum(k.map(x => s[x] || 0)) / v, 2) : null;
    const [liked, likeRate] = likes(p, D.config.likes_short_from);
    p.now = { views: s.views ?? null, likes: liked, replies: s.replies ?? null, reposts: s.reposts ?? null, quotes: s.quotes ?? null, shares: s.shares ?? null };
    p.measured = s.at ?? null;
    p.rates = { 공감: likeRate, 대화: rate('replies'), 확산: rate('reposts', 'quotes', 'shares') };
    p.at = Object.fromEntries(Object.keys(CHECKPOINTS).map(h => [h, checkpoint(p, +h)]));
    p.est_followers = est.byPost.has(p.id) ? round(est.byPost.get(p.id), 1) : null;
    p.follows_old = est.stale.has(p.id);  // 앱에서 적은 뒤로 훨씬 더 늘었다
    p.fans = p.follows_old ? p.est_followers : p.follows ?? p.est_followers;
    p.per1k = p.fans != null && v >= 300 ? round(1000 * p.fans / v, 1) : null;
    p.features = features(p);
    p.age_h = round((now - p.ts) / HOUR, 1);
  }
  for (const p of posts) {
    const base = p.age_h <= 96 && p.measured && usual(posts, p, p.measured - p.ts);
    p.boost = base && p.now.views >= 50 ? round(p.now.views / Math.max(1, base), 1) : null;
  }
  return { posts, steps: est.steps };
}

/** 형식별 조회수 중앙값. 아직 조회수가 오르는 3일 이내 글은 뺀다. */
function patterns(posts) {
  const groups = new Map();
  const add = (name, value, p) => {
    if (!groups.has(name)) groups.set(name, new Map());
    const g = groups.get(name);
    g.set(value, [...(g.get(value) || []), p]);
  };
  for (const p of posts.filter(p => p.now.views != null && p.age_h >= 72 && !p.is_quote)) {
    for (const [k, v] of Object.entries(p.features)) add(k, v, p);
    if (p.kind) add('유형', p.kind, p);
    if (p.topic) add('소재', p.topic, p);
  }
  return [...groups].map(([name, values]) => ({
    name, rows: [...values].map(([value, ps]) => {
      const fans = ps.map(p => p.fans).filter(x => x != null);
      return { value, n: ps.length, views: round(median(ps.map(p => p.now.views))), fans: fans.length ? round(sum(fans) / fans.length) : null, replies: round(median(ps.map(p => p.rates.대화 || 0)), 2) };
    }).sort((a, b) => b.views - a.views)
  }));
}

const outcome = (p, metric) => p.age_h < 72 ? null : metric === '댓글률' ? p.rates.대화 : p.at[72] ?? p.now.views;

function experiments(D, posts) {
  const byId = new Map(posts.map(p => [p.id, p])), order = { 진행: 0, 대기: 1 };
  return D.experiments.map(e => {
    const arms = Object.fromEntries(['A', 'B'].map(k => {
      const ps = D.experiment_posts.filter(x => x.experiment_id === e.id && x.arm === k && byId.has(x.post_id)).map(x => byId.get(x.post_id));
      const vals = ps.map(p => outcome(p, e.metric)).filter(v => v != null);
      return [k, { assigned: ps.length, n: vals.length, value: round(median(vals), 2), posts: ps.map(p => p.id) }];
    }));
    const { A, B } = arms, need = Math.max(0, MIN_ARM - A.n) + Math.max(0, MIN_ARM - B.n);
    const verdict = need ? `아직 판단하지 않습니다. 72시간이 지난 글이 ${need}개 더 필요합니다.`
      : Math.max(A.value, B.value) <= 1.3 * Math.min(A.value, B.value) ? '뚜렷한 차이가 없습니다.'
        : `${A.value > B.value ? e.arm_a : e.arm_b} 쪽이 높은 경향입니다. 소재와 시간대도 함께 확인하세요.`;
    return { ...e, arms, verdict };
  }).sort((a, b) => (order[a.status] ?? 2) - (order[b.status] ?? 2) || a.id - b.id);
}

/** [시각, 보낸 사람, 받은 사람, 댓글] */
function interactions(D) {
  const rs = D.replies.filter(r => r.username != null && !r.hidden).sort((a, b) => a.ts - b.ts);
  const author = new Map(rs.map(r => [r.id, r.username]));
  return rs.map(r => [r.ts, r.username, r.parent_id === r.post_id ? D.me : author.get(r.parent_id) ?? D.me, r]);
}

export function unanswered(D, now, days = 7) {
  const all = interactions(D), seen = new Map();
  const answered = new Set(all.filter(([, a]) => a === D.me).map(([, , , r]) => r.parent_id));
  for (const [ts, a] of all) if (now - ts <= 14 * DAY) bump(seen, a);
  return all.filter(([ts, a, b, r]) => a !== D.me && b === D.me && !r.hidden && !r.skip && !answered.has(r.id) && now - ts <= days * DAY).reverse()
    .map(([ts, a, , r]) => ({ id: r.id, post_id: r.post_id, username: a, text: r.text, ts, permalink: r.permalink, count: seen.get(a) }));
}

/** 오늘을 포함한 한국 날짜. 공유 렌더러에는 summary만 전달한다. */
export function reunions(D, now, days = 28) {
  const start = dayOf(now - (days - 1) * DAY), end = dayOf(now);
  const active = new Set(D.posts.filter(p => p.gone == null).map(p => p.id)), groups = new Map();
  for (const r of D.replies) {
    if (!r.username || r.mine || r.hidden || r.skip || r.gone || !active.has(r.post_id) || r.ts > now || !Number.isFinite(r.ts)) continue;
    const key = r.username.trim().toLowerCase();
    if (!key || key === D.me?.toLowerCase()) continue;
    const date = dayOf(r.ts);
    if (date < start) continue;
    if (!groups.has(key)) groups.set(key, { name: r.username, days: new Set(), posts: new Set() });
    const g = groups.get(key);
    g.days.add(date);
    g.posts.add(r.post_id);
  }
  const people = [...groups.values()].filter(g => g.days.size > 1 && g.posts.size > 1).sort((a,b) => b.days.size - a.days.size);
  const summary = { start, end, total: groups.size, returning: people.length };
  const remaining = summary.total - summary.returning;
  const shareable = !D.conversationPending && !D.sync?.problem && !D.sync?.errors?.length && summary.returning >= 5 && (!remaining || remaining >= 5);
  return { summary, people, shareable };
}

/** 내 글에 온 사람들. in은 그 사람이 내 글에 단 댓글, out은 내가 그 사람에게 단 답글 수다. */
export function network(D, now, days = null, limit = 400) {
  const { me } = D, contacts = new Map(D.contacts.map(c => [c.username, c])), old = new Map(D.contact_totals.map(c => [c.username, c]));
  const every = interactions(D);
  // 합계만 있는 옛 기록과 수집한 댓글을 겹쳐 세지 않는다. 둘 중 확실한 쪽만 남긴 최솟값이다.
  const tally = since => {
    const got = [new Map(), new Map()], later = [new Map(), new Map()];
    for (const [ts, a, b] of every) {
      const [u, k] = a === me ? [b, 1] : [a, 0];
      if (u === me || ts < since) continue;
      bump(got[k], u);
      if (old.has(u) && ts > old.get(u).last_ts) bump(later[k], u);
    }
    for (const [u, c] of old) {
      if (c.last_ts < since) continue;
      // 기간에 걸친 합계는 나눌 수 없다. 마지막 한 번만 확실하다.
      const had = c.first_ts < since ? (c.incoming ? [1, 0] : [0, 1]) : [c.incoming, c.outgoing];
      for (const k of [0, 1]) got[k].set(u, Math.max(got[k].get(u) || 0, had[k] + (later[k].get(u) || 0)));
    }
    return got;
  };
  const first = new Map(), final = new Map(), visits = new Map(), edges = new Map(), since = days ? now - days * DAY : 0;
  for (const [u, c] of old) { first.set(u, c.first_ts); final.set(u, c.last_ts); }
  for (const [ts, a, b, r] of every) {
    for (const u of new Set([a, b])) if (u !== me) {
      first.set(u, Math.min(ts, first.get(u) ?? ts));
      final.set(u, Math.max(ts, final.get(u) ?? ts));
    }
    if (ts < since || a === me) continue;
    if (!visits.has(a)) visits.set(a, new Map());
    bump(visits.get(a), r.post_id);
    if (b !== a && b !== me) bump(edges, [a, b].sort().join(' '));
  }
  const [came, went] = tally(since), [ever] = tally(0), waiting = new Map();
  for (const r of unanswered(D, now)) bump(waiting, r.username);
  const state = u => waiting.get(u) ? '답글 기다림' : !ever.get(u) ? '내가 먼저' : now - final.get(u) > RECENT ? '뜸해짐'
    : now - first.get(u) <= RECENT && ever.get(u) < REGULAR ? '새 얼굴' : '이어지는 중';
  const n = (m, u) => m.get(u) || 0;
  const people = [...new Set([...came, ...went].filter(([, k]) => k).map(([u]) => u))]
    .sort((a, b) => n(came, b) - n(came, a) || n(went, b) - n(went, a) || final.get(b) - final.get(a) || (a < b ? -1 : 1));
  const nodes = people.slice(0, limit).map(u => {
    const c = contacts.get(u) || {};
    return { id: u, in: n(came, u), out: n(went, u), first: first.get(u), last: final.get(u), state: state(u), waiting: n(waiting, u), category: c.category ?? null, note: c.note ?? null, group: c.category ? D.config.categories[c.category] || '기타' : '미분류', posts: Object.fromEntries(visits.get(u) || []) };
  });
  const keep = new Set(nodes.map(d => d.id)), crowd = new Map();
  for (const d of nodes) for (const i of Object.keys(d.posts)) bump(crowd, i);
  return {
    me, now, total: people.length, nodes,
    posts: D.posts.filter(p => crowd.get(p.id)).sort((a, b) => a.ts - b.ts).map(p => ({ id: p.id, text: p.text.slice(0, 200), ts: p.ts, permalink: p.permalink, people: crowd.get(p.id) })),
    summed: old.size ? [Math.min(...[...old.values()].map(c => c.first_ts)), Math.max(...[...old.values()].map(c => c.last_ts))] : null,
    edges: [...edges].map(([k, n]) => [...k.split(' '), n]).filter(([a, b]) => keep.has(a) && keep.has(b)).map(([a, b, n]) => ({ a, b, n })),
  };
}

export const conversation = (D, username) => interactions(D)
  .filter(([, a, b]) => (a === username && b === D.me) || (a === D.me && b === username))
  .map(([ts, from, to, r]) => ({ ts, from, to, text: r.text, permalink: r.permalink, post_id: r.post_id })).reverse().slice(0, 100);

/** 댓글로 교류한 계정의 구성과, 집단별로 반응한 글 */
function audience(D) {
  const cat = new Map(D.contacts.filter(c => c.category).map(c => [c.username, c.category])), text = new Map(D.posts.map(p => [p.id, p.text]));
  const people = new Map();
  for (const [, a, , r] of interactions(D)) {
    if (a === D.me) continue;
    const c = cat.get(a) || '미분류';
    if (!people.has(c)) people.set(c, { all: new Set(), per: new Map() });
    const g = people.get(c);
    g.all.add(a);
    if (!g.per.has(r.post_id)) g.per.set(r.post_id, new Set());
    g.per.get(r.post_id).add(a);
  }
  return [...people].map(([category, g]) => ({
    category, n: g.all.size,
    top: [...g.per].sort((a, b) => b[1].size - a[1].size).slice(0, 3).map(([id, u]) => ({ id, text: (text.get(id) || '').slice(0, 60), n: u.size }))
  })).sort((a, b) => (a.category === '미분류') - (b.category === '미분류') || b.n - a.n);
}

/** 날짜별 목표. 직접 정한 중간 목표가 없으면 첫 기록에서 목표 날짜까지 같은 속도로 늘려 간다. */
export function route(cfg, points) {
  if (cfg.milestones.length) return cfg.milestones;
  const first = points[0];
  return cfg.goal_date && first && first[2] < cfg.goal_date ? [[first[2], first[1]], [cfg.goal_date, cfg.goal_followers]] : [];
}
export function goalAt(pts, d) {
  if (!pts.length) return null;
  const i = pts.findIndex(([date]) => d <= date);
  if (i <= 0) return i ? pts.at(-1)[1] : pts[0][1];
  const [[d0, a], [d1, b]] = [pts[i - 1], pts[i]];
  return Math.round(a + (b - a) * (dayNo(d) - dayNo(d0)) / (dayNo(d1) - dayNo(d0)));
}

/** 계정 조회수와 새 팔로워가 글과 답글 중 어디서 왔는지 */
function channels(posts, steps, account, now, days) {
  const from = now - days * DAY, all = account(from, now), mine = sum(posts.map(p => gained(p, from, now)));
  const part = steps.filter(s => s[1] > from).map(([t0, t1, ...n]) => { const k = (t1 - Math.max(t0, from)) / (t1 - t0); return n.map(x => x * k); });
  return { days, views: all ? { posts: Math.round(Math.min(mine, all)), replies: Math.round(Math.max(0, all - mine)) } : null,
    fans: { posts: round(sum(part.map(x => x[0]))), replies: round(sum(part.map(x => x[1]))), other: round(sum(part.map(x => x[2]))) } };
}

function overview(D, posts, points, now) {
  const cfg = D.config, today = dayOf(now), goals = route(cfg, points), goalDay = goals.at(-1)?.[0] ?? null, tip = points.at(-1);
  const measured = new Map(D.daily.filter(d => d.views != null).map(d => [d.date, d.views]));
  const open = d => pacificEnd(d) > (D.views_at || now), full = [...measured.keys()].filter(d => !open(d)).sort(), end = full.at(-1);
  // 잰 날은 계정 전체, 재지 않은 날은 글 조회수만 더한 값이다. 날마다 글이 차지한 몫도 함께 준다.
  const firstDay = [...posts.map(p => dayOf(p.ts)), ...measured.keys()].sort()[0];
  const series = [];
  for (let d = today, k = 0; k < 91 && firstDay && d >= firstDay; d = shift(d, -1), k++) {
    const mine = Math.round(sum(posts.map(p => gained(p, pacificEnd(shift(d, -1)), pacificEnd(d)))));
    const all = measured.get(d);
    if (all == null && (d >= today || !mine)) continue;
    series.push({ date: d, views: all ?? mine, posts: Math.min(mine, all ?? mine), est: all == null, open: all != null && open(d) });
  }
  series.reverse();
  const month = full.slice(-30), manual = last(D.daily, d => d.views_30d != null && dayNo(today) - dayNo(d.date) <= 3);
  const whole = month.length === 30 && dayNo(today) - dayNo(end) <= 3 && dayNo(end) - dayNo(month[0]) === 29;
  const next = goals.find(([d]) => d > today) || goals.at(-1), wait = next ? dayNo(next[0]) - dayNo(today) : 0;
  const byDay = new Map(points.map(([t, n, date]) => [date, [t, n]]));
  const before = last(points, p => p[0] <= dayStart(today));
  return {
    today, days_left: goalDay && Math.max(0, dayNo(goalDay) - dayNo(today)), end: goalDay,
    followers: tip?.[1] ?? null, followers_date: tip?.[2] ?? null,
    gain_today: before && tip[0] > before[0] && dayStart(today) - before[0] < 1.5 * DAY ? tip[1] - before[1] : null,
    goal: cfg.goal_followers, goal_today: goalAt(goals, today),
    need_per_day: tip && wait > 0 ? round(Math.max(0, next[1] - tip[1]) / wait, 1) : null,
    avg7: pace(points, 7), best28: points.map(p => pace(points, 28, p)).reduce((a, b) => b != null && (a == null || b > a) ? b : a, null),
    next_milestone: next ? { date: next[0], followers: next[1] } : null,
    views_30d: manual?.views_30d ?? (whole ? sum(month.map(d => measured.get(d))) : posts.length ? Math.round(sum(posts.map(p => gained(p, now - 30 * DAY, now)))) : null),
    views_source: manual ? '앱 화면' : whole ? `${+end.slice(5, 7)}/${+end.slice(8)}까지` : '추정', views_goal: cfg.goal_views_30d,
    series: [...byDay].map(([date, [t, followers]]) => ({ date, followers, end: t })),
    goal_series: goals.map(([date, followers]) => ({ date, followers })),
    view_series: series, events: cfg.events.filter(([d]) => d >= today),
  };
}

function watchlist(D) {
  const stats = Map.groupBy([...D.watch_stats].sort((a, b) => a.date < b.date ? -1 : 1), w => w.username);
  return [...D.watch].sort((a, b) => a.created - b.created).map(w => {
    const st = stats.get(w.username) || [], s = st.at(-1) || {}, old = st.length > 1 ? st[0] : null, f = s.followers;
    const reach = f && s.views_7d != null ? round(s.views_7d / f, 2) : null;
    return { ...w, date: s.date, followers: f, views_7d: s.views_7d, likes_7d: s.likes_7d, reposts_7d: s.reposts_7d, reach,
      growth: old?.followers && f ? f - old.followers : null, growth_days: old ? dayNo(s.date) - dayNo(old.date) : null, quiet: !!(f >= 5000 && reach != null && reach < .5) };
  });
}

/** 내가 단 답글. own은 내 글에 단 것이고, 나머지가 남의 글에 단 것이다. */
export function outgoing(D, now) {
  const rows = (D.outgoing || []).filter(r => !r.own), known = rows.filter(r => r.views != null), today = dayOf(now);
  const brief = rs => ({ n: rs.length, mean: rs.length ? Math.round(sum(rs.map(r => r.views)) / rs.length) : null, spread: rs.length ? round(100 * rs.filter(r => r.views >= SPREAD).length / rs.length) : null });
  const by = (name, f, order) => ({ name, rows: order.map(value => ({ value, ...brief(known.filter(r => f(r) === value)) })).filter(r => r.n) });
  const week = rows.filter(r => r.ts > now - 7 * DAY), views = rs => sum(rs.map(r => r.views || 0)), top = week.map(r => r.views || 0).sort((a, b) => b - a).slice(0, 5);
  const days = Map.groupBy(rows.filter(r => r.ts > now - 14 * DAY), r => dayOf(r.ts)), big = known.filter(r => r.views >= 1000);
  return {
    today: days.get(today)?.length ?? 0, today_views: views(days.get(today) ?? []), week: week.length, week_views: views(week), week_top: sum(top),
    days: [...days].map(([date, rs]) => ({ date, n: rs.length, views: views(rs) })).sort((a, b) => a.date < b.date ? 1 : -1),
    total: rows.length, ...brief(known), best: D.best || [], big: big.length, big_days: new Set(big.map(r => dayOf(r.ts))).size,
    patterns: known.length < 50 ? [] : [
      by('신분이 드러나는 말', r => r.who ? '있음' : '없음', ['있음', '없음']),
      by('글자 수', r => r.len <= 15 ? '15자 이하' : r.len <= 40 ? '16~40자' : r.len <= 80 ? '41~80자' : '81자 이상', ['15자 이하', '16~40자', '41~80자', '81자 이상']),
      by('단 시각', r => ['새벽', '아침', '점심', '오후', '저녁', '밤'][[6, 11, 14, 18, 21, 24].findIndex(h => (r.ts + KST) % DAY / HOUR < h)], ['아침', '점심', '오후', '저녁', '밤', '새벽'])]
  };
}

// 편성표에서 온 글은 메모가 올릴 시각으로 시작한다.
export const slot = i => +(/^(\d+)시/.exec(i.reason || '')?.[1] ?? NaN);

// 주제별 숫자는 대기 글감만 센다. 사용함·보류에만 있는 주제와 설정에서 뺀 옛 주제도 찾을 수 있다.
export function filterIdeas(ideas, topics, selected, query) {
  const counts = new Map(), name = i => i.topic || '미분류';
  let total = 0;
  for (const i of ideas) {
    const waiting = i.status === '대기' ? 1 : 0;
    total += waiting;
    counts.set(name(i), (counts.get(name(i)) || 0) + waiting);
  }
  const current = counts.has(selected) ? selected : '';
  const options = [['', `전체 · ${total}`]];
  for (const t of new Set([...topics, ...counts.keys()])) {
    if (counts.has(t)) options.push([t, `${t} · ${counts.get(t)}`]);
  }
  const norm = s => s.normalize('NFC').toLowerCase(), q = norm(query.trim());
  const list = ideas.filter(i => (!current || name(i) === current) &&
    (!q || norm([i.title, i.body, i.source].join(' ')).includes(q)));
  return { options, current, list, total };
}

/** 오늘 할 일. 지금 할 수 있는 첫 번째 일이 앞에 온다. */
export function agenda(S, now) {
  const { today } = S.overview, hour = (now + KST) % DAY / HOUR, ago = i => dayNo(today) - dayNo(i.due);
  const waiting = S.ideasManual ? [] : S.ideas.filter(i => i.status === '대기' && i.due);
  const due = waiting.filter(i => i.due === today), late = waiting.filter(i => i.due < today).reverse();
  const done = S.ideas.filter(i => i.status === '사용함' && i.due === today), live = S.posts.filter(p => dayOf(p.ts) === today);
  // 오늘 이미 올렸으면 밀린 글을 재촉하지 않는다
  if (!due.length && !done.length && !live.length && late.length) due.push(late.shift());
  const reserved = S.ideasManual ? [] : done.filter(i => !i.post_id && slot(i) + 1 >= hour);
  // 막 올렸다고 적은 글은 다음 수집 때 쓰레드의 글과 이어진다
  return { due, late, live, reserved, done: Math.max(live.length + reserved.length, done.length), next: waiting.find(i => i.due > today), ready: S.ideasManual ? S.ideas.filter(i => i.status === '대기' && i.body).length : waiting.filter(i => i.due >= today && i.body).length,
    until: last(waiting, i => i.body)?.due ?? null, now: due.find(i => !(slot(i) - 1 > hour)) || null, ago };
}

/** 올리는 방식을 바꾼 날(since) 뒤로 올린 글의 48시간 조회수. 판단 기준은 설정에서 정한 값이다. */
export function verdict(posts, trial) {
  if (!trial) return null;
  const done = posts.filter(p => !p.is_quote && p.measured - p.ts >= 40 * HOUR && dayOf(p.ts) >= trial.since).slice(0, 10);
  const mid = Math.round(median(done.map(p => viewsAt(p.curve, p.ts + 48 * HOUR))) ?? 0);
  return { ...trial, n: done.length, mid, fans: round(sum(done.map(p => p.fans || 0))), left: Math.max(0, 5 - done.length) };
}

/**
 * 첫 1시간이 빨랐던 글. 30시간이 지난 최근 글 30개에서 1시간 조회수 상위 1/3의 선(cut)을 긋고,
 * 그 선을 넘긴 글 n개 중 몇 개(hits)가 조회수 상위 1/3의 선(big)도 넘었는지 센다. 우연이면 셋 중 하나쯤이라 절반이 안 되면 알리지 않는다.
 */
export function early(posts) {
  const old = posts.filter(p => !p.is_quote && p.age_h >= 30 && p.at[1] != null && p.now.views != null).slice(0, 30), none = { list: [], n: 0 };
  if (old.length < 15) return none;
  const third = f => old.map(f).sort((a, b) => b - a)[Math.floor(old.length / 3) - 1], floor = v => { const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1); return Math.floor(v / k) * k; };
  const cut = Math.max(1, third(p => p.at[1])), big = floor(third(p => p.now.views)), fast = old.filter(p => p.at[1] >= cut), hits = fast.filter(p => p.now.views > big).length;
  if (hits * 2 < fast.length) return none;
  return { cut, big, n: fast.length, hits, list: posts.filter(p => !p.is_quote && p.age_h >= 1 && p.age_h < 6 && p.at[1] >= cut).sort((a, b) => b.at[1] - a.at[1]) };
}

export function build(D, now = D.now) {
  D.daily.sort((a, b) => a.date < b.date ? -1 : 1);
  const points = followerPoints(D), account = accountViews(D), { posts, steps } = enrich(D, now, points, account);
  const S = {
    ...D, now, posts, points, overview: overview(D, posts, points, now), channels: channels(posts, steps, account, now, 7), month: channels(posts, steps, account, now, 28),
    rising: posts.filter(p => p.boost >= 1.5 && p.now.views >= 100).sort((a, b) => b.boost - a.boost),
    early: early(posts),
    patterns: patterns(posts), experiments: experiments(D, posts), unanswered: unanswered(D, now), audience: audience(D), watch: watchlist(D),
    keywords: D.keywords.map(k => k.q), replied: outgoing(D, now), kinds: KINDS, topics: D.config.topics, categories: Object.keys(D.config.categories),
    ideas: [...D.ideas].sort((a, b) => (a.status !== '대기') - (b.status !== '대기') || !a.due - !b.due || (a.due || '').localeCompare(b.due || '') || (a.due ? (slot(a) || 0) - (slot(b) || 0) : 0) || b.id - a.id),
    scraps: [...D.scraps].sort((a, b) => b.id - a.id),
  };
  // 올린 지 두 달이 넘은 글 가운데 팔로워를 가장 많이 데려온 글
  S.classics = posts.filter(p => p.age_h > 60 * 24 && p.fans >= 5 && !p.is_quote && p.text).sort((a, b) => b.fans - a.fans).slice(0, 8);
  S.verdict = verdict(posts, D.config.trial);
  S.agenda = agenda(S, now);
  return S;
}
