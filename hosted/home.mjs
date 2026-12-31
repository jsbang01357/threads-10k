/**
 * 사람마다 하나씩 있는 자리(Durable Object). 기록과 토큰을 서로 섞이지 않게 따로 둔다.
 * 1번은 이 앱을 설치한 사람이고 기록이 D1에 있다. 친구의 기록은 각자의 자리 안에 있다.
 */
import schema from './schema.sql';
import { Bad, OWNER } from './auth.mjs';
import { collect, connect, disconnect, read } from './collect.mjs';
import { changed, dump, everything, older } from './data.mjs';
import { act } from './edits.mjs';
import { dailyPicks, listing, pickIds, stats } from './mine.mjs';
import { choose, greet } from './push.mjs';
import { tool } from './tools.mjs';

/** 자리 안의 SQLite를 D1과 같은 모양으로 쓰게 한다 */
export function local(storage) {
  const run = ({ sql, args }) => {
    const cursor = storage.sql.exec(sql, ...args), results = cursor.toArray();
    return { results, meta: { changes: cursor.rowsWritten } };
  };
  const query = (sql, args = []) => ({ sql, args, bind: (...a) => query(sql, a), all: async () => run({ sql, args }), run: async () => run({ sql, args }),
    first: async col => { const r = run({ sql, args }).results[0] ?? null; return col && r ? r[col] : r; } });
  return { prepare: query, batch: async list => storage.transactionSync(() => list.map(run)) };
}

import { activity, sharing } from './grass.mjs';
import { recap } from './recap.mjs';
import { report } from './report.mjs';

const JOBS = {
  activity, sharing,
  recap: (env, d) => recap(env.DB, d),
  report: (env,d,now)=>report(env.DB,now,d.days),
  data: (env, d, now) => everything(env.DB, now, d),
  replies: (env, d) => older(env.DB, d.part),
  export: env => dump(env.DB),
  act: async (env, d, now) => { const names = await act(env.DB, d.name, d.body, now); return names ? changed(env.DB, names, now) : { reload: true }; },
  tool: (env, d, now) => tool(env.DB, d, now),
  mine: (env, { ids, sum, daily, ...d }, now) => daily ? dailyPicks(env.DB, now) : ids ? pickIds(env.DB, ids) : sum ? stats(env.DB, d) : listing(env.DB, d),
  collect: async (env, d, now) => {
    if (d.gentle) {  // 화면에서 부르면 1분에 한 번만
      const tried = await env.DB.prepare("SELECT value->>'tried' AS t FROM settings WHERE key='last_sync'").first('t');
      if (now - tried < 60) return {};
    }
    return { ran: await collect(env, now, !!(d.force || d.gentle)) };
  },
  connect: async (env, d, now) => { await connect(env, d.token, now, d.expires); await collect(env, now, true); return {}; },
  disconnect: async env => { await disconnect(env); return {}; },
  alert: (env, d, now) => choose(env.DB, d, now),
  alerted: async env => await read(env.DB, 'alert') ?? {},
  greet: async env => { await greet(env.DB); return {}; },
};

export class Home {
  constructor(ctx, env) { this.ctx = ctx; this.outer = env; }
  open(person) {
    if (person === OWNER) return this.outer;
    if (!this.mine) {
      this.ctx.storage.sql.exec(schema);
      this.mine = { ...this.outer, DB: local(this.ctx.storage) };
    }
    return this.mine;
  }
  async fetch(req) {
    const { job, person, now, d } = await req.json();
    try {
      if (job === 'wipe') {
        if (person === OWNER) throw new Bad('이 계정은 지울 수 없습니다.');
        await this.ctx.storage.deleteAll();
        this.mine = null;
        return Response.json({});
      }
      const out = await JOBS[job](this.open(person), d, now);
      return new Response(typeof out === 'string' ? out : JSON.stringify(out));
    } catch (e) {
      if (e instanceof Bad) return Response.json({ error: e.message }, { status: e.status });
      throw e;
    }
  }
}

// 1번의 가벼운 일은 자리를 거치지 않는다. 계산이나 수집이 긴 일은 CPU 한도가 넉넉한 자리에서 한다.
const LIGHT = new Set(['data', 'replies', 'act', 'disconnect', 'alerted', 'greet']);
/** 그 사람의 자리에 일을 시키고 JSON 글자를 그대로 받는다 */
export async function ask(env, person, job, d, now) {
  if (person === OWNER && LIGHT.has(job)) { const out = await JOBS[job](env, d ?? {}, now); return typeof out === 'string' ? out : JSON.stringify(out); }
  const id = env.HOMES.idFromName(String(person));
  const res = await env.HOMES.get(id, { locationHint: 'apac' }).fetch('https://home/', { method: 'POST', body: JSON.stringify({ job, person, now, d: d ?? {} }) });
  const text = await res.text();
  if (!res.ok) {
    let message; try { message = JSON.parse(text).error; } catch { /* 아래에서 거른다 */ }
    if (!message) throw Error(`자리 ${person}의 ${job} 실패: ${text.slice(0, 200)}`);
    throw new Bad(message, res.status);
  }
  return text;
}
