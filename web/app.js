'use strict';
// 외부에서 온 글이 섞이므로 화면에는 textContent로만 넣는다.
const $ = (s, r = document) => r.querySelector(s);
const SVG = 'http://www.w3.org/2000/svg';
function put(el, attrs, kids) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c);
  return el;
}
const h = (tag, attrs, ...kids) => {
  const el = document.createElement(tag);
  const { value, ...rest } = attrs || {};
  put(el, rest, kids);
  if (value != null) el.value = value;
  return el;
};
const s = (tag, attrs, ...kids) => put(document.createElementNS(SVG, tag), attrs, kids);
const n = v => v == null ? _('없음') : Number(v).toLocaleString(LOCALE);
const short = v => v < 10000 ? n(v) : LANG === 'en' ? (v / 1000).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + 'K' : (v / 10000).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + '만';
const pct = v => v == null ? _('없음') : v + '%';
const plus = v => (v > 0 ? '+' : '') + n(v);
const clock = () => Math.floor(Date.now() / 1000);
const when = ts => new Date(ts * 1000).toLocaleString(LOCALE, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
const ago = ts => {
  const m = Math.floor((clock() - ts) / 60);
  return m < 1 ? _('방금') : m < 60 ? _`${m}분 전` : m < 1440 ? _`${Math.floor(m / 60)}시간 전` : m < 10080 ? _`${Math.floor(m / 1440)}일 전` : md(A.dayOf(ts));
};
const md = d => { const [, m, day] = d.split('-'); return `${+m}/${+day}`; };
const line = (t, k = 80) => { t = (t || '').replace(/\s+/g, ' ').trim(); const cut = [...t]; return cut.length > k ? cut.slice(0, k).join('') + '…' : t || _('(글 없음)'); };
const safe = u => /^https?:\/\//.test(u || '') ? u : null;
const ext = (url, label, cls) => safe(url) ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', class: cls }, label) : null;

/* ---------- 자료 ---------- */

// A와 C는 계산 모듈, D는 받은 표, S는 화면에 쓸 값
let A, C, G, Say, U, Cards, D = { replies: [] }, S, loaded = 0;
let ideaTopic = '', ideaQuery = '', ideaPick = false, ideaSelected = new Set();
let postSort = 'ts', postCount = 20, memo = '', pace, written = { q: {} };
const rebuild = () => { S = C.guide(A.build(D, clock())); };

async function api(path, body) {
  let r, d;
  try {
    r = await fetch('/api/' + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    d = await r.json();
  } catch { throw Error(r ? _('서버가 답하지 못했습니다. 조금 뒤에 다시 시도해 주세요.') : _('연결하지 못했습니다. 인터넷 연결을 확인해 주세요.')); }
  if (r.status === 401) location.replace('/login');
  if (!r.ok) throw Error(_(d.error) || _('요청에 실패했습니다.'));
  return d;
}
function absorb({ tables, ...head }) {
  Object.assign(D, head);
  for (const [name, table] of Object.entries(tables)) {
    const rows = A.unpack(table);
    // 댓글은 최근 것만 오므로 이미 받은 것 위에 얹는다
    D[name] = name === 'replies' ? [...new Map([...D.replies, ...rows].map(x => [x.id, x])).values()] : rows;
  }
}
async function load() {
  absorb(await api('data'));
  rebuild();
  loaded = clock();
}
/** 화면이 쓰는 모든 요청. 관계망은 서버를 거치지 않고 받아 둔 기록으로 계산한다. */
async function call(path, body) {
  const [name, q] = path.split('?'), v = new URLSearchParams(q);
  if (name === 'network' || name === 'conversation') {
    if (D.parts) {
      const parts = await Promise.all(Array.from({ length: D.parts }, (_, k) => api('replies?part=' + k)));
      parts.forEach(absorb);
      D.parts = 0;
      rebuild();
    }
    return name === 'network' ? A.network(D, clock(), +v.get('days') || null) : A.conversation(D, v.get('username'));
  }
  const d = await api(path, body);
  if (d.reload) await load();
  else if (d.tables) { absorb(d); rebuild(); }
  else return d;
  return { state: S };
}

function toast(msg, id) {
  if (id) document.getElementById(id)?.remove();
  const t = h('div', { class: 'j-toast', id }, _(msg));
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 5000);
}
async function busy(btn, f) {
  if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  try { await f(); return true; } catch (e) { toast(e.message); return false; }
  finally { if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); } }
}
const send = (path, body, msg, btn) => busy(btn, async () => {
  await call(path, body);
  render();
  if (msg) toast(msg);
});
/** 쓰던 글이나 열어 둔 창이 있으면 화면을 다시 그리지 않는다 */
const writing = () => $('#dialog').open || ideaPick || [...document.querySelectorAll('#main input, #main textarea')].some(x => !['search', 'range', 'checkbox'].includes(x.type) && x.value !== x.defaultValue && x.value !== memo);
/** 앱을 열거나 다시 돌아오면 새 숫자를 받는다 */
async function freshen() {
  try {
    if (clock() - loaded > 90) { await load(); if (!writing()) render(); }
    if (D.web && D.token && !D.sync?.problem?.expired && clock() - (D.sync?.tried ?? 0) > 300) { await call('sync', {}); if (!writing()) render(); }
  } catch { /* 다음에 열 때 다시 받는다 */ }
}

/* ---------- 화면 조각 ---------- */

function tip(e, title, ...rows) {
  const t = $('#tip');
  t.replaceChildren(h('b', {}, title), ...rows.filter(Boolean).map(r => h('div', {}, r)));
  t.hidden = false;
  const box = e.target.getBoundingClientRect();
  const x = e.clientX ?? box.right, y = e.clientY ?? box.top;
  t.style.left = Math.max(8, Math.min(x + 14, innerWidth - t.offsetWidth - 8)) + 'px';
  t.style.top = Math.max(8, Math.min(y + 14, innerHeight - t.offsetHeight - 8)) + 'px';
}
const untip = () => { $('#tip').hidden = true; };

const panel = (title, note, ...kids) => h('section', { class: 'j-panel' },
  title && h('div', { class: 'j-panel__head' }, h('h2', {}, title), note && h('span', { class: 'muted' }, note)), kids);
const empty = t => h('p', { class: 'muted' }, t);
const badge = (text, kind) => h('span', { class: 'j-badge' + (kind ? ' j-badge--' + kind : '') }, text);
const button = (label, kind, onclick, attrs) => h('button', { type: 'button', class: 'j-btn j-btn--sm' + (kind && ' j-btn--' + kind), onclick, ...attrs }, label);
const callout = (kind, title, ...text) => h('div', { class: 'j-callout' + (kind ? ' j-callout--' + kind : '') }, h('p', { class: 'j-callout__title' }, title), h('p', {}, text));
const fold = (key, title, ...kids) => h('details', { 'data-key': key }, h('summary', {}, title), kids);
/** 앞의 몇 개만 펼쳐 두고 나머지는 접는다 */
const some = (key, items, k, draw, cls = 'list') => [h('ul', { class: cls }, items.slice(0, k).map(draw)), items.length > k && fold(key, _`나머지 ${items.length - k}개`, h('ul', { class: cls }, items.slice(k).map(draw)))];
const metric = (label, value, note) => h('div', { class: 'j-metric' }, h('dt', {}, label), h('dd', {}, value), note && h('dd', { class: 'j-metric__note', style: 'font-size:.8125rem;font-weight:400;letter-spacing:0' }, note));
const table = (heads, rows, caption) => h('div', { class: 'j-table-wrap', tabindex: 0, role: 'region', 'aria-label': caption },
  h('table', { class: 'j-table' }, h('caption', { class: 'j-sr-only' }, caption),
    h('thead', {}, h('tr', {}, heads.map(([t, num, cls]) => h('th', { scope: 'col', class: [num && 'j-num', cls].filter(Boolean).join(' ') || null }, t)))),
    h('tbody', {}, rows)));
function field(label, name, opt = {}) {
  const id = 'f-' + name + '-' + Math.random().toString(36).slice(2, 7);
  const { options, area, hint, ...rest } = opt;
  const input = options ? select(options, opt.value, { id, name }) : h(area ? 'textarea' : 'input', { class: area ? 'j-textarea' : 'j-input', id, name, ...rest });
  if (!options && opt.value != null) input.defaultValue = opt.value;
  return h('div', { class: 'j-field' }, h('label', { class: 'j-field__label', for: id }, label), input, hint && h('p', { class: 'j-field__hint' }, hint));
}
function select(options, value, attrs, blank = _('선택 안 함')) {
  const el = h('select', { class: 'j-select', ...attrs }, blank && h('option', { value: '' }, blank), options.map(o => {
    const [v, t] = Array.isArray(o) ? o : [o, o];
    return h('option', { value: v }, _(t));
  }));
  el.value = value ?? '';
  return el;
}
const form = (label, onsave, ...kids) => h('form', {
  class: 'j-form', onsubmit: e => {
    e.preventDefault();
    onsave(Object.fromEntries(new FormData(e.target)), e.submitter);
  }
}, kids, h('div', { class: 'j-actions' }, h('button', { class: 'j-btn' }, label)));
const count = (label, name, value) => field(label, name, { inputmode: 'numeric', autocomplete: 'off', value });
function dialog(title, ...kids) {
  const d = $('#dialog');
  d.replaceChildren(h('div', { class: 'j-dialog__head' }, h('h2', { id: 'dialog-title' }, title), button(_('닫기'), 'ghost', () => d.close())), h('div', { class: 'j-dialog__body stack' }, kids));
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  return d;
}
const page = (title, note, action, ...kids) => [h('div', { class: 'head' }, h('div', {}, h('h1', {}, title), note && h('p', {}, note)), action), h('div', { class: 'stack' }, kids)];
const copy = (text, kind = 'secondary') => button(_('복사'), kind, () => navigator.clipboard.writeText(text).then(() => toast(_('복사했습니다.')), () => toast(_('복사하지 못했습니다.'))));

/* ---------- 그래프 ---------- */

/** 자리가 정해지면 그 너비에 맞춰 그린다. 휴대폰에서도 글자 크기가 그대로다. */
function chart(draw) {
  const box = h('div', { class: 'chart' });
  new ResizeObserver(([e]) => {
    const w = Math.round(e.contentRect.width);
    if (w && w !== box.w) { box.w = w; box.replaceChildren(draw(w)); }
  }).observe(box);
  return box;
}
const day = d => Date.parse(d + 'T00:00:00Z') / 864e5;
const legend = (...items) => h('div', { class: 'key' }, items.map(([name, colour, kind]) => h('span', { style: `--c:${colour}` }, h('i', { class: kind }), name)));
const POST = 'var(--s1)', REPLY = 'var(--s2)';

function followerChart(o) {
  const real = o.series, goal = o.goal_series, last = real.at(-1);
  if (!real.length) return empty(_('팔로워 기록이 쌓이면 그립니다.'));
  const goalAt = d => { const i = goal.findIndex(g => g.date >= d); if (i <= 0) return i ? goal.at(-1).followers : goal[0].followers; const a = goal[i - 1], b = goal[i]; return Math.round(a.followers + (b.followers - a.followers) * (day(d) - day(a.date)) / (day(b.date) - day(a.date))); };
  const draw = W => {
    const H = Math.min(270, 150 + W * .2), L = 44, R = 58, T = 16, B = 28;
    const xs = [...real, ...goal].map(d => day(d.date)), x0 = Math.min(...xs), x1 = Math.max(...xs);
    const most = Math.max(...[...real, ...goal].map(d => d.followers)), top = most > 2000 ? Math.ceil(most / 2000) * 2000 : nice(Math.max(10, most));
    const X = d => L + (day(d) - x0) / Math.max(1, x1 - x0) * (W - L - R), Y = v => T + (1 - v / top) * (H - T - B);
    const path = a => a.map((d, i) => (i ? 'L' : 'M') + X(d.date) + ' ' + Y(d.followers)).join('');
    const cross = s('line', { class: 'axis', y1: T, y2: H - B, visibility: 'hidden' }), dates = [];
    // 겹치지 않는 날짜만 뒤에서부터 적는다
    for (const d of [...goal.map(g => g.date).reverse(), ...real.slice(0, 1).map(r => r.date)]) if (!dates.length || X(dates.at(-1)) - X(d) > 36) dates.push(d);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': _`팔로워 추이와 목표선. 최근 ${last ? n(last.followers) : _('기록 없음')}` },
      [0, 1, 2, 3, 4].map(i => top * i / 4).map(v => [s('line', { class: 'grid', x1: L, x2: W - R, y1: Y(v), y2: Y(v) }), s('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, short(v))]),
      dates.map(d => s('text', { x: X(d), y: H - 8, 'text-anchor': 'middle' }, md(d))),
      s('path', { d: path(goal), fill: 'none', stroke: 'var(--jds-text-muted)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }),
      goal.length > 0 && s('text', { x: X(goal.at(-1).date) + 6, y: Y(goal.at(-1).followers) + 4 }, _`목표 ${short(goal.at(-1).followers)}`),
      real.length > 1 && s('path', { d: path(real), fill: 'none', stroke: POST, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
      cross,
      last && [s('circle', { cx: X(last.date), cy: Y(last.followers), r: 5, fill: POST, stroke: 'var(--jds-surface)', 'stroke-width': 2 }),
        s('text', { class: 'strong', x: X(last.date), y: Y(last.followers) - 12, 'text-anchor': 'middle' }, n(last.followers))]);
    svg.addEventListener('pointermove', e => {
      const b = svg.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * W;
      const near = [...real, ...goal].reduce((a, d) => Math.abs(X(d.date) - px) < Math.abs(X(a.date) - px) ? d : a);
      cross.setAttribute('x1', X(near.date)); cross.setAttribute('x2', X(near.date)); cross.setAttribute('visibility', 'visible');
      const r = real.find(d => d.date === near.date);
      tip(e, md(near.date), r && _`실제 ${n(r.followers)}명`, goal.length > 0 && near.date >= goal[0].date && _`목표 ${n(goalAt(near.date))}명`);
    });
    svg.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); untip(); });
    return svg;
  };
  return h('div', { class: 'stack' }, goal.length > 0 && legend([_('실제'), POST], [_('목표'), 'var(--jds-text-muted)', 'dash']), chart(draw),
    real.length > 0 && fold('followers', _('표로 보기'), table([[_('날짜')], [_('팔로워'), 1]], [...real].reverse().map(d => h('tr', {}, h('td', {}, d.date), h('td', { class: 'j-num' }, n(d.followers)))), _('날짜별 팔로워'))));
}

const nice = v => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 3, 4, 5, 6, 8, 10].map(k => k * p).find(k => k >= v); };
function viewChart(all) {
  if (!all.length) return empty(_('수집을 시작하면 날짜별 조회수가 쌓입니다.'));
  const draw = W => {
    const data = all.slice(W < 560 ? -30 : -90), H = 210, L = 44, T = 20, B = 28, most = Math.max(...data.map(d => d.views)), max = nice(Math.max(10, most));
    const step = (W - L) / data.length, bw = Math.min(24, step - 2), Y = v => T + (1 - v / max) * (H - T - B), peak = data.findIndex(d => d.views === most);
    // 위 끝만 둥근 막대
    const bar = (x, y0, y1, colour, round, faint) => {
      const r = round ? Math.min(4, y0 - y1, bw / 2) : 0;
      return y0 - y1 > .3 && s('path', { fill: colour, opacity: faint && .45, d: `M${x} ${y0}V${y1 + r}Q${x} ${y1} ${x + r} ${y1}H${x + bw - r}Q${x + bw} ${y1} ${x + bw} ${y1 + r}V${y0}Z` });
    };
    return s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': _`최근 ${data.length}일의 하루 조회수` },
      [max / 2, max].map(v => [s('line', { class: 'grid', x1: L, x2: W, y1: Y(v), y2: Y(v) }), s('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, short(Math.round(v)))]),
      s('line', { class: 'axis', x1: L, x2: W, y1: H - B, y2: H - B }),
      data.map((d, i) => {
        const x = L + i * step + (step - bw) / 2, base = H - B, mid = Y(d.posts), other = d.views - d.posts, faint = d.est || d.open;
        const show = e => tip(e, _`${md(d.date)} ${n(d.views)}회`, _`글 ${n(d.posts)}`, d.est ? _('답글은 재지 않은 날') : _`답글 ${n(other)}`, d.open && _('아직 세는 중인 날'));
        return s('g', { onpointermove: show, onpointerleave: untip },
          s('rect', { x: L + i * step, y: T, width: step, height: H - T - B, fill: 'transparent' }),
          bar(x, base, mid, POST, other <= 0, faint),
          other > 0 && bar(x, d.posts && base - mid > 2 ? mid - 2 : base, Math.min(Y(d.views), (d.posts && base - mid > 2 ? mid - 2 : base)), REPLY, true, faint),
          i === peak && s('text', { class: 'strong', x: Math.min(W - 16, Math.max(L + 16, x + bw / 2)), y: Y(d.views) - 6, 'text-anchor': 'middle' }, short(d.views)),
          (data.length - 1 - i) % Math.ceil(data.length / (W / 90)) === 0 && s('text', { x: x + bw / 2, y: H - 8, 'text-anchor': i === data.length - 1 ? 'end' : 'middle' }, md(d.date)));
      }));
  };
  return h('div', { class: 'stack' }, legend([_('글'), POST, 'dot'], [_('답글'), REPLY, 'dot']), chart(draw),
    h('p', { class: 'muted' }, _('쓰레드 통계의 하루는 한국 시각 오후 5시쯤 바뀝니다. 흐린 막대는 아직 세는 중이거나 글 조회수만 아는 날입니다.')),
    fold('views', _('표로 보기'), table([[_('날짜')], [_('전체'), 1], [_('글'), 1], [_('답글'), 1]], [...all].reverse().map(d => h('tr', {}, h('td', {}, d.date), [n(d.views), n(d.posts), d.est ? _('모름') : n(d.views - d.posts)].map(v => h('td', { class: 'j-num' }, v)))), _('날짜별 조회수'))));
}

/** 가로 막대 비교. 표본이 적은 줄은 흐리게 그린다. */
function bars(rows, few) {
  const max = Math.max(1, ...rows.map(r => r.size));
  return h('div', { class: 'bars' }, rows.map(r => [h('span', {}, `${r.name} (${n(r.n)})`), h('div', {}, h('div', { class: 'bar' + (r.n < few ? ' few' : ''), style: `width:${r.size / max * 100}%` })), h('span', { class: 'num' }, r.text)]));
}
/** 세로 막대 하나짜리 그래프. rows는 [이름, 값, 풍선에 적을 말]이다. */
const columns = (rows, label) => chart(W => {
  const H = 170, L = 40, T = 20, B = 26, most = Math.max(...rows.map(r => r[1])), max = nice(Math.max(4, most)), step = (W - L) / rows.length, bw = Math.min(24, step - 2), Y = v => T + (1 - v / max) * (H - T - B), base = H - B, peak = rows.findIndex(r => r[1] === most);
  return s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': label },
    [max / 2, max].map(v => [s('line', { class: 'grid', x1: L, x2: W, y1: Y(v), y2: Y(v) }), s('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, short(v))]),
    s('line', { class: 'axis', x1: L, x2: W, y1: base, y2: base }),
    rows.map(([name, v, more], i) => {
      const x = L + i * step + (step - bw) / 2, y = Y(v), r = Math.min(4, base - y, bw / 2);
      return s('g', { onpointermove: e => tip(e, name, _`댓글 ${n(v)}개`, more), onpointerleave: untip }, s('rect', { x: L + i * step, y: T, width: step, height: H - T - B, fill: 'transparent' }),
        v > 0 && s('path', { fill: REPLY, d: `M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + bw - r}Q${x + bw} ${y} ${x + bw} ${y + r}V${base}Z` }),
        i === peak && v > 0 && s('text', { class: 'strong', x: Math.min(W - 12, Math.max(L + 12, x + bw / 2)), y: y - 6, 'text-anchor': 'middle' }, n(v)),
        i % Math.ceil(rows.length / (W / 60)) === 0 && s('text', { x: x + bw / 2, y: H - 7, 'text-anchor': 'middle' }, name));
    }));
});
/** 둘로 나뉜 몫 */
const share = (label, a, b, unit) => h('div', { class: 'share' }, h('p', { class: 'row between' }, h('strong', {}, label), h('span', { class: 'muted' }, _`글 ${n(a)}${unit} · 답글 ${n(b)}${unit}`)),
  a + b > 0 && h('div', { class: 'split', role: 'img', 'aria-label': _`글 ${Math.round(100 * a / (a + b))}%, 답글 ${Math.round(100 * b / (a + b))}%` }, a > 0 && h('i', { style: `flex:${a};background:${POST}` }), b > 0 && h('i', { style: `flex:${b};background:${REPLY}` })));

/* ---------- 글감 ---------- */

const BLANK = /\[[^\]\n]*\]/g;
const hourOf = i => { const k = A.slot(i); return Number.isFinite(k) ? _`${k}시` : null; };
const label = i => [i.due && i.due !== S.overview.today && md(i.due), hourOf(i), i.title].filter(Boolean).join(' ');
const isSpicy = i => i.status === '매운맛';
/** 글감의 별 하나. 노란별은 찜, 빨간별은 매운맛, 초록별은 가능성 있음이다. 저장한 시각이 양수면 노란별, 음수면 초록별이다. */
const colorOf = i => isSpicy(i) ? 'red' : i.status !== '대기' ? '' : S.ideaStars?.[i.id] > 0 ? 'yellow' : S.ideaStars?.[i.id] < 0 ? 'green' : '';
const colored = (list, color) => list.filter(i => colorOf(i) === color).sort((a, b) => Math.abs(S.ideaStars?.[b.id] ?? 0) - Math.abs(S.ideaStars?.[a.id] ?? 0));
const favorites = list => colored(list, 'yellow');
const starMark = color => h('span', { class: 'star-mark', 'data-color': color, 'aria-hidden': 'true' }, '★ ');
/** 별을 누르면 색을 고르는 목록이 열린다. 매운맛에서 뺄 때는 추천에 다시 나오므로 먼저 묻는다. */
function star(i) {
  if (!S.web || !['대기', '매운맛'].includes(i.status)) return null;
  const now = colorOf(i), names = { yellow: _('노란별 · 찜'), red: _('빨간별 · 매운맛'), green: _('초록별 · 가능성 있음'), '': _('별 없음') };
  const set = async e => {
    const box = e.currentTarget, next = box.value, back = () => { box.value = now; };
    if (now === 'red' && !confirm(_`"${line(i.title, 40)}" 글감을 매운맛에서 뺄까요? 평소 목록과 추천에 다시 나옵니다.`)) return back();
    const ok = await busy(box, async () => {
      if (next === 'red') await call('idea-edit', { id: i.id, status: '매운맛' });
      else {
        if (now === 'red') await call('idea-edit', { id: i.id, status: '대기' });
        const { ideaStars } = await api('idea-star', { id: i.id, starred: !!next, color: next || null });
        // 다른 글의 별을 빠르게 눌러도 먼저 받은 응답으로 덮어쓰지 않는다.
        D.ideaStars ??= {};
        if (next) D.ideaStars[i.id] = ideaStars[i.id]; else delete D.ideaStars[i.id];
        S.ideaStars = D.ideaStars;
      }
      const query = $('#idea-query')?.value;
      render();
      if (query != null && $('#idea-query')) $('#idea-query').value = query;
      $('#main [data-star="' + i.id + '"]')?.focus({ preventScroll: true });
      toast(next ? _`${names[next]}에 담았습니다.` : _('별을 뗐습니다.'), 'star-toast');
    });
    if (!ok) back();
  };
  return h('span', { class: 'idea-star', 'data-color': now || null }, h('span', { 'aria-hidden': 'true' }, now ? '★' : '☆'),
    select(Object.entries(names).filter(([k]) => k), now, { 'data-star': i.id, title: _('별 고르기'), 'aria-label': _('별 고르기') + ' · ' + i.title, onchange: set }, names['']));
}
function ideaFold(key, i, title) {
  return h('div', {class:'idea-row'}, star(i), fold(key + i.id, title, draft(i)));
}
const memoOf = i => (i.reason || '').replace(/^\d+시( · |$)/, '');
/** 쓰레드 글쓰기 창을 글이 채워진 채로 연다. 올리는 단추는 직접 누른다. */
const compose = i => {
  const tag = /주제 태그 (.+?)( · |$)/.exec(i.reason || '')?.[1];
  return 'https://www.threads.com/intent/post?text=' + encodeURIComponent(i.body) + (tag && !/[.&\n]/.test(tag) ? '&tag=' + encodeURIComponent(tag) : '');
};
const keep = (title, body, source, reason, reply_ids) => S.ideas.some(i => i.body === body) ? badge(_('글감에 담음'))
  : button(_('글감으로'), 'secondary', e => send('idea', { title: line(title, 30), body, source, reason, reply_ids }, _('글감에 담았습니다.'), e.currentTarget));
/** 내 댓글에서 찾은 글감이면 언제, 어느 댓글에서 찾았는지 보여 준다 */
function origin(i) {
  const m = (D.mined || []).find(m => m.idea_id === i.id), ids = m ? JSON.parse(m.reply_ids) : [];
  if (!m) return null;
  return h('p', { class: 'row muted' }, m.format && badge(_(m.format)), h('span', {}, _`${md(A.dayOf(i.created))}에 내 댓글에서 찾음`),
    ids.length > 0 && S.web && button(_`원본 댓글 ${ids.length}개`, 'ghost', e => busy(e.currentTarget, async () => { const { 댓글: list } = await api('mine', { ids }); dialog(_('글감이 된 댓글'), h('ul', { class: 'list' }, list.map(r => reply(r, true)))); })));
}

async function removeIdea(i, btn) {
  const note = i.post_id ? _('쓰레드에 올린 글은 그대로 남고 글감 기록만 지워집니다.') : _('되돌릴 수 없습니다.');
  if (!confirm(_`"${line(i.title, 40)}" 글감을 지울까요? ${note}`)) return false;
  const ok = await send('idea-delete', { id: i.id }, _('글감을 지웠습니다.'), btn);
  if (ok) ideaSelected.delete(i.id);
  return ok;
}
async function removeIdeas(ids, label, btn) {
  if (!ids.length || !confirm(_`${label} ${ids.length}개를 지울까요? 되돌릴 수 없습니다.`)) return false;
  const ok = await send('idea-delete', { ids }, _`글감 ${ids.length}개를 지웠습니다.`, btn);
  if (ok) {
    for (const id of ids) ideaSelected.delete(id);
    if (!S.ideas.length) ideaPick = false;
  }
  return ok;
}

function draft(i) {
  const blanks = i.body.match(BLANK), future = !S.ideasManual && i.due > S.overview.today;
  return [memoOf(i) && h('p', { class: 'muted' }, memoOf(i)), origin(i),
    i.body ? h('p', { class: 'pre draft' }, i.body) : empty(_('본문이 비어 있습니다. 고치기에서 적어 주세요.')),
    blanks && callout('warn', _('대괄호 안을 확인하고 올려 주세요'), blanks.join(' ')),
    i.body && checkup(i),
    // 매운맛은 실수로 올라가지 않게 올리는 단추를 두지 않는다
    isSpicy(i) ? h('div', { class: 'j-actions' }, i.body && copy(i.body), button(_('고치기'), 'ghost', () => editIdea(i)), S.web && button(_('지우기'), 'ghost', e => removeIdea(i, e.currentTarget))) : h('div', { class: 'j-actions' },
      i.body && ext(compose(i), future ? _('쓰레드에서 예약하기') : _('쓰레드에서 올리기'), 'j-btn j-btn--sm'), i.body && copy(i.body), i.body && button(_('이미지 카드'), 'secondary', () => dialog(_('공유 미리보기'), cardTools(k => Cards.draftCard(i.body, k, LANG === 'en'), i.body))),
      button(future ? _('예약했음') : _('올렸음'), 'secondary', e => send('idea', { ...i, status: '사용함', due: future ? i.due : S.overview.today }, future ? _('예약한 글로 옮겼습니다.') : _('올린 글로 옮겼습니다.'), e.currentTarget)),
      button(_('고치기'), 'ghost', () => editIdea(i)),
      S.web && button(_('지우기'), 'ghost', e => removeIdea(i, e.currentTarget)))];
}
const KIND = { danger: [_('고칠 것'), 'danger'], warn: [_('볼 것'), 'warn'], info: [_('참고'), null], ok: [_('좋음'), 'ok'] };
/** 초안을 내 옛 글과 견준 결과. 같은 글감에서 나온 글과는 견주지 않는다. */
const checked = (text, id) => {
  const found = C.check({ ...S, posts: S.posts.filter(p => p.id !== id) }, text);
  return h('ul', { class: 'list tight' }, found.map(c => h('li', {}, h('p', { class: 'row' }, badge(...KIND[c.kind]), h('strong', {}, c.title)), h('p', { class: 'muted' }, c.note))));
};
/** 펼칠 때 계산한다. 글감이 많으면 미리 계산하는 데 오래 걸린다. */
const checkup = i => {
  const box = h('div', {});
  return h('details', { 'data-key': 'check' + i.id, ontoggle: e => e.target.open && box.replaceChildren(checked(i.body, i.post_id)) }, h('summary', {}, _('올리기 전 점검')), box);
};
function editIdea(i) {
  const out = h('div', { 'aria-live': 'polite' }), look = () => { const text = d.querySelector('[name=body]').value; out.replaceChildren(h('p', { class: 'muted' }, _`${[...text.trim()].length} / ${C.LIMIT}자`), text.trim() ? checked(text, i.post_id) : ''); };
  let wait;
  const f = form(_('저장'), async (v, b) => await send('idea', { id: i.id, ...v }, _('저장했습니다.'), b) && d.close(),
    field(_('제목'), 'title', { value: i.title, required: true }), field(_('본문'), 'body', { area: true, value: i.body, rows: 9, oninput: () => { clearTimeout(wait); wait = setTimeout(look, 400); } }), out,
    !S.ideasManual && h('div', { class: 'j-form__row' }, field(_('올릴 날'), 'due', { type: 'date', value: i.due || '' }), field(_('시각'), 'hour', { type: 'number', min: 0, max: 23, value: hourOf(i) ? A.slot(i) : '', placeholder: '16' })),
    h('div', { class: 'j-form__row' }, field(_('주제'), 'topic', { options: i.topic && !S.topics.includes(i.topic) ? [...S.topics, i.topic] : S.topics, value: i.topic }), field(_('상태'), 'status', { options: ['대기', '사용함', '보류', S.web && '매운맛'].filter(Boolean), value: i.status || _('대기') })));
  if (S.web && i.id) f.querySelector('.j-actions').append(button(_('이 글감 지우기'), 'danger', async e => { if (await removeIdea(i, e.currentTarget)) d.close(); }, { style: 'margin-left:auto' }));
  const d = dialog(i.id ? _('글감 고치기') : _('글감 쓰기'), f);
  look();
}
/** 떠오른 한 줄을 바로 담는 칸. 첫 줄이 제목이 된다. */
const jot = (topic = null) => h('form', {
  class: 'j-form jot', onsubmit: async e => {
    e.preventDefault();
    const text = memo.trim();
    if (!text) return;
    const [first] = text.split('\n');
    if (await busy(e.submitter, () => call('idea', { topic, title: line(first, 40), body: text === first && first.length <= 40 ? '' : text }))) { memo = ''; render(); toast(_('글감에 담았습니다.')); }
  }
}, h('label', { class: 'j-sr-only', for: 'jot' }, _('글감 메모')),
  h('textarea', { class: 'j-textarea', id: 'jot', rows: 2, placeholder: _('방금 있었던 일, 떠오른 한 줄'), value: memo, oninput: e => { memo = e.target.value; } }), h('button', { class: 'j-btn j-btn--secondary' }, _('글감에 담기')));

/* ---------- 댓글과 답글 ---------- */

const people = () => {
  const list = S.watch.filter(w => w.note), turn = day(S.overview.today) * 3;
  return list.slice(0, 3).map((_, k) => list[(turn + k) % list.length]);
};
const waiting = () => [...S.unanswered.filter(C.asking), ...S.unanswered.filter(r => !C.asking(r) && !C.light(r))];
const profile = u => 'https://www.threads.com/@' + encodeURIComponent(u);
const visit = w => h('li', {}, ext(profile(w.username), '@' + w.username), h('span', { class: 'muted' }, ' ' + w.note));
const seek = q => 'https://www.threads.com/search?serp_type=default&q=' + encodeURIComponent(q);
/** 설정에 적은 관심 말로 쓰레드 검색을 연다 */
const spots = () => S.config.interests.length ? h('div', { class: 'j-actions' }, S.config.interests.map(q => ext(seek(q), q, 'j-btn j-btn--sm j-btn--secondary')))
  : h('p', { class: 'muted' }, h('a', { href: '#settings' }, _('설정')), _('에 관심 말을 적어 두면 여기에서 바로 찾을 수 있습니다.'));
function ask(r) {
  const post = S.posts.find(p => p.id === r.post_id);
  return h('li', {}, h('p', { class: 'row muted' }, h('strong', { class: 'ink' }, '@' + r.username), h('span', {}, ago(r.ts) + (r.count > 1 ? _` · 2주 동안 ${r.count}번` : '')), C.asking(r) && badge(_('질문'), 'accent')), h('p', { class: 'pre' }, line(r.text, 200)),
    post && h('p', { class: 'muted clip one' }, _`내 글: ${line(post.text, 60)}`),
    h('div', { class: 'j-actions' }, ext(r.permalink, _('답하러 가기'), 'j-btn j-btn--sm j-btn--secondary'), button(_('넘기기'), 'ghost', e => send('skip', { id: r.id }, null, e.currentTarget))));
}

/** 카드에는 새 캔버스에 직접 그린 내용만 담는다. */
function cardTools(draw, alt) {
  const image = h('div', { class: 'card-preview' }), save = h('a', { class:'j-btn j-btn--sm', download:'threads-10k.png' }, _('이미지 저장'));
  const theme = select(['블루', '보라', '숲'], '블루', { 'aria-label':_('카드 색상'), onchange: show }, null);
  function show() {
    const canvas = draw(theme.selectedIndex);
    save.hidden = !canvas;
    if (!canvas) { save.removeAttribute('href'); return image.replaceChildren(empty(_('한 장에 담기엔 줄이 많아요. 줄바꿈이나 본문을 줄여주세요.'))); }
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label',alt);
    image.replaceChildren(canvas);
    save.href = canvas.toDataURL('image/png');
  }
  show();
  return h('div', {class:'card-tools'}, image, h('div', {class:'j-actions'}, theme, save,
    button(_('대체 텍스트 복사'), 'secondary', () => busy(null, async () => { await navigator.clipboard.writeText(alt); toast(_('복사했습니다.')); }))));
}

const pickLabels = { humor:'드립', story:'경험담', tip:'노하우', question:'질문', line:'한 줄' };
const pickHints = { humor:_('웃긴 부분을 맨 끝에 남겨 보세요.'), story:_('그날 처음 벌어진 장면부터 시작해 보세요.'), tip:_('직접 해본 방법과 예외를 붙여 보세요.'), question:_('내 답을 먼저 쓰고 다른 사람에게 물어보세요.'), line:_('이 말을 하게 된 사연을 앞에 붙여 보세요.') };
function turnIntoPost(r) {
  const input = h('textarea',{ class:'j-textarea', rows:6, value:r.text, 'aria-label':_('새 글 본문') });
  const topic = select(S.topics, '', { 'aria-label':_('주제') }, _('주제 선택'));
  const out = h('div',{class:'stack'}), photo = h('div',{}), count = h('span',{class:'muted'});
  const save = button(_('글감에 저장'), '', async e => {
    const body = input.value.trim();
    if (!body || [...body].length > C.LIMIT) return;
    const ok = await send('idea',{title:line(body,32),body,topic:topic.value,source:'내 댓글',format:pickLabels[r.kind],reply_ids:[r.id]},_('원본과 함께 저장했습니다.'),e.currentTarget);
    if (ok) d.close();
  });
  const preview = button(_('카드 미리보기'), 'secondary', () => {
    const text = input.value.trim();
    photo.replaceChildren(cardTools(k => Cards.draftCard(text,k,LANG==='en'),text));
  });
  const d = dialog(_('댓글로 한 편'), h('div',{}, h('p',{class:'muted'},_`원본 · ${when(r.ts)} `,ext(r.permalink,_('열기'))),h('p',{class:'draft pre'},r.text)),
    h('div',{class:'stack'},h('strong',{},pickHints[r.kind]), input, h('div',{class:'row between'},topic,count),out,
      h('div',{class:'j-actions'},save,preview,button(_('복사'),'ghost',()=>busy(null,async()=>{await navigator.clipboard.writeText(input.value);toast(_('복사했습니다.'));}))),
      empty(_('이미지에는 본문만 담겨요. 이름과 개인 정보는 직접 지워주세요.')),photo));
  let timer;
  function update() {
    const text = input.value.trim(), size = [...text].length;
    count.textContent = _`${size} / ${C.LIMIT}자`;
    save.disabled = preview.disabled = !size || size > C.LIMIT;
    photo.replaceChildren();
    clearTimeout(timer);
    timer = setTimeout(()=>{
      const match = S.ideas.find(i => i.body && !isSpicy(i) && C.alike(i.body,text)>.72);
      out.replaceChildren(...[match && empty(_`닮은 글감 · ${line(match.title,50)}`),text && checked(text)].filter(Boolean));
    },280);
  }
  input.addEventListener('input',update);
  update();
}

let picksCache;
function dailyPanel() {
  if (!S.web || !D.written) return null;
  const box = h('div',{class:'harvest'},empty(_('댓글을 고르고 있어요…')));
  // 숫자를 새로 받을 때마다 다시 고르지 않는다. 날이 바뀌거나 글감이 늘고 줄 때만 고른다.
  const key = [S.overview.today, D.ideas.length, D.mined.length].join('/');
  if (picksCache?.key !== key) picksCache = {key, request:api('mine',{daily:true})};
  const cache = picksCache;
  cache.request.then(({picks,scanned})=>{
    let at = 0;
    function draw() {
      const rows = picks.slice(at,at+3);
      box.replaceChildren(h('div',{class:'harvest-grid'},rows.map(r=>h('button',{type:'button',onclick:()=>turnIntoPost(r)},
        h('span',{class:'row between'},badge(_(pickLabels[r.kind]),'accent'), h('span',{class:'muted'},md(A.dayOf(r.ts))+' · '+(r.views==null?_('조회 미측정'):_`조회 ${n(r.views)}`))),
        h('strong',{class:'clip'},r.text),h('span',{class:'harvest-go'},_('한 편 쓰기 ↗'))))),
        rows.length ? h('div',{class:'row between'},empty(_`최근 5천 개 이내에서 ${n(scanned)}개 검토`),
          picks.length>3 ? button(_('다른 글감'),'ghost',()=>{ at=at+3>=picks.length?0:at+3; draw(); }) : h('a',{href:'#mine'},_('내 댓글 보기'))) : empty(_('아직 새로 고를 댓글이 없어요.')));
    }
    draw();
  }).catch(()=>{ if(cache===picksCache)picksCache=null; box.replaceChildren(button(_('글감 다시 불러오기'),'secondary',()=>render())); });
  return panel(_('오늘의 글감'), _('내 댓글에서 건진 문장'), box);
}

/* ---------- 내가 쓴 댓글 ---------- */

const reply = (r, plain) => h('li', {}, h('p', { class: 'pre' }, r.댓글 || _('(글 없음)')),
  h('div', { class: 'row' }, h('span', { class: 'muted' }, [r.언제.slice(0, 10), r.조회수 == null ? _(r.지표) : _`조회 ${n(r.조회수)}`, r.좋아요 > 0 && _`좋아요 ${n(r.좋아요)}`, r.내글 ? _('내 글에') : _('남의 글에')].filter(Boolean).join(' · ')), r.지표 === '쓰레드에서 사라짐' && badge(_('사라짐'), 'warn'),
    ext(r.주소, _('열기')), !plain && r.댓글 && keep(r.댓글, r.댓글, '답글', r.조회수 == null ? _('내 댓글에서') : _`조회 ${n(r.조회수)}회 나온 댓글`, [r.id])));
const ORDER = { 'date:desc': _('최신순'), 'date:asc': _('오래된 순'), 'views:desc': _('조회수 높은 순'), 'views:asc': _('조회수 낮은 순'), 'likes:desc': _('좋아요 많은 순') };
/** 저장된 댓글 전부에서 서버가 찾아 준다. 화면이 받아 둔 5,000개 안에서만 찾지 않는다. */
async function seekMine(q) {
  const { order = 'date:desc', ...rest } = q, [sort_by, sort_order] = order.split(':');
  const ask = { ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== '')), sort_by, sort_order, limit: 10, ...(order === 'views:asc' && { include_unknown_metrics: false }) };
  const got = await api('mine', ask);
  Object.assign(written, { q, ask, rows: got.댓글, next: got.next_cursor, total: got.전체일치, state: got.수집 });
}
function minePage() {
  const total = D.written ?? 0, q = written.q, box = h('div', { class: 'stack' }), sums = h('div', { class: 'stack' }), find = (v, b) => busy(b, async () => { await seekMine(v); draw(); });
  if (!S.web) return page(_('내 댓글'), null, null, panel(_('웹에서 볼 수 있습니다'), null, empty(_('댓글 찾기와 분석은 웹에서만 됩니다.'))));
  const draw = () => {
    const { rows, total, next, state } = written;
    box.replaceChildren(h('p', { class: 'muted', role: 'status' }, _`${n(total)}개 가운데 ${n(rows.length)}개`), rows.length ? h('ul', { class: 'list' }, rows.map(r => reply(r))) : empty(state.전체저장 ? _('맞는 댓글이 없습니다. 낱말을 줄이거나 조건을 풀어 보세요.') : _('아직 모은 댓글이 없습니다. 쓰레드를 연결하면 옛 댓글부터 차례로 받아 옵니다.')),
      ...next ? [h('div', {}, button(_('더 보기'), 'secondary', e => busy(e.currentTarget, async () => { const more = await api('mine', { limit: 30, cursor: written.next }); written.rows.push(...more.댓글); written.next = more.next_cursor; draw(); })))] : []);
  };
  const sum = () => sums.replaceChildren(...mineStats(written.stats).filter(Boolean));
  const fail = b => e => b.replaceChildren(empty(_(e.message)));
  written.rows ? draw() : seekMine(q).then(draw).catch(fail(box));
  // 숫자는 새로 받을 때마다 달라지므로 화면을 열 때 다시 센다
  if (written.stats) sum();
  if (written.loaded !== loaded) { const at = loaded; api('mine', { sum: true }).then(d => { written.stats = d; written.loaded = at; sum(); }).catch(fail(sums)); }
  const set = (name, label, opt) => field(label, name, { value: q[name] ?? '', ...opt });
  return page(_('내 댓글'), _`지금까지 쓴 댓글 ${n(total)}개`, null,
    S.backfill && callout('', _('옛 댓글을 받는 중입니다'), _('10분마다 300개까지 거슬러 갑니다. 지금은 받은 것만 보입니다.')),
    dailyPanel(),
    panel(_('댓글 찾기'), _('저장된 댓글 전부에서'), h('form', { class: 'j-form', onsubmit: e => { e.preventDefault(); find(Object.fromEntries(new FormData(e.target)), e.submitter); } },
      set('query', _('찾을 말'), { type: 'search', placeholder: _('낱말 여러 개, 또는 "그대로 이어진 말"'), maxlength: 200 }),
      h('div', { class: 'j-form__row' }, field(_('어디에 쓴 것'), 'scope', { options: [['all', _('모두')], ['own_posts', _('내 글')], ['others_posts', _('남의 글')]], value: q.scope || 'all' }), field(_('차례'), 'order', { options: Object.entries(ORDER), value: q.order || 'date:desc' })),
      fold('mine-more', _('더 좁혀 찾기'), field(_('여러 낱말이면'), 'match', { options: [['all', _('모두 들어 있는 것')], ['any', _('하나라도 있는 것')], ['phrase', _('적은 그대로')]], value: q.match || 'all' }), h('div', { class: 'j-form__row' }, set('date_from', _('이 날부터'), { type: 'date' }), set('date_to', _('이 날까지'), { type: 'date' })), h('div', { class: 'j-form__row' }, ...[['min_views', _('조회수 최소')], ['min_likes', _('좋아요 최소')], ['min_length', _('글자 수 최소')]].map(([k, t]) => set(k, t, { type: 'number', min: 0, inputmode: 'numeric' })))),
      h('div', { class: 'j-actions' }, h('button', { class: 'j-btn' }, _('찾기')), button(_('잘 퍼진 것'), 'secondary', e => find({ order: 'views:desc' }, e.currentTarget)), button(_('묻힌 긴 댓글'), 'secondary', e => find({ order: 'views:asc', min_length: '80' }, e.currentTarget)))), box),
    sums);
}
/** 서버가 센 숫자를 그린다. 원문은 들어 있지 않다. */
function mineStats(d) {
  const { 활동량: act, 성과: r, 수집: c } = d, weeks = [...act.주별].reverse(), mid = x => x.잰것 ? _`조회수 중앙값 ${n(x.중앙조회)}회` : _('조회수를 모름');
  if (!c.전체저장) return [];
  const rows = (list, of) => table([[of], [_('댓글'), 1], [_('조회수 중앙값'), 1]], list.map(x => h('tr', {}, h('td', { class: 'j-keep' }, /^\d{4}-/.test(x.이름) ? x.이름 : _(x.이름)), h('td', { class: 'j-num' }, n(x.댓글)), h('td', { class: 'j-num' }, n(x.중앙조회)))), of);
  return [panel(_('언제 썼나'), _('한국 시간'), h('div', { class: 'two' }, h('div', {}, h('h3', { class: 'sub' }, _('시간대별 댓글')), columns(r.시간대별.map(x => [_(x.이름), x.댓글, mid(x)]), _('시간대별 댓글 수'))), h('div', {}, h('h3', { class: 'sub' }, _`최근 ${weeks.length}주`), columns(weeks.map(x => [md(x.이름), x.댓글, mid(x)]), _('주별 댓글 수')))),
    fold('mine-table', _('표로 보기'), h('div', { class: 'two' }, rows(r.시간대별.filter(x => x.댓글), _('시간대')), rows(act.주별, _('시작하는 월요일'))))),
  r.잰것 > 0 && panel(_('조회수가 어떻게 나뉘나'), _`잰 댓글 ${n(r.잰것)}개`, h('dl', { class: 'j-metrics' }, metric(_('중앙값'), _`${n(r.중앙조회)}회`), metric(_('평균'), _`${n(Math.round(r.평균조회))}회`), ...r.상위.filter(x => x.상위 !== '5%').map(x => metric(_`상위 ${x.상위}`, _`${n(x.조회수기준)}회부터`, _`전체 조회수의 ${x.전체조회수에서차지}%`))),
    h('div', { class: 'two' }, h('div', {}, h('h3', { class: 'sub' }, _('조회수별 댓글 수')), bars(r.분포.map(x => ({ name: _(x.이름), n: x.댓글, size: x.댓글, text: x.비율 + '%' })), 0)), h('div', {}, h('h3', { class: 'sub' }, _('길이별 조회수 중앙값')), bars(r.길이별.filter(x => x.잰것).map(x => ({ name: _(x.이름), n: x.잰것, size: x.중앙조회, text: _`${n(x.중앙조회)}회` })), 30))),
    h('p', { class: 'muted' }, _('어떤 글에 달았는지가 조회수에 크게 영향을 줍니다. 괄호 안은 댓글 수이고 30개가 안 되면 흐리게 그립니다.'))),
  panel(_('수집 상태'), c.옛댓글수집 === '끝' ? _('옛 댓글까지 받음') : _`옛 댓글 ${_(c.옛댓글수집)}`, h('dl', { class: 'j-metrics' }, metric(_('저장한 댓글'), n(c.전체저장), _`${c.첫댓글.slice(0, 10)}부터`), metric(_('조회수를 잰 것'), n(c.지표있음)), metric(_('아직 재지 않은 것'), n(c.아직재지않음)), metric(_('재지 못한 것'), n(c.재지못함), c.쓰레드에서사라짐 > 0 && _`쓰레드에서 사라진 것 ${n(c.쓰레드에서사라짐)}개`)),
    c.수집오류 && h('p', { class: 'muted' }, _`마지막 오류: ${_(c.수집오류)}`)),
  h('p', { class: 'muted' }, _('이 댓글들에서 글감을 캐는 일은 연결한 AI에게 맡길 수 있습니다. '), h('a', { href: '#settings' }, _('내 AI 연결')), _('을 하고 "내 댓글에서 글감을 찾아 줘"라고 말해 보세요.'))];
}

/* ---------- 오늘 ---------- */

// 지금 속도가 이어질 때 목표에 닿는 달
function arrival(o, rate) {
  if (o.followers == null || !(rate > 0)) return null;
  const d = new Date((day(o.today) + Math.max(0, o.goal - o.followers) / rate) * 864e5);
  return _`${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월`;
}
const blocked = () => callout('warn', _('Meta가 API를 막았습니다'), _('앱을 만든 계정으로 '), ext('https://developers.facebook.com/apps/', _('Meta 개발자 사이트')), _('에 들어가 계정 확인이나 제한 안내가 있는지 봐 주세요. 토큰은 새로 받지 않아도 되고, 풀리면 저절로 다시 모읍니다.'));
function alerts() {
  const { sync, token } = S, link = (href, t) => h('a', { href }, t);
  if (S.demo) return callout('', _('가상 데이터'), _('실제 기록이 아닙니다.'));
  if (!S.web) return callout('', _('맥에 있는 사본'), _('보기 전용입니다. 글감과 기록은 웹에서 고쳐 주세요.'));
  if (!token) return S.posts.length > 0 && callout('warn', _('쓰레드를 연결하지 않았습니다'), link('#settings', _('설정')), _('에서 연결하면 10분마다 숫자를 받아 옵니다.'));
  if (sync?.problem?.expired) return callout('danger', _('쓰레드 연결이 끊겼습니다'), link('#settings', _('설정')), _('에서 다시 연결해 주세요.'));
  if (sync?.problem?.blocked) return blocked();
  if (sync && clock() - (sync.at ?? 0) > 3 * 3600) return callout('warn', _('3시간 넘게 새 숫자를 받지 못했습니다'), _(sync.problem?.message) || _('다음 수집에서 다시 시도합니다.'));
}
function goal(o) {
  if (o.followers == null) return null;
  const rate = o.avg7, left = Math.max(0, o.goal - o.followers);
  return h('section', { class: 'j-panel goal' },
    h('p', { class: 'big' }, h('strong', {}, n(o.followers)), _('명'), o.gain_today != null && badge(_`오늘 ${plus(o.gain_today)}`, o.gain_today > 0 ? 'ok' : null)),
    h('div', { class: 'meter', role: 'img', 'aria-label': _`${short(o.goal)} 명의 ${(o.followers / o.goal * 100).toFixed(1)}%` }, h('i', { style: `width:${Math.min(100, o.followers / o.goal * 100)}%` })),
    h('p', { class: 'muted' }, left ? [_`${short(o.goal)} 명까지 ${n(left)}명`, rate != null && _`최근 7일은 하루 ${n(rate)}명`, arrival(o, rate) && _`이 속도면 ${arrival(o, rate)}`].filter(Boolean).join(' · ') : _`${short(o.goal)} 명을 넘었습니다`));
}
/** 처음 온 사람에게 보여 주는 순서 */
function welcome() {
  if (!S.web || !S.token || S.planned) return null;
  const step = (ok, title, text) => h('li', { class: ok ? 'done' : null }, h('h3', {}, title), !ok && h('p', { class: 'muted' }, text));
  return panel(_('시작하기'), null, h('ol', { class: 'steps' },
    step(S.token, _('쓰레드 연결하기'), _('내 글과 댓글, 팔로워 숫자를 10분마다 받아 옵니다. 글을 올리거나 답글을 달지는 않습니다.')),
    step(S.planned, _('목표와 관심 말 적기'), _('몇 명까지 갈지, 무슨 이야기를 하는 사람인지 적으면 뜨는 이슈 가운데 내 이야기와 닿은 것을 먼저 보여 줍니다.')),
    step(false, _('내 AI 연결하기 (선택)'), _('쓰던 AI가 내 성적을 읽고 글감을 찾아 여기에 담아 줍니다.'))),
    h('div', { class: 'j-actions' }, h('a', { class: 'j-btn', href: '#settings' }, _('설정 열기'))));
}
/** 지금 가장 도움이 되는 일. 계산은 coach.mjs가 한다. */
const nudges = () => {
  const list = S.nudges.filter(x => !x.post);  // 퍼지는 글은 spreading()이 따로 보여 준다
  return S.posts.length > 0 && list.length > 0 && panel(_('지금 가장 도움이 되는 일'), null, h('ul', { class: 'list' }, list.slice(0, 3).map(x => {
  const p = x.post && S.posts.find(p => p.id === x.post);
  return h('li', {}, p ? h('button', { class: 'link', onclick: () => detail(p) }, h('strong', {}, x.title)) : h('a', { href: '#' + x.to }, h('strong', {}, x.title)), h('p', { class: 'muted' }, x.note));
  })));
};
/** 평소보다 잘 퍼지는 글이 있으면 먼저 답할 댓글과 이어 올릴 글감을 보여 준다 */
function spreading() {
  const f = G.followUp(S);
  if (!f) return null;
  const p = f.post, first = line(p.text.split('\n')[0], 40);
  return panel(_('지금 퍼지는 글'), _`평소의 ${p.boost}배`, h('button', { class: 'link clip', onclick: () => detail(p) }, line(p.text, 90)), h('p', { class: 'muted' }, _`조회 ${n(p.now.views)} · ${ago(p.ts)}`),
    h('h3', { class: 'sub' }, f.waiting ? _`먼저 답할 댓글 ${f.waiting}개` : _('댓글에 모두 답했습니다')), f.asks.length > 0 && h('ul', { class: 'list' }, f.asks.map(ask)),
    h('h3', { class: 'sub' }, _('이어 올리기')), f.ideas.map(i => ideaFold('follow', i, label(i))), !f.ideas.length && empty(_('소재가 이어지는 초안이 없습니다. 댓글에 답한 이야기를 한 편으로 적어 보세요.')),
    S.web && h('div', { class: 'j-actions' }, button(_('뒷이야기 글감으로'), 'secondary', e => send('idea', { title: line(_`뒷이야기: ${first}`, 40), body: '', topic: p.topic, source: '후속', reason: [_`평소의 ${p.boost}배로 퍼진 글의 후속`, ...f.asks.filter(C.asking).map(r => _`질문: ${line(r.text, 60)}`)].join(' · ') }, _('글감에 담았습니다.'), e.currentTarget))));
}
/** 막 올린 글 가운데 첫 1시간이 빨랐던 글 */
const quick = () => S.early.list.length > 0 && panel(_('첫 1시간이 빠른 글'), null, h('ul', { class: 'list' }, S.early.list.map(p => h('li', {}, h('button', { class: 'link clip', onclick: () => detail(p) }, line(p.text, 90)), h('p', { class: 'muted' }, Say.early(S.early, p))))));
let turn = 0;
/** 오늘 올릴 글 하나. 마음에 들지 않으면 소재가 다른 후보로 바꾼다. */
function choice(list) {
  const x = list[turn % list.length], i = x.idea;
  return [h('p', { class: 'row' }, badge(_('추천'), 'accent'), h('strong', {}, i.title), i.due && i.due !== S.overview.today && h('span', { class: 'muted' }, _`원래 ${md(i.due)}`)), h('p', { class: 'muted' }, Say.why(x)), draft(i),
    list.length > 1 && h('div', { class: 'j-actions' }, button(_`다른 후보 ${turn % list.length + 1}/${list.length}`, 'ghost', () => { turn++; render(); }))];
}
/** 이번 주에 통한 것 하나와 다음 주에 바꿀 것 하나 */
function reviewPanel() {
  const r = G.review(S);
  return S.posts.length > 0 && panel(_('주간 점검'), `${md(r.start)}~${md(r.end)}`,
    h('dl', { class: 'j-metrics' }, metric(_('새 팔로워'), r.now.gain == null ? _('모름') : plus(r.now.gain), r.before.gain == null ? null : _`지난주 ${plus(r.before.gain)}`), metric(_('글 하나의 24시간 조회수'), r.mid == null ? _('미측정') : n(r.mid), r.usual == null ? _`글 ${r.n}편` : _`그 전에는 ${n(r.usual)} · 글 ${r.n}편`)),
    h('h3', { class: 'sub' }, _('통한 것')), r.worked && h('button', { class: 'link clip', onclick: () => detail(r.worked.post) }, line(r.worked.post.text, 90)), h('p', {}, Say.worked(r)),
    h('h3', { class: 'sub' }, _('다음 주에 바꿀 것')), h('p', {}, h('strong', {}, Say.change(r))), Say.judge(r) && h('p', { class: 'muted' }, Say.judge(r)),
    h('p', { class: 'muted' }, _`${r.few ? _('글이 5편보다 적어 참고만 하세요. ') : ''}함께 나타난 경향이라 원인이라고 확정할 수는 없습니다.`));
}
function todo() {
  const { due, late, done, next, now } = S.agenda, { list } = G.pick(S), soon = now && A.slot(now) >= 0 ? now : null;
  // 올릴 시각을 정해 둔 글이 때가 됐으면 그 글이 먼저다
  const first = soon || (list.length ? null : now || due[0]), shown = first || list[turn % (list.length || 1)]?.idea, rest = due.filter(i => i !== shown), plan = G.replyPlan(S);
  const asks = waiting(), r = S.replied, went = r.today, each1 = went && Math.round(r.today_views / went);
  const step = (ok, title, ...kids) => h('li', { class: ok ? 'done' : null }, h('h3', {}, title), kids);
  const each = i => ideaFold('today', i, label(i)), starred = favorites(S.ideas);
  // 추천과 같은 순서로 세 개. 묵은 글이나 이미 올린 글과 같은 글감은 뒤로 간다
  const best = list.filter(x => x.star === 'yellow').map(x => x.idea), picks = [...best, ...starred.filter(i => !best.includes(i))];
  return panel(_('오늘 할 일'), null, h('ol', { class: 'steps' },
    S.ideasManual ? step(false, _`찜한 글감 ${picks.length}개`, picks.slice(0, 3).map(each),
      h('a', {href:'#ideas'}, picks.length ? _('글감 전체 보기') : _('글감에서 별을 눌러 골라두기'))) :
    step(!due.length && done, due.length ? _`올릴 글 ${due.length}개${done ? _` · ${done}개는 올림` : ''}` : done ? _`오늘 글 ${done}개를 올렸습니다` : _('오늘 올릴 글이 없습니다'),
      first ? [h('p', {}, h('strong', {}, label(first))), draft(first)] : list.length ? choice(list) : next && h('p', { class: 'muted' }, _`다음 글 ${label(next)}`),
      rest.map(each), late.length > 0 && fold('late', _`밀린 글 ${late.length}개`, late.map(each))),
    step(!asks.length, asks.length ? _`답할 댓글 ${asks.length}개` : _('댓글에 모두 답했습니다'),
      asks.length > 0 && [h('ul', { class: 'list' }, asks.slice(0, 2).map(ask)), asks.length > 2 && h('p', {}, h('a', { href: '#replies' }, _`나머지 ${asks.length - 2}개`))]),
    step(went >= (plan?.daily ?? 3), plan ? _`남의 글에 답글 ${went}/${plan.daily}개` : went ? _`남의 글에 답글 ${went}개` : _('이슈가 된 글에 답글 달기'),
      plan ? [h('p', { class: 'muted' }, plan.done ? _`오늘은 그만 달아도 됩니다. 조회 ${n(r.today_views)}회를 받았습니다.` : Say.replies(plan)), !plan.done && plan.tips.length > 0 && h('p', { class: 'muted' }, _`300회를 넘긴 비율이 높았던 쪽: ${plan.tips.map(t => `${_(t.name)} ${_(t.value)} (${t.spread}%)`).join(', ')}`), !plan.done && spots()] : went < 3 ? [h('p', { class: 'muted' }, _('지금 크게 퍼지는 글을 골라 내 경험 한 줄을 보탭니다.')), spots()]
        : h('p', { class: 'muted' }, _`조회 ${n(r.today_views)}회, 하나에 ${n(each1)}회${went >= 20 && each1 < r.mean ? _`로 평소(${n(r.mean)}회)보다 적습니다. 오늘은 그만 달아도 됩니다.` : _('입니다.')}`))));
}
function recent() {
  const list = S.posts.filter(p => p.age_h < 72 && !p.is_quote && p.now.views != null).slice(0, 6);
  return list.length > 0 && panel(_('최근 올린 글'), _('3일 이내'),
    h('ul', { class: 'list' }, list.map(p => h('li', {},
    h('button', { class: 'link clip', onclick: () => detail(p) }, line(p.text, 90)),
    h('p', { class: 'row muted' }, h('strong', { class: 'ink' }, _`조회 ${n(p.now.views)}`), p.boost != null && badge(p.boost >= 1.5 ? _`평소의 ${p.boost}배` : p.boost > .7 ? _('평소만큼') : _('평소보다 적음'), p.boost >= 1.5 ? 'ok' : null), h('span', {}, _`댓글 ${n(p.now.replies)} · ${ago(p.ts)}`))))),
    h('p', { class: 'muted' }, _('평소는 최근 글 20개가 올린 지 같은 시간이 지났을 때의 중앙값입니다.')));
}
function verdict() {
  const v = S.verdict;
  return v?.n > 0 && panel(_('올리는 방식, 이대로 갈까'), _`${md(v.since)} 이후 글 ${v.n}개`,
    h('p', {}, _(`48시간 조회수 중앙값 `), h('strong', {}, _`${n(v.mid)}회`), _` · 새 팔로워 약 ${n(Math.max(0, v.fans))}명`),
    h('p', { class: 'muted' }, v.left ? _`5개가 모이면 방향을 정합니다. ${v.left}개 남았습니다.` : v.mid >= v.good ? _('바꾼 효과가 있습니다. 이대로 이어 가고, 여유가 생기면 하나를 더 올려 보세요.') : v.mid >= v.low ? _('아직 판단하기 이릅니다. 한 주 더 올리세요.') : _('추천 노출이 줄었을 수 있습니다. 두 번째 글을 며칠 쉬고 그 시간에 답글을 달아 보세요.')));
}
function channels() {
  const { views, fans } = S.channels;
  return views && panel(_('어디서 왔나'), _('최근 7일'), legend([_('글'), POST, 'dot'], [_('답글'), REPLY, 'dot']), share(_('조회수'), views.posts, views.replies, _('회')), share(_('새 팔로워'), Math.max(0, fans.posts), Math.max(0, fans.replies), _('명')),
    fans.other >= 1 && h('p', { class: 'muted' }, _`이 밖에 ${n(fans.other)}명은 프로필이나 맞팔처럼 글로 설명되지 않는 사람입니다.`),
    h('p', { class: 'muted' }, S.arrivals ? _('새 팔로워는 실제로 팔로우한 시각과 조회수로 나눈 추정입니다.') : _('새 팔로워는 늘어난 때와 조회수로 나눈 추정입니다. 설정에서 팔로우 기록을 넣으면 더 정확해집니다.')),
    stale() > 0 && h('p', { class: 'muted' }, h('a', { href: '#settings' }, _`기록이 끝난 지 ${stale()}일 지났습니다. 팔로우 기록을 새로 넣으면 더 정확해집니다.`)));
}

/* ---------- 1만으로 가는 길 ---------- */

const far = d => day(d) - day(S.overview.today) > 330 ? _`${d.slice(0, 4)}년 ${+d.slice(5, 7)}월` : _`${+d.slice(5, 7)}월 ${+d.slice(8)}일`;
/** 하루에 올리는 수를 바꿔 보며 언제 닿는지 셈한다 */
function planner() {
  const r = S.rates, o = S.overview;
  if (o.followers == null || o.followers >= o.goal) return null;
  if (r.post == null) return panel(_('숫자 바꿔 보기'), null, empty(_('올린 지 3일이 지난 글이 5개 모이면 언제 닿는지 계산합니다.')));
  pace ??= { posts: Math.min(6, Math.round(r.posts * 2) / 2), replies: Math.min(100, Math.round(r.replies / 5) * 5) };
  const out = h('div', { 'aria-live': 'polite' }), say = { posts: h('strong'), replies: h('strong') };
  const show = () => {
    say.posts.textContent = _`${pace.posts}개`; say.replies.textContent = _`${pace.replies}개`;
    const goals = [...new Set([S.step, o.goal])], rows = goals.map(g => [g, C.forecast(S, pace.posts, pace.replies, g)]), gain = rows[0][1].mid?.gain;
    out.replaceChildren(gain ? h('p', { class: 'big' }, _('하루 약 '), h('strong', {}, n(gain)), _('명')) : empty(_('하나라도 올리면 계산합니다.')),
      ...gain ? [h('dl', { class: 'j-metrics' }, rows.map(([g, f]) => metric(_`${n(g)}명`, far(f.mid.date), _`${n(f.mid.days)}일 뒤${f.low && f.low.days > f.mid.days ? _` · 크게 터진 글이 없으면 ${far(f.low.date)}` : ''}`)))] : []);
  };
  const slide = (key, label, max, step) => h('div', { class: 'j-field' }, h('label', { class: 'row between', for: 'p-' + key }, h('span', { class: 'j-field__label' }, label), say[key]),
    h('input', { type: 'range', id: 'p-' + key, min: 0, max, step, value: pace[key], oninput: e => { pace[key] = +e.target.value; show(); } }));
  show();
  return panel(_('숫자 바꿔 보기'), _`요즘은 하루 글 ${n(r.posts)}개, 답글 ${n(r.replies)}개`, h('div', { class: 'two goal' }, h('div', { class: 'stack' }, slide('posts', _('하루에 올리는 글'), 6, .5), slide('replies', _('하루에 다는 답글'), 100, 5)), out),
    h('p', { class: 'muted' }, _`글 하나에 ${n(r.post)}명${r.reply ? _`, 답글 하나에 ${r.reply}명` : ''}${r.other ? _`, 그 밖에 하루 ${n(r.other)}명` : ''}이 늘었던 평균으로 셈합니다. 많이 올리면 하나의 힘이 줄 수 있어 약속이 아니라 견주기용입니다.`));
}
function weeks() {
  const { now: a, before: b } = S.weekly, rows = [[_('새 팔로워'), a.gain, b.gain], [_('조회수'), a.views, b.views], [_('올린 글'), a.posts, b.posts], [_('단 답글'), a.replies, b.replies]];
  return panel(_('지난주와 이번 주'), _('최근 7일과 그 앞 7일'), table([[_('항목')], [_('지난주'), 1], [_('이번 주'), 1], [_('차이'), 1]], rows.map(([name, x, y]) => h('tr', {}, h('td', { class: 'j-keep' }, name), [y == null ? _('모름') : n(y), x == null ? _('모름') : n(x), x == null || y == null ? '' : plus(x - y)].map(v => h('td', { class: 'j-num' }, v)))), _('지난주와 이번 주')));
}
const sequels = () => S.sequels.length > 0 && panel(_('이어 쓸 글'), _('최근 45일에 팔로워를 많이 데려온 글'), h('ul', { class: 'list' }, S.sequels.map(({ post: p, asked }) => h('li', {}, h('button', { class: 'link clip', onclick: () => detail(p) }, line(p.text, 90)),
  h('p', { class: 'muted' }, _`새 팔로워 약 ${n(Math.round(p.fans))}명 · 조회 ${n(p.now.views)}`),
  asked.length > 0 && h('ul', { class: 'asked' }, asked.map(r => h('li', {}, line(r.text, 90)))),
  h('div', { class: 'j-actions' }, button(_('뒷이야기 글감으로'), 'secondary', e => send('idea', { title: line(_`뒷이야기: ${p.text.split('\n')[0]}`, 40), body: '', source: '후속', reason: [_`${md(A.dayOf(p.ts))}에 팔로워 약 ${n(Math.round(p.fans))}명을 데려온 글의 후속`, ...asked.map(r => _`질문: ${line(r.text, 60)}`)].join(' · ') }, _('글감에 담았습니다.'), e.currentTarget)))))),
  h('p', { class: 'muted' }, _('들여 쓴 줄은 그 글에 달린 질문입니다. 질문에 답하는 글이 가장 쓰기 쉬운 후속입니다.')));

/* ---------- 뜨는 이슈 ---------- */

const POLITICS = ['대통령', '국회', '민주당', '국민의힘', '여당', '야당', '탄핵', '총선', '대선', '지방선거', '장관', '검찰', '헌법재판'];
const issue = t => h('li', {}, h('p', { class: 'row' }, h('strong', {}, t.q), t.match && badge(t.near ? _`관심 말 ${t.match}` : _`기사에 ${t.match}`, t.near && 'accent'), !t.hot && badge(_('지나감'))),
  h('p', { class: 'muted' }, [t.hours < 1 ? _('방금 떴습니다') : _`${t.hours}시간 전부터`, t.size > 0 && _`검색 ${short(t.size)}회 이상`].filter(Boolean).join(' · ')),
  t.news.slice(0, 2).map(x => h('p', { class: 'clip one' }, ext(x.url, x.title), x.from && h('span', { class: 'muted' }, ' ' + x.from))),
  h('div', { class: 'j-actions' }, ext(seek(t.q), _('쓰레드에서 보기'), 'j-btn j-btn--sm j-btn--secondary'),
    S.ideas.some(i => i.title === t.q) ? badge(_('글감에 담음')) : button(_('글감으로'), 'ghost', e => send('idea', { title: t.q, body: '', source: '이슈', reason: t.why || t.news[0]?.title }, _('글감에 담았습니다.'), e.currentTarget)),
    button(_('빼고 보기'), 'ghost', e => send('plan', { mute: [...S.config.mute, t.q] }, _('이 이슈는 이제 보이지 않습니다.'), e.currentTarget))));

/** 글 하나의 성적과 분류 */
function detail(p) {
  const save = () => send('post', { id: p.id, kind: kind.value, topic: topic.value, brand_fit: fit.value });
  const kind = select(S.kinds, p.kind, { 'aria-label': _('유형'), onchange: save }), topic = select(S.topics, p.topic, { 'aria-label': _('소재'), onchange: save });
  const fit = select([['3', _('높음')], ['2', _('보통')], ['1', _('낮음')]], p.brand_fit, { 'aria-label': _('브랜드 적합성'), onchange: save });
  const at = Object.entries(p.at).filter(([, v]) => v != null).map(([k, v]) => _`${k}시간 ${n(v)}`).join(' · ');
  const d = dialog(_`${when(p.ts)}에 올린 글`, h('p', { class: 'pre draft' }, p.text || _('(글 없음)')),
    h('div', { class: 'j-actions' }, ext(p.permalink, _('쓰레드에서 보기'), 'j-btn j-btn--sm j-btn--secondary'), p.text && copy(p.text), p.text && keep(p.text.split('\n')[0], p.text, '옛 글', _`${md(A.dayOf(p.ts))}에 조회 ${n(p.now.views)}회 나온 글`)),
    h('dl', { class: 'j-metrics' }, metric(_('조회수'), n(p.now.views), p.boost != null && _`평소의 ${p.boost}배`), metric(_('새 팔로워'), p.follows != null && !p.follows_old ? n(p.follows) : p.fans != null ? _`약 ${n(Math.round(p.fans))}` : _('없음'), p.per1k != null && _`조회 1천 회당 ${n(p.per1k)}명`),
      metric(_('댓글'), n(p.now.replies), p.rates.대화 != null && _`조회의 ${p.rates.대화}%`), metric(_('공유'), p.rates.확산 == null ? _('없음') : n((p.now.reposts || 0) + (p.now.quotes || 0) + (p.now.shares || 0)), p.rates.확산 != null && _`조회의 ${p.rates.확산}%`)),
    at && h('p', { class: 'muted' }, _`올린 뒤 조회수: ${at}`),
    h('div', { class: 'j-form__row' }, [[_('유형'), kind], [_('소재'), topic], [_('브랜드 적합성'), fit]].map(([t, el]) => h('div', { class: 'j-field' }, h('span', { class: 'j-field__label' }, t), el))),
    fold('app', _('앱에서 본 값 적기'), h('p', { class: 'muted' }, _('프로필 방문과 팔로우는 쓰레드가 앱에서만 보여 줍니다. 적으면 추정치 대신 씁니다.')),
      p.follows_old && callout('warn', _`적어 둔 ${n(p.follows)}명보다 훨씬 늘었습니다`, _('그 뒤에 더 퍼진 글로 보여 추정치를 씁니다. 앱에서 새 값을 보고 다시 적으면 그 값을 씁니다.')),
      form(_('저장'), async (v, b) => await send('insight', { id: p.id, ...v }, _('저장했습니다.'), b) && d.close(), h('div', { class: 'j-form__row' }, count(_('프로필 방문'), 'visits', p.visits ?? ''), count(_('팔로우'), 'follows', p.follows ?? '')))));
}

const ICONS = {
  today: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4', mine: 'M4 4h16v12H8l-4 4zM8 8h8M8 12h5', replies: 'M4 5h16v11H10l-5 4v-4H4z', ideas: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4',
  network: 'M8 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M14 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M8 6l8 1M7 8l4 8M17 9l-4 7', more: 'M4 7h16M4 12h16M4 17h16'
};
const TABS = { today: _('오늘'), report:_('종합 분석'), recap:_('쓰레드 결산'), grass:_('활동 잔디'), issues: _('이슈'), replies: _('답글'), ideas: _('글감'), road: _('1만'), posts: _('성과'), mine: _('내 댓글'), network: _('관계망'), tests: _('실험'), bench: _('벤치마킹'), settings: _('설정') };
const MORE = { report:_('콘텐츠·노출·독자 변화'), recap:_('한 해나 한 달을 이미지로 저장'), grass:_('GitHub README용 SVG'), issues: _('한국의 급상승 검색어'), road: _('팔로워 목표와 성장 예상'), posts: _('글마다 조회수와 새 팔로워, 어떤 글이 잘됐나'), tests: _('두 가지 방식을 견주어 보기'), bench: _('지켜보는 계정과 모아 둔 외부 글'), settings: _('목표, 쓰레드 연결, 내 AI 연결, 로그인') };

const ONLINE = ['report', 'grass', 'recap'];  // 서버가 셈해 주는 화면
const entriesForApp = tabs => Object.entries(tabs).filter(([key])=>S.web || !ONLINE.includes(key));
let reportDays=28;
function reportView() {
  const box=h('div',{class:'stack'},empty(_('수집한 기록을 비교하고 있어요.')));
  const picker=select([7,28,90].map(k=>[k,_`${k}일`]),reportDays,{'aria-label':_('분석 기간'),onchange:e=>{reportDays=Number(e.target.value);render();}},null);
  api('report?days='+reportDays).then(r=>{
    const {current:a,previous:b}=r;
    const row=(...cells)=>h('tr',{},cells.map((v,i)=>h('td',{class:i?'j-num':null},v)));
    const value=x=>x.n?_`${n(Math.round(x.median))}회`:_('미측정');
    const measure=x=>value(x)+' · '+x.n+'/'+x.eligible;
    const change=(x,y)=>x.n<5||y.n<5?_('표본 부족'):y.median===0?_('기준 0회'):(x.median>y.median?'+':'')+Math.round(100*(x.median/y.median-1))+'%';
    const prompt=_`내 Threads 계정의 실측 집계입니다. 직전 기간과 비교해 노출과 독자 변화, 표본이 충분한 콘텐츠 차이 한 가지를 설명해 줘. 혼동할 요인과 측정 누락을 밝히고 다음 주 한 변수만 바꾸는 실험과 판단 기준을 제안해 줘.\n${JSON.stringify(r, (_k, v) => typeof v === 'string' ? _(v) : v)}`;
    const groups=[...new Set(r.content.map(x=>x.factor))];
    const content=h('div',{});
    function draw(factor) {
      const list=r.content.filter(x=>x.factor===factor);
      content.replaceChildren(...list.map(x=>h('div',{class:'signal'},
        h('div',{class:'row between'},h('strong',{},_(x.label)),h('span',{},_`${n(Math.round(x.median))}회 · ${x.n}편${x.n<5?_(' · 표본 부족'):''}`)),
        h('div',{class:'track'},h('i',{style:'width:'+100*x.median/Math.max(1,...list.map(v=>v.median))+'%'})))));
    }
    if(groups.length)draw(groups[0]);
    box.replaceChildren(...[
      r.warning&&callout('warn',_('수집 상태'),_(r.warning)),
      panel(a.start+' ~ '+a.end,_`직전 ${b.start} ~ ${b.end}`,
        h('dl',{class:'j-metrics'},metric(_('게시물'),_`${n(a.posts)}편`,_`직전 ${n(b.posts)}편`),
          metric(_('24시간 조회수'),value(a.exposure[2]),_`중앙값 · ${change(a.exposure[2],b.exposure[2])}`),
          metric(_('댓글 작성자'),_`계정 ${n(a.readers)}개`,_`직전 ${n(b.readers)}명`),metric(_('두 기간 모두 방문'),_`계정 ${n(r.retained)}개`,_`직전 독자 ${n(b.readers)}명 중`))),
      panel(_('노출 변화'),_('조회수 중앙값 · 측정/대상'),
        table([[_('게시 후')],[_('이번'),1],[_('직전'),1],[_('변화'),1]],a.exposure.map((x,i)=>row(_`${x.hours}시간`,measure(x),measure(b.exposure[i]),change(x,b.exposure[i]))),_('시간별 조회수')),
        empty(_(r.guide))),
      panel(_('콘텐츠별 차이'),_('24시간 조회수 중앙값'),groups.length?
        [select(groups,groups[0],{'aria-label':_('비교 기준'),onchange:e=>draw(e.target.value)},null),content]:
        empty(_('발행 25시간이 지난 글에 24시간 관측값이 있어야 비교할 수 있어요.'))),
      panel(_('독자 관계'),_('댓글 작성자명 기준'),
        table([[_('지표')],[_('이번'),1],[_('직전'),1]],[[_('받은 댓글'),'replies'],[_('작성자'),'readers'],[_('단골'),'returning']].map(([k,v])=>row(k,n(a[v]),n(b[v]))),_('독자 변화')),
        empty(_`이번 기간에만 보인 계정 ${n(a.readers-r.retained)}개 · 직전 기간에만 보인 계정 ${n(b.readers-r.retained)}개. 팔로우나 이탈 여부는 알 수 없어요.`)),
      panel(_('AI와 다음 실험 정하기'),_('원문과 계정명 제외'),empty(_('집계와 질문을 복사해 내 AI에 붙여 넣거나 연결된 AI에 get_growth_report를 요청하세요.')),
        h('div',{class:'j-actions'},copy(prompt),h('a',{href:'#tests'},_('실험 열기 →'))),fold('report',_('복사할 내용 보기'),h('p',{class:'pre'},prompt)))
    ].filter(Boolean));
  }).catch(e=>box.replaceChildren(empty(_(e.message))));
  return page(_('종합 분석'),_('오늘을 제외한 한국 날짜 기준'),picker,box);
}
function grassView() {
  const box=h('div',{class:'stack'},empty(_('잔디를 그리는 중입니다.')));
  async function init(){
    let state=await api('grass-share',{action:'status'}), seq=0, svg;
    const image=h('div',{class:'grass-preview'}), share=h('div',{class:'stack'});
    const option=(names,key,label)=>select(names.map((v,i)=>[i,v]),state[key]??0,{'aria-label':label,onchange:draw},null);
    const mode=option([_('글과 내가 쓴 댓글'),_('내 글'),_('내가 쓴 댓글')],'mode',_('공개할 활동')),theme=option([_('코발트'),_('그린'),_('퍼플')],'theme',_('색상'));
    const save=button(_('SVG 저장'),'secondary',()=>{
      const a=h('a',{href:URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'})),download:'threads-activity.svg'});
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    });
    const publish=button(_('공개 링크 만들기'),'',e=>busy(e.currentTarget,async()=>{
      if(!confirm(_('날짜별 활동량을 링크를 아는 누구에게나 공개할까요? 기존 링크는 교체됩니다.'))) return;
      state=await api('grass-share',{action:'on',mode:+mode.value,theme:+theme.value}); show();
    }));
    function show(){
      publish.textContent=state.path?_('현재 설정으로 링크 교체'):_('공개 링크 만들기');
      if(!state.path)return share.replaceChildren(empty(_('비공개 상태입니다.')));
      const md='![Threads activity]('+location.origin+state.path+')';
      share.replaceChildren(h('strong',{},_`공개 중 · ${mode.options[state.mode].text} / ${theme.options[state.theme].text}`),
        h('code',{class:'pre'},md),h('div',{class:'j-actions'},copy(md),button(_('공개 중지'),'ghost',e=>busy(e.currentTarget,async()=>{
          state=await api('grass-share',{action:'off'});show();
        }))));
    }
    async function draw(){
      const ticket=++seq;
      save.disabled=publish.disabled=true;
      try{
        const data=await api('grass?mode='+mode.value+'&theme='+theme.value);
        if(ticket!==seq)return;
        svg=data.svg;
        const node=new DOMParser().parseFromString(svg,'image/svg+xml').documentElement;
        image.replaceChildren(document.importNode(node,true),empty(_`${ago(data.at)} 기준 · 한국 날짜`));
        save.disabled=publish.disabled=false;
      }catch(e){if(ticket===seq)image.replaceChildren(empty(_(e.message)));}
    }
    box.replaceChildren(panel(_('내 활동 미리보기'),_('최근 52주와 이번 주'),h('div',{class:'row'},mode,theme),image,
      empty(_('빈칸은 수집한 기록이 없는 날이에요. 숨기거나 삭제한 것으로 확인된 기록은 제외해요.')),save),
      panel(_('GitHub README에 붙이기'),_('선택 사항'),empty(_('링크를 만들면 선택한 날짜별 활동량이 공개돼요. 글 내용과 계정명은 포함되지 않아요. 아래 한 줄을 README에 붙이면 요청 시 최대 한 시간 간격으로 갱신돼요. 공개 중지 후에도 GitHub 캐시에 이전 이미지가 남을 수 있어요.')),
        share,h('div',{},publish)));
    show();draw();
  }
  init().catch(e=>box.replaceChildren(empty(_(e.message))));
  return page(_('활동 잔디'),_('공개 범위와 색상을 선택하세요.'),null,box);
}

/** 고른 기간의 결산 그림. 그림은 이 기기에서 그리고, 저장하기 전에는 아무 데도 보내지 않는다. */
const kept = k => { try { return localStorage['recap-' + k]; } catch { return null; } }, keep1 = (k, v) => { try { localStorage['recap-' + k] = v; } catch { /* 저장소를 막은 브라우저 */ } };
let recapKey, recapRun = 0;
function recapView() {
  const box = h('div', { class: 'stack' }, empty(_('기록을 세는 중입니다.'))), today = S.overview.today;
  async function init() {
    const K = await import('/recap.mjs'), list = K.periods(S);
    if (!list.some(p => p.key === recapKey)) recapKey = K.usual(list, today);
    const period = list.find(p => p.key === recapKey);
    const title = h('textarea', { class: 'j-textarea', rows: 3, maxlength: 60, value: kept('title-' + recapKey) ?? K.heading(recapKey, today) });
    const words = h('input', { class: 'j-input', value: kept('words') ?? '', placeholder: _('쉼표로 나누어 5개까지') }), names = h('input', { type: 'checkbox', checked: kept('names') !== '0' });
    const pictures = h('div', { class: 'recap' }), all = h('div', { class: 'j-actions' });
    async function draw() {
      const turn = ++recapRun, asked = [...new Set(words.value.split(',').map(w => w.trim()).filter(Boolean))].slice(0, 5), files = [];
      pictures.replaceChildren(empty(_('그림을 그리는 중입니다.'))); all.replaceChildren();
      const [R] = await Promise.all([api('recap?' + new URLSearchParams([['from', period.from], ['to', period.end], ...asked.map(w => ['word', w])])), K.fonts()]);
      const data = K.count(S, D, R, period), cards = K.cards({ S, R, data, period, title: title.value.trim() || K.heading(recapKey, today), asof: when(S.sync?.at ?? S.now), names: names.checked });
      if (turn !== recapRun) return;
      pictures.replaceChildren();
      for (const [i, c] of cards.entries()) {
        const src = c.draw().toDataURL('image/png'), file = `threads-${recapKey}-${String(i + 1).padStart(2, '0')}-${c.key}.png`;
        const bytes = Uint8Array.from(atob(src.split(',')[1]), x => x.charCodeAt(0));
        files.push(new File([bytes], file, { type: 'image/png' }));
        pictures.append(h('figure', {}, h('img', { src, alt: c.alt, width: 1080, height: 1350 }), h('figcaption', { class: 'row between' }, h('span', {}, `${i + 1}. ${c.name}`), h('a', { class: 'j-btn j-btn--sm j-btn--secondary', href: src, download: file, 'aria-label': _`${c.name} 저장` }, _('저장')))));
        await new Promise(r => setTimeout(r));  // 한 장씩 보이게 한다
        if (turn !== recapRun) return;
      }
      all.replaceChildren(button(_`${files.length}장 모두 저장`, '', async () => {
        // 휴대폰에서는 공유 창의 '이미지 저장'으로 사진 앱에 한 번에 들어간다
        if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files })) return navigator.share({ files }).catch(e => e.name !== 'AbortError' && toast(_('공유 창을 열지 못했습니다. 한 장씩 저장해 주세요.')));
        for (const a of pictures.querySelectorAll('a[download]')) { a.click(); await new Promise(r => setTimeout(r, 250)); }
      }));
    }
    const go = () => draw().catch(e => pictures.replaceChildren(empty(_(e.message))));
    const pick = select(list.map(p => [p.key, K.periodName(p.key)]), recapKey, { onchange: e => { recapKey = e.target.value; render(); } }, null);
    box.replaceChildren(panel(_('결산 만들기'), null, h('form', { class: 'stack', onsubmit: e => {
      e.preventDefault();
      keep1('title-' + recapKey, title.value); keep1('words', words.value); keep1('names', names.checked ? '1' : '0');
      title.defaultValue = title.value; words.defaultValue = words.value;
      go();
    } },
      h('label', { class: 'j-field' }, h('span', { class: 'j-field__label' }, _('기간')), pick),
      h('label', { class: 'j-field' }, h('span', { class: 'j-field__label' }, _('표지 제목')), title),
      h('label', { class: 'j-field' }, h('span', { class: 'j-field__label' }, _('답글에서 세어 볼 말')), words),
      h('label', { class: 'row' }, names, _('댓글 친구 아이디도 넣기')),
      empty(_('댓글 친구 장에는 다른 사람의 아이디가 나옵니다. 올리기 전에 한 번 확인해 주세요.')),
      h('div', { class: 'j-actions' }, h('button', { class: 'j-btn j-btn--sm j-btn--secondary' }, _('다시 그리기'))))), all, pictures);
    title.defaultValue = title.value; words.defaultValue = words.value;
    go();
  }
  init().catch(e => box.replaceChildren(empty(_(e.message))));
  return page(_('쓰레드 결산'), _('앱이 모은 기록으로 그립니다. 저장하기 전에는 이 기기에만 있습니다.'), null, box);
}

const VIEWS = {
  report:reportView, grass:grassView, recap:recapView,
  today() {
    const o = S.overview, live = S.experiments.find(e => e.status === '진행' && e.arms.A.assigned + e.arms.B.assigned), near = S.issues.filter(t => t.hot).slice(0, 3);
    return page(new Date(o.today + 'T00:00:00Z').toLocaleDateString(LOCALE, { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC' }),
      [S.sync?.at && _`${ago(S.sync.at)}에 받은 숫자`, o.events[0] && `${md(o.events[0][0])} ${o.events[0][1]}`].filter(Boolean).join(' · '),
      S.web && S.token && button(_('새로 받기'), 'secondary', e => send('sync', {}, _('새 숫자를 받았습니다.'), e.currentTarget)),
      alerts(), S.web && !S.token && connection(true),
      welcome(), goal(o), S.posts.length > 0 && todo(), quick(), spreading(), new Date(o.today).getUTCDay() === 1 && reviewPanel(), dailyPanel(), nudges(), recent(),
      S.web && S.token && panel(_('계정 분석'),S.sync?.at?_`${ago(S.sync.at)} 수집`:_('첫 수집 대기'),
        empty(_`글 ${n(S.posts.length)}편 · 내가 쓴 댓글 ${n(S.written)}개${S.backfill?_(' · 이전 댓글 수집 중'):''}${S.conversationPending?_(' · 대화 수집 중'):''}`),
        h('div',{class:'j-actions'},h('a',{class:'j-btn j-btn--sm',href:'#report'},_('종합 분석')),h('a',{href:'#recap'},_('쓰레드 결산')),h('a',{href:'#grass'},_('활동 잔디')),h('a',{href:'#mine'},_('수집 상태')))),
      near.length > 0 && panel(_('지금 뜨는 이슈'), _('구글 트렌드'), h('ul', { class: 'list' }, near.map(issue)), h('p', {}, h('a', { href: '#issues' }, _`모두 보기 ${S.issues.length}개`))),
      S.web && panel(_('글감 메모'), _('한 줄이면 충분합니다'), jot()), verdict(),
      live && panel(_('진행 중인 실험'), null, h('p', {}, _`${live.name}: ${live.arm_a}과 ${live.arm_b} 비교`), h('p', { class: 'muted' }, _(live.verdict))));
  },
  issues() {
    const mine = S.issues.filter(t => t.match), rest = S.issues.filter(t => !t.match), clean = POLITICS.every(w => S.config.mute.includes(w));
    return page(_('뜨는 이슈'), _('한국에서 갑자기 많이 찾는 말입니다. 30분마다 새로 받습니다'), null,
      panel(_('내 이야기와 닿은 이슈'), _`${mine.length}개`, mine.length ? h('ul', { class: 'list' }, mine.map(issue)) : empty(S.config.interests.length ? _('지금은 관심 말과 겹치는 이슈가 없습니다.') : _('설정에 관심 말을 적으면 골라 보여 줍니다.'))),
      panel(_('관심 말로 찾기'), _('쓰레드 검색으로 열립니다'), spots(), S.config.interests.length > 0 && fold('news', _('오늘 뉴스로 찾기'), h('div', { class: 'j-actions' }, S.config.interests.map(q => ext('https://news.google.com/search?hl=ko&gl=KR&ceid=KR:ko&q=' + encodeURIComponent(q + ' when:1d'), q, 'j-btn j-btn--sm j-btn--secondary'))))),
      panel(_('지금 뜨는 이슈'), _`${rest.length}개`, rest.length ? some('issues', rest, 12, issue) : empty(_('아직 받은 이슈가 없습니다. 30분 안에 채워집니다.')),
        S.web && !clean && h('div', { class: 'j-actions' }, button(_('정치 이야기 빼고 보기'), 'secondary', e => send('plan', { mute: [...S.config.mute, ...POLITICS] }, _('정치 이야기를 뺐습니다. 설정에서 되돌릴 수 있습니다.'), e.currentTarget))),
        h('p', { class: 'muted' }, _('구글 트렌드가 공개한 급상승 검색어입니다. 쓰레드 안의 순위는 공식 API로 받을 수 없어, 단추를 누르면 쓰레드 검색을 엽니다. 남의 불행이나 확인되지 않은 소식에는 올라타지 않는 편이 낫습니다.'))));
  },
  road() {
    const o = S.overview, whole = o.view_series.filter(d => !d.open).at(-1);
    return page(_`${short(o.goal)} 명까지 가는 길`, S.step && o.followers != null ? _`다음 고지 ${n(S.step)}명까지 ${n(S.step - o.followers)}명` : null, null,
      !S.posts.length && welcome(), goal(o), planner(), reviewPanel(), S.posts.length > 0 && weeks(), sequels(), channels(),
      h('dl', { class: 'j-metrics' },
        o.goal_today != null && metric(_('오늘 목표선'), n(o.goal_today), _`다음 ${md(o.next_milestone.date)} ${n(o.next_milestone.followers)}명`),
        o.need_per_day != null && metric(_('필요한 하루 순증'), n(o.need_per_day), o.best28 != null && _`가장 좋던 4주는 하루 ${n(o.best28)}명`),
        metric(_('하루 조회수'), n(whole?.views), whole && md(whole.date) + (whole.est ? _(' · 답글 제외') : '')),
        metric(_('30일 조회수'), o.views_30d == null ? _('없음') : short(o.views_30d), o.views_30d != null && _(o.views_source) + (o.views_goal ? _` · 목표의 ${(o.views_30d / o.views_goal * 100).toFixed(1)}%` : ''))),
      panel(o.goal_series.length ? _('팔로워와 목표') : _('팔로워'), null, followerChart(o)),
      h('p', {}, h('a', { href: '#posts' }, _('글마다 성적 보기'))));
  },
  replies() {
    const r = S.replied, asks = waiting(), greet = S.unanswered.filter(C.light), days = r.days.slice(0, 7);
    return page(_('답글'), r.week ? _`최근 7일 ${n(r.week)}개를 달아 조회 ${n(r.week_views)}회` : null, null,
      panel(_('답할 댓글'), _`최근 7일 ${asks.length}개`, asks.length ? some('asks', asks, 5, ask) : empty(_('모두 답했습니다.')),
        greet.length > 0 && fold('greet', _`짧은 인사와 홍보 ${greet.length}개`, h('ul', { class: 'list' }, greet.slice(0, 60).map(ask)))),
      panel(_('이슈가 된 글 찾기'), _('쓰레드 검색으로 열립니다'), S.issues.some(t => t.near && t.hot) && h('p', {}, _('지금 닿은 이슈: '), S.issues.filter(t => t.near && t.hot).slice(0, 3).map((t, i) => [i > 0 && ', ', ext(seek(t.q), t.q)])), spots(),
        r.week_views > 0 && h('p', {}, _`최근 7일 답글 조회수의 ${Math.round(100 * r.week_top / r.week_views)}%가 답글 5개에서 나왔습니다. 많이 다는 것보다 지금 크게 퍼지는 글을 고르는 편이 낫습니다.`),
        h('p', { class: 'muted' }, [r.big >= 4 && r.big_days <= r.big / 2 && _`1천 회를 넘긴 답글 ${n(r.big)}개가 ${n(r.big_days)}일에 몰려 있습니다. 이슈가 있는 날 더 다는 편이 낫습니다.`, _('감사 인사만 있는 답글을 몇 분 안에 몰아서 달지 않습니다.')].filter(Boolean).join(' ')),
        S.watch.some(w => w.note) && fold('people', _('자주 갈 계정'), h('ul', { class: 'list' }, people().map(visit)))),
      days.length > 1 && panel(_('하루 답글'), _('남의 글에 단 것'), table([[_('날짜')], [_('답글'), 1], [_('조회수'), 1], [_('하나에'), 1]], days.map(d => h('tr', {}, h('td', {}, md(d.date)), [n(d.n), n(d.views), n(Math.round(d.views / d.n))].map(v => h('td', { class: 'j-num' }, v)))), _('날짜별 답글'))),
      r.best.length > 0 && panel(_('잘 퍼진 답글'), _('글로 키울 후보'), h('ul', { class: 'list' }, r.best.slice(0, 12).map(b => h('li', {}, h('p', { class: 'pre' }, line(b.text, 140)),
        h('div', { class: 'row' }, h('span', { class: 'muted' }, _`조회 ${n(b.views)} · ${md(A.dayOf(b.ts))}`), ext(b.permalink, _('열기')), keep(b.text, b.text, '답글', _`조회 ${n(b.views)}회 나온 답글`, [b.id]))))), h('p', {}, h('a', { href: '#mine' }, _`내가 쓴 댓글 ${n(D.written)}개 모두 보기`))),
      r.total > 0 && panel(_('답글 성적'), S.backfill ? _`옛 답글을 받는 중입니다. 지금까지 ${n(r.total)}개` : _`남의 글에 단 답글 ${n(r.total)}개`,
        h('dl', { class: 'j-metrics' }, metric(_('이번 주 답글'), n(r.week)), metric(_('이번 주 답글 조회수'), n(r.week_views)), metric(_('답글 하나 평균'), n(r.mean)), metric(_('300회를 넘긴 비율'), pct(r.spread))),
        r.patterns.length > 0 && [h('div', { class: 'two' }, r.patterns.map(p => h('div', {}, h('h3', { class: 'sub' }, _(p.name)), bars(p.rows.map(x => ({ name: _(x.value), n: x.n, size: x.mean, text: _`${n(x.mean)}회 · ${pct(x.spread)}` })), 30)))),
          h('p', { class: 'muted' }, _('막대는 평균 조회수, 뒤의 값은 300회를 넘긴 비율입니다. 괄호 안은 답글 수이고 30개가 안 되면 흐리게 그립니다. 어떤 글에 달았는지도 함께 영향을 줍니다.'))]));
  },
  ideas() {
    const alive = new Set(S.ideas.map(i => i.id));
    for (const id of [...ideaSelected]) if (!alive.has(id)) ideaSelected.delete(id);
    if (!S.ideas.length) ideaPick = false;
    const { options, current, list: found, total } = A.filterIdeas([...S.ideas, ...G.posted(S)], S.topics, ideaTopic, ideaQuery);
    // 매운맛은 자기 칸에만 둔다. 개수, 모두 선택, 다른 목록에는 넣지 않는다.
    const list = found.filter(i => !isSpicy(i)), spicy = found.filter(isSpicy), own = list.filter(i => i.id);  // id가 없는 줄은 글감 없이 올린 글이라 고르거나 지우지 않는다
    ideaTopic = current;
    const topic = S.topics.includes(current) ? current : null;
    const filtered = current !== '' || !!ideaQuery;
    const wait = list.filter(i => i.status === '대기'), picks = favorites(wait), hopeful = colored(wait, 'green'), other = wait.filter(i => !colorOf(i));
    const dated = other.filter(i => i.due), loose = S.ideasManual ? other : other.filter(i => !i.due), held = list.filter(i => i.status === '보류');
    const used = list.filter(i => i.status === '사용함').sort((a, b) => (b.due || '').localeCompare(a.due || '')), byId = new Map(S.posts.map(p => [p.id, p]));
    const pickWrap = (i, content, plain = false) => S.web && ideaPick && i.id
      ? h('div', { class: 'idea-pick-row' },
        h('input', { type: 'checkbox', class: 'idea-check' + (plain ? ' idea-check--plain' : ''), checked: ideaSelected.has(i.id), 'aria-label': _`${i.title} 선택`,
          onchange: e => { if (e.target.checked) ideaSelected.add(i.id); else ideaSelected.delete(i.id); render(); } }),
        h('div', { style: 'min-width:0' }, content))
      : content;
    const item = i => h('li', {}, pickWrap(i, ideaFold('idea', i, [badge(_(i.topic || '미분류')), ' ', label(i), ' ', i.body.match(BLANK) ? badge(_('빈칸 확인'), 'warn') : !i.body && badge(_('제목만'))])));
    const old = i => {
      const p = byId.get(i.post_id);
      return h('li', {}, pickWrap(i, [
        h('div', { class: 'row between' }, h('span', {}, badge(_(i.topic || '미분류')), ' ', p ? h('button', { class: 'link', onclick: () => detail(p) }, i.id ? label(i) : [md(i.due), line(i.title, 60)].join(' ')) : label(i)), h('span', { class: 'muted' }, p ? _`조회 ${n(p.now.views)}${p.fans > 0 ? _` · 팔로워 약 ${n(Math.round(p.fans))}` : ''}` : i.due > S.overview.today ? _('예약') : i.views != null ? _`조회 ${n(i.views)}` : '')),
        i.id && (!p || S.web) && h('div', { class: 'j-actions' }, !p && button(_('되돌리기'), 'ghost', e => send('idea', { ...i, status: '대기' }, _('대기로 되돌렸습니다.'), e.currentTarget)), S.web && button(_('지우기'), 'ghost', e => removeIdea(i, e.currentTarget)))
      ], true));
    };
    const show = id => { render(); $(id).focus({ preventScroll: true }); };
    const filters = h('form', { class: 'idea-filters', role: 'search', onsubmit: e => {
      e.preventDefault();
      ideaQuery = $('#idea-query').value.trim();
      show('#idea-query');
    } },
      h('label', {}, _('주제별 보기'), select(options, current, { id: 'idea-topic', onchange: e => {
        ideaTopic = e.target.value;
        ideaQuery = $('#idea-query').value.trim();
        show('#idea-topic');
      } }, null)),
      h('label', {}, _('글감 검색'), h('input', { class: 'j-input', id: 'idea-query', type: 'search', placeholder: _('제목, 본문, 출처'), value: ideaQuery,
        onsearch: e => { if (ideaQuery && !e.target.value) { ideaQuery = ''; show('#idea-query'); } } })),
      h('button', { class: 'j-btn j-btn--secondary' }, _('찾기')),
      filtered && button(_('초기화'), 'ghost', () => { ideaTopic = ideaQuery = ''; show('#idea-topic'); }));
    const allShownSelected = own.length > 0 && own.every(i => ideaSelected.has(i.id));
    return page(_('글감'), _`대기 ${total}개${S.agenda.until ? _` · ${md(S.agenda.until)}까지 올릴 수 있습니다` : ''}`,
      S.web && h('div', { class: 'j-actions' },
        S.ideas.length > 0 && button(ideaPick ? _('선택 끝내기') : _('선택 정리'), 'secondary', () => { ideaPick = !ideaPick; if (!ideaPick) ideaSelected.clear(); render(); }),
        button(_('새 글 쓰기'), '', () => editIdea({ title: '', body: '', topic }))),
      panel(_('글감 찾기'), filtered ? _`대기 ${wait.length}개 · 전체 ${list.length}개` : _('주제 옆 숫자는 대기 중인 글감 수입니다'), filters,
        !found.length && empty(_('조건에 맞는 글감이 없습니다.'))),
      S.web && ideaPick && panel(null, null, h('div', { class: 'idea-bar' },
        h('strong', {}, _`선택 ${ideaSelected.size}개`),
        h('div', { class: 'j-actions' },
          own.length > 0 && button(allShownSelected ? _('선택 해제') : _('보이는 글감 모두 선택'), 'secondary', () => {
            if (allShownSelected) for (const i of own) ideaSelected.delete(i.id);
            else for (const i of own) ideaSelected.add(i.id);
            render();
          }),
          button(_`선택한 ${ideaSelected.size}개 지우기`, 'danger', e => removeIdeas([...ideaSelected], _('선택한 글감'), e.currentTarget), { disabled: !ideaSelected.size }),
          button(_('끝내기'), 'ghost', () => { ideaPick = false; ideaSelected.clear(); render(); })))),
      S.web && (picks.length || !filtered) && panel([starMark('yellow'), _('찜한 글감')], _`${picks.length}개`,
        picks.length ? h('ul', {class:'list tight'}, picks.map(item)) : empty(_('글감 옆의 별을 눌러 노란별을 고르면 여기에 모입니다.'))),
      S.web && (spicy.length || !filtered) && panel([starMark('red'), _('매운맛')], _`${spicy.length}개`,
        spicy.length ? h('ul', { class: 'list tight' }, spicy.map(item)) : empty(_('글감 옆의 별을 눌러 빨간별을 고르면 여기에 모입니다. 평소 목록과 오늘의 추천에는 나오지 않습니다.'))),
      S.web && (hopeful.length || !filtered) && panel([starMark('green'), _('가능성 있는 글감')], _`${hopeful.length}개`,
        hopeful.length ? some('green', hopeful, 30, item, 'list tight') : empty(_('글감 옆의 별을 눌러 초록별을 고르면 여기에 모입니다.'))),
      S.web && fold('idea-jot', topic ? _`${_(topic)}에 메모 추가` : _('글감 메모 추가'), jot(topic)),
      !S.ideasManual && (dated.length > 0 || !filtered) && panel(_('올릴 글'), _`${dated.length}개`, dated.length ? some('dated', dated, 14, item, 'list tight') : empty(_('날짜를 정한 글이 없습니다.'))),
      (loose.length > 0 || !filtered) && panel(S.ideasManual ? S.web ? _('별 없는 글감') : _('대기 글감') : _('날짜 없는 글감'), _`${loose.length}개`, loose.length ? h('ul', {class:'list tight'}, loose.map(item)) : empty(_('없습니다.'))),
      !filtered && S.classics.length > 0 && panel(_('다시 써 볼 옛 글'), _('두 달이 지난 글 중 팔로워를 많이 데려온 글'), h('ul', { class: 'list' }, S.classics.map(p => h('li', {}, h('button', { class: 'link clip', onclick: () => detail(p) }, line(p.text, 90)),
        h('div', { class: 'row' }, h('span', { class: 'muted' }, _`${md(A.dayOf(p.ts))} · 조회 ${n(p.now.views)} · 팔로워 약 ${n(Math.round(p.fans))}`), keep(p.text.split('\n')[0], p.text, '옛 글', _`${md(A.dayOf(p.ts))}에 조회 ${n(p.now.views)}회, 팔로워 약 ${n(Math.round(p.fans))}명. 그대로 올리지 말고 뒷이야기나 다른 장면으로`))))), h('p', { class: 'muted' }, _('그때 못 본 사람이 더 많습니다. 같은 문장 대신 뒷이야기로 다시 쓰는 편이 좋습니다.'))),
      used.length > 0 && panel(_('사용함'), _`${used.length}개`, some('used', used, 10, old, 'list tight')),
      held.length > 0 && fold('held', _`보류한 글감 ${held.length}개`,
        S.web && h('div', { class: 'j-actions' }, button(_`보류한 글감 ${held.length}개 모두 지우기`, 'danger', e => removeIdeas(held.map(i => i.id), _('보류한 글감'), e.currentTarget))),
        h('ul', { class: 'list tight' }, held.map(item))));
  },
  posts() {
    const key = { ts: p => p.ts, views: p => p.now.views ?? -1, fans: p => p.fans ?? -1, per1k: p => p.per1k ?? -1, talk: p => p.rates.대화 ?? -1 }[postSort];
    const list = [...S.posts].sort((a, b) => key(b) - key(a)).slice(0, postCount), num = (v, cls) => h('td', { class: 'j-num' + (cls ? ' ' + cls : '') + (v === n(null) ? ' muted' : '') }, v);
    // 다음 글에 바로 쓸 수 있는 순서. 갈래가 많으면 글이 3개는 있는 것만 본다.
    const first = [_('유형'), _('문체'), _('소재'), _('길이')], rank = p => (first.indexOf(p.name) + 1) || 9;
    const compare = S.patterns.filter(p => p.rows.length > 1).sort((a, b) => rank(a) - rank(b)).map(p => ({ ...p, rows: p.rows.length > 8 ? p.rows.filter(r => r.n >= 3) : p.rows }));
    return page(_('성과'), _`글 ${S.posts.length}개`, null,
      panel(_('하루 조회수'), _('글과 답글'), viewChart(S.overview.view_series)),
      panel(_('어떤 글이 잘됐나'), _('올린 지 3일 넘은 글'), compare.length ? [h('p', { class: 'muted', style: 'margin-bottom:1rem' }, _('막대는 조회수 중앙값, 뒤의 값은 평균 새 팔로워입니다. 5개가 안 되면 흐리게 그립니다. 원인이 아니라 함께 나타난 경향입니다.')),
        h('div', { class: 'two' }, compare.map(p => h('div', {}, h('h3', { class: 'sub' }, _(p.name)), bars(p.rows.map(r => ({ name: _(r.value), n: r.n, size: r.views, text: n(r.views) + (r.fans == null ? '' : _` · ${n(r.fans)}명`) })), 5))))] : empty(_('글을 수집하면 비교합니다.'))),
      panel(_('글'), null,
        h('div', { class: 'row', style: 'margin-bottom:.75rem' }, h('label', { for: 'sort', class: 'muted' }, _('정렬')), select([['ts', _('최신순')], ['views', _('조회수')], ['fans', _('새 팔로워')], ['per1k', _('1천 회당 팔로워')], ['talk', _('댓글률')]], postSort, { id: 'sort', style: 'width:auto', onchange: e => { postSort = e.target.value; render(); $('#sort').focus(); } }, null)),
        list.length ? table([[_('글')], [_('조회수'), 1], [_('팔로워'), 1], [_('1천 회당'), 1, 'wide'], [_('댓글률'), 1, 'wide'], [_('확산율'), 1, 'wide'], [_('유형'), 0, 'wide'], [_('소재'), 0, 'wide']],
          list.map(p => h('tr', {}, h('td', { class: 'post-cell' }, h('button', { class: 'link clip', onclick: () => detail(p) }, line(p.text, 120)), h('span', { class: 'muted' }, md(A.dayOf(p.ts)))),
            num(n(p.now.views)), num(p.follows != null && !p.follows_old ? n(p.follows) : p.fans != null ? _`약 ${n(Math.round(p.fans))}` : _('없음')), num(n(p.per1k), 'wide'), num(pct(p.rates.대화), 'wide'), num(pct(p.rates.확산), 'wide'), h('td', { class: 'wide' }, _(p.kind)), h('td', { class: 'wide' }, _(p.topic)))), _('글 성과')) : empty(_('아직 수집한 글이 없습니다.')),
        S.posts.length > postCount && button(_`더 보기 (${S.posts.length - postCount}개)`, 'secondary', () => { postCount += 50; render(); }),
        h('p', { class: 'muted' }, _('글을 누르면 자세한 숫자가 나오고 유형과 소재를 고칠 수 있습니다. 약이 붙은 팔로워는 추정치입니다. 1천 회당은 조회수 1,000회마다 늘어난 팔로워입니다.'))));
  },
  mine: minePage,
  network: networkPage,
  tests() {
    return page(_('실험'), _('한 번에 하나씩 비교합니다'), null,
      S.experiments.map(e => panel(e.name, _`${_(e.status)} · ${_(e.metric)} 중앙값`, h('p', {}, e.hypothesis),
        h('dl', { class: 'j-metrics', style: 'margin:.85rem 0' }, ['A', 'B'].map(k => metric(e['arm_' + k.toLowerCase()], e.arms[k].value == null ? _('없음') : n(e.arms[k].value) + (e.metric === '댓글률' ? '%' : ''), _`판정 ${e.arms[k].n}개 · 배정 ${e.arms[k].assigned}개`))),
        h('p', {}, e.conclusion || _(e.verdict)),
        h('div', { class: 'j-actions', style: 'margin-top:.85rem' }, button(_('글 배정'), 'secondary', () => assign(e)), button(_('상태와 결론'), 'ghost', () => finish(e))))),
      panel(_('새 실험'), null, form(_('추가'), (d, b) => send('experiment', d, _('실험을 추가했습니다.'), b),
        h('div', { class: 'j-form__row' }, field(_('이름'), 'name', { required: true }), field(_('가설'), 'hypothesis')),
        h('div', { class: 'j-form__row' }, field(_('조건 A'), 'arm_a', { required: true }), field(_('조건 B'), 'arm_b', { required: true }), field(_('볼 지표'), 'metric', { options: ['조회수', '댓글률'], value: _('조회수') })))));
  },
  bench() {
    return page(_('벤치마킹'), _('새 글 검색과 7일 조회수는 Meta 심사를 통과해야 채워집니다'), null,
      panel(_('외부 글 모으기'), _('잘 쓴 글의 링크'), form(_('저장'), (d, b) => send('scrap', d, _('저장했습니다.'), b), field(_('링크'), 'url', { type: 'url', required: true }), field(_('글 내용이나 요약'), 'text', { area: true }), h('div', { class: 'j-form__row' }, field(_('작성자'), 'author'), field(_('언어'), 'lang', { options: ['한국어', '영어', '일본어'] }), field(_('모은 이유'), 'why')))),
      S.scraps.length > 0 && panel(_('모아 둔 외부 글'), _`${S.scraps.length}개`, h('ul', { class: 'list' }, S.scraps.map(x => h('li', {}, x.text && h('p', { class: 'pre' }, x.text), h('div', { class: 'row muted' }, [x.author, _(x.lang), x.why].filter(Boolean).join(' · '), ext(x.url, _('열기')), button(_('지우기'), 'ghost', e => send('scrap-delete', { id: x.id }, _('지웠습니다.'), e.currentTarget))))))),
      panel(_('지켜보는 계정'), _('메모를 적은 계정은 답글 달 곳으로 돌아가며 나옵니다'), S.watch.length ? some('watch', S.watch, 10, w => h('li', { class: 'side' }, h('div', {}, ext(profile(w.username), '@' + w.username), h('p', { class: 'muted' }, [w.followers != null && _`팔로워 ${n(w.followers)}`, w.median_likes != null && _`좋아요 ${n(w.median_likes)}`, w.median_replies != null && _`댓글 ${n(w.median_replies)}`].filter(Boolean).join(' · ')), w.note && h('p', { class: 'muted' }, w.note)),
        button(_('지우기'), 'ghost', e => send('watch-delete', { username: w.username }, _('지웠습니다.'), e.currentTarget), { 'aria-label': _`@${w.username} 지우기` })), 'list tight') : empty(_('지켜볼 계정을 추가해 주세요.')),
        S.watch.length > 0 && h('p', { class: 'muted' }, _('좋아요와 댓글은 그 계정이 최근에 올린 글의 중앙값입니다.')),
        h('div', { style: 'margin-top:1rem' }, form(_('계정 추가나 메모 고치기'), (d, b) => send('watch', d, _('저장했습니다.'), b), h('div', { class: 'j-form__row' }, field(_('계정 이름'), 'username', { required: true, autocapitalize: 'none' }), field(_('메모'), 'note'))))),
      S.found.length > 0 && panel(_('찾은 글'), S.found_total > S.found.length ? _`${n(S.found_total)}개 중 좋아요 상위 ${S.found.length}개` : _`${S.found.length}개`, h('ul', { class: 'list' }, S.found.map(f => h('li', {}, h('p', { class: 'pre' }, line(f.text, 240)), h('div', { class: 'row muted' }, [`@${f.username}`, f.q, md(A.dayOf(f.ts)), f.likes != null && _`좋아요 ${n(f.likes)} · 댓글 ${n(f.replies)}`].filter(Boolean).join(' · '), ext(f.permalink, _('열기')), safe(f.permalink) && button(_('모으기'), 'ghost', e => send('scrap', { url: f.permalink, author: f.username, text: f.text, why: f.q || _('반응이 큰 글') }, _('모았습니다.'), e.currentTarget))))))));
  },
  settings() {
    if (!S.web) return page(_('설정'), null, null, alerts(), languagePanel());
    const box = h('div', { class: 'stack' }, empty(_('불러오는 중입니다.')));
    busy(null, async () => box.replaceChildren(...accountPanels(await api('account'), box)));
    return page(_('설정'), null, null, connection(), arrivalsPanel(), planPanel(), box, languagePanel(), updates());
  },
  more: () => page(_('더보기'), null, S.web && h('a', { href:'/explore' }, _('공개 글쓰기 홈 ↗')), h('section', { class: 'j-panel' }, h('ul', { class: 'list' }, entriesForApp(MORE).map(([k, t]) => h('li', {}, h('a', { class: 'go', href: '#' + k }, h('strong', {}, TABS[k]), h('span', { class: 'muted' }, t))))))),
};

/* ---------- 설정 ---------- */

const languagePanel = () => panel(_('언어'), 'Language', select([['ko', '한국어'], ['en', 'English']], LANG, { 'aria-label': 'Language', style: 'width:auto', onchange: e => speak(e.target.value) }, null));
const updates = () => { const [now, ...old] = U.NOTES, note = v => v.parts.map(([name, list]) => [h('h3', { class: 'sub' }, _(name)), h('ul', { class: 'how' }, list.map(t => h('li', {}, _(t))))]);
  return panel(_`버전 ${now.version}`, md(now.date), h('p', {}, h('strong', {}, _(now.title))), fold('update' + now.version, _('달라진 점 보기'), note(now)), old.map(v => fold('update' + v.version, `${v.version} ${_(v.title)}`, note(v)))); };

function connection(quick=false) {
  const { token, sync } = S, paste = form(_('연결'), (d, b) => busy(b,async()=>{
    const token=d.token.trim();
    if(!/^[\w.|-]{20,1000}$/.test(token))throw Error(_('토큰 형식을 확인하세요.'));
    b.form.reset();
    await call('token',{token});
    render();
    toast(S.sync?.problem?_('계정 연결 후 수집 문제가 생겼습니다. 설정에서 확인하세요.'):_('계정을 연결했습니다.'));
  }),
    field(_('액세스 토큰'), 'token', { type: 'password', autocomplete: 'off', required: true, hint: _('내 Meta 앱에서 만든 토큰입니다. 암호화해 보관하고, 이 화면에 다시 보여 주지 않습니다.') }));
  const go = text => S.link && [h('div', { class: 'j-actions' }, h('a', { class: 'j-btn', href: '/connect' }, text)), h('p', { class: 'muted' }, _('쓰레드 로그인 창이 열립니다. 이 사이트를 운영하는 사람이 내 계정을 앱의 테스터로 초대하고, 내가 쓰레드 앱에서 수락한 뒤에 됩니다.'))];
  if (!token) return panel(_('쓰레드 연결'), _('아직 연결 전'), h('p', {}, _('10분마다 내 글, 댓글, 팔로워 숫자를 받아 옵니다. 글을 올리거나 답글을 다는 기능은 쓰지 않습니다.')), quick && empty(_('Meta 앱의 내 Threads 액세스 토큰을 입력하세요. 프로필·인사이트·댓글 권한을 확인한 뒤 자동으로 수집합니다. 목표 설정은 나중에 해도 돼요.')),
    quick ? [paste,go(_('쓰레드 로그인으로 연결'))] : [go(_('쓰레드 연결하기')), S.link ? fold('token', _('토큰으로 연결하기'), paste) : paste],
    !S.owner && h('p', { class: 'muted' }, _('받아 온 기록은 사람마다 따로 보관해 다른 친구는 볼 수 없습니다. 다만 이 사이트를 운영하는 사람은 저장소를 다룰 수 있습니다. 그 점이 걸리면 직접 설치해 쓰는 편이 낫습니다.')));
  return panel(_('쓰레드 연결'), '@' + S.me, sync?.problem?.blocked ? blocked() : sync?.problem ? callout(sync.problem.expired ? 'danger' : 'warn', sync.problem.expired ? _('연결이 더는 통하지 않습니다') : _('마지막 수집에 실패했습니다'), _(sync.problem.message)) : null,
    h('p', {}, sync?.at ? _`10분마다 숫자를 받습니다. 마지막은 ${ago(sync.at)}입니다.` : _('곧 첫 숫자를 받습니다.')),
    h('p', { class: 'muted' }, _`연결은 ${md(A.dayOf(token.expires))}까지이고, 그 전에 스스로 늘립니다.`),
    sync?.errors?.length > 0 && fold('errors', _`건너뛴 항목 ${sync.errors.length}개`, h('ul', {}, sync.errors.map(e => h('li', {}, _(e))))),
    fold('token', _('다시 연결하기'), go(_('쓰레드 로그인으로')), paste),
    h('div', { class: 'j-actions' }, button(_('연결 끊기'), 'ghost', e => confirm(_('쓰레드 연결을 끊을까요? 모아 둔 기록은 그대로 남습니다.')) && send('token-delete', {}, _('연결을 끊었습니다.'), e.currentTarget))));
}
/** Meta에서 내려받은 zip에서 팔로우 시각만 꺼내 넣는다. zip은 이 기기 밖으로 나가지 않는다. */
/** 팔로우 기록이 끝난 지 며칠인지. 7일이 넘으면 새로 넣으라고 알린다. */
const stale = () => { const h = S.arrivals?.hours.at(-1)?.[0], d = h == null ? 0 : Math.floor((S.now - (h + 1) * 3600) / 86400); return d > 7 ? d : 0; };
function arrivalsPanel() {
  const have = S.arrivals, total = have?.hours.reduce((s, r) => s + r[1], 0), end = have && have.hours.at(-1)[0] * 3600;
  const pick = h('input', { type: 'file', accept: '.zip,application/zip', hidden: true, onchange: () => {
    const file = pick.files[0];
    pick.value = '';
    if (file) busy(open, async () => {
      const { readArrivals } = await import('/arrivals.mjs'), hours = await readArrivals(await file.arrayBuffer());
      await call('arrivals', { hours });
      render();
      toast(_`팔로우 시각 ${n(hours.reduce((s, r) => s + r[1], 0))}명분을 넣었습니다. 글마다 새 팔로워를 다시 셈했습니다.`);
    });
  } }), open = button(have ? _('새 파일로 바꾸기') : _('zip 고르기'), have ? 'secondary' : '', () => pick.click());
  return panel(_('실제 팔로우 기록'), have ? _`${n(total)}명, ${md(A.dayOf(end))}까지` : _('넣으면 추정이 정확해집니다'),
    stale() > 0 && h('p', {}, h('strong', {}, _`기록이 끝난 지 ${stale()}일 지났습니다. 팔로우 기록을 새로 넣으면 더 정확해집니다.`)),
    h('p', {}, _('팔로워가 언제 왔는지로 글마다 데려온 사람을 다시 나눕니다. Meta 계정 센터의 내 정보 다운로드에서 받은 zip을 그대로 고르면 됩니다.')),
    h('p', { class: 'muted' }, _('파일은 이 기기에서만 열고, 한 시간에 몇 명이 왔는지만 저장합니다. 계정 이름은 저장하거나 보내지 않고, DM과 연락처는 열지 않습니다. 그 뒤에 온 사람은 10분마다 재는 팔로워 수로 이어서 셈하고, 맞팔은 기록의 마지막 두 주만큼 온다고 보고 뺍니다.')),
    pick, h('div', { class: 'j-actions' }, open, have && button(_('기록 지우기'), 'ghost', e => confirm(_('넣은 팔로우 기록을 지울까요? 글마다 새 팔로워는 팔로워 수로만 다시 셈합니다.')) && send('arrivals', { remove: true }, _('지웠습니다.'), e.currentTarget))));
}
function planPanel() {
  const c = S.config, lines = a => a.map(x => x.join(' ')).join('\n'), list = a => a.join(', ');
  return panel(_('목표와 관심 말'), S.planned ? null : _('아직 정하기 전'), form(_('저장'), (d, b) => send('plan', d, _('저장했습니다.'), b),
    h('div', { class: 'j-form__row' }, count(_('목표 팔로워'), 'goal_followers', c.goal_followers), field(_('언제까지'), 'goal_date', { type: 'date', value: c.goal_date || '', hint: _('비워 두어도 됩니다.') }), count(_('30일 조회수 목표'), 'goal_views_30d', c.goal_views_30d ?? '')),
    field(_('관심 말'), 'interests', { value: list(c.interests), placeholder: _('육아, 자취 요리, 디자이너'), hint: _('내가 겪어서 할 말이 있는 것. 쉼표로 나눕니다. 뜨는 이슈와 쓰레드 검색에 씁니다.') }),
    field(_('빼고 볼 말'), 'mute', { area: true, rows: 2, value: list(c.mute), hint: _('이 말이 들어간 이슈는 보여 주지 않고, 초안에 있으면 알려 줍니다.') }),
    fold('plan-more', _('더 자세히'),
      field(_('일정'), 'events', { area: true, rows: 3, value: lines(c.events), placeholder: _('2027-03-02 개강'), hint: _('한 줄에 하나씩, 날짜 뒤에 이름을 적습니다.') }),
      field(_('중간 목표'), 'milestones', { area: true, rows: 4, value: lines(c.milestones), placeholder: '2027-03-01 3000', hint: _('한 줄에 하나씩, 날짜 뒤에 팔로워 수를 적습니다. 비워 두면 목표 날짜까지 고르게 나눕니다.') }),
      field(_('소재'), 'topics', { area: true, rows: 3, value: list(c.topics), hint: _('글과 글감을 나눌 이름입니다.') }),
      field(_('신분이 드러나는 말'), 'identity', { area: true, rows: 2, value: list(c.identity), hint: _('이 말이 든 답글과 아닌 답글의 조회수를 견줍니다. 새로 받는 답글부터 셉니다.') }))));
}
const ago2 = t => t ? _`${ago(t)}에 씀` : _('아직 안 씀');
const once = (title, value, ...kids) => dialog(title, h('p', { class: 'pre draft' }, value), h('div', { class: 'j-actions' }, copy(value, '')), kids);
const steps = (...list) => h('ol', { class: 'how' }, list.map(kids => h('li', {}, kids)));
/** 내 AI가 기록을 읽는 길 */
function aiPanel(a, again) {
  const at = location.origin + '/mcp';
  const make = (d, b) => busy(b, async () => {
    const r = await api('key', d);
    again(r.account);
    once(_('새 접속 키'), r.key, callout('warn', _('지금 복사해 두세요'), _('창을 닫으면 다시 볼 수 없습니다. 이 키를 가진 사람은 내 기록을 읽을 수 있으니 남에게 보내지 마세요.')),
      fold('claude-code', _('Claude Code에서 쓰려면'), h('p', { class: 'pre draft' }, `claude mcp add --transport http threads ${at} --header "Authorization: Bearer ${r.key}"`), copy(`claude mcp add --transport http threads ${at} --header "Authorization: Bearer ${r.key}"`)));
  });
  return panel(_('내 AI 연결'), a.keys.length ? _`${a.keys.length}곳 연결` : _('쓰던 AI가 내 성적을 읽습니다'),
    h('p', {}, _('연결하면 ChatGPT나 Claude에게 "내 쓰레드에서 글감 찾아 줘"라고 물을 수 있습니다. 글 성적과 댓글, 뜨는 이슈를 읽고, 고른 글감을 여기에 담아 줍니다. 쓰레드에 올리거나 답글을 달 수는 없습니다.')),
    h('div', { class: 'row' }, _('내 주소 '), h('code', {}, at), copy(at, 'ghost')),
    a.keys.length > 0 && h('ul', { class: 'list tight' }, a.keys.map(k => h('li', { class: 'row between' }, h('span', {}, _(k.name), h('span', { class: 'muted' }, ` ${k.tail.length > 4 ? _('로그인으로 연결') : '…' + k.tail} · ${ago2(k.seen)}`)), button(_('끊기'), 'ghost', e => confirm(_`${k.name} 연결을 끊을까요? 그 AI는 더 읽지 못합니다.`) && busy(e.currentTarget, async () => { again(await api('key-delete', { id: k.id })); toast(_('연결을 끊었습니다.')); }))))),
    h('p', { class: 'muted' }, _('주소를 넣으면 이 사이트의 허락 화면이 열립니다. 허락하기를 누르면 끝입니다. 아래에서 쓰는 AI를 골라 주세요.')),
    fold('ai-chatgpt-app', _('ChatGPT 데스크톱 앱, Codex'), steps(
      [_('앱의 Settings에서 MCP servers를 열고 Add server를 누릅니다.')],
      [_('이름은 threads, 방식은 Streamable HTTP를 고르고 주소에는 위의 내 주소를 넣습니다.')],
      [_('저장하고 Restart를 누릅니다. 목록에 Authenticate가 보이면 눌러 이 사이트에서 허락하기를 누릅니다.')],
      [_('대화창에 /mcp를 입력해 threads가 연결됐는지 보고 "글감 3개 찾아 줘"라고 말해 봅니다.')],
      [_('이 사이트가 업데이트되면 MCP servers에서 Restart를 눌러 새 도구를 받습니다.')])),
    fold('ai-chatgpt', _('ChatGPT 웹'), steps(
      [_('컴퓨터의 웹 브라우저에서 '), ext('https://chatgpt.com/plugins', _('ChatGPT의 플러그인 화면')), _('을 엽니다.')],
      [_('더하기 단추를 누르고 Add custom MCP server를 고릅니다.')],
      [_('이름은 쓰레드, Connection의 Server URL에는 위의 내 주소를 넣습니다.')],
      [_('인증은 OAuth를 고릅니다. 아이디와 시크릿 칸이 보이면 비워 둡니다.')],
      [_('안내를 읽고 I understand and want to continue, Create as a plugin을 차례로 누릅니다.')],
      [_('만든 플러그인을 설치하고, 이 사이트가 열리면 허락하기를 누릅니다.')],
      [_('새 대화에서 @를 눌러 쓰레드를 고르고 "글감 3개 찾아 줘"라고 말해 봅니다.')],
      [_('이 사이트가 업데이트되면 플러그인 설정에서 Refresh를 눌러 새 도구를 받습니다.')])),
    fold('ai-how', 'Claude', steps(
      [ext('https://claude.ai/customize/connectors', _('Claude의 커넥터 화면')), _('에서 추가(Add), 커스텀 커넥터 추가(Add custom connector)를 누릅니다.')],
      [_('위의 내 주소를 넣고 계속(Continue)을 누릅니다. 로그인 방식(Sign-in method)은 OAuth입니다.')],
      [_('추가한 뒤 연결(Connect)을 누르고, 이 사이트가 열리면 허락하기를 누릅니다.')],
      [_('새 대화에서 "내 쓰레드에서 글감 3개 찾아 줘"라고 말해 봅니다.')])),
    fold('ai-more', _('다른 AI'), h('ul', { class: 'how' },
      h('li', {}, _('Perplexity: Plugins, Add custom, Add MCP connector, Remote를 차례로 누르고 주소를 넣습니다. Advanced의 Authentication은 OAuth입니다.')),
      h('li', {}, _('Mistral: Connectors, Add Connector, Custom MCP Connector를 차례로 누르고 주소를 넣습니다.')),
      h('li', {}, 'Grok: ', ext('https://grok.com/connectors', _('커넥터 화면')), _('에서 New Connector, Custom을 누르고 주소를 넣습니다.')),
      ...[['Claude Code', `claude mcp add --transport http threads ${at}`, 'claude mcp login threads'], ['Codex', `codex mcp add threads --url ${at}`, 'codex mcp login threads'], ['Gemini CLI', `gemini mcp add --transport http threads ${at}`, '/mcp auth threads']].map(([name, ...lines]) =>
        h('li', {}, _`${name}: ${name === 'Gemini CLI' ? _('첫 줄은 터미널에, 둘째 줄은 Gemini 안에') : _('아래 두 줄을 터미널에 차례로')} 넣습니다.`, lines.map(t => h('div', { class: 'row' }, h('code', {}, t), copy(t, 'ghost')))))),
      h('p', { class: 'muted' }, _('원격 MCP 서버와 OAuth를 받는 다른 앱도 같은 주소로 연결합니다.'))),
    fold('ai-key', _('로그인 창이 없는 앱은 접속 키로'), h('p', {}, _('앱이 키를 달라고 하면 여기서 만들어 붙여 넣습니다. 보내는 방식은 Authorization: Bearer입니다.')),
      form(_('접속 키 만들기'), make, field(_('어디에 쓸 키인지'), 'name', { placeholder: _('내 AI'), maxlength: 40 }))),
    h('p', { class: 'muted' }, _('AI가 읽은 내용은 그 AI 회사로 전해집니다.')));
}
const worker = '/sw.js?lang=' + LANG;
/** 이 기기의 알림. 아이폰은 홈 화면에 추가한 앱에서만 켤 수 있다. */
function pushPanel() {
  const box = h('div', { class: 'stack' }), can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const draw = async () => {
    if (!can) return box.replaceChildren(h('p', { class: 'muted' }, /iPhone|iPad/.test(navigator.userAgent) ? _('아이폰에서는 공유 단추를 눌러 홈 화면에 추가한 뒤, 그 아이콘으로 열어야 알림을 켤 수 있습니다.') : _('이 브라우저는 알림을 받을 수 없습니다.')));
    // 브라우저와 서버가 모두 알고 있어야 켜진 것이다
    const { key, on } = await api('push'), sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    box.replaceChildren(sub && on ? button(_('이 기기의 알림 끄기'), 'ghost', e => busy(e.currentTarget, async () => { await api('push-delete', {}); await sub.unsubscribe(); await draw(); toast(_('알림을 껐습니다.')); }))
      : button(_('이 기기에서 알림 켜기'), '', e => busy(e.currentTarget, async () => {
        if (await Notification.requestPermission() !== 'granted') throw Error(_('알림이 막혀 있습니다. 휴대폰이나 브라우저 설정에서 허용해 주세요.'));
        await sub?.unsubscribe();
        const raw = Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
        await navigator.serviceWorker.register(worker);
        const made = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
        const { sent } = await api('push', { endpoint: made.endpoint });
        await draw();
        toast(sent ? _('알림을 켰습니다. 곧 첫 알림이 옵니다.') : _('켰지만 첫 알림을 보내지 못했습니다. 잠시 뒤 껐다 켜 주세요.'));
      })));
  };
  draw().catch(() => box.replaceChildren(h('p', { class: 'muted' }, _('이 브라우저는 알림을 받을 수 없습니다.'))));
  return panel(_('휴대폰 알림'), null, h('p', {}, _('글이 평소의 2배 넘게 퍼질 때, 글감에 적은 올릴 시각이 됐을 때, 관심 말이 이슈로 떴을 때 알려 줍니다. 30분마다 살피고, 하루 다섯 번까지, 밤 11시부터 아침 8시까지는 쉽니다.')), box);
}
function friendsPanel(a, again) {
  const make = (b, person, name) => busy(b, async () => {
    const r = await api('invite', person ? { person } : {}), url = `${location.origin}/login#${r.code}`;
    again(r.account);
    once(person ? _`${name}님의 새 비밀번호 주소` : _('초대 주소'), url, h('p', {}, person ? _('하루 안에 한 번 쓸 수 있습니다. 새 비밀번호를 정하면 그 사람의 기기는 모두 로그아웃됩니다.') : _('일주일 안에 한 사람이 한 번 쓸 수 있습니다. 친구가 열어 아이디와 비밀번호를 스스로 정합니다.')));
  });
  return panel(_('함께 쓰는 친구'), _`${a.people.length}명`, h('p', {}, _('초대 주소로만 들어올 수 있습니다. 기록은 사람마다 따로 보관하고, 서로의 숫자는 보이지 않습니다.')),
    a.people.length > 0 && h('ul', { class: 'list tight' }, a.people.map(p => h('li', { class: 'row between' }, h('span', {}, p.name, h('span', { class: 'muted' }, _` 마지막 ${ago(p.seen)}`)), h('span', { class: 'row' }, button(_('비밀번호 새로 정하기'), 'ghost', e => make(e.currentTarget, p.id, p.name)),
      button(_('내보내기'), 'ghost', e => confirm(_`${p.name}님의 계정과 기록을 모두 지울까요? 되돌릴 수 없습니다.`) && busy(e.currentTarget, async () => { again(await api('person-delete', { id: p.id })); toast(_('계정과 기록을 지웠습니다.')); })))))),
    h('div', { class: 'j-actions' }, button(_('초대 주소 만들기'), '', e => make(e.currentTarget))),
    !S.link && h('p', { class: 'muted' }, _('쓰레드 연결 단추는 아직 꺼져 있습니다. 앱 아이디와 시크릿을 넣으면 친구가 단추로 연결할 수 있고, 그 전에는 각자 만든 토큰을 붙여 넣어야 합니다.')));
}
function accountPanels(a, box) {
  const secret = (label, name, auto, hint) => field(label, name, { type: 'password', autocomplete: auto, required: name === 'current', minlength: name === 'current' ? null : 9, hint });
  const again = d => box.replaceChildren(...accountPanels(d, box));
  return [
    aiPanel(a, again), pushPanel(), a.owner && friendsPanel(a, again),
    panel(_('아이디와 비밀번호'), a.changed ? _`${md(A.dayOf(a.changed))}에 바꿈` : _('처음 비밀번호를 쓰는 중'), form(_('바꾸기'), (d, b) => {
      if (d.password !== d.again) return toast(_('새 비밀번호 두 칸이 서로 다릅니다.'));
      busy(b, async () => { again(await api('account', { current: d.current, name: d.name, password: d.password })); toast(_('바꿨습니다. 다른 기기는 모두 로그아웃됐습니다.')); });
    }, field(_('아이디'), 'name', { value: a.name, autocomplete: 'username', autocapitalize: 'none', required: true }), secret(_('지금 비밀번호'), 'current', 'current-password'),
      secret(_('새 비밀번호'), 'password', 'new-password', _('9자 이상. 비워 두면 아이디만 바뀝니다.')), secret(_('새 비밀번호 한 번 더'), 'again', 'new-password'))),
    panel(_('로그인한 기기'), _`${a.devices.length}대`, h('ul', { class: 'list tight' }, a.devices.map(d => h('li', { class: 'row between' }, h('span', {}, _(d.device), ' ', d.here && badge(_('이 기기'), 'accent')), h('span', { class: 'muted' }, ago(d.seen))))),
      h('div', { class: 'j-actions' }, button(_('로그아웃'), 'secondary', e => busy(e.currentTarget, async () => { await api('logout', {}); location.replace('/login'); })),
        a.devices.length > 1 && button(_('다른 기기 모두 로그아웃'), 'ghost', e => busy(e.currentTarget, async () => { again(await api('logout-others', {})); toast(_('다른 기기를 로그아웃시켰습니다.')); })))),
    panel(_('내 기록'), null, h('p', {}, _('글, 조회수, 댓글, 글감을 파일 하나로 받습니다. 연결에 쓰는 토큰은 들어 있지 않습니다.')), h('div', { class: 'j-actions' }, h('a', { class: 'j-btn j-btn--sm j-btn--secondary', href: '/api/export', download: 'threads-10k.json' }, _('내려받기'))),
      !a.owner && fold('leave', _('계정 지우기'), h('p', {}, _('계정과 모아 둔 기록을 모두 지웁니다. 되돌릴 수 없습니다. 쓰레드의 글은 그대로입니다.')),
        form(_('모두 지우기'), (d, b) => confirm(_('계정과 기록을 모두 지울까요? 되돌릴 수 없습니다.')) && busy(b, async () => { await api('leave', d); location.replace('/login'); }), secret(_('지금 비밀번호'), 'current', 'current-password'))))].filter(Boolean);
}

function assign(e) {
  const recent = S.posts.slice(0, 40), arm = p => e.arms.A.posts.includes(p.id) ? 'A' : e.arms.B.posts.includes(p.id) ? 'B' : '';
  dialog(_`${e.name}: 글 배정`, recent.length ? h('ul', { class: 'list' }, recent.map(p => h('li', {}, h('p', { class: 'clip' }, line(p.text, 140)),
    select([['A', e.arm_a], ['B', e.arm_b]], arm(p), { 'aria-label': _('조건'), onchange: ev => send('assign', { experiment_id: e.id, post_id: p.id, arm: ev.target.value }) }, _('배정 안 함'))))) : empty(_('수집한 글이 없습니다.')));
}
function finish(e) {
  const d = dialog(_`${e.name}: 결론`, form(_('저장'), async (v, b) => await send('experiment', { id: e.id, ...v }, _('저장했습니다.'), b) && d.close(), field(_('상태'), 'status', { options: ['대기', '진행', '완료'], value: e.status }), field(_('결론'), 'conclusion', { area: true, value: e.conclusion || '' })));
}

/* ---------- 시작 ---------- */

function render() {
  const hash = location.hash.slice(1), tab = Object.hasOwn(VIEWS, hash) && (S.web || !ONLINE.includes(hash)) ? hash : 'today', low = Object.hasOwn(MORE, tab) ? 'more' : tab;
  const open = new Set([...document.querySelectorAll('#main details[open][data-key]')].map(d => d.dataset.key));
  untip();
  document.title = _`${TABS[tab] || _('더보기')} · 쓰레드 1만`;
  $('#explore-link').hidden = !S.web;
  $('#dev-link').hidden = !S.web;
  $('#who').textContent = S.demo ? _('가상 데이터') : S.me ? '@' + S.me : '';
  $('#nav').replaceChildren(...entriesForApp(TABS).map(([k, v]) => h('li', {}, h('a', { href: '#' + k, 'aria-current': k === tab && 'page' }, v))));
  const asks = waiting().length;
  $('#tabs').replaceChildren(...Object.entries(ICONS).map(([k, path]) => h('a', { href: '#' + k, 'aria-current': k === low && 'page' }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: path })), TABS[k] || _('더보기'),
    k === 'replies' && asks > 0 && h('b', { 'aria-label': _`답할 댓글 ${asks}개` }, asks))));
  $('#main').replaceChildren(...VIEWS[tab]().flat().filter(Boolean));
  for (const d of document.querySelectorAll('#main details[data-key]')) d.open = open.has(d.dataset.key);
}
addEventListener('hashchange', () => { if (location.hash.slice(1) !== 'ideas') { ideaPick = false; ideaSelected.clear(); } if (S) { render(); scrollTo(0, 0); } });
document.addEventListener('visibilitychange', () => { if (S && !document.hidden) freshen(); });
Promise.all([import('/analytics.mjs'), import('/coach.mjs'), import('/growth.mjs'), import('/updates.mjs'), import('/cards.mjs'), api('data')]).then(([a, c, g, u, cards, d]) => {
  G = g; Say = g.words(LANG === 'en');
  A = a; C = c; U = u; Cards = cards; absorb(d); rebuild(); loaded = clock();
  render();
  freshen();
  // 언어를 바꿨으면 알림도 그 언어로 온다. 켜 둔 알림은 그대로 이어진다.
  navigator.serviceWorker?.getRegistration().then(r => r && !r.active?.scriptURL.endsWith(worker) && navigator.serviceWorker.register(worker)).catch(() => {});
}).catch(e => $('#main').replaceChildren(h('div', { class: 'stack' }, empty(_(e.message)), h('div', {}, button(_('다시 시도'), 'secondary', () => location.reload())))));
