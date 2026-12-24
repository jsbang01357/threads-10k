/** 지금 한국에서 갑자기 많이 찾는 말. 구글 트렌드가 공개한 RSS를 30분마다 읽어 모두가 함께 쓰는 표에 담는다. */
const FEED = 'https://trends.google.com/trending/rss?geo=KR', HOUR = 3600;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = t => t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x?[\da-f]+|\w+);/gi, (all, e) => {
  if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? all;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
}).replace(/\s+/g, ' ').trim();
const inside = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => plain(m[1]));

export function parse(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => ({
    q: inside(item.split('<ht:news_item>')[0], 'title')[0]?.slice(0, 80),
    size: parseInt((inside(item, 'ht:approx_traffic')[0] || '').replace(/\D/g, ''), 10) || 0,
    news: [...item.matchAll(/<ht:news_item>([\s\S]*?)<\/ht:news_item>/g)].slice(0, 3).map(([, n]) => ({
      title: inside(n, 'ht:news_item_title')[0]?.slice(0, 160), url: inside(n, 'ht:news_item_url')[0], from: inside(n, 'ht:news_item_source')[0]?.slice(0, 40) }))
      .filter(n => n.title && /^https:\/\//.test(n.url || '')),
  })).filter(t => t.q);
}

export async function watch(db, now, fetcher = fetch) {
  const res = await fetcher(FEED, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw Error('구글 트렌드 ' + res.status);
  const list = parse(await res.text());
  if (list.length) await db.batch([
    // 이틀 넘게 쉬었다 다시 뜬 말은 새로 뜬 것으로 본다
    ...list.map(t => db.prepare(`INSERT INTO trends(q,first,last,size,news) VALUES(?1,?2,?2,?3,?4) ON CONFLICT(q) DO UPDATE SET
      first=IIF(trends.last<?2-172800,?2,trends.first), size=IIF(trends.last<?2-172800,?3,MAX(trends.size,?3)), news=IIF(?4='[]',trends.news,?4), last=?2`).bind(t.q, now, t.size, JSON.stringify(t.news))),
    db.prepare('DELETE FROM trends WHERE last<?').bind(now - 7 * 24 * HOUR)]);
  return list.length;
}

export const recent = async (db, now) => (await db.prepare('SELECT q,first,last,size,news FROM trends WHERE last>? ORDER BY last DESC,size DESC LIMIT 60').bind(now - 24 * HOUR).all())
  .results.map(t => ({ ...t, news: JSON.parse(t.news) }));
