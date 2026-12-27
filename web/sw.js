// 알림을 받는 일만 한다. 화면 파일을 붙잡아 두지 않으므로 늘 최신 화면이 열린다.
if (new URLSearchParams(location.search).get('lang') === 'en') importScripts('/en.js', '/lang.js');
const say = self._ ?? (x => x);
self.addEventListener('push', e => e.waitUntil((async () => {
  let a = {};
  try { const r = await fetch('/api/alert', { credentials: 'include' }); if (r.ok) a = await r.json(); } catch { /* 내용을 못 받아도 알림은 띄운다 */ }
  await self.registration.showNotification(say(a.title || '쓰레드 1만'), { body: say(a.body || '확인할 일이 있습니다.'), icon: '/icon-180.png', tag: a.key, data: a.to || 'today' });
})()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.openWindow('/#' + e.notification.data)); });
