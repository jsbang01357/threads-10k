import { DAY, HOUR, dayOf, dayStart, features, median, KINDS } from '../web/analytics.mjs';
import { Bad } from './auth.mjs';

// Compare equally mature posts, including observed zeros. Never fill in missing checkpoints.
const windows=[[1,.75],[6,1],[24,1],[72,3]];
export async function report(db,now,days=28) {
  if (![7,28,90].includes(days)) throw new Bad('7, 28, 90일 중 선택하세요.');
  const end=dayStart(dayOf(now)), start=end-days*DAY, since=start-days*DAY;
  const [p,s,r,settings]=await db.batch([
    db.prepare('SELECT id,ts,text,media_type,kind FROM posts WHERE gone IS NULL AND ts>=? AND ts<? ORDER BY ts,id').bind(since,end),
    db.prepare('SELECT s.post_id,s.at,s.views FROM posts p JOIN snapshots s ON s.post_id=p.id AND s.at BETWEEN p.ts AND p.ts+270000 WHERE p.ts>=? AND p.ts<? AND p.gone IS NULL AND s.at<=? AND s.views IS NOT NULL').bind(since,end,now),
    db.prepare("SELECT r.ts,r.post_id,r.username FROM replies r JOIN posts p ON p.id=r.post_id WHERE r.ts>=? AND r.ts<? AND NOT r.mine AND NOT r.hidden AND NOT r.skip AND p.gone IS NULL AND r.username IS NOT NULL").bind(since,end),
    db.prepare("SELECT key,value FROM settings WHERE key IN ('username','last_sync') OR key LIKE 'conversation:%'")
  ]);
  const state=Object.fromEntries(settings.results.map(x=>[x.key,JSON.parse(x.value)]));
  const posts=new Map(p.results.map(x=>[x.id,{...x,points:{}}]));
  for (const row of s.results) {
    const post=posts.get(row.post_id);
    for(const [h,tolerance] of windows) {
      const delta=Math.abs(row.at-post.ts-h*HOUR), prev=post.points[h];
      if(delta<=tolerance*HOUR && (!prev || delta<prev.delta || (delta===prev.delta && row.at<prev.at)))
        post.points[h]={delta,at:row.at,views:row.views};
    }
  }
  function period(from,to) {
    const rows=[...posts.values()].filter(x=>x.ts>=from && x.ts<to);
    const exposure=windows.map(([hours,tolerance])=>{
      const mature=rows.filter(x=>x.ts+(hours+tolerance)*HOUR<=now);
      const measured=mature.flatMap(x=>x.points[hours]?[x.points[hours].views]:[]);
      return {hours,eligible:mature.length,n:measured.length,median:median(measured)};
    });
    const people=new Map();
    let replies=0;
    for(const x of r.results) {
      const key=x.username.trim().toLowerCase();
      if(x.ts<from||x.ts>=to||!key||key===state.username?.toLowerCase())continue;
      if(!people.has(key)) people.set(key,{days:new Set(),posts:new Set()});
      const reader=people.get(key);
      reader.days.add(dayOf(x.ts));
      reader.posts.add(x.post_id);
      replies++;
    }
    const returning=[...people.values()].filter(x=>x.days.size>1&&x.posts.size>1).length;
    return {start:dayOf(from),end:dayOf(to-1),posts:rows.length,exposure,replies,readers:people.size,returning,people};
  }
  const {people,...current}=period(start,end), {people:old,...previous}=period(since,start);
  const groups=new Map();
  let last;
  for(const x of posts.values()) {
    const gap=last==null?null:(x.ts-last)/HOUR;
    last=x.ts;
    if(x.ts<start||x.ts+25*HOUR>now||!x.points[24])continue;
    const tags=features(x);
    if(KINDS.includes(x.kind))tags['글 유형']=x.kind;
    if(gap!=null)tags['발행 간격']=gap<3?'3시간 미만':gap<12?'3~12시간':gap<24?'12~24시간':'24시간 이상';
    tags['줄바꿈']=x.text.trim().includes('\n')?'여러 줄':'한 줄';
    tags['이모지']=/\p{Extended_Pictographic}/u.test(x.text)?'있음':'없음';
    for(const [factor,label] of Object.entries(tags)) {
      const key=factor+' '+label;
      if(!groups.has(key))groups.set(key,{factor,label,values:[]});
      groups.get(key).values.push(x.points[24].views);
    }
  }
  const content=[...groups.values()].map(({factor,label,values})=>({factor,label,n:values.length,median:median(values)}))
    .sort((a,b)=>a.factor.localeCompare(b.factor,'ko')||b.median-a.median);
  const retained=[...people.keys()].filter(k=>old.has(k)).length;
  const pending=Object.entries(state).some(([key,v])=>key.startsWith('conversation:')&&(v?.after||v?.retry));
  const sync=state.last_sync;
  const warning=!sync?.at||pending||sync.problem||sync.errors?.length||now-sync.at>DAY ? '수집 진행 중이거나 최근 기록이 불완전할 수 있습니다.' : null;
  return {days,current,previous,retained,content,warning,
    guide:'한국 날짜로 오늘 제외. 조회수는 게시 후 1·6·24·72시간 전후 각각 45분·1시간·1시간·3시간 안의 가장 가까운 실측값 중앙값. 콘텐츠는 24시간 기준. 단골은 다른 날 다른 글에 댓글을 쓴 계정. 5편 미만은 판단 보류. 관찰값으로 원인이나 노출 제한을 확정할 수 없습니다.'};
}
