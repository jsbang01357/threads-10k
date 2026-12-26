import test from 'node:test';
import assert from 'node:assert/strict';
import { D, NOW, setup, enter, call, using, threads } from './kit.mjs';
import { collect } from '../hosted/collect.mjs';
import { network, reunions } from '../web/analytics.mjs';
import { harvest } from '../web/harvest.mjs';
import { tool } from '../hosted/tools.mjs';

test('공개 홈은 최근 급상승 검색어와 시각만 제공하고 계정 정보와 저장 API는 분리한다',async()=>{
  const env=setup(),cookie=await enter(env), now=Math.floor(Date.now()/1000);
  const insert=env.DB.raw.prepare("INSERT INTO trends(q,first,last,size,news) VALUES(?,?,?,?,?)");
  insert.run('오늘의 검색어',now,now,50,'["hidden"]');
  insert.run('어제의 검색어',now-D*2,now-D*2,50,'[]');
  env.DB.raw.prepare('INSERT INTO ideas(title,created) VALUES(?,?)').run('비공개 글감',now);
  for(const options of [{},{cookie}]){
    const response=await call(env,'/api/public-trends',undefined,options);
    assert.deepEqual(response.data,{trends:[{q:'오늘의 검색어',last:now}]});
    assert.ok(!response.headers.has('set-cookie'));
  }
  for(const path of ['/api/mine','/api/public-trends','/api/idea']) assert.equal((await call(env,path,{daily:true})).status,401);
  for(const path of ['/api/export','/api/data','/api/account','/api/replies','/index.html']) assert.equal((await call(env,path)).status,401);
  assert.equal((await call(env,'/',undefined,{cookie})).status,200);
  assert.equal((await call(env,'/dashboard')).headers.get('Location'),'/login');
  assert.equal((await call(env,'/dashboard',undefined,{cookie})).headers.get('Location'),'/');
  assert.equal((await call(env,'/explore')).headers.get('X-Robots-Tag'),null);
});

for (const count of [175, 275]) test('대화 ' + count + '개를 마지막 쪽까지 중복 없이 수집', async () => {
  const env = setup(), cookie = await enter(env), now = Math.floor(Date.now()/1000);
  const t = threads({posts:[{id:'p',ts:now-3600}],talk:{p:Array.from({length:count},(_,i)=>({id:'r'+i,username:'a'+i,ts:now-i}))}});
  const state = () => env.DB.raw.prepare('SELECT replies_synced,(SELECT COUNT(*) FROM replies) AS n FROM posts').get();
  await using(t,()=>call(env,'/api/token',{token:'THAA-dummy-0123456789012'},{cookie}));
  assert.deepEqual({...state()},count === 175 ? { replies_synced:175,n:175 } : { replies_synced:-1,n:200 });
  await using(t,()=>collect(env,now+600));
  assert.deepEqual({...state()},{replies_synced:count,n:count});
  await using(t,()=>collect(env,now+1800,true));
  assert.equal(t.calls.filter(c=>c.path.endsWith('/conversation')).length,Math.ceil(count/100));
});

test('다른 날과 다른 글을 모두 만족해야 재방문. 숨김·본인·제외·삭제는 집계하지 않는다',()=>{
  const data = { me:'self', contacts:[], contact_totals:[], posts:[{id:'a',text:''},{id:'b',text:''}], replies:[] };
  for (const username of ['a','b','c','d','e','self','private','passed','late','missing','same','sameDay']) {
    data.replies.push({id:username,username,ts:NOW,post_id:'a',parent_id:'a',hidden:username==='private',skip:username==='passed'},
      {id:username+'2',username,ts:NOW-(username==='late'?28:username==='sameDay'?0:1)*D,post_id:username==='same'?'a':username==='missing'?'gone':'b',parent_id:'b',hidden:username==='private',skip:username==='passed'});
  }
  const { summary,shareable } = reunions(data,NOW);
  assert.deepEqual(summary,{start:'2026-11-27',end:'2026-12-24',total:9,returning:5});
  assert.equal(shareable,false);
  assert.ok(!network(data,NOW).nodes.some(n=>n.id==='private'));
  data.replies.push({id:'extra',username:'extra',ts:NOW,post_id:'a'});
  assert.ok(reunions(data,NOW).shareable);
  assert.ok(!reunions({...data,conversationPending:true},NOW).shareable);
});

test('글감은 저조회 한 줄도 포함하고 원본·기존 글·중복과 인사말은 거른다',async()=>{
  const rows=['우산을 샀더니 비가 그쳤어요ㅋㅋ','처음 출근하면서 새벽에 일어났어요','빵은 식혀야 하는 이유가 있어요','감사합니다','같은 글을 다시 써도 될까?','같은 글을 다시 써도 될까!'].map((text,i)=>({id:String(i),text,views:i}));
  const selected = harvest(rows,['같은 글을 다시 써도 될까'], 'today');
  assert.deepEqual(new Set(selected.map(x=>x.kind)),new Set(['humor','story','tip']));
  const env=setup(),cookie=await enter(env),db=env.DB.raw;
  for(const r of rows)db.prepare('INSERT INTO outgoing(id,text,ts) VALUES(?,?,?)').run(r.id,r.text,NOW);
  db.prepare('INSERT INTO lost VALUES(?,?)').run('1',NOW);
  const read=async()=> (await call(env,'/api/mine',{daily:true},{cookie})).data.picks.map(x=>x.id);
  assert.deepEqual((await read()).sort(),['0','2','5']);
  await call(env,'/api/idea',{title:'새 우산',body:'오늘은 맑음',reply_ids:['0']},{cookie});
  assert.deepEqual((await read()).sort(),['2','5']);
});

test('같은 시각의 글감 301개와 주제별 다음 쪽',async()=>{
  const {DB}=setup();
  const insert=DB.raw.prepare('INSERT INTO ideas(title,topic,created) VALUES(?,?,?)');
  for(let i=0;i<301;i++)insert.run('글감'+i,i?'산책':'운동',NOW);
  const read=args=>tool(DB,{name:'list_ideas',args:{limit:200,...args},trends:[]},NOW);
  const a=await read({}), b=await read({cursor:a.next_cursor});
  assert.equal(new Set([...a.글감,...b.글감].map(i=>i.id)).size,301);
  assert.equal(b.has_more,false);
  assert.equal((await read({topic:'산책'})).전체,300);
});
