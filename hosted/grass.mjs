import { Bad, seal, unseal } from './auth.mjs';
import { DAY } from '../web/analytics.mjs';

const day=t=>Math.floor((t+32400)/DAY);
const date=d=>new Date(d*DAY*1000).toISOString().slice(0,10);
const num=x=>x.toLocaleString('en-US');
function validate({mode,theme}) {
  if (![mode,theme].every(v=>[0,1,2].includes(v))) throw new Bad('활동과 색상을 선택하세요.');
  return {mode,theme};
}
export async function sharing(env,d) {
  if (d.action==='off') {
    await env.DB.prepare("DELETE FROM vault WHERE key='grass'").run();
  } else if (d.action==='on') {
    const config={...validate(d),key:crypto.randomUUID()};
    await seal(env,'grass',JSON.stringify(config));
    return config;
  } else if (d.action!=='status') throw new Bad('잘못된 요청입니다.');
  return JSON.parse(await unseal(env,'grass')) ?? {};
}

export async function activity(env,d,now) {
  const opt=d.preview ? validate(d) : await sharing(env,{action:'status'});
  if (!d.preview && (!opt.key || opt.key!==d.key)) throw new Bad('찾을 수 없습니다.',404);
  const {mode,theme}=opt,end=day(now),start=end-(end+4)%7-364;
  let cache=JSON.parse(await unseal(env,'grass-days'));
  if (!cache || cache.end!==end || now-cache.at>=3600) {
    const query=sql=>env.DB.prepare('SELECT (ts+32400)/86400 AS d,count(*) AS n FROM '+sql+' AND ts BETWEEN ? AND ? GROUP BY d').bind(start*DAY-32400,now);
    const [posts,replies]=await env.DB.batch([query('posts WHERE gone IS NULL'),query('outgoing WHERE NOT EXISTS (SELECT 1 FROM lost WHERE lost.id=outgoing.id)')]);
    cache={at:now,end,rows:[posts.results,replies.results]};
    await seal(env,'grass-days',JSON.stringify(cache));
  }
  const counts=Array(end-start+1).fill(0);
  cache.rows.forEach((rows,i)=>{
    if (!mode || mode===i+1) for(const row of rows) counts[row.d-start]+=row.n;
  });
  const total=counts.reduce((s,x)=>s+x,0), active=counts.filter(Boolean).length;
  if (d.format==='json') {
    const latest=await env.DB.prepare('SELECT n, at FROM followers ORDER BY at DESC LIMIT 1').first();
    const daily=latest ? null : await env.DB.prepare('SELECT followers AS n FROM daily WHERE followers IS NOT NULL ORDER BY date DESC LIMIT 1').first();
    return {followers:latest?.n ?? daily?.n ?? null,actions:total,activeDays:active,start:date(start),end:date(end),updatedAt:Math.max(cache.at,latest?.at ?? 0)};
  }
  const colors=[['#d2e2ff','#98b9ff','#5486fa','#214bd1'],['#b1edc2','#67cd85','#28a65e','#116939'],['#e6d8fb','#c3a5f3','#9a6be0','#6326b5']][theme];
  colors.unshift('#e9eef5');
  const label=['Posts + replies','Posts','Replies'][mode];
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 870 228" width="870" height="228" role="img" aria-label="Threads activity"><rect width="870" height="228" rx="14" fill="#f9fbff"/><g font-family="system-ui,sans-serif" fill="#142649">';
  const text=(x,y,t,size=12,bold=500)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="'+bold+'">'+t+'</text>';
  const box=(x,y,c,title='')=>'<rect x="'+x+'" y="'+y+'" width="12" height="12" rx="3" fill="'+colors[c]+'">'+(title?'<title>'+title+'</title>':'')+'</rect>';
  svg+=text(23,32,'Threads  /  '+label,18,750)+text(600,31,num(total)+(total===1?' action':' actions')+'    ·    '+active+(active===1?' active day':' active days'),15,650);
  for(let i=0;i<counts.length;i++){
    const x=54+15*Math.floor(i/7),y=70+i%7*15,n=counts[i],d=new Date((start+i)*DAY*1000);
    if(i%7===0&&d.getUTCDate()<=7&&x<831)svg+=text(x,60,d.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'}));
    svg+=box(x,y,n>=10?4:n>=5?3:n>=2?2:n>0?1:0,date(start+i)+' · '+n);
  }
  ['Mon','Wed','Fri'].forEach((v,i)=>svg+=text(16,95+i*30,v,11));
  svg+=text(23,207,date(start)+'  —  '+date(end)+'  KST     /     Threads 10k')+text(685,207,'Less')+text(813,207,'More');
  colors.forEach((_,i)=>svg+=box(728+i*16,196,i));

  return {svg:svg+'</g></svg>',at:cache.at};
}
