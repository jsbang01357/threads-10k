/** 모델이나 계정이 없어도 실행되는 선별기. 원문은 그대로 돌려주고 추정한 갈래만 붙인다. */
export function category(text) {
  if (text.length <= 100 && /ㅋㅋ|ㅎㅎ|알고 ?보니|인 줄|실화|lol\b|haha/i.test(text)) return 'humor';
  if (/처음|시절|예전|작년|실수|실패|제가|저는|해봤|했는데|했어요|했던|어릴|last year|i (once|was|tried)|my first/i.test(text)) return 'story';
  if (/기준|이유|때문|방법|차이|팁|원리|려면|해보세요|how to|because|tip:|instead/i.test(text)) return 'tip';
  return /[?？]|궁금|어떻게/.test(text) ? 'question' : 'line';
}

export const compact = text => text.toLowerCase().replace(/https?:\S+|@\S+/gu, '').replace(/[^\p{L}\p{N}]/gu, '');

// 같은 날에는 같은 순서, 다른 날에는 다른 후보를 앞에 놓는다.
function score(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}

export function harvest(replies, previous = [], day = '', limit = 3) {
  const old = previous.filter(Boolean).map(compact).filter(t => t.length >= 5), used = new Set(old), pool = [];
  for (const r of replies) {
    const key = compact(r.text);
    if (key.length < 5 || used.has(key) || r.lost || r.hidden || r.used || r.gone) continue;
    if (key.length < 18 && /감사|고맙|팔로우|반가워|스하리|안녕하세요|thankyou|thanks/.test(key)) continue;
    used.add(key);
    const kind = category(r.text);
    const priority = (r.views != null && r.views < 10 ? 1 : 0) + (kind === 'line' ? 0 : 1);
    pool.push({ r, kind, key, rank: score(r.id + ':' + day + ':' + key) / 2 ** 32 + priority * .27 });
  }
  pool.sort((a,b) => b.rank - a.rank);
  const chosen = [], seen = new Set();
  while (chosen.length < limit) {
    const before = chosen.length;
    seen.clear();
    for (const c of pool) {
      if (seen.has(c.kind)) continue;
      if (chosen.some(x => x.id === c.r.id || compact(x.text).includes(c.key) || c.key.includes(compact(x.text)))) continue;
      if (old.some(text => text.includes(c.key) || c.key.includes(text))) continue;
      chosen.push({ ...c.r, kind: c.kind });
      seen.add(c.kind);
      if (chosen.length === limit || seen.size === 3) break;
    }
    if (chosen.length === before) break;
  }
  return chosen;
}
