/** 결산 그림에 쓰는 숫자. 댓글 원문은 보내지 않고 저장소에서 센 값만 보낸다. 글과 팔로워는 화면이 이미 갖고 있다. */
import { DAY, dayNo, dayOf, dayStart } from '../web/analytics.mjs';
import { Bad } from './auth.mjs';

const KST = 9 * 3600, BASE = ['ㅋ', 'ㅎ', 'ㅠ', '감사'];
const real = d => /^\d{4}-\d\d-\d\d$/.test(d ?? '') && !Number.isNaN(Date.parse(d)) && dayOf(dayStart(d)) === d;

export async function recap(db, { from, to, words = [] }) {
  if (!real(from) || !real(to) || from > to || dayNo(to) - dayNo(from) > 366) throw new Bad('결산할 기간을 확인해 주세요.');
  if (!Array.isArray(words) || words.length > 5 || !words.every(w => typeof w === 'string' && w.length <= 12)) throw new Bad('세어 볼 말은 5개까지, 하나에 12자까지 적을 수 있습니다.');
  const a = dayStart(from), b = dayStart(to) + DAY, list = [...new Set([...BASE, ...words.map(w => w.trim()).filter(Boolean)])];
  const me = String(JSON.parse(await db.prepare("SELECT value FROM settings WHERE key='username'").first('value') ?? '""') ?? '').toLowerCase();
  // 숨긴 댓글과 내 댓글은 받은 댓글로 세지 않는다
  const got = 'NOT r.mine AND NOT r.hidden AND r.ts>=?1 AND r.ts<?2 AND r.username IS NOT NULL AND lower(r.username)<>?3';
  const [hours, said, came, pals] = await db.batch([
    db.prepare(`SELECT (ts+${KST})/${DAY} AS day, (ts+${KST})/3600%24 AS hour, COUNT(*) AS n, SUM(post_id IS NOT NULL) AS own, SUM(views) AS views FROM outgoing WHERE ts>=? AND ts<? AND id NOT IN (SELECT id FROM lost) GROUP BY day, hour`).bind(a, b),
    db.prepare(`SELECT ${list.map((_, i) => `SUM((length(text)-length(replace(text,?${i + 3},'')))/length(?${i + 3})) AS w${i}`).join(', ')} FROM outgoing WHERE ts>=?1 AND ts<?2 AND id NOT IN (SELECT id FROM lost)`).bind(a, b, ...list),
    db.prepare(`SELECT COUNT(*) AS n, COUNT(DISTINCT lower(r.username)) AS people FROM replies r WHERE ${got}`).bind(a, b, me),
    // 서로 한 번 이상 말한 계정만. 받은 댓글과 그 계정에 단 답글을 더한 차례다.
    db.prepare(`SELECT g.name AS name FROM (SELECT lower(r.username) AS u, MIN(r.username) AS name, COUNT(*) AS n FROM replies r WHERE ${got} GROUP BY u) g
      JOIN (SELECT lower(p.username) AS u, COUNT(*) AS n FROM replies r JOIN replies p ON p.id=r.parent_id WHERE r.mine AND NOT p.mine AND r.ts>=?1 AND r.ts<?2 AND p.username IS NOT NULL GROUP BY u) w ON w.u=g.u
      ORDER BY g.n+w.n DESC, g.u LIMIT 200`).bind(a, b, me),
  ]);
  const days = {}, clock = Array(24).fill(0);
  let own = 0, total = 0, views = 0;
  for (const r of hours.results) {
    const d = new Date(r.day * 864e5).toISOString().slice(0, 10);
    days[d] = (days[d] || 0) + r.n;
    clock[r.hour] += r.n; total += r.n; own += r.own; views += r.views || 0;
  }
  return { from, to, replies: { total, own, views, days, hours: clock }, words: list.map((w, i) => [w, said.results[0]?.['w' + i] || 0]).filter(x => x[1]),
    received: came.results[0], pals: pals.results.map(r => r.name) };
}
