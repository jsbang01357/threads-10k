/** 화면에서 들어온 변경을 저장한다. 바뀐 표의 이름을 돌려주면 화면이 그 표만 다시 읽는다. */
import { Bad } from './auth.mjs';
import { KINDS, dayOf } from '../web/analytics.mjs';
import { planOf } from './data.mjs';

const text = (v, limit = 5000) => String(v ?? '').trim().slice(0, limit) || null;
function required(v, limit) {
  const t = text(v, limit);
  if (!t) throw new Bad('빈칸을 채워 주세요.');
  return t;
}
function number(v) {
  const t = String(v ?? '').replaceAll(',', '').trim();
  if (!t) return null;
  if (!/^\d{1,12}$/.test(t)) throw new Bad('0 이상의 숫자를 입력해 주세요.');
  return +t;
}
function choice(v, options) {
  const t = text(v);
  if (t && !options.includes(t)) throw new Bad('선택할 수 없는 값입니다.');
  return t;
}
function date(v) {
  const t = text(v);
  if (t && (!/^\d{4}-\d\d-\d\d$/.test(t) || Number.isNaN(Date.parse(t)))) throw new Bad('날짜를 확인해 주세요.');
  return t;
}
function user(v) {
  const t = required(v).replace(/^@/, '');
  if (!/^[\w.]{1,60}$/.test(t)) throw new Bad('계정 이름을 확인해 주세요.');
  return t;
}
function link(v) {
  const t = required(v, 2000);
  if (!/^https?:\/\/\S+$/.test(t)) throw new Bad('http로 시작하는 주소를 입력해 주세요.');
  return t;
}
/** 쉼표나 줄로 나눈 말 목록 */
const words = (v, most = 30) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[,\n]/)).map(x => String(x).trim().slice(0, 40)).filter(Boolean))].slice(0, most);
/** 한 줄에 하나씩, 날짜 뒤에 값을 적은 목록 */
const dated = (v, read) => String(v ?? '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 60).map(x => {
  const [, day, rest] = /^(\S+)\s+(.+)$/.exec(x) || [];
  if (!rest) throw new Bad(`"${x.slice(0, 40)}" 줄을 확인해 주세요. 날짜와 내용을 띄어 적습니다.`);
  return [date(day), read(rest)];
}).sort((a, b) => a[0] < b[0] ? -1 : 1);
/** 설정에서 고칠 수 있는 것. 보낸 것만 바꾼다. */
const PLAN = {
  goal_followers: v => { const n = number(v); if (!(n >= 100)) throw new Bad('목표 팔로워는 100명부터 정할 수 있습니다.'); return n; },
  goal_date: date, goal_views_30d: number,
  milestones: v => dated(v, number), events: v => dated(v, t => t.slice(0, 60)),
  interests: v => words(v), mute: v => words(v, 100), identity: v => words(v, 60),
  topics: v => { const t = words(v, 40); if (!t.length) throw new Bad('소재를 하나 이상 적어 주세요.'); return t; },
};

/** 글감의 근거가 된 내 댓글. 실제로 있는 것만 받는다. */
async function origin(db, v) {
  if (v == null) return [];
  const ids = [...new Set((Array.isArray(v) ? v : [v]).map(String))];
  if (ids.length > 30) throw new Bad('원본 댓글은 30개까지 적을 수 있습니다.');
  const known = new Set((await db.prepare('SELECT id FROM outgoing WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all()).results.map(r => r.id)), wrong = ids.filter(i => !known.has(i));
  if (wrong.length) throw new Bad(`내 댓글에 없는 id입니다: ${wrong.slice(0, 3).join(', ').slice(0, 80)}`);
  return ids;
}
/** 메모 앞에 적힌 '16시'만 바꾼다 */
const timed = (reason, hour) => [hour != null && hour + '시', (reason || '').replace(/^\d+시( · )?/, '')].filter(Boolean).join(' · ') || null;

/** 매운맛은 따로 떼어 둔 글감이다. 목록과 추천은 '대기'만 고르므로 여기 있는 글감은 섞이지 않는다. */
const STATUS = ['대기', '사용함', '보류', '매운맛'];

export async function act(db, name, d, now) {
  const run = async (sql, ...args) => {
    const { meta } = await db.prepare(sql).bind(...args).run();
    if (sql.startsWith('UPDATE') && !meta.changes) throw new Bad('저장할 대상을 찾지 못했습니다. 새로고침해 주세요.', 404);
  };
  const setting = async () => JSON.parse(await db.prepare("SELECT value FROM settings WHERE key='plan'").first('value') ?? '{}');
  const topic = async () => { const t = text(d.topic); return t && choice(t, [...planOf(await setting()).topics, d.id && await db.prepare(`SELECT topic FROM ${name === 'post' ? 'posts' : 'ideas'} WHERE id=?`).bind(d.id).first('topic')]); };
  switch (name) {
    case 'plan': {
      const plan = await setting();
      for (const [k, read] of Object.entries(PLAN)) if (k in d) plan[k] = read(d[k]);
      await run("INSERT OR REPLACE INTO settings(key,value) VALUES('plan',?)", JSON.stringify(plan));
      return null;  // 화면이 자료를 통째로 다시 읽는다
    }
    case 'daily': {
      const followers = number(d.followers), views = number(d.views_30d);
      if (followers == null && views == null) throw new Bad('팔로워 수나 30일 조회수를 입력해 주세요.');
      await run(`INSERT INTO daily(date,followers,views_30d) VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET
        followers=COALESCE(excluded.followers,followers), views_30d=COALESCE(excluded.views_30d,views_30d)`, date(d.date) || dayOf(now), followers, views);
      return ['daily'];
    }
    case 'arrivals': {  // Meta에서 내려받은 팔로우 시각. 화면이 계정 이름을 빼고 한 시간 단위로 묶어 보낸다.
      if (d.remove) { await run("DELETE FROM settings WHERE key='arrivals'"); return null; }
      const rows = Array.isArray(d.hours) ? d.hours : [], whole = x => Number.isSafeInteger(x) && x >= 0;
      if (!rows.length || rows.length > 30000 || !rows.every((r, i) => Array.isArray(r) && r.length === 3 && r.every(whole) && r[1] > 0 && r[2] <= r[1] && r[0] * 3600 <= now && (!i || r[0] > rows[i - 1][0]))) throw new Bad('팔로우 기록을 읽지 못했습니다. 파일을 다시 골라 주세요.');
      await run("INSERT OR REPLACE INTO settings(key,value) VALUES('arrivals',?)", JSON.stringify({ saved: now, hours: rows }));
      return null;
    }
    case 'post':
      await run('UPDATE posts SET kind=?, topic=?, brand_fit=? WHERE id=?', choice(d.kind, KINDS), await topic(), number(d.brand_fit), required(d.id));
      return ['posts'];
    case 'insight':  // 앱의 글 통계에만 있는 숫자
      await run('UPDATE posts SET visits=?, follows=? WHERE id=?', number(d.visits), number(d.follows), required(d.id));
      return ['posts'];
    case 'idea-star': {  // 노란별(찜)은 양수, 초록별(가능성 있음)은 음수로 단 시각을 적는다. 한 글감에 별은 하나다.
      const raw = 'ids' in d ? d.ids : [d.id];
      if (!Array.isArray(raw) || !raw.length || raw.length > 200 || typeof d.starred !== 'boolean') throw new Bad('찜할 글감을 확인해 주세요.');
      const ids = raw.map(number), green = choice(d.color, ['yellow', 'green']) === 'green';
      if (!ids.every(Boolean)) throw new Bad('찜할 글감을 확인해 주세요.');
      const { results } = await db.prepare("SELECT id FROM ideas WHERE status='대기' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).all();
      if (!results.length) throw new Bad('대기 중인 글감이 아닙니다. 새로고침해 주세요.', 404);
      // 보낸 글감의 별만 바꾼다. 다른 기기에서 고친 원고나 다른 글의 별은 보존한다.
      const patch = JSON.stringify(Object.fromEntries(results.map(r => [r.id, d.starred ? Date.now() * (green ? -1 : 1) : null])));
      await run("INSERT INTO settings(key,value) VALUES('idea_stars',json_patch('{}',?1)) ON CONFLICT(key) DO UPDATE SET value=json_patch(settings.value,?1)", patch);
      return ['idea_stars'];
    }
    case 'idea': {
      const manual = await db.prepare("SELECT value FROM settings WHERE key='ideas_manual'").first('value') === 'true';
      const title = required(d.title, 200), body = text(d.body) || '', kind = await topic();
      const due = manual ? (d.id && d.status === '사용함' ? dayOf(now) : null) : date(d.due), hour = manual ? null : number(d.hour);
      if (hour > 23) throw new Bad('올릴 시각을 확인해 주세요.');
      if (!d.id) {
        const from = await origin(db, d.reply_ids), format = text(d.format, 40);
        const made = db.prepare('INSERT INTO ideas(title,body,topic,due,reason,source,created,status) VALUES(?,?,?,?,?,?,?,?)').bind(title, body, kind, due, timed(text(d.reason, 500), hour), text(d.source, 40) || '직접', now, d.status === '매운맛' ? '매운맛' : '대기');
        // 글감과 근거를 함께 담거나 둘 다 담지 않는다
        await db.batch(from.length || format ? [made, db.prepare('INSERT INTO mined(idea_id,reply_ids,format) SELECT MAX(id),?,? FROM ideas').bind(JSON.stringify(from), format)] : [made]);
        return ['ideas', 'mined'];
      }
      const id = number(d.id), status = choice(d.status, STATUS) || '대기';
      const reason = await db.prepare('SELECT reason FROM ideas WHERE id=?').bind(id).first('reason');
      await run(`UPDATE ideas SET title=?, body=?, topic=?, due=?, status=?, reason=?, post_id=CASE ?5 WHEN '사용함' THEN post_id END WHERE id=?`,
        title, body, kind, due, status, 'hour' in d ? timed(reason, hour) : reason ?? null, id);
      return ['ideas'];
    }
    case 'idea-edit': {  // 보낸 것만 바꾼다. 나머지 칸은 그대로 둔다.
      const id = number(d.id), old = id && await db.prepare('SELECT * FROM ideas WHERE id=?').bind(id).first();
      if (!old) throw new Bad('그런 글감이 없습니다.', 404);
      const manual = await db.prepare("SELECT value FROM settings WHERE key='ideas_manual'").first('value') === 'true', set = {};
      if (manual && ('due' in d || 'hour' in d)) throw new Bad('날짜를 정하지 않는 글감 목록입니다. 올릴 날과 시각은 빼고 고쳐 주세요.');
      if ('title' in d) set.title = required(d.title, 200);
      if ('body' in d) set.body = text(d.body) || '';
      if ('topic' in d) set.topic = await topic();
      if ('due' in d) set.due = date(d.due);
      if ('reason' in d || 'hour' in d) {
        const hour = 'hour' in d ? number(d.hour) : number(/^(\d+)시( · |$)/.exec(old.reason || '')?.[1]);
        if (hour > 23) throw new Bad('올릴 시각을 확인해 주세요.');
        set.reason = timed('reason' in d ? text(d.reason, 500) : old.reason, hour);
      }
      if ('status' in d) {
        set.status = choice(required(d.status), STATUS);
        if (set.status !== '사용함') set.post_id = null;
        if (manual && set.status !== old.status) set.due = set.status === '사용함' ? dayOf(now) : null;
      }
      const names = Object.keys(set);
      if (!names.length) throw new Bad('바꿀 내용을 적어 주세요.');
      await run(`UPDATE ideas SET ${names.map(k => k + '=?').join(', ')} WHERE id=?`, ...Object.values(set), id);
      return ['ideas'];
    }
    case 'idea-delete': {
      const raw = 'ids' in d ? d.ids : [d.id];
      if (!Array.isArray(raw) || !raw.length || raw.length > 500) throw new Bad('지울 글감을 확인해 주세요.');
      const ids = [...new Set(raw.map(x => {
        const n = number(x);
        if (!(n >= 1)) throw new Bad('지울 글감을 확인해 주세요.');
        return n;
      }))];
      const list = JSON.stringify(ids), patch = JSON.stringify(Object.fromEntries(ids.map(id => [id, null])));
      const [removed] = await db.batch([
        db.prepare('DELETE FROM ideas WHERE id IN (SELECT value FROM json_each(?))').bind(list),
        db.prepare('DELETE FROM mined WHERE idea_id IN (SELECT value FROM json_each(?))').bind(list),
        db.prepare("UPDATE settings SET value=json_patch(value,?) WHERE key='idea_stars'").bind(patch),
      ]);
      if (!removed.meta.changes) throw new Bad('지울 글감을 찾지 못했습니다. 새로고침해 주세요.', 404);
      return ['ideas', 'mined', 'idea_stars'];
    }
    case 'skip':  // 답하지 않고 넘긴 댓글
      await run('UPDATE replies SET skip=? WHERE id=?', d.undo ? 0 : 1, required(d.id));
      return ['replies'];
    case 'contact':
      await run('INSERT INTO contacts(username,category,note) VALUES(?,?,?) ON CONFLICT(username) DO UPDATE SET category=excluded.category, note=excluded.note', user(d.username), choice(d.category, Object.keys(planOf(await setting()).categories)), text(d.note, 500));
      return ['contacts'];
    case 'scrap':
      await run('INSERT OR IGNORE INTO scraps(url,author,text,lang,why,created) VALUES(?,?,?,?,?,?)', link(d.url), text(d.author, 100), text(d.text), choice(d.lang, ['한국어', '영어', '일본어']), text(d.why, 500), now);
      return ['scraps'];
    case 'scrap-delete':
      await run('DELETE FROM scraps WHERE id=?', number(d.id));
      return ['scraps'];
    case 'experiment':
      if (d.id) await run('UPDATE experiments SET status=?, conclusion=? WHERE id=?', choice(d.status, ['대기', '진행', '완료']) || '진행', text(d.conclusion), number(d.id));
      else await run('INSERT INTO experiments(name,hypothesis,arm_a,arm_b,metric,created) VALUES(?,?,?,?,?,?)', required(d.name, 100), text(d.hypothesis, 500), required(d.arm_a, 100), required(d.arm_b, 100), choice(d.metric, ['조회수', '댓글률']) || '조회수', now);
      return ['experiments'];
    case 'assign': {
      const id = number(d.experiment_id), post = required(d.post_id), arm = choice(d.arm, ['A', 'B']);
      await run('DELETE FROM experiment_posts WHERE experiment_id=? AND post_id=?', id, post);
      if (arm) await run('INSERT INTO experiment_posts(experiment_id,post_id,arm) VALUES(?,?,?)', id, post, arm);
      return ['experiment_posts'];
    }
    case 'watch':
      await run('INSERT INTO watch(username,note,created) VALUES(?,?,?) ON CONFLICT(username) DO UPDATE SET note=excluded.note', user(d.username), text(d.note, 500), now);
      return ['watch'];
    case 'watch-delete':
      await run('DELETE FROM watch WHERE username=?', user(d.username));
      return ['watch', 'watch_stats'];
    case 'keyword':
      await run('INSERT OR IGNORE INTO keywords(q) VALUES(?)', required(d.q, 80));
      return ['keywords'];
    case 'keyword-delete':
      await run('DELETE FROM keywords WHERE q=?', required(d.q, 80));
      return ['keywords'];
    default:
      throw new Bad('알 수 없는 요청입니다.', 404);
  }
}
