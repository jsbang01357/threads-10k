/** 쓰레드 공식 로그인으로 연결한다. 토큰을 사람이 주고받지 않아도 된다. 앱 아이디와 시크릿이 없으면 쓰지 않는다. */
import { Bad, sign } from './auth.mjs';
import { ApiError } from './collect.mjs';

const ASK = 'https://threads.com/oauth/authorize', BASE = 'https://graph.threads.com';
const SCOPE = 'threads_basic,threads_manage_insights,threads_read_replies';
export const ready = env => !!(env.THREADS_APP_ID && env.THREADS_APP_SECRET);
const back = url => url.origin + '/connect/done';

/** 다른 사이트가 시작한 연결을 받지 않도록, 지금 세션에만 맞는 표를 붙여 보낸다 */
const ticket = (env, me, at) => sign(env, `link ${me.id} ${at}`);
export async function start(env, url, me, now) {
  if (!ready(env)) throw new Bad('연결 단추가 아직 준비되지 않았습니다. 설정에서 토큰을 붙여 넣어 주세요.', 404);
  return `${ASK}?${new URLSearchParams({ client_id: env.THREADS_APP_ID, redirect_uri: back(url), scope: SCOPE, response_type: 'code', state: `${now}.${await ticket(env, me, now)}` })}`;
}

async function call(env, path, init) {
  let res, body;
  try {
    res = await fetch((env.THREADS_API || BASE) + path, { ...init, signal: AbortSignal.timeout(20000) });
    body = await res.json();
  } catch { throw new ApiError('쓰레드에 연결하지 못했습니다.', res?.status); }
  // 주소에 시크릿이 들어 있으므로 받은 오류를 그대로 보여 주지 않는다
  if (!res.ok || !body.access_token) { console.error('threads oauth', path.split('?')[0], res.status, body.error?.code ?? body.error_type ?? body.code); throw new ApiError('쓰레드가 연결을 받아 주지 않았습니다. 처음부터 다시 해 주세요.', res.status); }
  return body;
}
/** 돌아온 주소를 확인하고 60일짜리 토큰으로 바꾼다 */
export async function finish(env, url, me, now) {
  const q = url.searchParams, [at, mark] = (q.get('state') || '').split('.');
  if (!ready(env) || !mark || !(now - at < 1800) || mark !== await ticket(env, me, Number(at))) throw new Bad('연결을 처음부터 다시 시작해 주세요.', 403);
  if (q.get('error') || !q.get('code')) throw new Bad('쓰레드 연결을 취소했습니다.');
  const short = await call(env, '/oauth/access_token', { method: 'POST', body: new URLSearchParams({ client_id: env.THREADS_APP_ID, client_secret: env.THREADS_APP_SECRET, grant_type: 'authorization_code', redirect_uri: back(url), code: q.get('code') }) });
  const long = await call(env, `/access_token?${new URLSearchParams({ grant_type: 'th_exchange_token', client_secret: env.THREADS_APP_SECRET, access_token: short.access_token })}`);
  return { token: long.access_token, expires: now + (Number(long.expires_in) || 60 * 86400) };
}
