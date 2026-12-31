/**
 * 새 팔로워가 어느 글과 답글에서 왔는지 나눈다. 모두 추정이다.
 *
 * 조회수 비율로만 나누면 조회 1천 회에 1명 오는 글과 10명 오는 글이 같은 시간에 있을 때 둘을 구별하지 못한다.
 * 그래서 글마다 "조회 하나가 팔로우로 이어지는 비율"을 따로 두고, 팔로우가 들어온 시각에 가장 잘 맞는 비율을 찾는다(EM).
 * 조회가 적은 글은 비율을 믿기 어려우므로 내 평균 쪽으로 당긴다.
 */
const HOUR = 3600, DAY = 86400;

// 재지 않은 동안 조회수가 쌓이는 모양. 바로 터지는 글과 늦게 퍼지는 글이 있어 몇 가지를 섞고 팔로우 시각에 맞는 쪽을 고른다.
const soon = h => t => -Math.expm1(-t / (h * HOUR)), later = h => t => 1 - Math.exp(-t / (h * HOUR)) * (1 + t / (h * HOUR));
const POST = [soon(3), later(3), later(8), soon(24)], REPLY = [soon(2), later(3), soon(12)];
const SPAN = 12 * DAY;     // 답글은 이 뒤로 거의 읽히지 않는다
const LOUD = 100;          // 조회가 이보다 적은 답글은 하나씩 따지지 않고 묶는다
const TRUST = 1;           // 글마다 평균 쪽으로 당기는 힘. 팔로워 몇 명어치로 볼지
const ROUNDS = 60;
const RECENT = 14 * DAY;   // 파일이 끝난 뒤의 맞팔은 파일의 마지막 두 주만큼 계속 온다고 본다

/** 시각 t까지 쌓인 조회수. 잰 값 사이는 shape 모양으로 채운다. */
function seen(points, t, shape) {
  let lo = 0, hi = points.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (points[mid][0] <= t) lo = mid + 1; else hi = mid; }
  if (!lo) return 0;
  if (lo === points.length) return points[lo - 1][1];
  const [t0, v0] = points[lo - 1], [t1, v1] = points[lo], at = x => shape(x - points[0][0]), span = at(t1) - at(t0);
  return v0 + Math.max(0, v1 - v0) * (span > 1e-6 ? (at(t) - at(t0)) / span : (t - t0) / (t1 - t0));
}

/**
 * 팔로워가 늘어난 때를 [시작, 끝, 인원, 내가 먼저 팔로우한 사람]으로 편다.
 * 내보낸 파일이 있는 동안은 한 시간 단위의 실제 기록을, 나머지는 팔로워 수가 늘어난 만큼을 쓴다.
 */
export function gains(points, arrivals) {
  const out = (arrivals?.hours || []).map(([h, n, back]) => [h * HOUR, (h + 1) * HOUR, n - back, back]);
  const from = out[0]?.[0] ?? Infinity, until = out.at(-1)?.[1] ?? -Infinity;
  let a = points[0];
  for (const b of points.slice(1)) {
    if (b[0] - a[0] < HOUR && b !== points.at(-1)) continue;
    // 파일이 끝난 시각에 걸친 구간은 파일에 이미 있는 만큼 뺀다
    if (b[0] > until || b[0] <= from) {
      const had = out.reduce((s, x) => s + (x[3] != null && x[0] >= a[0] && x[1] <= b[0] ? x[2] + x[3] : 0), 0);
      if (b[1] - a[1] - had > 0) out.push([Math.max(a[0], b[0] > until ? until : a[0]), b[0], b[1] - a[1] - had]);
    }
    a = b;
  }
  return out.sort((x, y) => x[0] - y[0]);
}

/**
 * posts는 curve와 follows(앱에서 본 값)를 가진 글, replies는 남의 글에 단 답글, account는 계정 전체 조회수를 주는 함수.
 * byPost는 글마다 데려온 사람, steps는 [시작, 끝, 글, 답글, 그 밖], stale은 앱에서 적은 값보다 훨씬 늘어난 글이다.
 */
export function credit(posts, points, account, { replies = [], arrivals = null } = {}) {
  const bins = gains(points, arrivals);
  const start = Math.min(points[0]?.[0] ?? Infinity, bins[0]?.[0] ?? Infinity), end = Math.max(points.at(-1)?.[0] ?? -Infinity, bins.at(-1)?.[1] ?? -Infinity);
  if (!bins.length) return { byPost: new Map(), steps: [], stale: new Set() };

  // parts는 글이나 답글의 모양 하나. hits[구간]에는 [parts 번호, 그동안의 조회수]를 담는다.
  const parts = [], hits = bins.map(() => []), quiet = bins.map(() => 0);
  const put = (owner, kind, curve, shapes, last) => shapes.forEach(shape => {
    const all = seen(curve, end, shape) - seen(curve, start, shape), k = parts.length;
    if (!(all > 0)) return;
    parts.push({ owner, kind, all, share: 1 / shapes.length });
    let i = 0, j = bins.length;
    while (i < j) { const mid = (i + j) >> 1; if (bins[mid][1] <= curve[0][0]) i = mid + 1; else j = mid; }
    for (; i < bins.length && bins[i][0] < last; i++) { const v = seen(curve, bins[i][1], shape) - seen(curve, bins[i][0], shape); if (v > .01) hits[i].push([k, v]); }
  });
  posts.forEach((p, i) => put(i, 0, p.curve, POST, Infinity));
  const heard = replies.filter(r => r.views > 0 && r.ts < end);
  let hush = 0;
  heard.forEach(r => {
    const curve = [[r.ts, 0], [r.ts + SPAN, r.views]];
    if (r.views >= LOUD) return put(null, 1, curve, REPLY, r.ts + SPAN);
    hush += seen(curve, end, REPLY[2]) - seen(curve, start, REPLY[2]);
    bins.forEach(([a, b], i) => { if (b > r.ts && a < r.ts + SPAN) quiet[i] += seen(curve, b, REPLY[2]) - seen(curve, a, REPLY[2]); });
  });
  // 답글을 모으지 않은 계정은 글로 설명되지 않는 조회수를 답글 몫으로 본다
  if (!heard.length) bins.forEach(([a, b], i) => { const v = account(a, b) - posts.reduce((s, p) => s + seen(p.curve, b, POST[2]) - seen(p.curve, a, POST[2]), 0); if (v > 0) { quiet[i] = v; hush += v; } });

  // 파일이 끝난 뒤에는 누가 맞팔인지 알 수 없다. 최근 속도만큼은 글이 데려온 사람에서 뺀다.
  const filed = arrivals?.hours || [], until = filed.length ? (filed.at(-1)[0] + 1) * HOUR : Infinity;
  const mutual = filed.reduce((s, [h, , back]) => s + (h * HOUR >= until - RECENT ? back : 0), 0) / (RECENT / HOUR);

  const total = bins.reduce((s, b) => s + b[2], 0), sizes = [0, hush], hours = Math.max(1, (end - start) / HOUR);
  for (const p of parts) sizes[p.kind] += p.all;
  let mean, rate, idle, got, spread;
  const solve = known => {
    mean = [.6, .3].map((k, i) => sizes[i] ? k * total / sizes[i] : 0);
    idle = .1 * total / hours;
    rate = parts.map(p => mean[p.kind]);
    for (let round = 0; round < ROUNDS; round++) {
      got = new Float64Array(parts.length); spread = [];
      let rest = 0, hushed = 0;
      bins.forEach(([a, b, n], i) => {
        const back = a >= until ? mutual * (b - a) / HOUR : 0, base = idle * (b - a) / HOUR, low = mean[1] * quiet[i];
        let z = back + base + low;
        for (const [k, v] of hits[i]) z += rate[k] * v;
        const by = [0, z ? n * low / z : 0, z ? n * (back + base) / z : n];
        rest += z ? n * base / z : n; hushed += by[1];
        if (z) for (const [k, v] of hits[i]) { const x = n * rate[k] * v / z; got[k] += x; by[parts[k].kind] += x; }
        spread.push(by);
      });
      idle = rest / hours;
      const sums = [0, hushed];
      parts.forEach((p, k) => { sums[p.kind] += got[k]; });
      mean = sums.map((s, i) => sizes[i] ? Math.max(1e-9, s / sizes[i]) : 0);
      rate = parts.map((p, k) => known.has(p.owner) ? posts[p.owner].follows * p.share / p.all : (got[k] + TRUST * p.share) / (p.all + TRUST * p.share / mean[p.kind]));
    }
    const each = new Float64Array(posts.length);
    parts.forEach((p, k) => { if (p.owner != null) each[p.owner] += got[k]; });
    return each;
  };
  let each = solve(new Set());
  // 앱에서 본 값은 적은 때의 값이다. 실제 기록이 그보다 훨씬 많이 들어왔다고 하면 그 뒤에 더 퍼진 글로 본다.
  const noted = posts.flatMap((p, i) => p.follows != null ? [i] : []), old = new Set(arrivals ? noted.filter(i => each[i] - posts[i].follows > 3 * Math.sqrt(each[i]) + 3) : []);
  if (noted.length > old.size) each = solve(new Set(noted.filter(i => !old.has(i))));

  // 팔로워를 기록하기 전에 조회수 대부분이 나온 글은 추정할 수 없다
  const byPost = new Map(posts.flatMap((p, i) => seen(p.curve, start, POST[2]) <= p.curve.at(-1)[1] / 2 && p.curve.length > 1 && p.ts < end ? [[p.id, each[i]]] : []));
  return { byPost, steps: bins.map(([a, b, , back], i) => [a, b, spread[i][0], spread[i][1], spread[i][2] + (back || 0)]), stale: new Set([...old].map(i => posts[i].id)) };
}
