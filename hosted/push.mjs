/**
 * 휴대폰 알림. 푸시 서버에는 "깨우기"만 보내고 내용은 싣지 않는다.
 * 깨어난 기기가 로그인된 채로 /api/alert에서 내용을 직접 받아 가므로 애플이나 구글은 내용을 볼 수 없다.
 */
import { slot } from '../web/analytics.mjs';
import { Bad, b64, seal, unseal } from './auth.mjs';
import { read, write } from './collect.mjs';
import { guided } from './tools.mjs';

const HOUR = 3600, DAY = 86400, EC = { name: 'ECDSA', namedCurve: 'P-256' };
// 아무 주소로나 요청을 보내지 못하게 브라우저 회사들의 푸시 서버만 받는다
const SERVERS = /^https:\/\/(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)\//;

/** 이 사이트가 보냈다는 것을 증명하는 열쇠. 처음 쓸 때 만들어 잠가 둔다. */
async function pair(env) {
  const kept = await unseal(env, 'push');
  if (kept) return JSON.parse(kept);
  const jwk = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey(EC, true, ['sign', 'verify'])).privateKey);
  await seal(env, 'push', JSON.stringify(jwk));
  return jwk;
}
const plain = t => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const open = jwk => b64(new Uint8Array([4, ...plain(jwk.x), ...plain(jwk.y)]));
export const publicKey = async env => open(await pair(env));

export async function subscribe(env, me, d, site, now) {
  const endpoint = String(d.endpoint ?? '');
  if (!SERVERS.test(endpoint) || endpoint.length > 1000) throw new Bad('이 브라우저의 알림 주소를 쓸 수 없습니다.');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM pushes WHERE session=? OR session NOT IN (SELECT id FROM sessions)').bind(me.id),
    env.DB.prepare('INSERT OR REPLACE INTO pushes(endpoint,session,person,site,created) VALUES(?,?,?,?,?)').bind(endpoint, me.id, me.person, site, now)]);
}
export const listening = async (env, me) => !!await env.DB.prepare('SELECT 1 AS x FROM pushes WHERE session=?').bind(me.id).first();
export const unsubscribe = (env, me) => env.DB.prepare('DELETE FROM pushes WHERE session=?').bind(me.id).run();

// 로그아웃한 기기에는 보내지 않는다
const LIVE = 'FROM pushes p JOIN sessions s ON s.id=p.session AND s.person=p.person';
export const listeners = async env => (await env.DB.prepare(`SELECT DISTINCT p.person AS person ${LIVE}`).all()).results.map(r => r.person);

export async function notify(env, person, now) {
  const { results } = await env.DB.prepare(`SELECT p.endpoint AS endpoint,p.site AS site ${LIVE} WHERE p.person=?`).bind(person).all();
  if (!results.length) return 0;
  const jwk = await pair(env), key = await crypto.subtle.importKey('jwk', jwk, EC, false, ['sign']), text = o => b64(new TextEncoder().encode(JSON.stringify(o)));
  const sent = await Promise.allSettled(results.map(async ({ endpoint, site }) => {
    const claim = `${text({ typ: 'JWT', alg: 'ES256' })}.${text({ aud: new URL(endpoint).origin, exp: now + 12 * HOUR, sub: site })}`;
    const mark = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(claim)));
    const res = await fetch(endpoint, { method: 'POST', headers: { Authorization: `vapid t=${claim}.${mark}, k=${open(jwk)}`, TTL: String(2 * HOUR), Urgency: 'high' }, signal: AbortSignal.timeout(10000) });
    // 알림을 끄거나 앱을 지운 기기
    if ([403, 404, 410].includes(res.status)) await env.DB.prepare('DELETE FROM pushes WHERE endpoint=?').bind(endpoint).run();
    if (!res.ok) throw Error('푸시 ' + res.status);
  }));
  for (const r of sent) if (r.status === 'rejected') console.error(r.reason?.message);
  return sent.filter(r => r.status === 'fulfilled').length;
}

export const greet = db => write(db, 'alert', { key: 'hello', title: '알림을 켰습니다', body: '글이 퍼지거나 올릴 시각이 되면 알려 드립니다.', to: 'today' }).run();
/** 지금 알릴 만한 일 하나를 고른다. 같은 일은 한 번만, 하루 다섯 번까지, 밤 11시부터 아침 8시까지는 쉰다. */
export async function choose(db, { trends }, now) {
  const hour = Math.floor((now + 9 * HOUR) % DAY / HOUR);
  if (hour < 8 || hour >= 23) return null;
  const told = Object.fromEntries(Object.entries(await read(db, 'told') ?? {}).filter(([, at]) => now - at < 7 * DAY));
  if (Object.values(told).filter(at => now - at < DAY).length >= 5) return null;
  const S = await guided(db, trends, now), short = t => { const all = [...t.replace(/\s+/g, ' ').trim()]; return all.length > 50 ? all.slice(0, 50).join('') + '…' : all.join(''); };
  const next = [
    ...S.agenda.due.filter(i => slot(i) === hour).map(i => ({ key: 'idea' + i.id, title: `${hour}시, 올릴 시각입니다`, body: short(i.title), to: 'today' })),
    ...S.rising.filter(p => p.age_h < 48 && p.boost >= 2).map(p => ({ key: 'post' + p.id, title: `평소의 ${p.boost}배로 퍼지고 있습니다`, body: `지금 달린 댓글에 답해 보세요. ${short(p.text)}`, to: 'replies' })),
    ...S.early.list.filter(p => !told['post' + p.id]).map(p => ({ key: 'early' + p.id, title: `첫 1시간에 ${p.at[1]}회를 봤습니다`, body: `비슷했던 글 ${S.early.n}개 중 ${S.early.hits}개가 ${S.early.big}회를 넘었습니다. ${short(p.text)}`, to: 'today' })),
    ...S.issues.filter(t => t.hot && t.match && t.why === t.q).map(t => ({ key: 'issue' + t.q, title: `내 이야기와 닿은 이슈: ${short(t.q)}`, body: '지금 도는 글에 내 경험 한 줄을 보태 보세요.', to: 'issues' })),
  ].find(x => !told[x.key]);
  if (!next) return null;
  await db.batch([write(db, 'told', { ...told, [next.key]: now }), write(db, 'alert', next)]);
  return next;
}
