'use strict';
const $ = id => document.getElementById(id), q = Object.fromEntries(new URLSearchParams(location.search));
const fail = text => { $('error').textContent = text; $('error').hidden = false; $('ask').hidden = $('choice').hidden = true; $('after').hidden = false; };
const post = async body => {
  let r, d;
  try {
    r = await fetch('/api/allow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    d = await r.json();
  } catch { throw Error(_('연결하지 못했습니다. 인터넷 연결을 확인하고 새로 고쳐 주세요.')); }
  if (r.status === 401) location.replace('/login?to=' + encodeURIComponent('/allow' + location.search));
  if (!r.ok) throw Error(_(d.error) || _('요청에 실패했습니다.'));
  return d;
};
// 앱이 적은 이름은 믿을 수 없는 글자이므로 textContent로만 넣는다
post({ q }).then(d => { $('name').textContent = _(d.name); $('where').textContent = _(d.where); for (const id of ['ask', 'choice', 'after']) $(id).hidden = false; }, e => fail(e.message));
$('allow').addEventListener('submit', async e => {
  e.preventDefault();
  const buttons = [...$('choice').children];
  for (const b of buttons) b.disabled = true;
  try { location.href = (await post({ q, ok: e.submitter?.value === 'yes' })).to; } catch (x) { fail(x.message); }
  // 컴퓨터의 앱을 여는 주소는 이 화면이 그대로 남는다
  setTimeout(() => { for (const b of buttons) b.disabled = false; }, 4000);
});
