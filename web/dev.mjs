import { analyze, convert, fromExport, inbox } from './sdk.mjs';
import { sample } from './sample.mjs';
import { simulate } from './mock.mjs';
import { graph } from './graph.mjs';
import { draftCard } from './cards.mjs';
import { reproduce } from './reproduce.mjs';

const $ = id=>document.getElementById(id);
const en = new URLSearchParams(location.search).get('lang')==='en';
const t = (ko,eng)=>en?eng:ko;
const json = data=>JSON.stringify(data,null,2);
if (en) {
  document.documentElement.lang='en';
  document.querySelectorAll('[data-en]').forEach(el=>el.textContent=el.dataset.en);
  $('lang').textContent='한글';
}
$('lang').onclick=()=>location.href=location.pathname+(en?'':'?lang=en')+location.hash;

const demo=sample(en);
function updateExample() {
  const [q]=inbox(demo);
  $('exampleId').textContent='1 OPEN  /  '+q.id;
  $('question').textContent=q.text;
}
$('switch').onclick=()=>{
  demo.replies[2].parent_id=inbox(demo)[0].id;
  updateExample();
};
updateExample();

const tools={
  inbox:[t('질문함','Inbox'),t('최근 7일간 내 답글을 찾지 못한 최상위 질문이에요. r3의 parent_id를 r1으로 바꿔 보세요.','Direct questions from the last 7 days with no answer found. Change r3’s parent_id to r1.'),t('고객 문의함과 FAQ 후보','Support inbox and FAQ queue')],
  returning:[t('재방문','Readers'),t('28일 안에 다른 날, 다른 글에 댓글을 쓴 계정 수예요. 한국 날짜와 작성자명 기준이에요.','Authors seen on different posts and days within 28 days, using Korean dates and usernames.'),t('주간 독자 리포트','Weekly reader report')],
  ideas:[t('글감','Ideas'),t('내가 쓴 댓글 중 기존 글과 겹치는 문구를 거르고 여러 유형을 골라요. 조회수 null은 미측정이에요.','Pick varied replies and skip phrases already used in posts. Null means unmeasured.'),t('뉴스레터 소재 수집','Newsletter queue')],
  network:[t('관계망','Graph'),t('댓글 작성자에서 부모 작성자로 이어져요. 그림에는 처음 40명, JSON에는 모든 연결이 들어가요.','Author to parent, weighted by count. Preview up to 40 people. Export every edge.'),t('독자 관계망 시각화','Conversation map')],
  growth:[t('조회수','Growth'),t('게시 24시간 전후 1시간 안에 가장 가까운 관측값을 골라요. offset은 초 단위예요.','Closest view count within an hour of the 24-hour mark. Offset in seconds.'),t('발행 하루 뒤 성과 비교','Day-one performance')],
  style:[t('문체','Style'),t('글 길이, 물음표, 줄바꿈과 서로 다른 본문 수를 세요.','Count code points, posts with questions, line breaks and distinct normalized texts.'),t('에디터의 문체 통계','Writing dashboard')],
  overlap:[t('유사도','Overlap'),t('초안과 기존 글의 연속 두 글자 겹침을 0~1로 표시해요. 의미가 같은지는 판단하지 않아요.','Compare character pairs with older posts on a 0–1 scale. Wording only.'),t('비슷한 문장 경고','Duplicate warning')],
  card:[t('이미지 카드','Card'),t('draft를 1080 × 1350 PNG로 만들어요. theme은 0, 1, 2 중 골라 보세요.','Render draft as a 1080 × 1350 PNG. Try theme 0, 1 or 2.'),t('블로그 공유 카드','Social preview image')],
  mock:[t('모의 API','Mock API'),t('가상 댓글을 한 번에 100개씩 읽어요. 페이지 중단이나 재시도를 시험해 보세요.','Read up to 100 synthetic replies per page. Test interruptions and retries.'),t('수집기 오류 복구 테스트','Collector recovery tests')]
};
const reasons={
  'selected':t('답글을 찾지 못한 질문','No answer found'),answered:t('답변 있음','Answered by'),mine:t('내 답글','My reply'),
  'hidden-or-removed':t('숨김 또는 제외','Hidden or excluded'),'unknown-post':t('원글 없음','Unknown post'),
  'unknown-parent':t('부모 확인 불가','Unknown parent'),'unknown-author':t('작성자 없음','Unknown author'),
  'not-question':t('질문 조건 미충족','Not a question'),nested:t('하위 답글','Nested reply'),future:t('기준 시각 이후','After cutoff'),'older-than-7d':t('7일 초과','Outside 7 days')
};
const requested=location.hash.slice(1);
let active=Object.hasOwn(tools,requested)?requested:'inbox', current, revision=0;
const defaults={data:sample(en),mock:{size:175,mode:'ok'},card:{draft:sample(en).outgoing[3].text,theme:0}};
const buffers={};
const kind=()=>['card','mock'].includes(active)?active:'data';
const note=message=>$('notice').textContent=message;
const message=e=>e instanceof SyntaxError ? t('JSON 문법을 확인하세요.','Check JSON syntax.') : e.message;
function invalidate() {
  revision++;
  current=null;
  $('save').disabled=$('take').disabled=$('copy').disabled=$('convert').disabled=true;
  $('visual').replaceChildren();
  $('result').textContent=$('code').textContent='';
  $('reasons').replaceChildren();
  $('repro').hidden=true;
  $('status').className='';
  $('status').textContent=t('실행 대기','Ready');
  note('');
}
function snippet(options) {
  const load="import { readFileSync } from 'node:fs';\nconst data = JSON.parse(readFileSync(process.argv[2], 'utf8'));\n";
  if(active==='card') return "import { draftCard } from 'threads-10k-sdk/cards';\n// Browser · data = { draft, theme }\nexport const render = data => draftCard(data.draft, data.theme, "+en+");";
  if(active==='mock') return "import { simulate } from 'threads-10k-sdk/mock';\nconsole.log(await simulate("+JSON.stringify(options)+"));";
  return "// node recipe.mjs input.json\nimport { analyze } from 'threads-10k-sdk';\n"+load+"console.log(JSON.stringify(analyze('"+active+"', data, "+JSON.stringify(options)+"), null, 2));";
}
function showReasons(rows) {
  $('target').replaceChildren();
  for(const r of rows.slice(0,100)) {
    const line=document.createElement('div'), label=document.createElement('span'), why=document.createElement('strong');
    label.textContent=r.id;
    why.textContent=reasons[r.reason]+(r.by?' · '+r.by:'');
    line.append(label,why);
    $('reasons').append(line);
  }
  if(rows.length>100) $('reasons').append(t('처음 100개만 표시해요. 전체 근거는 결과를 저장해 보세요.','Showing 100 rows. Download for all reasons.'));
  for (const r of rows) $('target').add(new Option(r.id,r.id));
  $('repro').hidden=!rows.length;
}
async function run() {
  invalidate();
  const rev=revision;
  try {
    if ($('input').value.length>5000000) throw Error(t('큰 파일은 CLI에서 실행하세요.','Use the CLI for large files.'));
    const raw=JSON.parse($('input').value);
    let value,options={},data,canvas;
    if(active==='mock') {
      const {size,mode}=raw;
      options={size,mode};
      value=await simulate(options);
      if (revision!==rev) return;
      $('mode').value=mode??'ok';
    } else if(active==='card') {
      if(typeof raw.draft!=='string'||!raw.draft.trim()||raw.draft.length>1500||![0,1,2].includes(raw.theme??0)) throw Error('Check draft and theme');
      canvas=draftCard(raw.draft,raw.theme,en);
      if(!canvas) throw Error(t('한 장에 담기엔 너무 길어요.','Text is too long for one card.'));
      $('visual').append(canvas);
      value={width:canvas.width,height:canvas.height};
    } else {
      if (['posts','replies','outgoing','snapshots'].some(k=>raw[k]?.length>5000)) throw Error(t('표당 5,000행까지 열 수 있어요. 더 큰 파일은 CLI를 쓰세요.','Use the CLI above 5,000 rows per table.'));
      const mapping=JSON.parse($('columns').value.trim()||'{}');
      const now=raw.settings ? Math.floor(Date.now()/1000) : raw.now;
      options={mapping:raw.settings?{}:mapping,now,explain:true};
      data=raw.settings ? fromExport(raw,now) : convert(raw,mapping);
      value=analyze(active,raw,options);
      if(active==='network') $('visual').append(graph(value.value));
      if(value.scope.partial!==false) note(t('수집 완료 여부를 확인하세요. 결과는 입력된 기록만 반영해요.','Check completeness. Results only cover the supplied records.'));
      if(value.rows) showReasons(value.rows);
      $('convert').disabled=false;
    }
    const display=value.scope ? value.value : value;
    const preview=json(display);
    $('result').textContent=preview.length>15000 ? preview.slice(0,15000)+'… '+t('전체 결과는 저장해 확인하세요.','Download for full output.') : preview;
    $('code').textContent=snippet(options);
    current={value,canvas,data};
    $('status').textContent=(value.complete===false?t('모의 오류','Simulated error'):t('실행 완료','Done'))+(Array.isArray(display)?' · '+display.length:'');
    $('save').disabled=$('take').disabled=$('copy').disabled=false;
  } catch(e) {
    $('status').className='error';
    $('status').textContent=t('입력 확인','Check input');
    note(message(e));
  }
}
function select(key) {
  buffers[kind()]=$('input').value;
  active=key;
  $('input').value=buffers[kind()]??json(defaults[kind()]);
  $('hint').textContent=tools[key][1];
  $('mock').hidden=active!=='mock';
  $('mapping').hidden=kind()!=='data';
  $('source').textContent='JSON';
  for(const btn of $('tabs').children) btn.setAttribute('aria-pressed',String(btn.value===key));
  run();
}
for (const [key,[title,,usage]] of Object.entries(tools)) {
  const btn=document.createElement('button');
  btn.value=key;
  btn.textContent=title;
  btn.onclick=()=>select(key);
  $('tabs').append(btn);
  const link=document.createElement('a'), heading=document.createElement('strong');
  heading.textContent=key+' ↗';
  link.href='#playground';
  link.append(heading,usage);
  link.onclick=()=>select(key);
  $('uses').append(link);
}
function download(file,content) {
  const image=content instanceof HTMLCanvasElement;
  const url=image ? content.toDataURL('image/png') : URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;
  a.download=file;
  a.click();
  if(!image) setTimeout(()=>URL.revokeObjectURL(url),10000);
}
$('save').onclick=()=>current.canvas ? download('draft.png',current.canvas) : download(active+'.json',json(current.value));
$('convert').onclick=()=>download('input.json',json(current.data));
$('take').onclick=()=>download('recipe.mjs',$('code').textContent);
$('test').onclick=()=>{
  try {download('repro.test.mjs',reproduce(current.data,$('target').value));} catch(e) {note(message(e));}
};
for(const [id,src] of [['copy','code'],['installCopy','install']]) {
  const label=$(id).textContent;
  $(id).onclick=async()=>{
    try {
      await navigator.clipboard.writeText($(src).textContent);
      $(id).textContent=t('복사 완료','Copied');
    } catch { $(id).textContent=t('직접 선택해 주세요','Select manually'); }
    setTimeout(()=>$(id).textContent=label,1600);
  };
}
$('run').onclick=run;
$('input').oninput=$('columns').oninput=invalidate;
$('input').onkeydown=e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)) run();};
$('open').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  const file=$('file').files[0];
  if (!file) return;
  $('file').value='';
  invalidate();
  const rev=revision;
  if(file.size>5000000) return note(t('5 MB 초과 파일은 CLI로 실행하세요.','Use the CLI over 5 MB.'));
  try {
    const text=await file.text();
    if(rev!==revision) return;
    $('input').value=text;
    run();
  } catch(e) {note(message(e));}
};
$('mode').onchange=()=>{
  try {
    const input=JSON.parse($('input').value);
    $('input').value=json({...input,mode:$('mode').value});
    run();
  } catch(e) {note(message(e));}
};
$('reset').onclick=()=>{
  $('input').value=json(defaults[kind()]);
  if(kind()==='data') $('columns').value='';
  run();
};
$('input').value=json(defaults[kind()]);
select(active);
if(Object.hasOwn(tools,requested)) $('playground').scrollIntoView();
