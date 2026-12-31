/** 로그인한 사람에게 화면과 자기 기록만 준다. 사람마다 따로 보관하는 일은 home.mjs가 맡는다. */
import { Bad, OWNER, known, accept, account, change, confirm, dropKey, erase, everyone, invite, login, logout, makeKey, peek, session } from './auth.mjs';
import { ask as allow, exchange, guidebook, register } from './allow.mjs';
import { ApiError } from './collect.mjs';
import { ask } from './home.mjs';
import { finish, ready, start } from './link.mjs';
import { mcp } from './mcp.mjs';
import { listeners, listening, notify, publicKey, subscribe, unsubscribe } from './push.mjs';
import { recent, watch } from './trends.mjs';

export { Home } from './home.mjs';

const HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
};
// 공개 화면과 순수 계산 모듈만 허용한다. 사용자 기록과 앱 코드는 로그인 뒤에 제공한다.
const PUBLIC = new Set(['/explore', '/explore.js', '/explore.css', '/cards.mjs', '/harvest.mjs',
  '/dev', '/dev.css', '/dev.mjs', '/sdk.mjs', '/graph.mjs', '/mock.mjs', '/sample.mjs', '/reproduce.mjs', '/analytics.mjs', '/credit.mjs', '/coach.mjs', '/growth.mjs', '/demo', '/demo.mjs', '/grass', '/grass.mjs']);
const OPEN = new Set([...PUBLIC, '/login', '/login.js', '/lang.js', '/en.js', '/sw.js', '/jds.css', '/app.css', '/manifest.webmanifest', '/icon-180.png', '/icon-512.png']);

const json = (body, status = 200, extra = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...HEADERS, ...extra } });

async function page(req, env, url, now) {
  const dev = new Map([['/playground','playground'],['/dev/lab','playground'],['/dev/export','export'],['/dev/recipes','recipes'],['/dev/','']]);
  if (dev.has(url.pathname)) return new Response(null,{status:302,headers:{...HEADERS,Location:'/dev'+(url.searchParams.get('lang')==='en'?'?lang=en':'')+'#'+dev.get(url.pathname)}});
  if (url.pathname === '/dashboard') {
    const target = await session(req, env, now) ? '/' : '/login';
    return new Response(null, { status: 302, headers: { ...HEADERS, Location: target } });
  }
  if (url.pathname.startsWith('/.well-known/')) { const book = guidebook(url); return json(book || { error: '찾을 수 없습니다.' }, book ? 200 : 404); }
  if (!OPEN.has(url.pathname) && !await session(req, env, now)) {
    // AI를 연결하다가 온 사람은 로그인한 뒤 허락 화면으로 돌아온다
    const to = { '/': '/explore', '/allow': '/login?to=' + encodeURIComponent('/allow' + url.search) }[url.pathname];
    return to ? new Response(null, { status: 302, headers: { ...HEADERS, Location: to } })
      : new Response('로그인이 필요합니다.', { status: 401, headers: HEADERS });
  }
  const file = await env.ASSETS.fetch(req), res = new Response(file.body, file);
  for (const [k, v] of Object.entries(HEADERS)) res.headers.set(k, v);
  if (['/explore', '/dev', '/demo', '/grass'].includes(url.pathname)) res.headers.delete('X-Robots-Tag');
  if (['/dev', '/demo', '/grass'].includes(url.pathname)) res.headers.set('Content-Security-Policy',HEADERS['Content-Security-Policy']+"; connect-src 'none'; object-src 'none'");
  // 실험실은 정적 HTML만 보낸다. 외부 분석 코드가 자동으로 추가되지 않게 한다.
  res.headers.set('Cache-Control', ['/dev', '/demo', '/grass'].includes(url.pathname) ? 'public, no-transform, no-cache' : 'private, no-cache');
  return res;
}

async function input(req, url, most = 20000) {
  // 다른 웹사이트가 로그인된 브라우저로 요청을 보내지 못하게 한다
  if (req.headers.get('Origin') !== url.origin || !req.headers.get('Content-Type')?.startsWith('application/json')) throw new Bad('접근이 거부됐습니다.', 403);
  const raw = await req.text();
  if (raw.length > most) throw new Bad('입력이 너무 깁니다.');
  let d;
  try { d = JSON.parse(raw || '{}'); } catch { /* 아래에서 거른다 */ }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Bad('요청 형식이 올바르지 않습니다.');
  return d;
}

async function api(req, env, url, now) {
  const name = url.pathname.slice(5), post = req.method === 'POST', d = post && await input(req, url, name === 'arrivals' ? 300000 : undefined);  // 팔로우 시각은 몇 해 치까지 받는다
  // 공개 데이터는 공유 RSS의 열 두 개만 사용한다. 세션, 계정별 관심 말, 글감은 읽지 않는다.
  if (name === 'public-trends' && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT q,last FROM trends WHERE last=(SELECT MAX(last) FROM trends WHERE last>?) ORDER BY size DESC,q LIMIT 12').bind(now - 86400).all();
    return json({ trends: results }, 200, { 'Cache-Control': 'public, max-age=300' });
  }
  if (post && name === 'login') return json({}, 200, { 'Set-Cookie': await login(req, env, d, now) });
  if (post && name === 'peek') return json(await peek(req, env, d, now));
  if (post && name === 'accept') return json({}, 200, { 'Set-Cookie': await accept(req, env, d, now) });
  const me = await session(req, env, now);
  if (!me) throw new Bad('로그인이 필요합니다.', 401);
  const home = (job, x, person = me.person) => ask(env, person, job, x, now), mine = async () => json(await account(env, me));
  if (!post) {
    if (name === 'data') return json(await home('data', { trends: await recent(env.DB, now), owner: me.person === OWNER, link: ready(env) }));
    if (name === 'replies') return json(await home('replies', { part: Number(url.searchParams.get('part')) | 0 }));
    if (name === 'report') return json(await home('report',{days:Number(url.searchParams.get('days')??28)}));
    if (name === 'recap') return json(await home('recap', { from: url.searchParams.get('from'), to: url.searchParams.get('to'), words: url.searchParams.getAll('word') }));
    if (name === 'grass') return json(await home('activity',{preview:true,mode:Number(url.searchParams.get('mode')),theme:Number(url.searchParams.get('theme'))}));
    if (name === 'export') return json(await home('export'), 200, { 'Content-Disposition': 'attachment; filename="threads-10k.json"' });
    if (name === 'account') return mine();
    if (name === 'alert') return json(await home('alerted'));
    if (name === 'push') return json({ key: await publicKey(env), on: await listening(env, me) });
    throw new Bad('찾을 수 없습니다.', 404);
  }
  const reload = { reload: true };  // 자료는 화면이 따로 다시 받는다
  const owner = () => { if (me.person !== OWNER) throw new Bad('이 앱을 설치한 사람만 할 수 있습니다.', 403); };
  const leave = async person => { await home('wipe', {}, person); await erase(env, person); };
  switch (name) {
    case 'logout': return json({}, 200, { 'Set-Cookie': await logout(env, me) });
    case 'logout-others': await logout(env, me, true); return mine();
    case 'account': await change(req, env, me, d, now); return mine();
    case 'allow': return json(await allow(env, me, d, url, now));
    case 'key': return json({ key: await makeKey(env, me, d, now), account: await account(env, me) });
    case 'key-delete': await dropKey(env, me, d); return mine();
    case 'invite': owner(); return json({ ...await invite(env, d, now), account: await account(env, me) });
    case 'person-delete': {
      owner();
      const id = Number(d.id);
      if (!Number.isSafeInteger(id) || id === OWNER) throw new Bad('없는 사람입니다.', 404);
      await leave(id);
      return mine();
    }
    case 'leave':
      if (me.person === OWNER) throw new Bad('이 앱을 설치한 계정은 지울 수 없습니다.');
      await confirm(req, env, me, d.current);
      await leave(me.person);
      return json({}, 200, { 'Set-Cookie': await logout(env, me) });
    case 'grass-share': {
      const opt=JSON.parse(await home('sharing',{action:d.action,mode:d.mode,theme:d.theme}));
      return json(opt.key ? {mode:opt.mode,theme:opt.theme,path:'/activity/'+me.person+'/'+opt.key+'.svg'} : {});
    }
    case 'token': await home('connect', { token: d.token }); return json(reload);
    case 'token-delete': await home('disconnect'); return json(reload);
    case 'push': await subscribe(env, me, d, url.origin, now); await home('greet'); return json({ sent: await notify(env, me.person, now) });
    case 'push-delete': await unsubscribe(env, me); return json({});
    case 'mine': return json(await home('mine', d));
    case 'sync': await home('collect', { gentle: true }); return json(reload);
    default: return json(await home('act', { name, body: d }));
  }
}

/** AI 앱이 직접 부르는 주소. 쿠키를 보지 않는다. */
async function oauth(req, env, url, now) {
  const job = { '/oauth/register': register, '/oauth/token': exchange }[url.pathname];
  if (!job || req.method !== 'POST') return json({ error: 'invalid_request' }, job ? 405 : 404);
  const { status, body } = await job(req, env, now);
  return json(body, status);
}

/** 쓰레드 공식 로그인 창을 오가는 길 */
async function link(req, env, url, now) {
  const me = await session(req, env, now), go = to => new Response(null, { status: 302, headers: { ...HEADERS, Location: to } });
  if (!me) return go('/login');
  try {
    if (url.pathname === '/connect') return go(await start(env, url, me, now));
    if (url.pathname !== '/connect/done') throw new Bad('찾을 수 없습니다.', 404);
    await ask(env, me.person, 'connect', await finish(env, url, me, now), now);
    return go('/#settings');
  } catch (e) {
    if (!(e instanceof Bad || e instanceof ApiError)) throw e;
    const why = e.message.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
    return new Response(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>쓰레드 연결</title><link rel="stylesheet" href="/jds.css"><link rel="stylesheet" href="/app.css"><body><main class="gate"><div class="j-panel stack"><h1>연결하지 못했습니다</h1><p>${why}</p><p><a class="j-btn" href="/#settings">설정으로 돌아가기</a></p></div></main><script src="/lang.js"></script></body></html>`,
      { status: 400, headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), now = Math.floor(Date.now() / 1000), at = url.pathname;
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) return Response.redirect(url.href.replace(/^http:/, 'https:'), 301);
    try {
      if (at.startsWith('/activity/')) {
        const match=/^\/activity\/([1-9]\d{0,11})\/([a-f0-9-]{36})\.(svg|json)$/.exec(at);
        if (req.method!=='GET' || !match || !await known(env,Number(match[1]))) throw new Bad('찾을 수 없습니다.',404);
        const ext=match[3];
        const out=JSON.parse(await ask(env,Number(match[1]),'activity',{key:match[2],format:ext},now));
        if (ext==='json') return json(out,200,{'Cache-Control':'public, max-age=300','Access-Control-Allow-Origin':'*'});
        return new Response(out.svg,{headers:{...HEADERS,'Content-Type':'image/svg+xml','Cache-Control':'public, max-age=300','Content-Security-Policy':"default-src 'none'; sandbox"}});
      }
      return await (at === '/mcp' ? mcp : at.startsWith('/api/') ? api : at.startsWith('/oauth/') ? oauth : at === '/connect' || at.startsWith('/connect/') ? link : page)(req, env, url, now);
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status);
      console.error(e?.stack || e);
      return json({ error: '잠시 문제가 생겼습니다. 조금 뒤에 다시 시도해 주세요.' }, 500);
    }
  },
  /** 10분마다 사람마다 따로 모은다. 한 사람이 실패해도 다른 사람은 이어 간다. */
  async scheduled(event, env) {
    const now = Math.floor(event.scheduledTime / 1000), jobs = (await everyone(env, now)).map(p => ask(env, p, 'collect', {}, now));
    const half = Math.floor(now / 600) % 3 === 0, done = async list => { for (const r of await Promise.allSettled(list)) if (r.status === 'rejected') console.error(r.reason?.stack || r.reason); };
    if (half) jobs.push(watch(env.DB, now));
    await done(jobs);
    // 새 숫자가 들어온 뒤 30분에 한 번 알릴 일을 고른다
    const people = half ? await listeners(env) : [], trends = people.length ? await recent(env.DB, now) : [];
    await done(people.map(async p => { if (JSON.parse(await ask(env, p, 'alert', { trends }, now))) await notify(env, p, now); }));
  }
};
