/**
 * 로그인 창으로 AI를 연결하는 길(OAuth 2.1). ChatGPT처럼 접속 키를 붙여 넣을 칸이 없는 앱이 쓴다.
 * 허락하면 그 AI의 접속 키를 하나 만들어 준다. 설정의 키 목록에 보이고, 지우면 바로 끊긴다.
 * 앱의 신청서(client_id)와 교환권(code)은 서명해서 들려 보내므로 따로 보관하지 않는다.
 */
import { Bad, b64, countKeys, known, makeKey, same, sign, unb64 } from './auth.mjs';

const LIFE = 120;  // 교환권은 2분 동안 쓸 수 있다. 앱은 받자마자 바꾼다
const bytes = t => new TextEncoder().encode(t), hash = async t => b64(await crypto.subtle.digest('SHA-256', bytes(t)));

/** 고치지 못하게 서명해서 들려 보낸다 */
async function pack(env, use, data) {
  const body = b64(bytes(JSON.stringify(data)));
  return `${body}.${await sign(env, `${use} ${body}`)}`;
}
async function open(env, use, text) {
  const [body, mark, more] = String(text ?? '').split('.');
  if (!body || !mark || more != null || !await same(mark, await sign(env, `${use} ${body}`))) return null;
  return JSON.parse(new TextDecoder().decode(unb64(body)));
}

/** AI 앱이 연결 방법을 스스로 찾아 읽는 안내문 */
export function guidebook(url) {
  const at = url.origin;
  return {
    '/.well-known/oauth-protected-resource': { resource: at + '/mcp', authorization_servers: [at], bearer_methods_supported: ['header'], resource_name: '쓰레드 1만' },
    '/.well-known/oauth-authorization-server': {
      issuer: at, authorization_endpoint: at + '/allow', token_endpoint: at + '/oauth/token', registration_endpoint: at + '/oauth/register',
      response_types_supported: ['code'], grant_types_supported: ['authorization_code'], code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'], authorization_response_iss_parameter_supported: true,
    },
  }[url.pathname.replace(/\/mcp$/, '')];
}

// 허락한 뒤 돌아갈 주소. 웹은 https만, 내 컴퓨터에서 도는 앱은 자기 컴퓨터 주소만 받는다
const HERE = ['127.0.0.1', 'localhost', '[::1]'], parse = t => { try { return new URL(t); } catch { return null; } };
function fine(t) {
  const u = typeof t === 'string' && t.length <= 500 && parse(t);
  return !!u && !u.hash && !u.username && !u.password && (u.protocol === 'https:' || (u.protocol === 'http:' && HERE.includes(u.hostname)));
}
/** 컴퓨터의 앱은 켤 때마다 포트가 달라진다 */
function fits(told, asked) {
  if (told === asked) return true;
  const a = parse(told), b = parse(asked);
  if (!a || !b || a.protocol !== 'http:' || !HERE.includes(a.hostname)) return false;
  a.port = b.port = '';
  return a.href === b.href;
}

const wrong = (error, error_description) => ({ status: 400, body: { error, error_description } });
/** AI 앱이 자기 이름과 돌아갈 주소를 적어 신청서를 받아 간다. 이것만으로는 아무것도 읽을 수 없다. */
export async function register(req, env, now) {
  const raw = await req.text();
  let d;
  try { d = raw.length <= 20000 && JSON.parse(raw); } catch { /* 아래에서 거른다 */ }
  if (!d || typeof d !== 'object') return wrong('invalid_client_metadata', 'JSON이 필요합니다.');
  const to = d.redirect_uris;
  if (!Array.isArray(to) || !to.length || to.length > 10 || !to.every(fine) || to.join('').length > 1500) return wrong('invalid_redirect_uri', 'https 주소나 내 컴퓨터 주소를 10개까지 받습니다.');
  const name = String(d.client_name ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 40);
  return { status: 201, body: { client_id: await pack(env, 'client', { name, to }), client_id_issued_at: now, client_name: name, redirect_uris: to, token_endpoint_auth_method: 'none', grant_types: ['authorization_code'], response_types: ['code'] } };
}

/** 허락 화면에 온 요청을 살펴본다. 하나라도 이상하면 다른 곳으로 보내지 않고 여기서 멈춘다. */
async function look(env, q, url) {
  const app = await open(env, 'client', q.client_id);
  if (!app) throw new Bad('연결 신청이 올바르지 않습니다. AI 앱에서 연결을 지우고 다시 추가해 주세요.');
  const to = String(q.redirect_uri ?? (app.to.length === 1 ? app.to[0] : ''));
  if (!app.to.some(x => fits(x, to))) throw new Bad('돌아갈 주소가 신청한 것과 다릅니다. AI 앱에서 연결을 지우고 다시 추가해 주세요.', 403);
  if (q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !/^[\w-]{43}$/.test(q.code_challenge ?? '')) throw new Bad('이 앱의 연결 방식은 받을 수 없습니다. PKCE(S256)를 쓰는 앱만 연결합니다.');
  if (q.resource && ![url.origin, url.origin + '/mcp'].includes(String(q.resource).replace(/\/$/, ''))) throw new Bad('이 사이트로 온 신청이 아닙니다.');
  const at = parse(to), where = at.protocol === 'https:' ? at.hostname : '이 컴퓨터에서 실행 중인 앱';
  return { app, to, where, name: app.name || where };
}
export async function ask(env, me, d, url, now) {
  const q = d.q && typeof d.q === 'object' ? d.q : {}, { to, where, name } = await look(env, q, url);
  if (d.ok == null) return { name, where };
  const back = parse(to), add = o => { for (const [k, v] of Object.entries(o)) if (v != null) back.searchParams.set(k, v); };
  if (d.ok === true) {
    await countKeys(env, me);  // 자리가 없으면 돌아가기 전에 알려 준다
    add({ code: await pack(env, 'code', { app: await hash(q.client_id), name, to, proof: q.code_challenge, person: me.person, until: now + LIFE }) });
  } else add({ error: 'access_denied' });
  add({ state: q.state, iss: url.origin });
  return { to: back.href };
}

/** 교환권을 접속 키로 바꾼다. 같은 교환권에서는 늘 같은 키가 나오므로, 이미 있는 키면 두 번째로 쓴 것이다. */
export async function exchange(req, env, now) {
  const raw = await req.text(), q = new URLSearchParams(raw.length <= 20000 ? raw : '');
  if (q.get('grant_type') !== 'authorization_code') return wrong('unsupported_grant_type', 'authorization_code만 받습니다.');
  const code = q.get('code'), t = await open(env, 'code', code), proof = q.get('code_verifier') ?? '';
  if (!t || now >= t.until || t.app !== await hash(q.get('client_id') ?? '') || (q.has('redirect_uri') && q.get('redirect_uri') !== t.to)
    || !/^[\w.~-]{43,128}$/.test(proof) || !await same(t.proof, await hash(proof)) || !await known(env, t.person)) return wrong('invalid_grant', '연결을 처음부터 다시 해 주세요.');
  try {
    return { status: 200, body: { access_token: await makeKey(env, t, { name: t.name }, now, 'man_' + await sign(env, `key ${code}`)), token_type: 'Bearer' } };
  } catch (e) {
    if (e instanceof Bad) return wrong('invalid_grant', e.message);
    throw e;
  }
}
