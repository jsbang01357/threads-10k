/**
 * Meta에서 내려받은 내 정보(zip)에서 팔로워가 들어온 시각만 꺼낸다. 이 기기 안에서만 읽는다.
 * 돌려주는 것은 한 시간마다 몇 명이 왔는지와, 그중 내가 먼저 팔로우한 사람이 몇 명인지뿐이다. 계정 이름은 남기지 않는다.
 */
import { extractZipEntries, parseMetaHtmlDate } from './grass.mjs';

const FILE = /(?:^|\/)(followers|following)(?:_\d+)?\.(?:html?|json)$/i;
const wanted = name => FILE.test(name) && !/__macosx\//i.test(name);

/** [계정, 시각] 목록. HTML과 JSON 내보내기를 모두 읽는다. */
export function people({ kind, data }) {
  if (kind === 'html') return [...data.matchAll(/href="https:\/\/www\.threads\.(?:com|net)\/@?([^"\/?]+)[^"]*">[^<]*<\/a><\/div><div>([^<]+)<\/div>/g)]
    .map(m => [m[1].toLowerCase(), parseMetaHtmlDate(m[2])]).filter(x => x[1]);
  const lists = Array.isArray(data) ? [data] : Object.values(data ?? {}).filter(Array.isArray);
  return lists.flat().flatMap(x => (x?.string_list_data ?? []).map(s => [String(s.value || x.title || s.href?.split('/').pop() || '').replace(/^@/, '').toLowerCase(), s.timestamp])).filter(x => x[0] && x[1] > 0);
}

/** 한 시간 단위로 묶는다. [시각(시간 번호), 온 사람, 그중 내가 먼저 팔로우한 사람] */
export function hourly(followers, following) {
  const mine = new Map(following), hours = new Map();
  for (const [name, at] of new Map(followers)) {
    const h = Math.floor(at / 3600), row = hours.get(h) ?? [h, 0, 0];
    row[1]++;
    if (mine.get(name) < at) row[2]++;
    hours.set(h, row);
  }
  return [...hours.values()].sort((a, b) => a[0] - b[0]);
}

export async function readArrivals(buffer) {
  const lists = { followers: [], following: [] };
  for (const entry of await extractZipEntries(buffer, wanted)) {
    // 인스타그램 기록이 함께 들어 있으면 쓰레드 폴더의 것만 쓴다
    if (/(?:^|\/)threads\//i.test(entry.name)) lists[FILE.exec(entry.name)[1].toLowerCase()].push(...people(entry));
  }
  if (!lists.followers.length) throw new Error('이 파일에는 쓰레드 팔로워 기록이 없습니다. Meta에서 내려받은 zip을 그대로 골라 주세요.');
  return hourly(lists.followers, lists.following);
}
