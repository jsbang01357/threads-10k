'use strict';
// 화면의 언어. 원문은 코드에 한국어로 적고 _로 감싼다. 영어일 때만 en.js의 사전에서 찾아 바꾼다.
// _('글감')이나 _`글 ${n}개`로 쓴다. 저장하거나 견주는 값(상태, 출처 등)은 감싸지 않고, 보여 주는 자리에서만 감싼다.
(root => {
  const page = root.document, asked = new URLSearchParams(root.location?.search).get('lang'), known = { ko: 'ko', en: 'en' };
  let kept = null;
  try { if (known[asked] && page) localStorage.lang = asked; kept = page && localStorage.lang; } catch { /* 저장소를 막은 브라우저 */ }
  const lang = known[asked] || known[kept] || (root.navigator?.language?.startsWith('ko') === false ? 'en' : 'ko'), en = lang === 'en';
  root.LANG = lang;
  root.LOCALE = en ? 'en-US' : 'ko-KR';

  const month = m => new Date(Date.UTC(2000, m - 1)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  /** {0}은 첫 값, {0:post|posts}는 수에 맞는 말, {1:month}는 달 이름 */
  const fill = (text, v) => text.replace(/\{(\d+)(?::([^}]+))?\}/g, (_, i, how) => !how ? v[i] : how === 'month' ? month(+v[i]) : how.split('|')[String(v[i]) === '1' ? 0 : 1]);
  let shapes;
  /** 서버가 숫자를 넣어 보낸 문장은 모양으로 찾는다 */
  const shaped = text => {
    shapes ??= Object.entries(root.EN.shapes).map(([k, to]) => [RegExp('^' + k.split(/\{\d+\}/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([^]*?)') + '$'), to]);
    for (const [re, to] of shapes) { const m = re.exec(text); if (m) return fill(to, m.slice(1).map(x => root._(x))); }
    return text;
  };
  root._ = (x, ...v) => {
    if (Array.isArray(x)) {
      const to = en && root.EN.words[x.reduce((a, s, i) => a + `{${i - 1}}` + s)];
      return to != null && to !== false ? fill(to, v) : x.reduce((a, s, i) => a + v[i - 1] + s);
    }
    return !en || typeof x !== 'string' || !/[가-힣]/.test(x) ? x : root.EN.words[x] ?? shaped(x);
  };
  if (!page) return;

  page.documentElement.lang = lang;
  /** HTML에 적힌 글자. 이때는 사용자가 쓴 글이 아직 없다. */
  const still = () => {
    const walk = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT), nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const t of nodes) { const s = t.data.trim(); if (s && t.parentNode.tagName !== 'SCRIPT') t.data = t.data.replace(s, () => root._(s)); }
    for (const el of page.querySelectorAll('[aria-label], [placeholder]')) for (const a of ['aria-label', 'placeholder']) if (el.hasAttribute(a)) el.setAttribute(a, root._(el.getAttribute(a)));
    page.title = page.title.split(' · ').map(x => root._(x)).join(' · ');
  };
  // 사전을 받은 뒤에 화면 코드가 돌도록 차례를 지켜 넣는다
  const next = page.currentScript.dataset.next?.split(' ') ?? [], add = (src, done) => { const s = page.createElement('script'); s.src = src; s.async = false; if (done) s.onload = done; page.head.append(s); };
  if (en) add('/en.js', still);
  for (const src of next) add(src);
  root.addEventListener('DOMContentLoaded', () => {
    const b = page.getElementById('lang');
    if (b) { b.textContent = en ? '한국어' : 'English'; b.onclick = () => root.speak(en ? 'ko' : 'en'); }
  });
  root.speak = to => {
    const u = new URL(root.location);
    u.searchParams.delete('lang');
    try { localStorage.lang = to; } catch { u.searchParams.set('lang', to); }  // 저장하지 못하면 주소에 적는다
    if (u.search === root.location.search) root.location.reload(); else root.location.replace(u);
  };
})(globalThis);
