// 오늘 할 일을 하나로 줄이는 계산. 화면, 체험판, AI 연결이 함께 쓴다. guide()까지 마친 S를 받고 아무것도 바꾸지 않는다.
import { DAY, dayOf, median, ranked, viewsAt } from './analytics.mjs';
import { LIMIT, alike, asking, bag, light, near } from './coach.mjs';

const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0, log = v => Math.log(Math.max(0, v) + 1);
const topicOf = (S, p) => p.topic ?? S.ideas.find(i => i.post_id === p.id)?.topic ?? null;

/**
 * 소재별 점수. 조회수와 새 팔로워가 평소보다 얼마나 높은지를 로그로 더하고, 글이 적은 소재는 평소 쪽으로 당긴다.
 * 앞의 글만 보고 뒤의 글을 맞힌 순위상관(조회수)은 12/26에 45편으로 잴 때 0.7이었지만, 12/31에 다시 재니 12/17~23이 0.37(20편), 12/24~31이 0.04(37편)였다.
 * 그래서 별이 같은 글감끼리 줄 세울 때만 쓰고, 요즘 맞는지는 fit()으로 다시 잰다.
 * 길이, 문체, 첫 문장은 0.15에 그쳐 넣지 않는다. 게시 시각과 상대가 나오는지도 다른 기간에서 확인되지 않아 넣지 않는다.
 */
export function topics(S) {
  const done = S.posts.filter(p => !p.is_quote && p.age_h >= 72 && p.now.views != null), known = done.filter(p => p.fans != null);
  const base = { views: mean(done.map(p => log(p.now.views))), fans: mean(known.map(p => log(p.fans))) };
  return new Map([...Map.groupBy(done.filter(p => topicOf(S, p)), p => topicOf(S, p))].map(([topic, ps]) => {
    const fans = ps.filter(p => p.fans != null), pull = (list, f, b) => list.length ? (mean(list.map(f)) - b) * list.length / (list.length + 6) : 0;
    return [topic, { n: ps.length, views: Math.round(median(ps.map(p => p.now.views))), fans: fans.length ? Math.round(median(fans.map(p => p.fans))) : null,
      score: pull(ps, p => log(p.now.views), base.views) + pull(fans, p => log(p.fans), base.fans) }];
  }));
}

/** 소재 점수가 요즘 글에 맞는지. 최근 30편을 저마다 앞의 글만 보고 맞혀 24시간 조회수와 견준 순위상관이다. 15편보다 적으면 모른다(null). */
export function fit(S) {
  const rows = S.posts.filter(p => !p.is_quote && p.age_h >= 24 && p.curve.length > 1 && topicOf(S, p)).slice(0, 30)
    .map(p => [topics({ ...S, posts: S.posts.filter(q => q.ts < p.ts) }).get(topicOf(S, p))?.score ?? 0, p.at[24] ?? viewsAt(p.curve, p.ts + DAY)]);
  return rows.length < 15 ? null : ranked(rows);
}
const WEAK = .2, doubt = S => { const k = fit(S); return k != null && k < WEAK; };

// 그날이 아니면 틀린 말이 되는 글. 날짜를 정해 둔 글을 앞당기거나 묵은 글을 꺼낼 때 뺀다.
const TIMED = /합격|발표|오늘|내일|모레|어제|이번 주|다음 주|새해|연말|크리스마스|성탄|설날|추석|졸업식|(하루|이틀|사흘|나흘|일주일|\d+(일|주|달|개월))\s?(남|전|뒤|후|앞)|남기고|남은 지금|앞두|앞둔|D-\d|\d{1,2}\/\d{1,2}|\d{1,2}월\s?\d{1,2}일|\b(today|tomorrow|yesterday|christmas|new year)\b/i;
const usable = (S, i) => i.status === '대기' && i.body && !/\[[^\]\n]*\]/.test(i.body) && [...i.body].length <= LIMIT && !(S.config.mute || []).some(w => w && i.body.includes(w));
const free = (S, i) => i.due === S.overview.today || !TIMED.test([i.title, i.body, i.reason].join('\n'));

/** 글감 없이 올린 글을 사용함 칸에 함께 보여 줄 때 쓰는 줄. 이미 사용함에 있는 글은 뺀다. 저장하지 않으므로 지운 글감이 되살아나거나 글이 두 번 담기지 않는다. */
export function posted(S) {
  const linked = new Set(S.ideas.map(i => i.post_id).filter(Boolean)), loose = S.ideas.filter(i => i.status === '사용함' && !i.post_id && i.body).map(i => ({ i, bag: bag(i.body) }));
  const day = p => dayOf(p.ts);
  return S.posts.filter(p => !linked.has(p.id) && !(p.text && loose.some(x => near(x.bag, bag(p.text)).same > .75)))
    .map(p => ({ id: null, title: (p.text || '').split('\n').find(t => t.trim())?.trim() || '', body: p.text || '', topic: p.topic ?? null, source: '쓰레드', status: '사용함', due: day(p), post_id: p.id, reason: null }));
}

/** 오늘 올릴 글. 오늘로 잡은 글, 노란별, 초록별, 나머지 순서이고 소재 점수는 같은 칸 안에서만 쓴다. 앞에 있는 것이 추천이고 나머지는 소재가 다른 후보다. */
export function pick(S, most = 4) {
  const { today } = S.overview, table = topics(S), weak = doubt(S), last = new Set(S.posts.filter(p => !p.is_quote).slice(0, 2).map(p => topicOf(S, p)));
  const all = S.ideas.filter(i => usable(S, i) && free(S, i)).map(idea => {
    const past = table.get(idea.topic) ?? null, due = idea.due === today, repeat = !!idea.topic && last.has(idea.topic);
    const mark = S.ideaStars?.[idea.id] ?? 0, star = mark > 0 ? 'yellow' : mark < 0 ? 'green' : null;
    return { idea, past, due, repeat, star, weak, tier: due ? 3 : star === 'yellow' ? 2 : star ? 1 : 0, score: (past?.score ?? 0) - (repeat ? .7 : 0) };
  }).sort((a, b) => b.tier - a.tier || b.score - a.score || (a.idea.due || '9').localeCompare(b.idea.due || '9') || b.idea.id - a.idea.id);
  const out = [], seen = new Set();
  for (const x of all) {
    if (out.length === most) break;
    if ((x.idea.topic && seen.has(x.idea.topic)) || S.posts.some(p => p.text && alike(p.text, x.idea.body) > .6)) continue;
    seen.add(x.idea.topic);
    out.push(x);
  }
  return { list: out, checked: all.length, posted: S.posts.filter(p => !p.is_quote && dayOf(p.ts) === today).length };
}

/** 지금 퍼지는 글과 거기서 먼저 답할 댓글, 이어 올릴 만한 글감 */
export function followUp(S) {
  const post = S.rising.find(p => p.age_h < 72);
  if (!post) return null;
  const asks = S.unanswered.filter(r => r.post_id === post.id && !light(r)).sort((a, b) => asking(b) - asking(a) || b.ts - a.ts);
  const topic = topicOf(S, post), mine = bag(post.text);
  const ideas = S.ideas.filter(i => usable(S, i) && free(S, i)).map(idea => ({ idea, same: near(mine, bag(idea.body)).same, kin: !!topic && idea.topic === topic }))
    .filter(x => x.same < .6 && (x.kin || x.same > .15)).sort((a, b) => b.kin - a.kin || b.same - a.same).slice(0, 2).map(x => x.idea);
  return { post, asks: asks.slice(0, 3), waiting: asks.length, ideas };
}

/** 남의 글에 다는 답글을 하루 몇 개면 되는지. 조회 300회를 넘긴 비율로 "하나는 퍼질 만큼"을 셈한다. */
export function replyPlan(S) {
  const old = (S.outgoing || []).filter(r => !r.own && r.views != null && S.now - r.ts > 2 * DAY && S.now - r.ts < 90 * DAY);
  if (old.length < 50) return null;
  const rate = old.filter(r => r.views >= 300).length / old.length, daily = rate ? Math.min(15, Math.max(3, Math.ceil(1 / rate))) : 15;
  // 단 시각은 권하지 않는다. 새벽에 잘 퍼졌다고 새벽에 쓰게 하면 안 된다.
  const tips = S.replied.patterns.filter(g => g.name !== '단 시각').flatMap(g => {
    const rows = g.rows.filter(r => r.n >= 30).sort((a, b) => b.spread - a.spread);
    return rows.length > 1 && rows[0].spread >= 1.3 * 100 * rate ? [{ name: g.name, value: rows[0].value, spread: rows[0].spread, n: rows[0].n }] : [];
  }).sort((a, b) => b.spread - a.spread).slice(0, 2);
  return { n: old.length, rate: Math.round(1000 * rate) / 10, daily, tips, today: S.replied.today, done: S.replied.today >= daily };
}

/** 최근 7일에서 통한 것 하나와 다음 7일에 바꿀 것 하나 */
export function review(S) {
  // 24시간에 재지 못한 옛 글은 화면의 '평소'와 같은 곡선으로 채운다
  const at = p => p.at[24] ?? (p.curve.length > 1 && p.curve.at(-1)[0] - p.ts >= DAY ? viewsAt(p.curve, p.ts + DAY) : null), posts = S.posts.filter(p => !p.is_quote && at(p) != null), week = posts.filter(p => p.ts > S.now - 8 * DAY), before = posts.filter(p => p.ts <= S.now - 8 * DAY && p.ts > S.now - 90 * DAY).slice(0, 20);
  const usual = before.length >= 5 ? Math.round(median(before.map(at))) : null, mid = week.length ? Math.round(median(week.map(at))) : null;
  const top = [...week].sort((a, b) => at(b) - at(a))[0], ratio = week.length >= 3 && mid ? Math.round(10 * at(top) / mid) / 10 : null;
  const worked = ratio >= 1.5 ? { post: top, topic: topicOf(S, top), views: Math.round(at(top)), ratio } : null;
  const table = topics(S), plan = replyPlan(S), went = Math.round(S.weekly.now.replies / 7);
  const weak = [...Map.groupBy(S.posts.filter(p => !p.is_quote && p.ts > S.now - 7 * DAY), p => topicOf(S, p))].map(([topic, ps]) => ({ topic, count: ps.length, ...table.get(topic) }))
    .filter(x => x.n >= 5 && x.score < -.5 && x.count >= 2).sort((a, b) => a.score - b.score)[0];
  const best = [...table].map(([topic, x]) => ({ topic, ...x })).filter(x => x.n >= 5 && x.score > 0 && S.ideas.some(i => i.topic === x.topic && usable(S, i))).sort((a, b) => b.score - a.score)[0];
  const change = weak && best && !doubt(S) ? { kind: 'topic', from: weak, to: best } : plan && went > plan.daily * 2 ? { kind: 'replies', from: went, to: plan.daily }
    : S.weekly.now.posts < 7 ? { kind: 'posts', from: S.weekly.now.posts, to: 7 } : { kind: 'keep' };
  return { start: dayOf(S.now - 7 * DAY), end: dayOf(S.now), n: week.length, usual, mid, worked, change, few: week.length < 5, target: mid ?? usual, now: S.weekly.now, before: S.weekly.before };
}

/** 사람에게 보여 줄 문장. 숫자는 위에서 정하고 여기서는 말만 고른다. */
export function words(en) {
  const n = v => Number(v).toLocaleString(en ? 'en-US' : 'ko-KR'), t = (ko, english) => en ? english : ko, name = topic => globalThis._ ? globalThis._(topic) : topic;  // 처음부터 있던 소재 이름은 화면의 언어로 보여 준다
  return {
    why({ idea, past, due, repeat, star, weak }) {
      return [due && t('오늘로 잡아 둔 글입니다.', 'Scheduled for today.'), star === 'yellow' && t('노란별로 찜한 글입니다.', 'You gave it a yellow star.'), star === 'green' && t('초록별(가능성 있음)을 단 글입니다.', 'It has a green star (promising).'),
        past ? t(`지금까지 '${idea.topic}' 글 ${past.n}편의 조회수 중앙값은 ${n(past.views)}회` + (past.fans == null ? '' : `, 새 팔로워는 약 ${n(past.fans)}명`) + '입니다.', `So far your ${n(past.n)} ${name(idea.topic)} posts have a median of ${n(past.views)} views` + (past.fans == null ? '.' : ` and about ${n(past.fans)} new followers.`))
          : t('이 소재는 아직 견줄 글이 없습니다.', 'No past posts on this topic to compare yet.'),
        past && weak && t('요즘은 소재로 잘 안 갈리니 결과를 맞히는 숫자로 보지 마세요.', 'Topic has not predicted your recent posts, so do not read this as a forecast.'), past && past.n < 5 && t('글이 적어 참고만 하세요.', 'Few posts, so treat this as a hint.'), repeat && t('최근 글과 소재가 같습니다.', 'Same topic as a recent post.')].filter(Boolean).join(' ');
    },
    early(f, post) {
      return t(`첫 1시간에 ${n(post.at[1])}회를 봤습니다. 첫 1시간이 ${n(f.cut)}회 이상이었던 글 ${f.n}개 중 ${f.hits}개가 ${n(f.big)}회를 넘었습니다.`, `${n(post.at[1])} views in the first hour. Of your ${f.n} recent posts with ${n(f.cut)} or more in the first hour, ${f.hits} passed ${n(f.big)} views.`);
    },
    replies(p) {
      return t(`남의 글에 단 답글 ${n(p.n)}개 가운데 ${p.rate}%가 조회 300회를 넘겼습니다. ` + (p.rate ? `하루 ${p.daily}개면 하나쯤은 퍼질 만큼입니다.` : '아직 크게 퍼진 답글이 없습니다.'), `${p.rate}% of your ${n(p.n)} replies on other posts passed 300 views. ` + (p.rate ? `About ${p.daily} a day is enough to expect one that spreads.` : 'None has spread yet.'));
    },
    worked(r) {
      return r.worked ? t(`24시간 조회수가 ${n(r.worked.views)}회로 이번 주 중앙값의 ${r.worked.ratio}배였습니다.`, `${n(r.worked.views)} views in 24 hours, ${r.worked.ratio}× this week's median.`) : r.n < 3 ? t('24시간이 지난 글이 아직 적습니다.', 'Too few posts are 24 hours old.') : t('뚜렷하게 앞선 글은 없었습니다.', 'No post clearly stood out this week.');
    },
    change({ change: c }) {
      return c.kind === 'topic' ? t(`'${c.from.topic}' 글 하나를 '${c.to.topic}' 글로 바꿔 보세요. 지난 조회수 중앙값이 ${n(c.from.views)}회와 ${n(c.to.views)}회입니다.`, `Swap one ${name(c.from.topic)} post for ${name(c.to.topic)}. Past medians: ${n(c.from.views)} vs ${n(c.to.views)} views.`)
        : c.kind === 'replies' ? t(`남의 글에 다는 답글을 하루 ${n(c.from)}개에서 ${n(c.to)}개로 줄여 보세요.`, `Cut replies on other posts from ${n(c.from)} to ${n(c.to)} a day.`)
        : c.kind === 'posts' ? t(`글을 하루 하나로 맞춰 보세요. 이번 주는 ${n(c.from)}개였습니다.`, `Aim for one post a day. You posted ${n(c.from)} this week.`)
        : t('바꾸지 말고 한 주 더 이어 가세요.', 'Change nothing. Keep going for another week.');
    },
    judge: r => r.target == null ? null : t(`다음 주 글 5편의 24시간 조회수 중앙값이 ${n(r.target)}회를 넘는지 봅니다.`, `Check next week: does the median 24-hour view count of 5 posts beat ${n(r.target)}?`),
  };
}
