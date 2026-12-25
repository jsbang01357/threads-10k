/** 화면이 읽는 자료. 계산은 화면의 analytics.mjs가 한다. */
import base from '../config.json' with { type: 'json' };
import { DAY } from '../web/analytics.mjs';

/** 사람마다 정한 목표와 말. 정하지 않은 것은 config.json의 기본값을 쓴다. */
export const planOf = saved => ({ ...base, ...saved });

// 표마다 보낼 열. 로그인, 세션, 토큰이 든 표는 여기에 넣지 않는다.
const COLUMNS = {
  posts: 'id,text,media_type,permalink,ts,topic_tag,is_quote,topic,brand_fit,kind,follows,visits,home_pct',
  snapshots: 'post_id,at,views,likes,replies,reposts,quotes,shares',
  daily: 'date,followers,views_30d,views',
  followers: 'at,n',
  replies: 'id,post_id,parent_id,username,text,ts,permalink,mine,hidden,skip',
  outgoing: 'ts,len,who,views,post_id IS NOT NULL AS own',
  best: 'id,ts,text,permalink,views,likes',
  contacts: 'username,category,note',
  contact_totals: 'username,incoming,outgoing,first_ts,last_ts',
  ideas: 'id,title,body,topic,reason,source,status,created,due,views,visits,follows,post_id',
  mined: 'idea_id,reply_ids,format',
  scraps: 'id,url,author,text,lang,why,created',
  experiments: 'id,name,hypothesis,arm_a,arm_b,metric,status,conclusion,created',
  experiment_posts: 'experiment_id,post_id,arm',
  watch: 'username,note,created,median_likes,median_replies',
  watch_stats: 'username,date,followers,views_7d,likes_7d,reposts_7d,quotes_7d',
  keywords: 'q',
  found: 'id,q,username,text,permalink,ts,seen,likes,replies,reposts',
};
const PART = 2000;
// 전부 보내지 않고 골라 보내는 표
const pick = now => ({
  posts: 'posts WHERE gone IS NULL',
  // 한 달이 지난 조회수는 하루에 하나만 있으면 된다
  snapshots: `snapshots WHERE rowid IN (SELECT MAX(rowid) FROM snapshots GROUP BY post_id, IIF(at>${now - 30 * DAY}, at, at/${DAY}))`,
  replies: `replies WHERE ts>${now - 14 * DAY}`,  // 나머지는 관계망을 열 때 older()로 받는다
  outgoing: 'outgoing ORDER BY ts DESC LIMIT 5000',
  best: 'outgoing WHERE post_id IS NULL AND views>=300 ORDER BY views DESC LIMIT 30',
  found: 'found ORDER BY likes IS NULL DESC, likes DESC, ts DESC LIMIT 100',
});

/** 저장소가 JSON까지 만들게 한다. Worker가 풀었다 다시 싸면 무료 요금제의 CPU 10ms를 넘기 쉽다. */
async function pack(db, from) {
  const names = Object.keys(from), parts = names.map(n => COLUMNS[n].split(','));
  const out = await db.batch(names.map((n, i) => db.prepare(`SELECT json_group_array(json_array(${parts[i].map(c => c.replace(/ AS .*/, ''))})) AS j FROM (SELECT * FROM ${from[n]})`)));
  return `"tables":{${names.map((n, i) => `"${n}":{"c":${JSON.stringify(parts[i].map(c => c.replace(/.* AS /, '')))},"r":${out[i].results[0].j}}`)}}`;
}
const choose = (names, now) => Object.fromEntries(names.map(n => [n, pick(now)[n] || n]));

export const changed = async (db, names, now) => `{${await pack(db, choose(names, now))}}`;
export const older = async (db, part) => `{${await pack(db, { replies: `replies WHERE rowid>=${part * PART} AND rowid<${(part + 1) * PART}` })}}`;

/** extra에는 모두가 함께 쓰는 자료(뜨는 이슈)를 넣어 부른다 */
export async function everything(db, now, extra) {
  const [tables, { results }, found, parts, written] = await Promise.all([pack(db, choose(Object.keys(COLUMNS), now)), db.prepare('SELECT key,value FROM settings').all(),
    db.prepare('SELECT COUNT(*) AS n FROM found').first('n'), db.prepare(`SELECT MAX(rowid)/${PART}+1 AS n FROM replies`).first('n'), db.prepare('SELECT COUNT(*) AS n FROM outgoing').first('n')]);
  const s = Object.fromEntries(results.map(r => [r.key, JSON.parse(r.value)]));
  const head = { ...extra, web: true, now, me: s.username ?? null, sync: s.last_sync ?? null, token: s.token ?? null, views_at: s.views_at ?? null, backfill: !!s.token && s.replies_back !== 'done',
    found_total: found, written, parts: parts || 0, config: planOf(s.plan), planned: !!s.plan };
  return JSON.stringify(head).slice(0, -1) + `,${tables}}`;
}

/** 내려받을 기록 전부. 토큰이 든 표는 넣지 않는다. */
export async function dump(db) {
  const names = ['settings', 'lost', ...Object.keys(COLUMNS).filter(n => n !== 'best')];
  const all = await db.batch(names.map(n => db.prepare(`SELECT * FROM ${n}`)));
  return JSON.stringify(Object.fromEntries(names.map((n, i) => [n, all[i].results])));
}
