'use strict';
// 관계망 화면. orbit, spread, weave는 화면과 무관한 배치 계산이라 Node로도 시험한다.
// 난수를 쓰지 않아 같은 자료면 늘 같은 자리에 놓인다.

const TIERS = [[10, '댓글 10번 이상'], [4, '4~9번'], [2, '2~3번'], [1, '1번'], [0, '댓글 없음']];
const dotSize = p => p.in ? Math.min(16, 4 + 1.7 * Math.sqrt(p.in)) : 4.5;

/** 나를 중심에 두고, 댓글이 많을수록 안쪽에, 묶음마다 다른 방향에 앉힌다. */
function orbit(people, order, keyOf) {
  const groups = order.map(key => ({ key, list: people.filter(p => keyOf(p) === key) })).filter(g => g.list.length);
  const open = .5, gap = .1, room = 2 * Math.PI - open - gap * (groups.length - 1);
  // 안쪽은 둘레가 짧으므로 단골이 많은 묶음을 넓힌다. 인원에 정비례시키면 작은 묶음이 사라져 차이도 줄인다.
  const share = groups.map(g => (g.list.length + 6 * g.list.filter(p => p.in >= 4).length) ** .6), sum = share.reduce((a, b) => a + b, 0);
  const wide = share.map(v => Math.max(.3, room * v / sum)), over = room / wide.reduce((a, b) => a + b, 0);
  let angle = -Math.PI / 2 + open / 2;
  groups.forEach((g, i) => { g.width = wide[i] * over; g.mid = angle + g.width / 2; angle += g.width + gap; });

  const dots = [], rings = [];
  let r = 58;
  TIERS.forEach(([min, label], t) => {
    const max = t ? TIERS[t - 1][0] : Infinity;
    const left = groups.map(g => g.list.filter(p => p.in >= min && p.in < max).sort((a, b) => b.in - a.in || b.last - a.last));
    const all = left.flat();
    if (!all.length) return;
    const pitch = 2 * Math.max(...all.map(dotSize)) + 5;
    while (left.some(l => l.length)) {
      const at = r + pitch / 2, step = 2 * Math.asin(Math.min(1, pitch / 2 / at));
      groups.forEach((g, i) => {
        const row = left[i].splice(0, Math.max(1, Math.floor(g.width / step)));
        row.forEach((p, j) => {
          const a = g.mid + (j - (row.length - 1) / 2) * step;
          dots.push({ id: p.id, p, r: dotSize(p), x: at * Math.cos(a), y: at * Math.sin(a) });
        });
      });
      r += pitch;
    }
    rings.push({ label, r: r + 5 });
    r += 14;
  });
  const signs = groups.map(g => ({ key: g.key, n: g.list.length, x: (r + 8) * Math.cos(g.mid), y: (r + 8) * Math.sin(g.mid) }));
  return { dots, rings, signs, posts: [], links: [], box: [-r, -r, r, r] };
}

/** 고른 묶음만 원 전체에 한 줄씩 펼쳐, 저마다 바깥쪽으로 이름을 쓸 자리를 준다. */
function spread(people) {
  const open = .5, lane = 15, name = 95, dots = [], rings = [];
  let r = 58;
  TIERS.forEach(([min, label], t) => {
    const list = people.filter(p => p.in >= min && p.in < (t ? TIERS[t - 1][0] : Infinity)).sort((a, b) => b.in - a.in || b.last - a.last);
    if (!list.length) return;
    const pitch = Math.max(lane, 2 * Math.max(...list.map(dotSize)) + 3), step = (2 * Math.PI - open) / list.length;
    // 이웃한 점 사이가 pitch보다 좁아지지 않는 반지름
    r = Math.max(r, pitch / 2 / Math.sin(Math.min(step, Math.PI) / 2));
    list.forEach((p, i) => {
      const a = -Math.PI / 2 + open / 2 + (i + .5) * step;
      dots.push({ id: p.id, p, r: dotSize(p), x: r * Math.cos(a), y: r * Math.sin(a) });
    });
    r += name;
    rings.push({ label, r });
    r += 12;
  });
  return { dots, rings, signs: [], posts: [], links: [], box: [-r, -r, r, r] };
}

/** 내 글을 거점으로, 한 글에만 온 사람은 그 글 둘레에, 여러 글에 온 사람은 글과 글 사이에 놓는다. */
function weave(people, posts, limit = 16) {
  const kept = [...posts].sort((a, b) => b.people - a.people || b.ts - a.ts).slice(0, limit).sort((a, b) => a.ts - b.ts);
  const hub = new Map(kept.map(p => [p.id, { id: p.id, post: p, r: 12 + 2 * Math.sqrt(p.people), petals: [] }]));
  const between = [], links = [];
  for (const p of people) {
    const to = Object.keys(p.posts).filter(i => hub.has(i)).map(i => hub.get(i));
    if (!to.length) continue;
    const dot = { id: p.id, p, r: dotSize(p), to };
    if (to.length === 1) to[0].petals.push(dot); else between.push(dot);
    for (const h of to) links.push({ dot, hub: h, n: p.posts[h.id] });
  }
  const hubs = [...hub.values()].filter(h => links.some(l => l.hub === h));
  hubs.forEach((h, i) => {
    let at = h.r, k = 0;
    while (k < h.petals.length) {
      const row0 = h.petals.slice(k), big = Math.max(...row0.map(d => d.r));
      at += big + 7;
      // 아래쪽은 글 제목 자리로 비운다.
      const arc = 4 * Math.PI / 3, step = 2 * Math.asin(Math.min(1, (big + 2.5) / at)), row = row0.slice(0, Math.floor(arc / step) + 1);
      const wide = Math.max(step, Math.min(arc / Math.max(1, row.length - 1), 1.1));
      row.forEach((d, j) => { const a = (j - (row.length - 1) / 2) * wide - Math.PI / 2; d.dx = at * Math.cos(a); d.dy = at * Math.sin(a); });
      at += big;
      k += row.length;
    }
    h.R = at + 30;
    const a = i / hubs.length * 2 * Math.PI - Math.PI / 2;
    h.x = 260 * Math.cos(a); h.y = 200 * Math.sin(a);
  });
  between.forEach((d, i) => {
    d.x = d.to.reduce((v, h) => v + h.x, 0) / d.to.length + Math.cos(i * 2.4) * 12;
    d.y = d.to.reduce((v, h) => v + h.y, 0) / d.to.length + Math.sin(i * 2.4) * 12;
    d.R = d.r + 3;
  });
  const free = [...hubs, ...between];
  const apart = push => {
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
      const a = free[i], b = free[j], dx = b.x - a.x || .1, dy = b.y - a.y || .1, dist = Math.hypot(dx, dy), need = a.R + b.R + 4;
      if (dist >= need) continue;
      const f = (need - dist) / dist * push, heavy = a.post && !b.post ? .1 : b.post && !a.post ? .9 : .5;
      a.x -= dx * f * heavy; a.y -= dy * f * heavy; b.x += dx * f * (1 - heavy); b.y += dy * f * (1 - heavy);
    }
  };
  for (let t = 0; t < 300; t++) {
    const cool = 1 - t / 300;
    for (const h of hubs) { h.x -= h.x * .012 * cool; h.y -= h.y * .02 * cool; }
    for (const d of between) for (const h of d.to) {
      const dx = h.x - d.x, dy = h.y - d.y;
      d.x += dx * .06 * cool; d.y += dy * .06 * cool; h.x -= dx * .008 * cool; h.y -= dy * .008 * cool;
    }
    apart(.6);
  }
  for (let t = 0; t < 200; t++) apart(1);
  for (const h of hubs) for (const d of h.petals) { d.x = h.x + d.dx; d.y = h.y + d.dy; }
  const box = [Math.min(...hubs.map(h => h.x - h.R)), Math.min(...hubs.map(h => h.y - h.R)), Math.max(...hubs.map(h => h.x + h.R)), Math.max(...hubs.map(h => h.y + h.R))];
  return { dots: [...hubs.flatMap(h => h.petals), ...between], rings: [], signs: [], posts: hubs, links, box: hubs.length ? box : [-1, -1, 1, 1] };
}

const WEEK = 7 * 86400;
const STATES = {
  '답글 기다림': ['var(--s2)', '최근 7일 안에 단 댓글에 아직 내가 답하지 않음'],
  '이어지는 중': ['var(--s1)', '최근 7일 안에 왔고, 댓글이 4번 이상이거나 처음 온 지 7일이 넘음'],
  '새 얼굴': ['var(--s3)', '처음 온 지 7일이 안 됨'],
  '뜸해짐': ['var(--s0)', '7일 넘게 오지 않음'],
  '내가 먼저': [null, '내가 댓글을 달았고, 내 글에 온 기록은 아직 없음'],
};
const FIELDS = { 의료: 'var(--s1)', 교육: 'var(--s2)', 기술: 'var(--s3)', 창업: 'var(--s4)', 출판: 'var(--s5)', 기타: 'var(--s0)', 미분류: null };
const MAPS = { state: ['관계', '가운데에 가까울수록 내 글에 댓글을 자주 단 사람입니다'], post: ['글', '큰 원은 내 글, 작은 원은 그 글에 온 사람입니다'], field: ['분야', '직접 분류한 분야별로 모았습니다'] };

let NET, drawn;
const net = { days: 30, view: 'state', only: null, query: '', pick: null, cam: { k: 1, x: 0, y: 0 } };
// 사람을 분야로 나누는 칸은 설정에 분야가 있을 때만 쓴다
const sorts = () => S.categories.length > 0;
const colourOf = p => net.view === 'field' ? FIELDS[p.group] : STATES[p.state][0];
const keyOf = p => net.view === 'field' ? p.group : p.state;
const matches = p => !net.query || p.id.toLowerCase().includes(net.query);
const shown = p => (!net.only || keyOf(p) === net.only) && matches(p);
const swatch = c => h('i', { class: 'dot' + (c ? '' : ' hollow'), style: c && `--c:${c}` });
const dayOf = ts => new Date(ts * 1000).toLocaleDateString(LOCALE, { month: 'numeric', day: 'numeric', timeZone: 'Asia/Seoul' });
const titleOf = (p, k = 18) => line((p.text || '').split('\n').find(t => t.trim())?.replace(/^\[(.*)\]$/, '$1'), k);

function reunionPanel() {
  const { summary, people, shareable } = A.reunions(D, clock());
  const { start, end, total, returning } = summary;
  const alt = _`${start} ~ ${end}에 수집한 댓글 작성 계정 ${n(total)}개 중 다른 날 다른 글에서 다시 만난 계정 ${n(returning)}개`;
  const list = people.map(g => h('li', {}, h('strong', {}, _`@${g.name} · ${g.days.size}일`),
    h('div',{class:'row'}, [...g.posts].map(id => S.posts.find(p => p.id===id)).filter(Boolean).map(p =>
      h('button',{class:'link clip',onclick:()=>detail(p)},line(p.text,40))))));
  return panel(_('다시 만난 사람'), _('오늘까지 28일 · 지도 필터와 별도'),
    h('div',{class:'row between'},h('p',{},h('strong',{class:'reunion-total'},n(returning)), _` / ${n(total)}계정`),
      shareable && button(_('익명 카드 만들기'),'secondary',()=>dialog(_('다시 만난 사람'),cardTools(k => Cards.reunionCard(summary,k,LANG==='en'),alt),empty(_('계정명과 댓글 내용은 넣지 않았어요.'))))),
    empty(_`${md(start)} ~ ${md(end)} · 내 글에 다른 날, 다른 글로 다시 찾아온 계정이에요. 숨김과 넘긴 댓글은 뺐어요.`),
    !shareable && empty(_('수집이 진행 중이거나 오류가 있거나, 5개 미만의 집단이 있으면 카드 저장을 쉬어요.')),
    list.length>0 && fold('reunion-list',_('어떤 글에서 만났지?'),h('ul',{class:'list'},list)));
}

function networkPage() {
  const box = h('div', { class: 'stack' }, h('p', { class: 'muted' }, _('불러오는 중입니다.')));
  loadNet(box);
  return page(_('관계망'), _('내 글에 온 사람과 내가 먼저 말을 건 공개 계정입니다'), null,
    h('div', { class: 'row' },
      h('label', { class: 'j-sr-only', for: 'nd' }, _('기간')), select([['7', _('최근 7일')], ['30', _('최근 30일')], ['', _('전체 기간')]], net.days, { id: 'nd', style: 'width:auto', onchange: e => { net.days = e.target.value; net.pick = null; resetCam(); loadNet(box); } }, null),
      h('label', { class: 'j-sr-only', for: 'nq' }, _('계정 검색')), h('input', { class: 'j-input', id: 'nq', type: 'search', placeholder: _('계정 검색'), style: 'width:14rem', value: net.query,
        oninput: e => { net.query = e.target.value.trim().replace(/^@/, '').toLowerCase(); drawn?.light(); },
        onkeydown: e => { const hit = e.key === 'Enter' && net.query && NET?.nodes.find(shown); if (hit) choose({ kind: 'person', id: hit.id }, true); } })),
    box);
}
const resetCam = () => { net.cam = { k: 1, x: 0, y: 0 }; };

async function loadNet(box) {
  try { NET = await call('network?days=' + (net.days || '')); } catch (e) { return box.replaceChildren(empty(_(e.message))); }
  paintNet(box);
}

function paintNet(box) {
  drawn?.stop(); drawn = null;
  if (!NET.nodes.length) return box.replaceChildren(panel(_('관계망'), null, empty(_('이 기간에 교류한 계정이 없습니다.'))));
  const go = view => { net.view = view; net.only = null; if (net.pick?.kind === 'post') net.pick = null; resetCam(); paintNet(box); $(`#map-${view}`).focus(); };
  const order = Object.keys(net.view === 'field' ? FIELDS : STATES);
  const cast = net.view === 'post' ? NET.nodes.filter(p => Object.keys(p.posts).length) : NET.nodes;
  const lay = net.view === 'post' ? weave(cast, NET.posts) : net.only ? spread(cast.filter(p => keyOf(p) === net.only)) : orbit(cast, order, keyOf);
  const present = net.view === 'post' ? lay.dots.map(d => d.p) : cast, info = h('aside', { class: 'map-info', 'aria-label': _('선택한 항목'), hidden: true });
  const chips = order.filter(k => present.some(p => keyOf(p) === k)).map(k => h('button', { class: 'chip', 'aria-pressed': String(net.only === k), title: net.view === 'field' ? null : _(STATES[k][1]),
    'data-key': k, onclick: () => {
      net.only = net.only === k ? null : k;
      if (net.view !== 'post') { resetCam(); paintNet(box); return $(`.chip[data-key="${k}"]`).focus(); }
      chips.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.key === net.only))); drawn.light();
    } },
    swatch(net.view === 'field' ? FIELDS[k] : STATES[k][0]), _(k), h('span', { class: 'muted' }, n(present.filter(p => keyOf(p) === k).length))));
  const zoom = (label, text, f) => h('button', { class: 'j-btn j-btn--secondary j-btn--sm', 'aria-label': label, title: label, onclick: f }, text);
  const frame = h('div', { class: 'map-frame' }, h('div', { class: 'map-zoom' }, zoom(_('확대'), '+', () => drawn.zoom(1.5)), zoom(_('축소'), '−', () => drawn.zoom(1 / 1.5)), zoom(_('처음 크기로'), _('맞춤'), () => { resetCam(); drawn.place(); })));
  const map = h('div', { class: 'map' }, frame, info);
  const note = [net.view !== 'post' && (net.only ? _('확대하면 이름이 더 보입니다. 고른 것을 한 번 더 누르면 전체 지도로 돌아갑니다.') : _('위에서 하나를 누르면 그 사람들만 펼쳐 이름을 보여 줍니다.')),
    NET.total > NET.nodes.length && _`자주 온 ${n(NET.nodes.length)}개만 그렸습니다.`,
    net.view === 'post' && cast.length < NET.nodes.length && _`어느 글에 왔는지 기록이 없는 ${n(NET.nodes.length - cast.length)}개는 뺐습니다.`,
    net.view === 'post' && NET.posts.length > lay.posts.length && _`사람이 많이 온 글 ${lay.posts.length}개만 그렸습니다.`,
    NET.summed && _`${dayOf(NET.summed[1])} 이전 기록 일부는 계정별 합계뿐이라 횟수가 실제보다 적을 수 있습니다.`].filter(Boolean).join(' ');
  box.replaceChildren(...[
    reunionPanel(),
    panel(_`계정 ${n(NET.total)}개`, _(MAPS[net.view][1]),
      h('div', { class: 'row between', style: 'margin-bottom:.75rem' },
        h('div', { class: 'seg', role: 'group', 'aria-label': _('지도 보기') }, Object.entries(MAPS).filter(([k]) => k !== 'field' || sorts()).map(([k, v]) => h('button', { id: 'map-' + k, 'aria-pressed': String(k === net.view), onclick: () => go(k) }, _(v[0])))),
        h('div', { class: 'row', role: 'group', 'aria-label': _('골라 보기') }, chips)),
      lay.dots.length ? map : empty(_('어느 글에 온 사람인지 아직 알 수 없습니다. 댓글을 수집하면 표시합니다.')),
      note && h('p', { class: 'muted', style: 'margin-top:.6rem' }, note),
      net.view !== 'field' && h('details', {}, h('summary', {}, _('색의 뜻')), h('ul', { class: 'list' }, Object.entries(STATES).map(([k, [c, why]]) => h('li', { class: 'key' }, h('span', {}, swatch(c), h('strong', {}, _(k))), _(why))))),
      h('details', {}, h('summary', {}, _('표로 보기')), table([[_('계정')], [_('관계')], ...sorts() ? [[_('분류')]] : [], [_('받은 댓글'), 1], [_('내 답글'), 1], [_('온 글'), 1], [_('마지막'), 1]],
        NET.nodes.map(p => h('tr', {}, h('td', {}, h('button', { class: 'j-btn j-btn--ghost j-btn--sm', onclick: () => choose({ kind: 'person', id: p.id }, true) }, '@' + p.id)), h('td', {}, _(p.state)), sorts() && h('td', {}, p.category || _('미분류')),
          [n(p.in), n(p.out), n(Object.keys(p.posts).length || null), dayOf(p.last)].map(v => h('td', { class: 'j-num' }, v)))), _('교류한 계정')))),
    care(),
    sorts() && panel(_('교류한 독자 구성'), _('댓글까지 수집한 계정 기준'), S.audience.length ? table([[_('분류')], [_('계정'), 1], [_('많이 반응한 글')]], S.audience.map(a => h('tr', {}, h('td', {}, _(a.category)), h('td', { class: 'j-num' }, n(a.n)), h('td', {}, a.top.map(t => h('div', {}, _`${line(t.text, 45)} (${t.n}명)`))))), _('교류한 독자 구성')) : empty(_('댓글을 수집하면 표시합니다.')))].filter(Boolean));
  if (lay.dots.length) { drawn = drawMap(frame, info, lay); inspect(); }
}

/** 지도에서 바로 할 일로 이어지는 목록 */
function care() {
  const lists = [
    [_('답글 기다리는 사람'), _('최근 7일'), p => p.waiting, p => p.waiting > 1 ? _`댓글 ${p.waiting}개` : _`전체 ${p.in}번`],
    [_('뜸해진 단골'), _('4번 이상 왔고 7일 넘게 없음'), p => p.state === '뜸해짐' && p.in >= 4, p => _`${dayOf(p.last)}까지 ${p.in}번`],
    [_('자주 오는 새 얼굴'), _('7일 안에 처음 와서 4번 이상'), p => p.in >= 4 && NET.now - p.first <= WEEK, p => _`${p.in}번`],
    [_('분류할 단골'), _('분야를 정하면 분야 지도에 모입니다'), p => sorts() && p.in >= 4 && !p.category, p => _`${p.in}번`]];
  return h('div', { class: 'two' }, lists.map(([title, note, f, say]) => {
    const all = NET.nodes.filter(f), more = all.length - 8;
    return all.length > 0 && panel(title, note, h('div', { class: 'row' }, all.slice(0, 8).map(p => h('button', { class: 'j-btn j-btn--secondary j-btn--sm', onclick: () => choose({ kind: 'person', id: p.id }, true) }, '@' + p.id, h('span', { class: 'muted' }, say(p)))),
      more > 0 && h('span', { class: 'muted' }, _`외 ${more}명`)));
  }));
}

function choose(pick, travel) {
  net.pick = pick;
  untip();
  // 펼쳐 둔 묶음 밖의 사람을 고르면 전체 지도로 돌아가 보여 준다.
  if (pick && net.only && net.view !== 'post' && !drawn?.has(pick.id)) { net.only = null; resetCam(); paintNet($('.map').closest('.stack')); }
  inspect();
  drawn?.light();
  if (pick && travel) {
    drawn?.travel(pick.id);
    $('.map-frame')?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
}

async function inspect() {
  const box = $('.map-info'), pick = net.pick;
  if (!box) return;
  const item = pick && (pick.kind === 'post' ? NET.posts : NET.nodes).find(x => x.id === pick.id);
  box.hidden = !item;
  if (!item) return box.replaceChildren();
  const head = title => h('div', { class: 'map-head' }, h('h3', {}, title), h('button', { class: 'j-btn j-btn--ghost j-btn--sm', onclick: () => choose(null) }, _('닫기')));
  const jump = (kind, id, label, note) => h('li', {}, h('button', { class: 'link', onclick: () => choose({ kind, id }, true) }, label), h('span', { class: 'muted' }, note));
  box.scrollTop = 0;
  if (pick.kind === 'post') {
    const crowd = NET.nodes.filter(p => p.posts[item.id]).sort((a, b) => b.posts[item.id] - a.posts[item.id]);
    const post = S.posts.find(p => p.id === item.id);
    return box.replaceChildren(head(titleOf(item, 40)),
      h('p', { class: 'row muted' }, h('span', {}, when(item.ts)), post && h('span', {}, _`조회 ${n(post.now.views)}`), ext(item.permalink, _('열기'))),
      h('p', {}, _`${n(crowd.length)}명이 왔고, 그중 ${n(crowd.filter(p => Object.keys(p.posts).length > 1).length)}명은 다른 글에도 왔습니다.`),
      h('ul', { class: 'brief' }, crowd.map(p => jump('person', p.id, '@' + p.id, _`${p.posts[item.id]}번`))));
  }
  const p = item, ask = S.unanswered.find(r => r.username === p.id), talk = h('div', { class: 'stack', style: 'gap:.6rem' }, empty(_('불러오는 중입니다.')));
  const visited = NET.posts.filter(x => p.posts[x.id]).reverse();
  box.replaceChildren(...[head('@' + p.id),
    h('p', { class: 'row muted' }, h('span', { class: 'key' }, h('span', {}, swatch(STATES[p.state][0]), _(p.state))), ext('https://www.threads.com/@' + encodeURIComponent(p.id), _('프로필 열기'))),
    h('p', {}, _`받은 댓글 ${n(p.in)}번 · 내 답글 ${n(p.out)}번`), h('p', { class: 'muted' }, dayOf(p.first) === dayOf(p.last) ? _`${dayOf(p.last)} 하루` : _`${dayOf(p.first)}부터 ${dayOf(p.last)}까지`),
    ask && h('div', { class: 'bubble', style: 'max-width:none' }, h('p', { class: 'pre' }, line(ask.text, 160)), h('p', { class: 'row muted' }, _('답글 기다림'), ext(ask.permalink, _('답하러 가기')))),
    // 맥에 있는 사본은 보기 전용이라 저장할 수 없다.
    !S.web ? h('p', {}, _`분류 ${p.category || _('없음')}${p.note ? ` · ${p.note}` : ''}`) : sorts() && form(_('저장'), (v, b) => saveContact({ username: p.id, ...v }, b), field(_('분류'), 'category', { options: S.categories, value: p.category }), field(_('메모'), 'note', { value: p.note || '' })),
    visited.length > 0 && [h('h4', {}, _`온 글 ${visited.length}개`), h('ul', { class: 'brief' }, visited.map(x => net.view === 'post' && drawn?.has(x.id) ? jump('post', x.id, titleOf(x, 24), _`${p.posts[x.id]}번`) : h('li', {}, h('span', {}, titleOf(x, 24)), h('span', { class: 'muted' }, _`${p.posts[x.id]}번`))))],
    h('h4', {}, _('나눈 대화')), talk].flat().filter(Boolean));
  let said;
  try { said = await call('conversation?username=' + encodeURIComponent(p.id)); } catch (e) { return talk.replaceChildren(empty(_(e.message))); }
  talk.replaceChildren(...(said.length ? said.map(t => h('div', { class: 'bubble' + (t.from === p.id ? '' : ' mine') }, h('p', { class: 'pre' }, t.text), h('p', { class: 'row muted' }, when(t.ts), ext(t.permalink, _('열기')))))
    : [empty(_('수집한 대화가 없습니다. 횟수만 남은 옛 기록이거나, 다른 사람과 나눈 대화입니다.'))]));
}

/** 화면 전체를 다시 그리지 않고 지도만 갱신해 보던 자리를 지킨다. */
async function saveContact(body, btn) {
  if (btn) btn.disabled = true;
  try {
    const r = await call('contact', body);
    [S, NET] = [r.state || await call('state'), await call('network?days=' + (net.days || ''))];
    const box = $('.map')?.closest('.stack');
    if (box) paintNet(box);
    toast(_('저장했습니다.'));
  } catch (e) { toast(e.message); if (btn) btn.disabled = false; }
}

const pen = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
function drawMap(frame, info, lay) {
  const cam = () => net.cam, [x0, y0, x1, y1] = lay.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const nodes = [...lay.posts, ...lay.dots], by = new Map(nodes.map(d => [d.id, d]));
  const svg = s('svg', { id: 'net', role: 'img', 'aria-label': _`관계망 지도. 계정 ${lay.dots.length}개. 같은 내용을 아래 표로 볼 수 있습니다.` });
  const back = s('g'), web = s('g'), hot = s('g'), front = s('g'), words = s('g', { class: 'words' });
  const rings = lay.rings.map(r => [r, s('circle', { class: 'ring' })]);
  const lines = [...lay.links.map(l => ({ a: l.dot, b: l.hub, n: l.n })), ...NET.edges.filter(e => by.has(e.a) && by.has(e.b)).map(e => ({ a: by.get(e.a), b: by.get(e.b), n: e.n, talk: true }))]
    .map(l => ({ ...l, el: s('line', { class: 'edge' + (l.talk ? ' talk' : ''), 'stroke-width': l.talk ? 1.25 : Math.min(4, .75 + l.n * .5) }) }));
  for (const d of nodes) {
    const c = d.p && colourOf(d.p);
    d.el = d.post ? s('circle', { class: 'hub' }) : s('circle', { class: 'dot' + (c ? '' : ' hollow') + (d.p.waiting && net.view === 'field' ? ' wait' : ''), fill: c || 'var(--jds-surface)' });
  }
  const me = lay.rings.length && [s('circle', { class: 'hub', r: 26 }), s('text', { class: 'on', 'text-anchor': 'middle' }, _('나'))];
  back.append(...rings.map(r => r[1]));
  web.append(...lines.map(l => l.el));
  front.append(...nodes.map(d => d.el), ...(me || []));
  svg.append(back, web, hot, front, words);
  frame.append(svg);

  let W = 0, H = 0, fit = 1, over = null, frameId = 0;
  const X = d => W / 2 + cam().x + (d.x - cx) * fit * cam().k, Y = d => H / 2 + cam().y + (d.y - cy) * fit * cam().k;
  const grow = () => { const z = fit * cam().k; return z < 1 ? z : Math.sqrt(z); };
  const mine = () => Math.max(13, 26 * grow());
  const R = d => Math.max(d.post ? 7 : 2.5, d.r * grow());
  // 옆에 붙은 상세 칸이 지도를 가리는 너비. 좁은 화면에서는 아래로 내려가 가리지 않는다.
  const covered = () => info.offsetWidth < W * .8 ? info.offsetWidth : 0;
  const ON = d => d.post ? !net.only && !net.query : shown(d.p);

  function measure() {
    W = frame.clientWidth; if (!W) return;
    H = Math.round(Math.max(330, Math.min(W * .8, 680, innerHeight * .8)));
    const side = lay.signs.length ? Math.min(90, W * .13) : 12;
    fit = Math.min((W - 2 * side) / (x1 - x0), (H - 56) / (y1 - y0), 1.3);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
    place();
  }

  function place() {
    const z = fit * cam().k, mid = { x: 0, y: 0 };
    // 화면 밖으로 지도를 잃어버리지 않게 한다.
    const far = (size, view) => Math.max(0, size * z / 2 + view * .25);
    cam().x = Math.max(-far(x1 - x0, W), Math.min(far(x1 - x0, W), cam().x));
    cam().y = Math.max(-far(y1 - y0, H), Math.min(far(y1 - y0, H), cam().y));
    svg.style.touchAction = cam().k > 1.02 ? 'none' : 'pan-y';
    for (const [r, el] of rings) put(el, { cx: X(mid), cy: Y(mid), r: r.r * z }, []);
    for (const d of nodes) put(d.el, { cx: X(d), cy: Y(d), r: R(d) }, []);
    for (const l of lines) put(l.el, { x1: X(l.a), y1: Y(l.a), x2: X(l.b), y2: Y(l.b) }, []);
    if (me) { put(me[0], { cx: X(mid), cy: Y(mid), r: mine() }, []); put(me[1], { x: X(mid), y: Y(mid) + 5 }, []); }
    light();
  }

  function light() {
    const pick = net.pick && by.get(net.pick.id), focus = over || pick;
    const near = new Set(focus ? [focus] : []);
    for (const l of lines) if (focus && (l.a === focus || l.b === focus)) { near.add(l.a); near.add(l.b); }
    for (const d of nodes) {
      d.el.classList.toggle('dim', focus?.post ? !near.has(d) : !ON(d) && !near.has(d));
      d.el.classList.toggle('pick', d === pick);
    }
    for (const l of lines) {
      const lit = focus && (l.a === focus || l.b === focus);
      l.el.classList.toggle('lit', !!lit);
      l.el.classList.toggle('dim', !lit && (!!focus?.post || !(ON(l.a) && (l.b.post || ON(l.b)))));
    }
    hot.replaceChildren(...(me && focus ? [s('line', { class: 'edge lit', x1: X({ x: 0, y: 0 }), y1: Y({ x: 0, y: 0 }), x2: X(focus), y2: Y(focus), 'stroke-width': 2 })] : []));
    write(near, pick, focus);
  }

  /** 겹치지 않는 이름만 쓴다. 확대하면 자리가 생겨 더 많이 보인다. */
  function write(near, pick, focus) {
    const used = [], out = [];
    // 글자는 기울기까지 따져 겹침을 본다. 점은 글자와 같은 기울기의 네모로 어림한다.
    const hit = (p, q) => Math.hypot(q.x - p.x, q.y - p.y) < (p.w + p.h + q.w + q.h) / 2 && ![p.a, p.a + Math.PI / 2, q.a, q.a + Math.PI / 2].some(a => {
      const reach = o => (o.w * Math.abs(Math.cos(o.a - a)) + o.h * Math.abs(Math.sin(o.a - a))) / 2;
      return Math.abs((q.x - p.x) * Math.cos(a) + (q.y - p.y) * Math.sin(a)) >= reach(p) + reach(q);
    });
    const width = (text, size, bold) => { pen.font = `${bold ? 700 : 500} ${size}px Pretendard, "Apple SD Gothic Neo", sans-serif`; return pen.measureText(text).width; };
    const put1 = (text, x, y, cls, bold) => { const w = width(text, 12, bold) + 4; return { w, box: { x, y: y - 3.5, w, h: 15, a: 0 }, el: () => s('text', { class: cls, x, y, 'text-anchor': 'middle' }, text) }; };
    /** 가운데에서 바깥(1)이나 안쪽(-1)으로 뻗는 작은 이름. 왼쪽 절반은 뒤집어 바로 읽히게 한다. */
    const ray = (d, way) => {
      const text = d.id.length > 16 ? d.id.slice(0, 15) + '…' : d.id, w = width(text, 10.5), a = Math.atan2(d.y, d.x), far = way * (R(d) + 4), left = Math.cos(a) < 0;
      const at = k => [X(d) + k * Math.cos(a), Y(d) + k * Math.sin(a)], [x, y] = at(far), [mx, my] = at(far + way * w / 2);
      return { box: { x: mx, y: my, w, h: 9.5, a }, el: () => s('text', { class: 'small', transform: `translate(${x} ${y}) rotate(${a * 180 / Math.PI + (left ? 180 : 0)})`, y: 3.5, 'text-anchor': left === (way > 0) ? 'end' : 'start' }, text) };
    };
    const right = W - covered(), inside = b => {
      const w = (b.w * Math.abs(Math.cos(b.a)) + b.h * Math.abs(Math.sin(b.a))) / 2, h = (b.w * Math.abs(Math.sin(b.a)) + b.h * Math.abs(Math.cos(b.a))) / 2;
      return b.x - w > 2 && b.x + w < right - 2 && b.y - h > 2 && b.y + h < H - 2;
    };
    const bar = $('.map-zoom', frame);
    used.push({ x: bar.offsetLeft + bar.offsetWidth / 2, y: bar.offsetTop + bar.offsetHeight / 2, w: bar.offsetWidth + 6, h: bar.offsetHeight + 6, a: 0 });
    if (me) used.push({ x: X({ x: 0 }), y: Y({ y: 0 }), w: 2 * mine(), h: 2 * mine(), a: 0 });
    for (const g of lay.signs) {
      const t = put1(`${_(g.key)} ${n(g.n)}`, 0, 0, '', true), side = g.x / (x1 || 1);
      let x = X(g) + side * t.w / 2, y = Y(g) + 4 + (g.y > 0 ? 8 : 0);
      if (cam().k <= 1.02) x = Math.max(t.w / 2 + 2, Math.min(W - t.w / 2 - 2, x));
      const l = put1(`${_(g.key)} ${n(g.n)}`, x, y, 'sign', true);
      used.push(l.box); out.push(l.el());
    }
    if (lay.rings.length) for (const r of lay.rings) {
      const l = put1(_(r.label), X({ x: 0 }), Y({ y: -r.r }) + 4, 'scale');
      if (inside(l.box) && !used.some(b => hit(b, l.box))) { used.push(l.box); out.push(l.el()); }
    }
    const rank = d => (d === over || d === pick ? 1e6 : 0) + (near.has(d) ? 1e5 : 0) + (net.query && d.p && matches(d.p) ? 1e4 : 0) + (d.post ? 1e3 + d.post.people : d.p.in);
    const show = nodes.filter(d => X(d) > -20 && X(d) < W + 20 && Y(d) > -20 && Y(d) < H + 20);
    const ordered = show.map(d => [rank(d), d]).sort((a, b) => b[0] - a[0]);
    const bodies = show.map(d => [d, { x: X(d), y: Y(d), w: 2 * R(d), h: 2 * R(d) }]);
    const covers = (l, e, c, d) => e !== d && hit(l.box, { ...c, a: l.box.a });
    const number = d => R(d) > 9 && !d.el.classList.contains('dim') && out.push(s('text', { class: 'on', x: X(d), y: Y(d) + 4, 'text-anchor': 'middle' }, n(d.post.people)));
    for (const [v, d] of ordered) {
      if (!near.has(d) && (focus?.post || !ON(d))) { if (d.post) number(d); continue; }
      // 드물게 온 사람은 부챗살처럼 돌려 써야 좁은 간격에도 이름이 들어간다. 그래도 막히면 아래에서 옆자리를 찾는다.
      if (lay.rings.length && v < 1e4 && (net.only || d.p.in < 4)) {
        const l = [ray(d, 1), ray(d, -1)].find(l => inside(l.box) && !used.some(u => hit(u, l.box)) && !bodies.some(([e, c]) => covers(l, e, c, d)));
        if (l) { used.push(l.box); out.push(l.el()); continue; }
      }
      const text = d.post ? titleOf(d.post, 13) : d.id, x = X(d), y = Y(d), r = R(d), w = put1(text, 0, 0, '', !!d.post).w;
      const spots = [[x, y + r + 13], [x, y - r - 5], [x + r + w / 2 + 3, y + 4], [x - r - w / 2 - 3, y + 4]].map(([a, b]) => put1(text, a, b, d.post ? 'title' : 'name', !!d.post))
        .filter(l => inside(l.box) && !used.some(u => hit(u, l.box)));
      // 점을 가리지 않는 자리만 쓴다. 고른 것, 글 제목, 10번 넘게 온 사람은 자리가 없으면 점을 조금 덮더라도 쓴다.
      spots.forEach((l, i) => { l.cost = bodies.reduce((sum, [e, c]) => sum + (covers(l, e, c, d) ? (e.post ? 40 : e.r) : 0), d.post ? i * 9 : 0); });
      const best = spots.sort((a, b) => a.cost - b.cost)[0], l = best && (!best.cost || d === over || d === pick || d.post || (v >= 10 && best.cost < 40)) && best;
      if (l) { used.push(l.box); out.push(l.el()); }
      if (d.post) number(d);
    }
    words.replaceChildren(...out);
  }

  function zoom(f, at = [W / 2, H / 2]) {
    const c = cam(), k = Math.max(1, Math.min(8, c.k * f)), g = k / c.k;
    c.x = (at[0] - W / 2) * (1 - g) + c.x * g; c.y = (at[1] - H / 2) * (1 - g) + c.y * g; c.k = k;
    if (k === 1) resetCam();
    place();
  }

  function travel(id) {
    const d = by.get(id);
    if (!d) return;
    const from = { ...cam() }, k = Math.max(from.k, 1.8), cover = covered() / 2;
    const to = { k, x: -(d.x - cx) * fit * k - cover, y: -(d.y - cy) * fit * k }, start = performance.now();
    cancelAnimationFrame(frameId);
    if (document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches) { net.cam = to; return place(); }
    const step = now => {
      const t = Math.min(1, (now - start) / 320), e = 1 - (1 - t) ** 3;
      net.cam = { k: from.k + (to.k - from.k) * e, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
      place();
      if (t < 1) frameId = requestAnimationFrame(step);
    };
    frameId = requestAnimationFrame(step);
  }

  const point = e => { const b = svg.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const nearest = ([x, y]) => {
    let best = null, low = Infinity;
    for (const d of nodes) { const gap = Math.hypot(X(d) - x, Y(d) - y) - R(d); if (gap < Math.min(low, 10) && (ON(d) || d.post)) { best = d; low = gap; } }
    return best;
  };
  const hover = (d, e) => {
    if (d !== over) { over = d; svg.style.cursor = d ? 'pointer' : cam().k > 1 ? 'grab' : ''; light(); }
    if (!d) return untip();
    if (d.post) return tip(e, titleOf(d.post, 40), _`${dayOf(d.post.ts)} · ${n(d.post.people)}명`);
    const seen = Object.keys(d.p.posts).length;
    tip(e, '@' + d.id, `${_(d.p.state)} · ${d.p.category || _('미분류')}`, _`받은 댓글 ${n(d.p.in)}번 · 내 답글 ${n(d.p.out)}번`, seen > 1 ? _`글 ${seen}개에 옴` : '', d.p.note || '');
  };
  const held = new Map();
  let moved = false;
  svg.addEventListener('pointerdown', e => { cancelAnimationFrame(frameId); if (!held.size) moved = false; held.set(e.pointerId, point(e)); });
  svg.addEventListener('pointermove', e => {
    const was = held.get(e.pointerId), now = point(e);
    if (!was) return e.pointerType === 'mouse' && hover(nearest(now), e);
    if (!moved && held.size === 1 && Math.hypot(now[0] - was[0], now[1] - was[1]) < 5) return;
    if (!moved) { moved = true; hover(null); svg.setPointerCapture(e.pointerId); }
    const other = [...held].find(([i]) => i !== e.pointerId)?.[1];
    if (other) {
      const dist = p => Math.max(1, Math.hypot(p[0] - other[0], p[1] - other[1]));
      held.set(e.pointerId, now);
      return zoom(dist(now) / dist(was), [(now[0] + other[0]) / 2, (now[1] + other[1]) / 2]);
    }
    held.set(e.pointerId, now);
    if (cam().k > 1) { cam().x += now[0] - was[0]; cam().y += now[1] - was[1]; place(); }
  });
  svg.addEventListener('pointerup', e => {
    if (!held.delete(e.pointerId) || moved) return;
    const d = nearest(point(e));
    over = null;
    choose(d && { kind: d.post ? 'post' : 'person', id: d.id });
  });
  svg.addEventListener('pointercancel', e => held.delete(e.pointerId));
  svg.addEventListener('pointerleave', e => { if (!held.has(e.pointerId)) hover(null); });
  svg.addEventListener('dblclick', e => zoom(1.8, point(e)));
  // 그냥 굴리면 페이지가 내려가고, 두 손가락으로 벌리거나 Cmd를 누르면 확대한다.
  svg.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * .008), point(e)); }, { passive: false });
  const watch = new ResizeObserver(() => { if (frame.clientWidth !== W) measure(); });
  watch.observe(frame);
  measure();
  return { place, light, zoom, travel, has: id => by.has(id), stop: () => { watch.disconnect(); cancelAnimationFrame(frameId); } };
}
