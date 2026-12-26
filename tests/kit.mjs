// 시험용 도구: D1과 Durable Object처럼 움직이는 SQLite, 가짜 쓰레드 API, Worker를 부르는 짧은 함수
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

// wrangler처럼 .sql 파일을 글자로 읽는다
registerHooks({ load: (url, ctx, next) => url.endsWith('.sql') ? { format: 'module', shortCircuit: true, source: 'export default ' + JSON.stringify(readFileSync(new URL(url), 'utf8')) } : next(url, ctx) });
export const { default: worker, Home } = await import('../hosted/worker.js');
export const { local } = await import('../hosted/home.mjs');
const file = name => readFileSync(new URL('../hosted/' + name, import.meta.url), 'utf8');

crypto.subtle.timingSafeEqual ??= (a, b) => timingSafeEqual(Buffer.from(a), Buffer.from(b));  // Worker에만 있는 함수
export const NOW = Date.parse('2026-12-24T12:00:00+09:00') / 1000, H = 3600, D = 86400;

export function d1() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys=ON');
  raw.exec(file('schema.sql') + file('accounts.sql'));
  const now = q => /^\s*SELECT/i.test(q.sql) ? { results: raw.prepare(q.sql).all(...q.args), meta: {} } : { results: [], meta: { changes: Number(raw.prepare(q.sql).run(...q.args).changes) } };
  const query = (sql, args = []) => ({ sql, args, bind: (...a) => query(sql, a), all: async () => now({ sql, args }), run: async () => now({ sql, args }),
    first: async col => { const r = now({ sql, args }).results[0] ?? null; return col && r ? r[col] : r; } });
  return { raw, prepare: query, batch: async list => { raw.exec('BEGIN'); try { const out = list.map(now); raw.exec('COMMIT'); return out; } catch (e) { raw.exec('ROLLBACK'); throw e; } } };
}
/** 사람마다 하나씩 있는 자리. 저장소만 흉내 내고 나머지는 실제 코드를 쓴다. */
function homes(env) {
  const all = new Map(), storage = () => {
    let raw = new DatabaseSync(':memory:');
    return {
      get raw() { return raw; },
      sql: { exec(sql, ...args) {
        if (!args.length && sql.includes(';')) { raw.exec(sql); return { toArray: () => [], rowsWritten: 0 }; }
        const st = raw.prepare(sql);
        if (/^\s*SELECT/i.test(sql)) { const rows = st.all(...args); return { toArray: () => rows, rowsWritten: 0 }; }
        const { changes } = st.run(...args);
        return { toArray: () => [], rowsWritten: Number(changes) };
      } },
      transactionSync(f) { raw.exec('BEGIN'); try { const out = f(); raw.exec('COMMIT'); return out; } catch (e) { raw.exec('ROLLBACK'); throw e; } },
      deleteAll: async () => { raw = new DatabaseSync(':memory:'); },
    };
  };
  return { all, idFromName: String, get(id) {
    if (!all.has(id)) { const s = storage(); all.set(id, { storage: s, home: new Home({ storage: s }, env) }); }
    return { fetch: (url, init) => env.broken === id ? Promise.reject(Error('고장')) : all.get(id).home.fetch(new Request(url, init)) };
  } };
}
export function setup() {
  let tries = 0;
  const env = { DB: d1(), PASSWORD: 'first-secret-of-the-worker', LOGIN_LIMIT: { limit: async () => ({ success: ++tries <= env.allow }) }, allow: 1e9,
    ASSETS: { fetch: async () => new Response('파일') } };
  env.HOMES = homes(env);
  env.DB.raw.prepare("INSERT INTO settings VALUES('username','\"me\"')").run();
  return env;
}
export async function call(env, path, body, { cookie, origin = 'https://t.test', type = 'application/json', method, headers } = {}) {
  const res = await worker.fetch(new Request('https://t.test' + path, { method: method || (body === undefined ? 'GET' : 'POST'), body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': type, ...(origin && { Origin: origin }) }), 'User-Agent': 'iPhone Safari', ...headers } }), env);
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, text, cookie: res.headers.get('Set-Cookie')?.split(';')[0], headers: res.headers };
}
export const enter = async (env, name = 'me', password = env.PASSWORD) => (await call(env, '/api/login', { name, password })).cookie;

const iso = ts => new Date(ts * 1000).toISOString().replace('.000Z', '+0000');
/** 가짜 쓰레드. 부른 주소와 머리글을 남긴다. */
export function threads(over = {}) {
  const t = { calls: [], posts: [], replies: [], talk: {}, views: {}, followers: 2224, user: 'me', fail: null, ...over };
  t.fetch = async (url, init = {}) => {
    const u = new URL(url), path = u.pathname.slice(1), q = u.searchParams;
    t.calls.push({ path, url, auth: init.headers?.Authorization });
    const err = t.fail?.(path);
    if (err) return Response.json({ error: { message: err.message, code: err.code, error_subcode: err.subcode } }, { status: err.status });
    const id = path.split('/')[1];
    if (path === 'v1.0/me') return Response.json({ id: '1', username: t.user });
    if (path === 'v1.0/me/threads') {
      const from = +(q.get('after') || 0), to = from + +q.get('limit');
      return Response.json({ ...(to < t.posts.length && { paging: { cursors: { after: String(to) } } }), data: t.posts.slice(from, to).map(p => ({ media_type: 'TEXT_POST', permalink: 'https://www.threads.com/@me/post/' + p.id, ...p, timestamp: iso(p.ts) })) });
    }
    if (path === 'v1.0/me/threads_insights') return Response.json({ data: q.get('metric') === 'views' ? [{ name: 'views', values: Object.entries(t.daily || {}).map(([d, value]) => ({ value, end_time: d + 'T08:00:00+0000' })) }] : [{ name: 'followers_count', total_value: { value: t.followers } }] });
    if (path === 'v1.0/me/replies') {
      const from = +(q.get('after') || 0), size = +q.get('limit'), page = t.replies.slice(from, from + size);
      return Response.json({ data: page.map(r => ({ ...r, timestamp: iso(r.ts) })), paging: from + size < t.replies.length ? { cursors: { after: String(from + size) } } : {} });
    }
    if (path.endsWith('/insights')) return Response.json({ data: Object.entries({ views: 100, likes: 3, replies: (t.talk[id] || []).length, reposts: 0, quotes: 0, shares: 0, ...t.views[id] }).map(([name, value]) => ({ name, values: [{ value }] })) });
    if (path.endsWith('/conversation')) {
      const rows = t.talk[id] || [], start = Number(q.get('after') || 0), end = start + Number(q.get('limit') || 100);
      return Response.json({ data: rows.slice(start, end).map(r => ({ ...r, timestamp: iso(r.ts) })),
        ...(end < rows.length && { paging: { next: 'https://example.test/', cursors: { after: String(end) } } }) });
    }
    if (path === 'oauth/access_token') return Response.json({ access_token: 'short-token-0123456789', user_id: 1 });
    if (path === 'access_token') return Response.json({ access_token: 'long-token-01234567890', expires_in: 60 * D });
    if (path === 'refresh_access_token') return Response.json({ access_token: 'renewed-token-0123456789', expires_in: 60 * D });
    return Response.json({ error: { message: '없는 주소', code: 100 } }, { status: 404 });
  };
  return t;
}
/** 전역 fetch를 가짜로 바꿔 두고 일을 시킨다 */
export async function using(t, f) {
  const real = globalThis.fetch;
  globalThis.fetch = t.fetch;
  try { return await f(); } finally { globalThis.fetch = real; }
}
