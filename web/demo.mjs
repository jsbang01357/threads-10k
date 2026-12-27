// 로그인 없이 보는 체험판. 가상 계정을 만들어 실제 앱과 같은 계산을 브라우저에서 돌린다. 어디에도 요청을 보내지 않는다.
import { DAY, HOUR, build, dayOf } from './analytics.mjs';
import { guide } from './coach.mjs';
import { followUp, pick, replyPlan, review, words } from './growth.mjs';

/** 꾸며 낸 계정. 실제 사람의 글이나 숫자에서 가져오지 않았다. */
export function account(en, now) {
  const t = (ko, english) => en ? english : ko, topics = [t('요리 실패담', 'kitchen fails'), t('동네 산책', 'walks'), t('정리 팁', 'tidying tips'), t('책 이야기', 'books')], power = [9000, 3200, 1500, 700];
  const lines = [[t('식빵을 구웠는데 벽돌이 나왔습니다.', 'I baked bread. It came out as a brick.'), t('소금과 설탕을 헷갈린 날의 기록.', 'The day I mixed up salt and sugar.'), t('레시피의 "적당히"를 믿지 마세요.', 'Never trust a recipe that says "to taste".')],
    [t('늘 가던 길에서 처음 보는 가게를 찾았어요.', 'Found a shop I had never noticed on my usual route.'), t('비 온 뒤 골목 냄새가 좋네요.', 'The alley smells great after rain.')],
    [t('서랍은 한 칸씩만 비우면 됩니다.', 'Empty one drawer at a time.'), t('안 쓰는 충전기부터 버리세요.', 'Start with the chargers you never use.')],
    [t('같은 책을 세 번째 읽는 중입니다.', 'Reading the same book for the third time.'), t('책갈피만 열두 개입니다.', 'I own twelve bookmarks and no finished books.')]];
  const posts = [], snapshots = [], outgoing = [], peaks = [], grown = (peak, ts, at) => at > ts ? peak * (1 - Math.exp((ts - at) / (12 * HOUR))) : 0;
  const add = (id, k, ts, peak, text) => {
    peaks.push([peak, ts]);
    posts.push({ id, ts, text, topic: topics[k], media_type: 'TEXT_POST', is_quote: 0 });
    for (const h of [1, 6, 24, 72]) if (ts + h * HOUR <= now) snapshots.push({ post_id: id, at: ts + h * HOUR, views: Math.round(grown(peak, ts, ts + h * HOUR)), likes: Math.round(peak / 60), replies: Math.round(peak / 300), reposts: 1, quotes: 0, shares: 1 });
  };
  for (let i = 0; i < 40; i++) { const k = i < 7 ? [3, 3, 1, 3, 2, 0, 1][i] : i % 4; add('p' + i, k, now - Math.round((i + 2) * 1.4 * DAY), power[k] * (.7 + i * 37 % 60 / 100), lines[k][i % lines[k].length] + (i >= 8 ? ` (${i})` : '')); }
  add('hot', 0, now - 26 * HOUR, 21000, t('계란찜을 전자레인지에 돌렸다가 천장까지 청소했습니다.', 'I microwaved an egg. I am now cleaning the ceiling.'));
  for (let i = 0; i < 260; i++) outgoing.push({ id: 'o' + i, ts: now - Math.round((i < 60 ? i / 9 : 7 + i / 6) * DAY) - 60, len: i % 3 ? 24 : 95, who: 0, views: (i % 3 ? i % 20 === 1 : i % 5 === 0) ? 900 : 20 + i % 40, own: false });
  // 글이 퍼진 날에 팔로워도 더 는다. 매일 똑같이 늘면 어느 글이 데려왔는지 나눌 수 없다.
  const reach = at => peaks.reduce((s, [peak, ts]) => s + grown(peak, ts, at), 0), from = now - 59 * DAY;
  const followers = Array.from({ length: 60 }, (_, d) => ({ at: from + d * DAY, n: 1180 + d * 2 + Math.round((reach(from + d * DAY) - reach(from)) / 400) }));
  const idea = (id, k, title, body, due = null) => ({ id, topic: topics[k], title, body, due, status: '대기', created: now - 5 * DAY, source: '직접', reason: null });
  const ask = (id, username, text, h) => ({ id, post_id: 'hot', parent_id: 'hot', username, text, ts: now - h * HOUR, mine: 0, hidden: 0, skip: 0 });
  return { now, me: 'demo', web: false, demo: true, trends: [], posts, snapshots, outgoing, followers, daily: followers.map(f => ({ date: dayOf(f.at), followers: f.n })),
    config: { goal_followers: 10000, goal_date: null, goal_views_30d: null, milestones: [], trial: null, likes_short_from: null, identity: [], events: [], topics, categories: {}, interests: [], mute: [] },
    ideas: [idea(1, 0, t('김치전 뒤집기', 'The pancake flip'), t('전을 멋있게 뒤집어 보려다가 앞집 고양이와 나눠 먹게 됐습니다.', 'I tried to flip a pancake like a chef. The cat next door says thanks.')),
      idea(2, 1, t('세 번 돌아간 길', 'Three wrong turns'), t('지름길을 찾다가 같은 우체통을 세 번 만났습니다.', 'Looking for a shortcut, I met the same mailbox three times.'), dayOf(now)),
      idea(3, 2, t('영수증 상자', 'The receipt box'), t('영수증 상자를 정리했더니 상자가 필요 없어졌습니다.', 'I sorted my receipt box. Turns out I did not need the box.')),
      idea(4, 0, t('탄 냄비 살리기', 'Saving a burnt pot'), t('탄 냄비를 살리는 법을 찾다가 새 냄비를 골랐습니다.', 'I searched how to save a burnt pot and ended up choosing a new one.'))],
    replies: [ask('r1', 'mina', t('몇 분 돌리셨어요?', 'How long did you run it?'), 3), ask('r2', 'joon', t('저도 똑같이 했다가 문짝까지 닦았습니다.', 'Same here, I had to scrub the door too.'), 5), ask('r3', 'sol', t('뚜껑은 덮으셨나요?', 'Did you cover it?'), 8)],
    contacts: [], contact_totals: [], scraps: [], experiments: [], experiment_posts: [], watch: [], watch_stats: [], keywords: [], found: [], mined: [] };
}

function draw(en) {
  const t = (ko, english) => en ? english : ko, S = guide(build(account(en, Math.floor(Date.now() / 1000)))), say = words(en), num = v => Number(v).toLocaleString(en ? 'en-US' : 'ko-KR');
  const h = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.flat().filter(x => x != null && x !== false)); return e; };
  const card = (title, note, ...kids) => { const head = h('div', 'j-panel__head', h('h2', '', title), note && h('span', 'muted', note)); return h('section', 'j-panel', head, ...kids); };
  const button = (text, kind, f) => { const b = h('button', 'j-btn j-btn--sm j-btn--' + kind, text); b.type = 'button'; b.onclick = f; return b; };
  const link = (text, href, cls) => { const a = h('a', cls, text); a.href = href; return a; };
  document.documentElement.lang = en ? 'en' : 'ko';
  document.title = t('쓰레드 1만 · 체험판', 'Threads 10k · Live demo');
  document.getElementById('lang').textContent = en ? '한국어' : 'English';
  const { list } = pick(S), f = followUp(S), r = replyPlan(S), w = review(S), o = S.overview;
  let at = 0;
  const today = h('div', '');
  const show = () => { const x = list[at % list.length]; today.replaceChildren(h('p', '', h('strong', '', x.idea.title)), h('p', 'muted', say.why(x)), h('p', 'pre draft', x.idea.body),
    h('div', 'j-actions', button(t(`다른 후보 ${at % list.length + 1}/${list.length}`, `Another option ${at % list.length + 1}/${list.length}`), 'secondary', () => { at++; show(); }))); };
  show();
  document.getElementById('main').replaceChildren(
    h('h1', '', t('오늘 할 일만 남기는 쓰레드 도구', 'Know what to post on Threads today')),
    h('p', 'muted', t('꾸며 낸 계정입니다. 로그인도 필요 없고, 이 페이지는 데이터를 보내지 않습니다. 계산은 실제 앱과 같습니다.', 'This account is fictional. No sign-in, and this page sends no data. The calculations are the ones the real app uses.')),
    h('div', 'stack',
      card(t('목표', 'Goal'), t('최근 7일', 'Last 7 days'), h('p', '', h('strong', '', num(o.followers)), ` / ${num(o.goal)} `, t('팔로워', 'followers')), h('p', 'muted', t(`하루 ${num(o.avg7)}명씩 늘고 있습니다.`, `Growing by ${num(o.avg7)} a day.`))),
      card(t('1. 오늘 올릴 글', '1. Post this today'), null, today),
      f && card(t('2. 지금 퍼지는 글', '2. Spreading now'), t(`평소의 ${f.post.boost}배`, `${f.post.boost}× your usual`), h('p', 'pre draft', f.post.text), h('h3', 'sub', t('먼저 답할 댓글', 'Answer these first')),
        h('ul', 'list', f.asks.map(a => h('li', '', h('strong', '', '@' + a.username), ' ' + a.text))), h('h3', 'sub', t('이어 올리기', 'Follow up with')), h('ul', 'list', f.ideas.map(i => h('li', '', h('strong', '', i.title), h('p', 'muted', i.body))))),
      r && card(t('3. 답글은 이만큼만', '3. Enough replies for today'), `${r.today}/${r.daily}`, h('p', '', say.replies(r))),
      card(t('4. 주간 점검', '4. Weekly review'), `${w.start} ~ ${w.end}`, h('h3', 'sub', t('통한 것', 'What worked')), w.worked && h('p', 'pre draft', w.worked.post.text), h('p', '', say.worked(w)), h('h3', 'sub', t('바꿀 것 하나', 'One thing to change')), h('p', '', h('strong', '', say.change(w))), h('p', 'muted', say.judge(w) ?? '')),
      card(t('내 계정으로 쓰기', 'Use it with your account'), null, h('p', '', t('오픈소스라 내 Cloudflare 계정에 설치해 씁니다. 글을 대신 올리거나 답글을 달지 않습니다.', 'Open source. Install it on your own Cloudflare account. It never posts or replies for you. The full dashboard works in English and Korean.')), h('div', 'j-actions', link('GitHub', 'https://github.com/jsbang01357/threads-10k', 'j-btn j-btn--sm'), link(t('SDK 보기', 'See the SDK'), en ? '/dev?lang=en' : '/dev', '')))));
}
if (globalThis.document) {
  const asked = new URLSearchParams(location.search).get('lang');
  let en = asked ? asked === 'en' : !navigator.language.startsWith('ko');
  document.getElementById('lang').onclick = () => { en = !en; history.replaceState(null, '', '?lang=' + (en ? 'en' : 'ko')); draw(en); };
  draw(en);
}
