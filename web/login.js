'use strict';
const $ = id => document.getElementById(id);
// 초대나 비밀번호를 새로 정하는 주소에는 일회용 코드가 붙어 있다. 주소의 # 뒤는 서버 기록에 남지 않는다.
const code = location.hash.slice(1);
// AI를 연결하다가 온 사람은 허락 화면으로 돌아간다. 다른 주소로는 보내지 않는다.
const to = new URLSearchParams(location.search).get('to'), next = to?.startsWith('/allow?') ? to : '/';
const fail = text => { $('error').textContent = text; $('error').hidden = false; };
const post = async (path, body) => {
  const r = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json();
  if (!r.ok) throw Object.assign(Error(_(d.error)), { told: true });
  return d;
};
const why = e => e.told ? e.message : _('연결하지 못했습니다. 인터넷 연결을 확인해 주세요.');
if (code) {
  $('title').textContent = _('새로 정하기');
  $('go').textContent = _('이걸로 정하기');
  $('password').autocomplete = 'new-password';
  $('password').minLength = 9;
  $('again').required = true;
  $('rule').hidden = $('twice').hidden = false;
  $('lost').hidden = true;
  post('peek', { code }).then(d => { if (d.fresh) { $('title').textContent = _('쓰레드 1만'); $('hello').hidden = false; $('go').textContent = _('시작하기'); } }, e => { fail(why(e)); $('go').disabled = e.told; });
}
$('login').addEventListener('submit', async e => {
  e.preventDefault();
  if (code && $('password').value !== $('again').value) return fail(_('비밀번호 두 칸이 서로 다릅니다.'));
  $('error').hidden = $('go').disabled = true;
  $('go').setAttribute('aria-busy', 'true');
  try {
    await post(code ? 'accept' : 'login', { code, name: $('name').value, password: $('password').value });
    return location.replace(next);
  } catch (e) { fail(why(e)); }
  $('go').disabled = false;
  $('go').removeAttribute('aria-busy');
});
