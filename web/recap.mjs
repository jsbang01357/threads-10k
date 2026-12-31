/** 내 쓰레드 결산. 기간을 고르고 1080x1350 그림을 그린다. 숫자는 화면이 가진 기록(S)과 서버가 센 값(R)에서만 가져온다. */
import { DAY, dayNo, dayOf, dayStart, followerPoints, shift } from './analytics.mjs';
import { gains } from './credit.mjs';

const plain = (x, ...v) => Array.isArray(x) ? String.raw({ raw: x }, ...v) : x, _ = (...a) => (globalThis._ ?? plain)(...a);
const num = v => Number(v).toLocaleString('en-US'), md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`, sum = a => a.reduce((x, y) => x + y, 0);
const W = 1080, H = 1350, INK = '#18214f', CREAM = '#fff7e0', PALE = '#e9e6ea', L2 = '#c0c7f2', SKY = '#8d9ae6', BLUE = '#4b5bbd', DEEP = '#28347f', PINK = '#ffa3bd', GOLD = '#ffdb70', HOT = '#e0356c';

/** 고를 수 있는 기간. 해마다 하나, 기록이 있는 달마다 하나. 새 기간이 앞에 온다. */
export function periods(S) {
  const today = dayOf(S.now), first = [...S.posts.map(p => dayOf(p.ts)), today].sort()[0], out = [];
  for (let y = +today.slice(0, 4); y >= +first.slice(0, 4); y--) out.push({ key: String(y), from: `${y}-01-01`, to: `${y}-12-31` });
  for (let m = today.slice(0, 7); m >= first.slice(0, 7); m = shift(m + '-01', -1).slice(0, 7)) out.push({ key: m, from: m + '-01', to: shift(shift(m + '-01', 31).slice(0, 7) + '-01', -1) });
  return out.map(p => ({ ...p, end: p.to < today ? p.to : today }));
}
/** 12월 중순부터 1월 중순까지는 한 해를, 다른 때는 이번 달을 먼저 보여 준다 */
export function usual(list, today) {
  const y = +today.slice(0, 4), md = today.slice(5), key = md >= '12-15' ? String(y) : md <= '01-15' ? String(y - 1) : today.slice(0, 7);
  return (list.find(p => p.key === key) ?? list.find(p => p.key === today.slice(0, 7))).key;
}
export const periodName = key => key.length === 4 ? _`${key}년` : _`${key.slice(0, 4)}년 ${+key.slice(5)}월`;
export const heading = (key, today) => key === today.slice(0, 4) ? _('올해\n쓰레드에\n한 짓') : key.length === 4 ? _`${key}년\n쓰레드에\n한 짓` : _`${+key.slice(5)}월에\n쓰레드에서\n한 짓`;

/** 기간 안의 글, 하루 활동, 새 팔로워를 센다 */
export function count(S, D, R, period) {
  const { from, end } = period, a = dayStart(from), b = dayStart(end) + DAY;
  const posts = S.posts.filter(p => p.ts >= a && p.ts < b).map(p => ({ id: p.id, day: dayOf(p.ts), views: p.now.views || 0, title: (p.text || '').split('\n').find(t => t.trim())?.trim() || _('(글 없음)') }));
  const wrote = {}, came = {};
  for (const p of posts) wrote[p.day] = (wrote[p.day] || 0) + 1;
  const points = followerPoints(D);
  // 하루를 넘는 구간은 걸친 날에 고르게 나눈다
  for (const [t0, t1, n, back = 0] of gains(points, S.arrivals)) for (let d = dayOf(t0); d <= dayOf(t1 - 1); d = shift(d, 1)) if (d >= from && d <= end)
    came[d] = (came[d] || 0) + (n + back) * (Math.min(t1, dayStart(d) + DAY) - Math.max(t0, dayStart(d))) / (t1 - t0);
  const active = [...Object.keys(wrote), ...Object.keys(R.replies.days)].sort(), start = period.key.length === 4 && active[0] > from ? active[0] : from;
  const days = Array.from({ length: dayNo(end) - dayNo(start) + 1 }, (_x, i) => { const d = shift(start, i); return { d, posts: wrote[d] || 0, replies: R.replies.days[d] || 0, came: Math.round(came[d] || 0) }; });
  return { posts: posts.sort((x, y) => y.views - x.views), days, ahead: Math.max(0, dayNo(period.to) - dayNo(end)), views: sum(posts.map(p => p.views)) + R.replies.views,
    followers: end === dayOf(S.now) ? S.overview.followers : points.filter(p => p[0] < b + DAY / 2).at(-1)?.[1] ?? null };
}

/** 원을 가운데로 모은다. 큰 원부터 이미 놓인 두 원에 닿는 자리 가운데 가장 안쪽을 고른다. */
export function pack(radii) {
  const out = [];
  for (const r of radii) {
    let best = null, far = Infinity;
    const free = (x, y) => out.every(c => (c.x - x) ** 2 + (c.y - y) ** 2 >= (c.r + r - 1e-6) ** 2);
    if (!out.length) best = [0, 0];
    else if (out.length === 1) best = [out[0].r + r, 0];
    for (let i = 0; i < out.length && out.length > 1; i++) for (let j = i + 1; j < out.length; j++) {
      const p = out[i], q = out[j], dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy, ra = p.r + r, rb = q.r + r;
      if (d2 > (ra + rb) ** 2) continue;
      const d = Math.sqrt(d2), k = (ra * ra - rb * rb + d2) / (2 * d), h2 = ra * ra - k * k;
      if (h2 < 0) continue;
      const h = Math.sqrt(h2);
      for (const s of [-1, 1]) {
        const x = p.x + (dx * k + s * dy * h) / d, y = p.y + (dy * k - s * dx * h) / d, m = x * x + y * y;
        if (m < far && free(x, y)) { far = m; best = [x, y]; }
      }
    }
    out.push({ x: best[0], y: best[1], r });
  }
  return out;
}

let ready;
/** 제목 글꼴(Black Han Sans, OFL)은 이 화면에서만 받는다 */
export const fonts = () => ready ??= Promise.all([['bhs-ko', 'U+3131-318E,U+AC00-D7A3'], ['bhs', 'U+0-FF,U+2000-206F']].map(async ([f, unicodeRange]) => document.fonts.add(await new FontFace('Recap', `url(/${f}.woff2)`, { unicodeRange }).load()))).catch(() => { ready = null; });

function sheet(bg, ink, me, note) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  const font = (size, bold) => { c.font = bold ? `400 ${size}px Recap,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif` : `600 ${size}px -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif`; };
  const text = (t, x, y, size, color = ink, { bold = false, align = 'left', most = Infinity } = {}) => {
    c.fillStyle = color; c.textAlign = align; font(size, bold);
    let s = String(t);
    if (c.measureText(s).width > most) { const g = [...s]; while (g.length && c.measureText(g.join('') + '…').width > most) g.pop(); s = g.join('').trimEnd() + '…'; }
    c.fillText(s, x, y);
    return c.measureText(s).width;
  };
  const box = (x, y, w, h, r, color) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
  const dot = (x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill(); };
  /** 줄마다 폭에 맞춰 줄인 굵은 제목. 마지막 줄의 아래쪽 자리를 돌려준다. */
  const title = (t, size = 104, top = 72, color = ink) => {
    const lines = t.split('\n').slice(0, 4);
    font(size, true);
    const fit = Math.min(size, ...lines.map(l => size * 960 / Math.max(1, c.measureText(l).width)));
    lines.forEach((l, i) => text(l, 60, top + fit * (.88 + i * 1.08), fit, color, { bold: true }));
    return top + fit * (.88 + (lines.length - 1) * 1.08);
  };
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  c.globalAlpha = .78;
  if (me) text('@' + me, 60, 1306, 22);
  text(note, 1020, 1306, 22, ink, { align: 'right' });
  c.globalAlpha = 1;
  return { canvas, c, font, text, box, dot, title };
}

/** 그림 목록 [{ key, name, alt, draw }]. 기록이 없는 장은 뺀다. */
export function cards({ S, R, data, period, title, asof, names = true }) {
  const { posts, days, ahead, views, followers } = data, me = S.me, rep = R.replies, span = `${md(days[0].d)}~${md(days.at(-1).d)}`, out = [], add = (key, name, alt, draw) => out.push({ key, name, alt, draw });
  const now = _`${asof} 기준`, best = (a, f) => a.reduce((x, y) => f(y) > f(x) ? y : x);

  add('cover', _('표지'), _`${title.replace(/\n/g, ' ')}. 글 ${num(posts.length)}개, 답글 ${num(rep.total)}개, 조회수 ${num(views)}회`, () => {
    const p = sheet(INK, CREAM, me, _('막대 하나가 하루치 답글, 조회수는 글+답글')), w = W / days.length, top = Math.max(1, ...days.map(d => d.replies)), gap = Math.min(2, w * .15);
    p.text(_`${periodName(period.key)} 쓰레드 결산`, 60, 100, 32);
    days.forEach((d, i) => p.box(i * w + gap / 2, 1246 - Math.max(4, d.replies / top * 380), w - gap, Math.max(4, d.replies / top * 380), 2, d.replies === top ? PINK : SKY));
    p.title(title, 158, 122);
    const big = v => v >= 1e4 && globalThis.LANG !== 'en' ? num(Math.round(v / 1e4)) + '만' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e4 ? num(Math.round(v / 1e3)) + 'K' : num(v);
    [[num(posts.length), _('올린 글')], [num(rep.total), _('단 답글')], [big(views), _('조회수(약)')], followers != null && [num(followers), _('팔로워')]].filter(Boolean).forEach(([v, l], i) => { p.text(v, 60 + i * 240, 752, 66, CREAM, { bold: true, most: 230 }); p.text(l, 60 + i * 240, 798, 26); });
    return p.canvas;
  });

  if (posts.length > 1) add('posts', _('올린 글'), _`글 ${num(posts.length)}개를 조회수에 따라 크기가 다른 원으로 그린 그림`, () => {
    const p = sheet(CREAM, INK, me, now), shown = posts.slice(0, 300), most = Math.max(1, shown[0].views), spots = pack(shown.map(x => Math.max(.04, Math.sqrt(x.views / most)) * 100 + 2));
    p.title(_`글 ${num(posts.length)}개를 올림`);
    p.text(posts.length > 300 ? _('원 하나가 글 하나, 많이 본 300개') : _('원 하나가 글 하나, 클수록 많이 본 글'), 60, 226, 32);
    const reach = Math.max(...spots.map(s => Math.hypot(s.x, s.y) + s.r)), k = Math.min(478 / reach, 2.6);
    spots.forEach((s, i) => {
      const v = shown[i].views, x = 540 + s.x * k, y = 765 + s.y * k, r = (s.r - 2) * k, share = v / most, dark = i > 0 && share > .2;
      p.dot(x, y, r, !i ? PINK : share > .6 ? DEEP : share > .2 ? BLUE : share > .07 ? SKY : L2);
      if (r < 52) return;
      // 첫 줄을 원 안에 세 줄까지 나누어 적는다
      const size = Math.min(34, Math.max(19, r / 4.6)), wide = r * 1.5, lines = [''], ink = dark ? '#fff' : INK;
      p.font(size);
      for (const g of [...shown[i].title]) {
        const line = lines.at(-1), space = line.lastIndexOf(' ');
        if (p.c.measureText(line + g).width > wide) {
          if (lines.length === 3) { lines[2] = [...line].slice(0, -1).join('') + '…'; break; }
          const tail = g !== ' ' && space > line.length * .35 ? line.slice(space + 1) : '';  // 낱말 가운데보다 띄어 쓴 자리에서 끊는다
          if (tail) lines[lines.length - 1] = line.slice(0, space);
          lines.push(tail);
        }
        if (lines.at(-1) || g !== ' ') lines[lines.length - 1] += g;
      }
      const more = r > 90, y0 = y - (lines.length - 1 + (more ? 1.1 : 0)) * size * .62 + size * .35;
      lines.forEach((l, j) => p.text(l.trim(), x, y0 + j * size * 1.24, size, ink, { align: 'center' }));
      if (more) p.text(num(v), x, y0 + lines.length * size * 1.24 + 6, 26, ink, { align: 'center', bold: true });
    });
    return p.canvas;
  });

  if (posts.length > 2 && posts[0].views) add('top', _('많이 본 글'), posts.slice(0, 10).map((x, i) => `${i + 1}. ${x.title} ${num(x.views)}`).join('\n'), () => {
    const p = sheet(INK, CREAM, me, now), t = posts.slice(0, 10), all = sum(posts.map(x => x.views));
    p.title(_`많이 본 글 ${t.length}개`);
    p.text(_`이 ${t.length}개가 글 조회수의 ${Math.round(100 * sum(t.map(x => x.views)) / all)}%`, 60, 226, 32);
    t.forEach((x, i) => { const y = 342 + i * 91; p.text(`${i + 1}. ${x.title}`, 60, y, 31, CREAM, { most: 770 }); p.text(num(x.views), 1020, y, 31, CREAM, { align: 'right' }); p.box(60, y + 18, Math.max(6, x.views / t[0].views * 960), 22, 4, i ? SKY : PINK); });
    return p.canvas;
  });

  const busy = days.filter(d => d.posts + d.replies > 0).length;
  if (busy > 1) add('grass', _('잔디'), _`${days.length}일 가운데 ${busy}일 활동`, () => {
    // 끝나지 않은 달은 남은 날을 빈 칸으로 보여 준다
    const p = sheet(CREAM, INK, me, _`한 칸이 하루(글+답글), ${span}`), left = period.key.length === 4 ? 0 : ahead, all = [...days, ...Array.from({ length: left }, (_x, i) => ({ d: shift(days.at(-1).d, i + 1), later: true }))];
    const cols = Math.ceil(Math.sqrt(all.length)), rows = Math.ceil(all.length / cols), step = 950 / cols, z = step * .92, y0 = 206 + (950 - rows * step) / 2, some = days.map(d => d.posts + d.replies).filter(Boolean).sort((a, b) => a - b), cut = q => some[Math.floor((some.length - 1) * q)];
    p.title(_('잔디 정사각형에 쑤셔넣음'), 88);
    all.forEach((d, i) => {
      const x = 65 + (i % cols) * step, y = y0 + Math.floor(i / cols) * step, v = d.later ? 0 : d.posts + d.replies, level = !v ? 0 : v <= cut(.25) ? 1 : v <= cut(.5) ? 2 : v <= cut(.8) ? 3 : 4;
      if (d.later) { p.c.strokeStyle = SKY; p.c.lineWidth = 3; p.c.setLineDash([7, 6]); p.c.beginPath(); p.c.roundRect(x + 1.5, y + 1.5, z - 3, z - 3, z * .13); p.c.stroke(); p.c.setLineDash([]); }
      else p.box(x, y, z, z, z * .13, [PALE, L2, SKY, BLUE, DEEP][level]);
      if (!i || d.d.endsWith('-01') || cols < 7) p.text(cols < 7 && i && !d.d.endsWith('-01') ? +d.d.slice(8) : md(d.d), x + z / 2, y + z / 2 + z * .11, Math.min(34, z * .33), level > 2 ? '#fff' : INK, { align: 'center' });
    });
    p.text(busy === days.length ? _`${days.length}일 개근함` : _`${days.length}일 중에 ${busy}일 출석함`, 540, 1226, 46, INK, { bold: true, align: 'center' });
    return p.canvas;
  });

  if (rep.total > 20) {
    add('replies', _('답글'), _`답글 ${num(rep.total)}개. 내 글에 ${num(rep.own)}개, 남의 글에 ${num(rep.total - rep.own)}개`, () => {
      const p = sheet(INK, CREAM, me, now), unit = Math.max(1, Math.ceil(rep.total / 8000)), hue = [SKY, GOLD, '#ff6f9c', CREAM, '#7ddcc0', '#ffb37a'];
      const byMonth = {};
      for (const d of days) byMonth[d.d.slice(0, 7)] = (byMonth[d.d.slice(0, 7)] || 0) + d.replies;
      const parts = period.key.length === 4 && Object.values(byMonth).filter(Boolean).length > 1 ? Object.entries(byMonth).filter(x => x[1]).map(([m, v]) => [_`${+m.slice(5)}월`, v]) : [[_('내 글에'), rep.own], [_('남의 글에'), rep.total - rep.own]].filter(x => x[1]);
      const dots = parts.flatMap(([, v], i) => Array(Math.max(1, Math.round(v / unit))).fill(hue[i % hue.length])), rows = [[]], legend = (parts.forEach(([l, v], i) => { p.font(29); const wide = p.c.measureText(`${l} ${num(v)}`).width + 74, used = sum(rows.at(-1).map(x => x.wide)); if (used + wide > 1000) rows.push([]); rows.at(-1).push({ t: `${l} ${num(v)}`, wide, i }); }), rows.length), tall = 880 - legend * 50;
      let cols = 12;
      while (Math.ceil(dots.length / cols) * 960 / cols * .88 > tall) cols++;
      const s = 960 / cols;
      p.title(_`답글 ${num(rep.total)}개 달았음`);
      p.text(unit > 1 ? _`점 하나가 답글 ${unit}개` : _('점 하나가 답글 하나'), 60, 226, 32);
      dots.forEach((color, i) => p.dot(60 + (i % cols + .5) * s, 262 + (Math.floor(i / cols) + .5) * s * .88, s * .34, color));
      const y = 262 + Math.ceil(dots.length / cols) * s * .88 + 52;
      rows.forEach((row, k) => { let x = 60; for (const it of row) { p.dot(x + 12, y + k * 50 - 10, 12, hue[it.i % hue.length]); p.text(it.t, x + 34, y + k * 50, 29); x += it.wide; } });
      if (period.key.length === 4) p.text(_`내 글에 ${num(rep.own)}개, 남의 글에 ${num(rep.total - rep.own)}개`, 60, y + legend * 50 + 12, 32, PINK);
      return p.canvas;
    });
    const top = Math.max(...rep.hours), at = rep.hours.indexOf(top), call = at < 6 ? _`새벽 ${at || 12}시` : at < 12 ? _`아침 ${at}시` : at < 18 ? _`낮 ${at === 12 ? 12 : at - 12}시` : _`밤 ${at - 12}시`;
    add('hours', _('시간대'), _`답글을 가장 많이 단 시간은 ${call}, ${num(top)}개`, () => {
      const p = sheet(SKY, INK, me, _`시간대별 답글 수, ${now}`), cx = 540, cy = 790, r0 = 130, r1 = 400;
      p.title(_`${call}에\n제일 떠들었음`);
      p.text(_`그 한 시간에만 답글 ${num(top)}개`, 60, 338, 32);
      rep.hours.forEach((v, i) => {
        const a = (i / 24 - .25) * 2 * Math.PI, b = ((i + .86) / 24 - .25) * 2 * Math.PI, r = r0 + (r1 - r0) * v / top, m = (a + b) / 2;
        if (v) { p.c.fillStyle = v === top ? GOLD : DEEP; p.c.beginPath(); p.c.arc(cx, cy, r, a, b); p.c.arc(cx, cy, r0, b, a, true); p.c.fill(); }
        p.text(_`${i}시`, cx + (r + 34) * Math.cos(m), cy + (r + 34) * Math.sin(m) + 9, 26, v ? INK : CREAM, { align: 'center' });
      });
      p.text(_('하루 평균'), cx, cy - 6, 28, INK, { align: 'center' });
      p.text(_`${num(Math.round(rep.total / days.length))}개`, cx, cy + 54, 60, INK, { bold: true, align: 'center' });
      return p.canvas;
    });
  }

  const said = [...R.words].sort((a, b) => b[1] - a[1]);
  if (said.length > 1) add('words', _('말버릇'), said.map(([w, v]) => _`${w} ${num(v)}번`).join(', '), () => {
    const p = sheet(CREAM, INK, me, _`답글 ${num(rep.total)}개 기준, ${span}`), own = said.filter(([w]) => !['ㅋ', 'ㅎ', 'ㅠ', '감사'].includes(w)), head = [...own.slice(-1), ...own.slice(0, -1), ...said.filter(x => !own.includes(x))].slice(0, 2);
    p.title(head.map(([w, v]) => _`${w} ${num(v)}번`).join('\n'));
    // 한 번 적을 때마다 몇 번을 뜻하는지는 다 적었을 때 자리에 맞는 값으로 고른다
    const lay = unit => said.map(([w, v]) => { p.font(24); const one = p.c.measureText(w.length > 1 ? w + ' ' : w).width, per = Math.max(1, Math.floor(730 / one)), k = Math.max(1, Math.round(v / unit)); return { w, v, per, k, tall: Math.max(92, Math.ceil(k / per) * 31 + 18) }; });
    const unit = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 250, 500, 1000, 5000].find(u => sum(lay(u).map(x => x.tall)) < 860) ?? 1e4;
    p.text(_`답글에 친 글자를 세어 봄. 하나 찍힐 때마다 ${num(unit)}번`, 60, 338, 32);
    let y = 392;
    for (const x of lay(unit)) {
      p.text(x.w, 60, y + 36, 42, INK, { bold: true, most: 210 }); p.text(_`${num(x.v)}번`, 60, y + 70, 25);
      for (let i = 0; i < x.k; i += x.per) p.text((x.w.length > 1 ? x.w + ' ' : x.w).repeat(Math.min(x.per, x.k - i)), 290, y + 24 + i / x.per * 31, 24, own.some(o => o[0] === x.w) ? HOT : BLUE);
      y += x.tall;
    }
    return p.canvas;
  });

  const joined = sum(days.map(d => d.came));
  const crowd = followers != null ? _`팔로워 ${num(followers)}명` : _`새 팔로워 ${num(joined)}명`;
  if (joined > 0) add('followers', _('팔로워'), _`${crowd}. 하루에 가장 많이 온 날은 ${md(best(days, d => d.came).d)}`, () => {
    const p = sheet(CREAM, INK, me, _`늘어난 날만 셈, ${span}`), w = 960 / days.length, top = Math.max(...days.map(d => d.came)), tall = 740, y0 = 1160;
    p.title(crowd);
    p.text(_('하루에 몇 분씩 오셨는지'), 60, 226, 32);
    days.forEach((d, i) => d.came && p.box(60 + i * w + w * .08, y0 - d.came / top * tall, w * .84, d.came / top * tall, 2, d.came === top ? PINK : BLUE));
    p.box(60, y0, 960, 2, 0, INK);
    const marks = [];
    for (const [i, d] of days.map((d, i) => [i, d]).sort((a, b) => b[1].came - a[1].came)) { if (marks.length === 4) break; if (d.came > top * .1 && marks.every(m => Math.abs(m - i) * w > 150)) marks.push(i); }
    for (const i of marks) { const x = Math.min(950, Math.max(130, 60 + (i + .5) * w)), y = y0 - days[i].came / top * tall; p.text(`+${num(days[i].came)}`, x, y - 18, 34, INK, { bold: true, align: 'center' }); p.text(md(days[i].d), x, y - 56, 25, INK, { align: 'center' }); }
    const gap = Math.ceil(days.length / 6);
    days.forEach((d, i) => i % gap === 0 && p.text(md(d.d), Math.min(985, Math.max(95, 60 + (i + .5) * w)), y0 + 40, 25, INK, { align: 'center' }));
    return p.canvas;
  });

  if (followers >= 100) add('thanks', _('감사합니다'), _`팔로워 ${num(followers)}명에게 감사합니다`, () => {
    const p = sheet(INK, CREAM, me, now), unit = Math.ceil(followers / 5000), want = Math.max(600, Math.round(followers / unit)), exact = followers >= 600;
    const pad = document.createElement('canvas'); pad.width = 960; pad.height = 800;
    const c = pad.getContext('2d', { willReadFrequently: true });
    c.font = '400 430px Recap,sans-serif'; c.textAlign = 'center';
    _('감사\n합니다').split('\n').forEach((t, i) => { const wide = c.measureText(t).width; c.save(); c.translate(480, i ? 745 : 360); c.scale(Math.min(1.12, (i ? 950 : 900) / wide), 1); c.fillText(t, 0, 0); c.restore(); });
    const im = c.getImageData(0, 0, 960, 800).data, on = (x, y) => im[(Math.round(y) * 960 + Math.round(x)) * 4 + 3] > 128;
    const grid = g => { const o = []; for (let y = 2, r = 0; y < 798; y += g * .866, r++) for (let x = 2 + (r % 2) * g / 2; x < 958; x += g) if (on(x, y)) o.push([x, y]); return o; };
    let lo = 4, hi = 40;  // 점이 모자라지 않는 가장 넓은 간격
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (grid(m).length >= want) lo = m; else hi = m; }
    const spots = grid(lo), extra = spots.length - want;
    for (let i = 0; i < extra; i++) spots.splice(Math.floor((i + .5) * spots.length / extra), 1);
    p.text(!exact ? _`팔로워 ${num(followers)}분 모두` : unit > 1 ? _`점 하나가 팔로워 ${unit}분, 모두 ${num(followers)}분` : _`점 하나가 팔로워 한 분, 모두 ${num(followers)}분`, 60, 112, 40);
    for (const [x, y] of spots) p.dot(60 + x, 208 + y, lo * .41, GOLD);
    [[_`${num(R.received.n)}개`, _('제 글에 남겨 주신 댓글')], [_`${num(R.received.people)}명`, _('댓글 써 주신 분')]].forEach(([v, l], i) => { if (R.received.n) { p.text(v, 60 + i * 480, 1140, 68, CREAM, { bold: true }); p.text(l, 60 + i * 480, 1186, 26); } });
    return p.canvas;
  });

  if (names) for (const from of [0, 100]) {
    const list = R.pals.slice(from, from + 100);
    if (list.length < 10) break;
    add('pals' + (from ? 2 : ''), from ? _('댓글 친구 2') : _('댓글 친구'), list.join(', '), () => {
      const p = sheet(from ? CREAM : SKY, INK, me, _`서로 댓글을 주고받은 계정, ${now}`);
      p.title(from ? _('여기도\n감사한 분들') : _('덕분에 혼잣말이\n아니었음'));
      p.text(from ? _`많이 주고받은 순서로 101번째부터 ${from + list.length}번째까지` : _('댓글을 제일 많이 주고받은 분들. 감사합니다'), 60, 338, 32);
      const lay = z => { const rows = [[]]; let used = 0, y = 0; for (const [i, u] of list.entries()) { const size = z * (from ? 1 : Math.max(1, 1.95 - Math.sqrt(i) * .13)); p.font(size); const w = p.c.measureText(u).width; if (used && used + w + 18 > 960) { y += rows.at(-1)[0].size * 1.32; rows.push([]); used = 0; } rows.at(-1).push({ u, w, size, i }); used += w + 18; } return { rows, tall: y + rows.at(-1)[0].size * 1.32 }; };
      let z = 60;
      while (z > 12 && (lay(z).tall > 850 || lay(z).rows.flat().some(x => x.w > 960))) z -= .5;
      const { rows, tall } = lay(z), air = rows.length > 1 ? Math.min(14, (860 - tall) / (rows.length - 1)) : 0;
      let y = 385;
      for (const [k, row] of rows.entries()) { const room = 960 - sum(row.map(x => x.w)), g = row.length > 1 && k < rows.length - 1 ? room / (row.length - 1) : 18; let x = 60; for (const it of row) { p.text(it.u, x, y + row[0].size, it.size, !from && it.i % 3 === 0 ? CREAM : INK); x += it.w + g; } y += row[0].size * 1.32 + air; }
      return p.canvas;
    });
  }
  return out;
}
