/**
 * 계정, 세션, 접속 키, 비밀 보관.
 * 처음 설치하면 아이디 me와 Worker 비밀값 PASSWORD로 들어온다. 화면에서 바꾸면 그때부터 people 표만 본다.
 * 다른 사람은 주인이 만든 초대 주소로만 들어온다. 비밀번호를 잊었을 때도 같은 방식의 일회용 주소를 쓴다.
 */
const DAY = 86400, KEEP = 90 * DAY, FIRST = 'me';
export const OWNER = 1;  // 이 앱을 설치한 사람
// 무료 요금제는 요청 하나에 CPU 10ms까지다. 10만 번이면 그 한도를 넘는다.
// 저장한 값은 Worker 비밀값으로 한 번 더 잠그므로 저장소만 새어 나가서는 맞혀 볼 수 없다.
const ROUNDS = 20000;
const COOKIE = '__Host-session';

export class Bad extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const bytes = t => new TextEncoder().encode(t);
export const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
export const unb64 = t => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const random = n => b64(crypto.getRandomValues(new Uint8Array(n)));
const digest = t => crypto.subtle.digest('SHA-256', bytes(t));
export const same = async (a, b) => crypto.subtle.timingSafeEqual(await digest(a), await digest(b));

/** Worker 비밀값 하나에서 쓰임새마다 다른 열쇠를 만든다 */
async function key(env, use, algorithm, usages) {
  const base = await crypto.subtle.importKey('raw', bytes(env.PASSWORD), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: bytes(use) }, base, algorithm, false, usages);
}

async function hashed(env, password, salt) {
  const raw = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveBits']);
  const slow = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: ROUNDS }, raw, 256);
  return b64(await crypto.subtle.sign('HMAC', await key(env, 'login', { name: 'HMAC', hash: 'SHA-256', length: 256 }, ['sign']), slow));
}

/** 토큰처럼 다시 꺼내 써야 하는 값을 잠가서 보관한다 */
export async function seal(env, name, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(env, 'vault', { name: 'AES-GCM', length: 256 }, ['encrypt']), bytes(value));
  await env.DB.prepare('INSERT OR REPLACE INTO vault(key,value) VALUES(?,?)').bind(name, b64(iv) + '.' + b64(data)).run();
}
export async function unseal(env, name) {
  const value = await env.DB.prepare('SELECT value FROM vault WHERE key=?').bind(name).first('value');
  if (!value) return null;
  const [iv, data] = value.split('.').map(unb64);
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await key(env, 'vault', { name: 'AES-GCM', length: 256 }, ['decrypt']), data));
  } catch { return null; }  // Worker 비밀값이 바뀌면 풀 수 없다. 다시 연결하면 된다.
}

/** 이 Worker만 만들 수 있는 표 */
export const sign = async (env, text) => b64(await crypto.subtle.sign('HMAC', await key(env, 'sign', { name: 'HMAC', hash: 'SHA-256', length: 256 }, ['sign']), bytes(text)));

const one = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).first();
const run = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);
const mark = async code => b64(await digest(String(code ?? '')));
// 휴대폰 자판이 첫 글자를 대문자로 바꾸는 일이 잦아 아이디는 대소문자를 가리지 않는다
const tidy = name => String(name ?? '').trim().toLowerCase();

async function limited(req, env) {
  // 비밀값이 없으면 빈 비밀번호와 같아지므로 아무도 들이지 않는다
  if (!env.PASSWORD) throw new Bad('설치가 덜 끝났습니다. Worker 비밀값 PASSWORD를 먼저 넣어 주세요.', 503);
  const { success } = await env.LOGIN_LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') || 'local' });
  if (!success) throw new Bad('여러 번 시도했습니다. 1분 뒤에 다시 해 주세요.', 429);
}
const cookie = (value, age) => `${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;

function device(req) {
  const ua = req.headers.get('User-Agent') || '';
  const what = [['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Macintosh', 'Mac'], ['Windows', 'Windows']].find(([k]) => ua.includes(k));
  const app = [['Edg', 'Edge'], ['SamsungBrowser', '삼성 인터넷'], ['CriOS', 'Chrome'], ['Chrome', 'Chrome'], ['Firefox', 'Firefox'], ['Safari', 'Safari']].find(([k]) => ua.includes(k));
  return [what?.[1], app?.[1]].filter(Boolean).join(' · ') || '알 수 없는 기기';
}

/** 처음 설치한 직후에는 people이 비어 있고 비밀번호는 Worker 비밀값이다 */
async function check(env, password, row) {
  if (row) return same(await hashed(env, password, row.salt), row.hash);
  await hashed(env, password, 'AAAAAAAAAAAAAAAAAAAAAA');  // 없는 아이디도 같은 시간이 걸리게 한다
  return false;
}
export async function login(req, env, d, now) {
  await limited(req, env);
  const password = String(d.password ?? '').slice(0, 200), row = await one(env, 'SELECT * FROM people WHERE login=?', tidy(d.name));
  let person = await check(env, password, row) ? row.id : null;
  if (!row && tidy(d.name) === FIRST && !await one(env, 'SELECT id FROM people WHERE id=1') && await same(password, env.PASSWORD)) person = OWNER;
  if (!person) throw new Bad('아이디나 비밀번호가 맞지 않습니다.', 401);
  return enter(req, env, now, person, [run(env, 'DELETE FROM sessions WHERE seen<?', now - KEEP)]);
}
/** 앞선 일과 함께 새 세션을 만들고 쿠키를 돌려준다 */
async function enter(req, env, now, person, before) {
  const token = random(32);
  await env.DB.batch([...before, run(env, 'INSERT INTO sessions(id,created,seen,device,person) VALUES(?,?,?,?,?)', await mark(token), now, now, device(req), person),
    run(env, 'UPDATE people SET seen=? WHERE id=?', now, person)]);
  return cookie(token, 400 * DAY);
}

/** 지금 세션과 그 주인. 쿠키에는 원래 값, 저장소에는 해시만 있다. */
export async function session(req, env, now) {
  const token = req.headers.get('Cookie')?.match(/(?:^|; *)__Host-session=([\w-]{43})(?:;|$)/)?.[1];
  if (!token) return null;
  const id = await mark(token), row = await one(env, 'SELECT seen,person FROM sessions WHERE id=?', id);
  if (!row || row.seen < now - KEEP) return null;
  if (now - row.seen > DAY / 2) await env.DB.batch([run(env, 'UPDATE sessions SET seen=? WHERE id=?', now, id), run(env, 'UPDATE people SET seen=? WHERE id=?', now, row.person)]);
  return { id, person: row.person };
}

export async function logout(env, me, others) {
  await (others ? run(env, 'DELETE FROM sessions WHERE person=? AND id<>?', me.person, me.id) : run(env, 'DELETE FROM sessions WHERE id=?', me.id)).run();
  return cookie('', 0);
}

/** 새 아이디와 비밀번호를 살펴보고 저장할 준비를 한다 */
async function renew(env, person, name, password, now) {
  name = String(name ?? '').trim(); password = String(password ?? '');
  if (!/^\S{2,30}$/.test(name)) throw new Bad('아이디는 띄어쓰기 없이 2~30자로 정해 주세요.');
  if (password.length < 9 || password.length > 200) throw new Bad('새 비밀번호는 9자 이상으로 정해 주세요.');
  if (tidy(password).includes(tidy(name))) throw new Bad('비밀번호에 아이디를 넣지 말아 주세요.');
  const taken = await one(env, 'SELECT id FROM people WHERE login=?', tidy(name));
  if (taken && taken.id !== person) throw new Bad('다른 사람이 쓰는 아이디입니다.');
  const salt = random(16), hash = await hashed(env, password, salt);
  return run(env, `INSERT INTO people(id,name,login,salt,hash,changed,created,seen) VALUES(?1,?2,?3,?4,?5,?6,?6,?6)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, login=excluded.login, salt=excluded.salt, hash=excluded.hash, changed=excluded.changed`, person, name, tidy(name), salt, hash, now);
}

/** 되돌릴 수 없는 일을 하기 전에 지금 비밀번호를 다시 묻는다 */
export async function confirm(req, env, me, password) {
  await limited(req, env);
  const row = await one(env, 'SELECT * FROM people WHERE id=?', me.person), current = String(password ?? '').slice(0, 200);
  if (!(row ? await check(env, current, row) : await same(current, env.PASSWORD))) throw new Bad('지금 비밀번호가 맞지 않습니다.', 403);
  return current;
}
/** 아이디와 비밀번호를 바꾸고, 이 기기를 뺀 내 기기를 모두 로그아웃시킨다 */
export async function change(req, env, me, d, now) {
  const current = await confirm(req, env, me, d.current);
  // 새 비밀번호를 비우면 아이디만 바꾼다
  await env.DB.batch([await renew(env, me.person, d.name, d.password || current, now), run(env, 'DELETE FROM sessions WHERE person=? AND id<>?', me.person, me.id)]);
}

/** 일회용 주소를 만든다. person이 없으면 새 친구, 있으면 그 사람의 비밀번호 새로 정하기다. */
export async function invite(env, d, now) {
  const person = d.person ? Number(d.person) : null, code = random(32), until = now + (person ? 1 : 7) * DAY;
  if (person && !await one(env, 'SELECT id FROM people WHERE id=?', person)) throw new Bad('없는 사람입니다.', 404);
  const { n } = await one(env, 'SELECT (SELECT COUNT(*) FROM people)+(SELECT COUNT(*) FROM invites WHERE person IS NULL AND until>?) AS n', now);
  if (!person && n >= (Number(env.MAX_PEOPLE) || 50)) throw new Bad('초대할 수 있는 자리가 모두 찼습니다.');
  await env.DB.batch([run(env, 'DELETE FROM invites WHERE until<? OR person=?', now, person),
    run(env, 'INSERT INTO invites(hash,person,until,note) VALUES(?,?,?,?)', await mark(code), person, until, String(d.note ?? '').trim().slice(0, 40) || null)]);
  return { code, until };
}
const useful = async (env, code, now) => one(env, 'SELECT hash,person FROM invites WHERE hash=? AND until>?', await mark(code), now);
export async function peek(req, env, d, now) {
  await limited(req, env);
  const row = await useful(env, d.code, now);
  if (!row) throw new Bad('이미 썼거나 오래된 주소입니다. 새 주소를 받아 주세요.', 403);
  return { fresh: row.person == null };
}
/** 일회용 주소로 들어와 아이디와 비밀번호를 정한다 */
export async function accept(req, env, d, now) {
  await limited(req, env);
  const row = await useful(env, d.code, now);
  if (!row) throw new Bad('이미 썼거나 오래된 주소입니다. 새 주소를 받아 주세요.', 403);
  // 지운 사람의 번호를 다시 쓰면 그 자리의 기록과 이어질 수 있어 번호는 늘 새로 뽑는다
  const person = row.person ?? 2 + crypto.getRandomValues(new Uint32Array(1))[0];
  const save = await renew(env, person, d.name, d.password, now);
  const { meta } = await run(env, 'DELETE FROM invites WHERE hash=?', row.hash).run();  // 같은 주소를 동시에 두 번 쓰지 못하게 먼저 없앤다
  if (!meta.changes) throw new Bad('이미 쓴 주소입니다.', 403);
  return enter(req, env, now, person, [save, run(env, 'DELETE FROM sessions WHERE person=?', person)]);
}

/** 그사이 나간 사람이 아닌지 */
export const known = async (env, person) => person === OWNER || !!await one(env, 'SELECT 1 AS yes FROM people WHERE id=?', person);
/** 고치지 못하게 서명해서 들려 보낸다 */
export async function pack(env, use, data) {
  const body = b64(bytes(JSON.stringify(data)));
  return `${body}.${await sign(env, `${use} ${body}`)}`;
}
export async function open(env, use, text) {
  const [body, mark, more] = String(text ?? '').split('.');
  if (!body || !mark || more != null || !await same(mark, await sign(env, `${use} ${body}`))) return null;
  return JSON.parse(new TextDecoder().decode(unb64(body)));
}

/** AI가 쓰는 접속 키. 로그인 창으로 연결한 것은 tail이 네 글자보다 길고, 90일 동안 쓰지 않으면 지운다. */
export const IDLE = 90 * DAY;
export async function countKeys(env, me, now) {
  await run(env, 'DELETE FROM keys WHERE person=? AND length(tail)>4 AND MAX(created,IFNULL(seen,0))<?', me.person, now - IDLE).run();
  const { n } = await one(env, 'SELECT COUNT(*) AS n FROM keys WHERE person=?', me.person);
  if (n >= 10) throw new Bad('키는 10개까지 만들 수 있습니다. 설정에서 안 쓰는 키를 지워 주세요.');
}
export async function makeKey(env, me, d, now, key = 'man_' + random(32), tail = key.slice(-4)) {
  await countKeys(env, me, now);
  const { meta } = await run(env, 'INSERT OR IGNORE INTO keys(hash,person,name,tail,created) VALUES(?,?,?,?,?)', await mark(key), me.person, String(d.name ?? '').trim().slice(0, 40) || '내 AI', tail, now).run();
  if (!meta.changes) throw new Bad('이미 쓴 연결입니다. 처음부터 다시 해 주세요.');
  return key;
}
export const dropKey = (env, me, d) => run(env, 'DELETE FROM keys WHERE person=? AND hash=?', me.person, String(d.id ?? '')).run();
export async function keyOwner(req, env, now) {
  const [, key, pass] = (req.headers.get('Authorization') || req.headers.get('X-API-Key') || '').match(/^(?:Bearer )?(?:(man_[\w-]{43})|tmp_([\w-]+\.[\w-]+))$/i) || [];
  // 로그인으로 연결한 앱은 하루짜리 이용권을 보낸다. 이 사이트에서 이 주소로 내준 것이고, 연결이 남아 있어야 한다.
  const t = pass && await open(env, 'access', pass);
  if (!key && !(t && now < t.until && t.at === new URL(req.url).origin + '/mcp')) return null;
  const hash = key ? await mark(key) : t.key, row = await one(env, 'SELECT person,seen FROM keys WHERE hash=?', hash);
  if (row && now - (row.seen ?? 0) > 3600) await env.DB.batch([run(env, 'UPDATE keys SET seen=? WHERE hash=?', now, hash), run(env, 'UPDATE people SET seen=? WHERE id=?', now, row.person)]);
  return row?.person ?? null;
}

const all = async (env, sql, ...args) => (await run(env, sql, ...args).all()).results;
export async function account(env, me) {
  const row = await one(env, 'SELECT name,changed FROM people WHERE id=?', me.person), owner = me.person === OWNER;
  const devices = await all(env, 'SELECT id,seen,device FROM sessions WHERE person=? ORDER BY seen DESC LIMIT 20', me.person);
  return { owner, name: row?.name ?? FIRST, changed: row?.changed ?? null, link: !!(env.THREADS_APP_ID && env.THREADS_APP_SECRET),
    devices: devices.map(s => ({ seen: s.seen, device: s.device, here: s.id === me.id })),
    keys: await all(env, 'SELECT hash AS id,name,tail,created,seen FROM keys WHERE person=? ORDER BY created', me.person),
    people: owner ? await all(env, 'SELECT id,name,created,seen FROM people WHERE id<>1 ORDER BY created, name') : null };
}
/** 계정을 지운다. 기록이 든 자리는 부르는 쪽이 먼저 비운다. */
export const erase = (env, person) => env.DB.batch(['sessions', 'keys', 'invites', 'pushes'].map(t => run(env, `DELETE FROM ${t} WHERE person=?`, person)).concat(run(env, 'DELETE FROM people WHERE id=? AND id<>1', person)));
export const everyone = async (env, now) => {
  const rows = await all(env, 'SELECT id,seen FROM people WHERE id<>1');
  // 2주 넘게 들어오지 않은 사람은 6시간에 한 번만 모은다
  return [OWNER, ...rows.filter(p => now - p.seen < 14 * DAY || Math.floor(now / 600) % 36 === 0).map(p => p.id)];
};
