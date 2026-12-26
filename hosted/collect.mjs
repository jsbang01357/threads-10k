/**
 * 쓰레드 공식 API에서 내 기록을 모은다. 읽기만 한다. 게시, 답글, 팔로우 기능은 일부러 넣지 않았다.
 * 10분마다 불리고, 그때 잴 때가 된 것만 잰다. 무료 요금제는 한 번에 바깥 요청을 50번까지 보낼 수 있다.
 */
import { DAY, HOUR, dayOf } from '../web/analytics.mjs';
import { alike } from '../web/coach.mjs';
import { Bad, seal, unseal } from './auth.mjs';

const BASE = 'https://graph.threads.com', MIN = 60, CALLS = 40;
const METRICS = ['views', 'likes', 'replies', 'reposts', 'quotes', 'shares'];
const POST = 'id,media_type,permalink,text,topic_tag,timestamp,is_quote_post';
const REPLY = 'id,text,username,permalink,timestamp,replied_to,is_reply_owned_by_me,hide_status';
export class ApiError extends Error {
  constructor(message, status, code, blocked = false) { super(message); Object.assign(this, { status, code, blocked }); }
}
// Meta가 앱이나 개발자 계정을 막은 것. 토큰을 새로 받아도 풀리지 않으므로 할 일을 따로 알려 준다.
const isBlocked = e => e?.error_subcode == 5258005 || /^API access blocked/i.test(e?.message);
const BLOCKED = 'Meta가 API를 막았습니다. 앱을 만든 계정으로 Meta 개발자 사이트에 들어가 계정 확인이나 제한 안내가 있는지 봐 주세요. 토큰은 새로 받지 않아도 되고, 풀리면 저절로 다시 모읍니다.';
// 토큰이 죽었거나 한도에 걸리면 남은 일도 똑같이 실패한다
const fatal = e => !(e instanceof ApiError) || e.blocked || [401, 429].includes(e.status) || [4, 17, 32, 190, 613].includes(e.code);

export class Api {
  constructor(token, base = BASE, fetcher = fetch) { Object.assign(this, { token, base, fetcher, left: CALLS }); }
  async get(path, params = {}, inUrl = false) {
    this.left--;
    const url = `${this.base}/${path}?${new URLSearchParams(inUrl ? { ...params, access_token: this.token } : params)}`;
    let res, body;
    try {
      // 토큰은 주소에 남지 않게 머리글로 보낸다
      res = await (0, this.fetcher)(url, { headers: inUrl ? {} : { Authorization: 'Bearer ' + this.token }, signal: AbortSignal.timeout(20000) });
      body = await res.json();
    } catch { throw new ApiError('쓰레드에 연결하지 못했습니다.', res?.status); }
    if (isBlocked(body.error)) throw new ApiError(BLOCKED, res.status, body.error.code, true);
    if (!res.ok || body.error) throw new ApiError(String(body.error?.message || '알 수 없는 오류').replaceAll(this.token, '***').slice(0, 200), res.status, body.error?.code);
    return body;
  }
  async insights(id) {
    const { data = [] } = await this.get(`v1.0/${id}/insights`, { metric: METRICS.join() });
    return Object.fromEntries(data.map(m => [m.name, m.values?.[0]?.value]));
  }
}

export const read = async (db, key) => JSON.parse(await db.prepare('SELECT value FROM settings WHERE key=?').bind(key).first('value') ?? 'null');
export const write = (db, key, value) => db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)').bind(key, JSON.stringify(value));
const stamp = t => Math.floor(Date.parse(t.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) / 1000);

/** 올린 지 얼마나 됐는지에 따라 다시 재는 간격 */
const gap = age => age < 3 * HOUR ? 20 * MIN : age < 12 * HOUR ? HOUR : age < 2 * DAY ? 3 * HOUR : age < 4 * DAY ? 12 * HOUR : age < 14 * DAY ? DAY : 7 * DAY;
/** 답글은 한 시간, 하루, 나흘 뒤에 잰다 */
const later = (ts, now) => [HOUR, DAY, 4 * DAY].map(k => ts + k).find(t => t > now) ?? null;

/** 새로 올라온 글과 거의 같은 글감을 찾아 올린 것으로 바꾼다 */
async function linkIdeas(db, posts) {
  const { results } = await db.prepare("SELECT id,body,created,post_id FROM ideas WHERE body<>''").all();
  const used = [];
  for (const p of posts.filter(p => p.text && !results.some(i => i.post_id === p.id))) {
    // 옛글을 참고해 만든 글감과 헷갈리지 않게, 글감을 만든 뒤에 올린 글만 본다
    const [best, score] = results.filter(i => !i.post_id && p.ts > i.created - DAY && !used.includes(i.id)).map(i => [i, alike(i.body, p.text)]).sort((a, b) => b[1] - a[1])[0] || [];
    if (score > .75) {
      used.push(best.id);
      await db.prepare("UPDATE ideas SET status='사용함', due=?, post_id=? WHERE id=?").bind(dayOf(p.ts), p.id, best.id).run();
    }
  }
}

/** 새 글은 늘 받고, 옛글은 한 번에 100개씩 거슬러 올라가며 채운다. 이미 쓴 이야기인지 보려면 옛글까지 있어야 한다. */
async function posts(db, api, now, errors) {
  const seen = new Map((await db.prepare('SELECT id,text,ts,topic_tag,media_type,gone FROM posts').all()).results.map(p => [p.id, p]));
  const own = data => data.filter(p => p.media_type !== 'REPOST_FACADE').map(p => ({ ...p, text: p.text || '', ts: stamp(p.timestamp) }));
  /** 처음 보거나 달라진 글만 담고, 그 글들을 돌려준다 */
  const save = async got => {
    const changed = got.filter(p => { const o = seen.get(p.id); return !o || o.gone || o.text !== p.text || (p.topic_tag ?? null) !== o.topic_tag || p.media_type !== o.media_type; });
    if (changed.length) await db.batch(changed.map(p => db.prepare(`INSERT INTO posts(id,text,media_type,permalink,ts,topic_tag,is_quote) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET text=excluded.text, permalink=excluded.permalink, media_type=excluded.media_type, topic_tag=excluded.topic_tag, gone=NULL`)
      .bind(p.id, p.text, p.media_type ?? null, p.permalink ?? null, p.ts, p.topic_tag ?? null, +!!p.is_quote_post)));
    return changed;
  };
  const { data = [], paging } = await api.get('v1.0/me/threads', { fields: POST, limit: 25 }), got = own(data);
  // 받은 목록의 기간 안에 있어야 하는데 없으면 지운 글이다. 다시 나타나면 아래에서 되살린다.
  const since = Math.min(...data.map(p => stamp(p.timestamp))), ids = new Set(data.map(p => p.id));
  const gone = [...seen.values()].filter(o => !o.gone && o.ts > since && !ids.has(o.id));
  if (gone.length) await db.batch(gone.map(o => db.prepare('UPDATE posts SET gone=? WHERE id=?').bind(now, o.id)));
  const changed = await save(got);
  if (changed.length) await linkIdeas(db, changed);

  const was = await read(db, 'posts_back');  // 어디까지 거슬러 갔는지. 끝까지 가면 'done'
  // 처음이거나, 한동안 끊겼다가 돌아와 최근 글이 모두 새것이면 최근 글 바로 뒤부터 거슬러 간다
  let back = !was || (was === 'done' && got.length && got.every(p => !seen.has(p.id))) ? data.length && paging?.cursors?.after || 'done' : was;
  if (back !== 'done') {
    try {
      const page = await api.get('v1.0/me/threads', { fields: POST, limit: 100, after: back }), after = page.paging?.cursors?.after;
      await save(own(page.data || []));
      back = page.data?.length && after && after !== back ? after : 'done';
    } catch (e) {
      if (fatal(e)) throw e;
      if (e.code === 100) back = null;  // 이어 읽을 자리가 만료됐다. 다음에 처음부터 다시 간다.
      errors.push('옛글을 받지 못했습니다: ' + e.message);
    }
  }
  if (back !== was) await write(db, 'posts_back', back).run();
}

async function measure(db, api, now, force, me, errors) {
  const { results } = await db.prepare(`SELECT id,ts,replies_synced,(SELECT value FROM settings WHERE key='conversation:'||posts.id) AS progress,(SELECT at FROM snapshots WHERE post_id=posts.id ORDER BY at DESC LIMIT 1) AS last FROM posts WHERE gone IS NULL ORDER BY ts DESC`).all();
  for (const p of results) p.progress = JSON.parse(p.progress || 'null');
  const due = results.filter(p => p.progress?.after || p.progress?.retry || p.last == null || now - p.last >= (force && now - p.ts < 2 * DAY ? MIN : gap(now - p.ts) - 2 * MIN));
  let done = 0;
  const one = async p => {
    try {
      const m = await api.insights(p.id);
      if (m.views == null) return;
      const batch = [db.prepare(`INSERT OR REPLACE INTO snapshots(post_id,at,${METRICS}) VALUES(?,?,?,?,?,?,?,?)`).bind(p.id, now, ...METRICS.map(k => m[k] ?? null))];
      const key = 'conversation:' + p.id;
      let after = p.progress?.after;
      const target = after ? p.progress.target : m.replies;
      // 기존 큰 글은 한 번 다시 확인한다. 중간에는 수집을 시작했을 때의 건수를 유지한다.
      if (target != null && (after || p.progress?.retry || target !== p.replies_synced || (target > 100 && !p.progress))) {
        for (let page = 0; page < 2; page++) {
          let response;
          try {
            response = !target ? { data: [] } : await api.get(`v1.0/${p.id}/conversation`, { fields: REPLY, limit: 100, reverse: true, ...(after && { after }) });
          } catch (e) {
            if (after && e.code === 100) await write(db, key, { retry: true }).run();
            throw e;
          }
          const { data, paging } = response;
          const next = paging?.next || data?.length >= 100 ? paging?.cursors?.after : null;
          if (!Array.isArray(data) || (paging?.next && !next) || (next && after === next)) {
            await write(db, key, { retry: true }).run();
            throw new ApiError('댓글을 이어 읽지 못했습니다. 다음에 다시 확인합니다.');
          }
          // 한 명당 한 쿼리씩 보내지 않도록 몇 행씩 묶는다. 페이지 위치도 같은 batch로 저장한다.
          for (let i = 0; i < data.length; i += 10) {
            const rows = data.slice(i, i + 10).map(r => {
              const mine = !!r.is_reply_owned_by_me || r.username === me;
              return [r.id, r.replied_to?.id || p.id, r.username || (mine ? me : null), r.text || '', stamp(r.timestamp),
                r.permalink ?? null, +mine, +['HIDDEN', 'BLOCKED', 'COVERED'].includes(r.hide_status)];
            });
            batch.push(db.prepare(`INSERT INTO replies(id,post_id,parent_id,username,text,ts,permalink,mine,hidden)
              SELECT value->>0,?,value->>1,value->>2,value->>3,value->>4,value->>5,value->>6,value->>7 FROM json_each(?) WHERE true
              ON CONFLICT(id) DO UPDATE SET text=excluded.text, hidden=excluded.hidden, username=excluded.username, mine=excluded.mine, parent_id=excluded.parent_id`)
              .bind(p.id, JSON.stringify(rows)));
          }
          if (!next) {
            batch.push(db.prepare('UPDATE posts SET replies_synced=? WHERE id=?').bind(target, p.id));
            if (p.progress || after || target >= 100) batch.push(write(db, key, { at: now, retry: target !== m.replies }));
            break;
          }
          batch.push(write(db, key, { after: next, target }));
          if (api.left <= 12) break;
          after = next;
        }
      }
      await db.batch(batch);
      done++;
    } catch (e) {
      if (fatal(e)) throw e;
      errors.push('글 하나를 재지 못했습니다: ' + e.message);
    }
  };
  // 팔로워와 답글을 잴 몫을 남긴다. 둘째 쪽은 남은 호출 수를 확인하고 받는다.
  for (let i = 0; i < due.length && api.left >= 20; i += 5) await Promise.all(due.slice(i, i + 5).map(one));
  return done;
}

/** 팔로워 수와 계정 전체 하루 조회수 */
async function account(db, api, now, force) {
  const last = await db.prepare('SELECT MAX(at) AS at FROM followers').first('at');
  if (force || last == null || now - last >= HOUR - 2 * MIN) {
    const { data = [] } = await api.get('v1.0/me/threads_insights', { metric: 'followers_count' });
    const n = data.find(m => m.name === 'followers_count')?.total_value?.value;
    if (n != null) {
      await db.batch([db.prepare('INSERT OR REPLACE INTO followers(at,n) VALUES(?,?)').bind(now, n),
        db.prepare('INSERT INTO daily(date,followers) VALUES(?,?) ON CONFLICT(date) DO UPDATE SET followers=excluded.followers').bind(dayOf(now), n)]);
    }
  }
  const at = await read(db, 'views_at');
  if (force || !at || now - at >= 3 * HOUR - 2 * MIN) {
    // 처음에는 90일을 채우고, 그 뒤로는 아직 바뀔 수 있는 며칠만 다시 읽는다
    const { data = [] } = await api.get('v1.0/me/threads_insights', { metric: 'views', since: now - (at ? 4 : 88) * DAY, until: now });
    const days = (data.find(m => m.name === 'views')?.values || []).filter(v => v.value != null);
    if (days.length) {
      await db.batch([...days.map(v => db.prepare('INSERT INTO daily(date,views) VALUES(?,?) ON CONFLICT(date) DO UPDATE SET views=excluded.views').bind(v.end_time.slice(0, 10), v.value)),
        write(db, 'views_at', now)]);
    }
  }
}

/** 내가 단 답글. 새것을 먼저 담고, 옛것은 한 번에 한 쪽씩 거슬러 올라가며 채운다. */
async function outgoing(db, api, now, force) {
  const fields = 'id,text,permalink,timestamp,root_post';
  // 내 신분이 드러나는 말이 있는 답글을 따로 세어 견준다. 말은 설정에서 각자 정한다.
  const words = ((await read(db, 'plan'))?.identity ?? []).map(w => w.toLowerCase()), who = text => words.some(w => text.toLowerCase().includes(w));
  /** 새로 담은 개수를 돌려준다. 이미 있는 것은 그대로 둔다. */
  const save = async data => data.length ? (await db.batch(data.map(r => {
    const text = r.text || '', ts = stamp(r.timestamp);
    return db.prepare('INSERT OR IGNORE INTO outgoing(id,ts,text,permalink,post_id,len,who,next) VALUES(?,?,?,?,?,?,?,?)')
      .bind(r.id, ts, text, r.permalink ?? null, r.root_post?.id ?? null, [...text].length, +who(text), later(ts, now) ?? now);
  }))).filter(r => r.meta.changes).length : 0;
  const { data = [], paging } = await api.get('v1.0/me/replies', { fields, limit: 50 });
  const added = await save(data);
  if (data.length) {
    // 받은 목록의 기간 안에 있어야 하는데 없으면 지웠거나 볼 수 없게 된 댓글이다. 다시 나타나면 되살린다.
    const ids = JSON.stringify(data.map(r => r.id)), since = Math.min(...data.map(r => stamp(r.timestamp)));
    await db.batch([db.prepare('INSERT OR IGNORE INTO lost(id,at) SELECT id,? FROM outgoing WHERE ts>? AND id NOT IN (SELECT value FROM json_each(?))').bind(now, since, ids),
      db.prepare('DELETE FROM lost WHERE id IN (SELECT value FROM json_each(?))').bind(ids)]);
  }
  let back = await read(db, 'replies_back'), gap = await read(db, 'replies_gap');  // 어디까지 거슬러 갔는지. 끝까지 가면 'done'
  // 다 받은 뒤 한동안 끊겼다가 돌아오면, 최근 50개가 모두 새것이다. 아는 댓글이 나올 때까지 다시 거슬러 간다.
  if (back === 'done' && added && added === data.length && paging?.cursors?.after) {
    back = paging.cursors.after; gap = true;
    await db.batch([write(db, 'replies_back', back), write(db, 'replies_gap', true)]);
  }
  for (let k = 0; back !== 'done' && k < 3 && (!k || api.left > 12); k++) {
    let page;
    try { page = await api.get('v1.0/me/replies', { fields, limit: 100, ...(back ? { after: back } : {}) }); } catch (e) {
      if (!back || fatal(e) || e.code !== 100) throw e;
      await write(db, 'replies_back', null).run();  // 이어 읽을 자리가 만료됐다. 처음부터 다시 간다. 이미 받은 것은 겹쳐 담기지 않는다.
      break;
    }
    const list = page.data || [], fresh = await save(list), after = page.paging?.cursors?.after;
    back = list.length && after && after !== back && !(gap && !fresh) ? after : 'done';
    await db.batch([write(db, 'replies_back', back), ...(back === 'done' ? [write(db, 'replies_gap', false)] : [])]);
  }
  const { results } = await db.prepare('SELECT id,ts FROM outgoing WHERE next<=? ORDER BY next DESC LIMIT ?').bind(now, Math.max(0, force ? 5 : api.left - 2)).all();
  const updates = [];
  for (let i = 0; i < results.length; i += 5) {
    await Promise.all(results.slice(i, i + 5).map(async r => {
      try {
        const m = await api.insights(r.id);
        updates.push(db.prepare('UPDATE outgoing SET views=COALESCE(?,views), likes=COALESCE(?,likes), at=?, next=? WHERE id=?').bind(m.views ?? null, m.likes ?? null, now, later(r.ts, now), r.id));
      } catch (e) {
        if (fatal(e)) throw e;
        // 지운 답글은 다시 묻지 않는다. 잠깐 연결이 끊긴 것이면 하루 뒤에 다시 잰다.
        updates.push(db.prepare('UPDATE outgoing SET next=? WHERE id=?').bind(e.code === 100 || e.status === 404 ? null : now + DAY, r.id));
      }
    }));
  }
  if (updates.length) await db.batch(updates);
}

/** 60일짜리 토큰을 스스로 늘린다. 발급한 지 하루가 지나야 늘릴 수 있다. */
async function renew(env, api, now) {
  const info = await read(env.DB, 'token') || {};
  if (!(info.expires - now < 30 * DAY && now - info.saved > 25 * HOUR)) return;
  const body = await api.get('refresh_access_token', { grant_type: 'th_refresh_token' }, true);
  await seal(env, 'token', body.access_token);
  api.token = body.access_token;
  await write(env.DB, 'token', { ...info, saved: now, expires: now + body.expires_in }).run();
}

/** 한 번 모은다. 연결하지 않았으면 아무것도 하지 않는다. */
export async function collect(env, now, force = false) {
  const db = env.DB, token = await unseal(env, 'token');
  if (!token) return false;
  const api = new Api(token, env.THREADS_API), errors = [];
  let done = 0, problem = null;
  try {
    try { await renew(env, api, now); } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      errors.push('토큰 기간을 늘리지 못했습니다: ' + e.message);  // 아직 쓸 수 있는 토큰이면 수집은 계속한다
    }
    const me = await read(db, 'username');
    await posts(db, api, now, errors);
    done = await measure(db, api, now, force, me, errors);
    await account(db, api, now, force);
    await outgoing(db, api, now, force);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    problem = { message: e.message, expired: e.code === 190 || e.status === 401, ...(e.blocked && { blocked: true }) };
  }
  const before = await read(db, 'last_sync');
  await write(db, 'last_sync', { at: problem ? before?.at ?? null : now, tried: now, updated: done, calls: CALLS - api.left, errors: errors.slice(0, 5), problem }).run();
  return true;
}

/** 붙여 넣은 토큰이 이 계정의 것인지, 필요한 권한이 있는지 확인하고 보관한다 */
export async function connect(env, value, now, expires) {
  const token = String(value ?? '').trim();
  if (!/^[\w.|-]{20,1000}$/.test(token)) throw new Bad('토큰 형식이 아닙니다. 앞뒤가 잘리지 않았는지 확인해 주세요.');
  const api = new Api(token, env.THREADS_API), want = await read(env.DB, 'username');
  let me;
  try { me = await api.get('v1.0/me', { fields: 'id,username' }); } catch (e) { throw new Bad(e.code === 190 ? '쓰레드가 이 토큰을 받아 주지 않습니다. 새로 발급해 주세요.' : e.message); }
  if (want && me.username !== want) throw new Bad(`@${want}의 토큰이 아닙니다.`);
  for (const [name, path, params] of [['threads_manage_insights', 'v1.0/me/threads_insights', { metric: 'followers_count' }], ['threads_read_replies', 'v1.0/me/replies', { limit: 1 }]]) {
    try { await api.get(path, params); } catch (e) { throw new Bad(`이 토큰에는 ${name} 권한이 없습니다. (${e.message})`); }
  }
  await seal(env, 'token', token);
  // 붙여 넣은 토큰은 만료일을 알 수 없다. 다음 날 바로 늘려 확정한다.
  await env.DB.batch([write(env.DB, 'username', me.username), write(env.DB, 'token', { saved: now, expires: expires ?? now + 29 * DAY })]);
}
export const disconnect = env => env.DB.batch([env.DB.prepare("DELETE FROM vault WHERE key='token'"), env.DB.prepare("DELETE FROM settings WHERE key='token'")]);
