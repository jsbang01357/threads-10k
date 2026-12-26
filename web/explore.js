import { draftCard } from './cards.mjs';
import { category } from './harvest.mjs';

const $ = id => document.getElementById(id);
const en = new URLSearchParams(location.search).get('lang') === 'en';
const t = (ko,english) => en ? english : ko;
const offline = document.documentElement.hasAttribute('data-offline');
if (en) {
  document.documentElement.lang = 'en';
  if ($('dev-link')) $('dev-link').href = '/dev?lang=en';
  if ($('demo-link')) $('demo-link').href = '/demo?lang=en';
  if ($('grass-link')) $('grass-link').href = '/grass?lang=en';
  document.title = 'Threads 10k · Writing prompts';
  for (const item of document.querySelectorAll('[data-en]')) item.textContent = item.dataset.en;
  $('lang').textContent = '한국어';
}
let dirty = false;
const replace = () => !dirty || confirm(t('쓰던 글을 바꿀까요? 현재 문장은 사라져요.','Replace your current text?'));
$('lang').onclick = () => { if (replace()) location.search = en ? '' : '?lang=en'; };
const date = new Date();
const day = Math.floor((date.getTime()+9*3600000)/86400000);
$('date').textContent = date.toLocaleDateString(t('ko-KR','en-US'),{timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'long'});
const categories = t(['전체','드립','경험담','노하우','질문'],['All','Humor','Stories','Tips','Questions']);
const prompts = [
  [1,'큰맘 먹고 샀는데 가장 자주 쓰는 기능이 시계인 물건은?', 'What fancy gadget did you turn into a clock?', '원래 사려던 이유와 오늘 한 일을 나란히 써봐요.', 'Compare the pitch with what you used today.'],
  [2,'지금 하는 일, 처음 번 돈은 어디에 썼어요?', 'What did you buy with your first paycheck?', '금액보다 그날 같이 있던 사람과 장소부터.', 'Start with the person next to you.'],
  [3,'다들 너무 당연하게 하는데 나만 뒤늦게 배운 것', 'Something everyone seemed to know except you', '몰랐을 때의 삽질과 지금의 방법을 한 줄씩.', 'One line about the struggle. One about the fix.'],
  [4,'우리 처음에 무슨 글에서 만났더라?', 'Which post brought us together?', '내가 기억하는 첫 대화부터 살짝 꺼내봐요.', 'Offer a memory from your first conversation.'],
  [1,'내 직업을 엄마가 친구에게 설명한다면?', 'How would your mom describe your job?', '업무 용어 없이 한 문장으로 써봐요.', 'Try one sentence with no jargon.'],
  [2,'아직도 못 버리는 영수증 한 장', 'A receipt you still keep', '어디서 뭘 샀고, 왜 남았나요?', 'What did you buy? Why keep it?'],
  [3,'처음 시작할 때 돈 안 써도 됐던 것', 'What could a beginner skip buying?', '직접 사본 하나와 대신 할 수 있는 일을 써봐요.', 'Name one purchase and a free alternative.'],
  [4,'쓰레드 본문이 더 웃겨요, 댓글이 더 웃겨요?', 'Are you funnier in replies or posts?', '내가 쓴 댓글 하나를 예시로 붙여봐요.', 'Include a reply you wrote.'],
  [1,'계획표 속의 나와 실제 나의 하루', 'Your calendar versus your actual day', '같은 시각에 뭘 하고 있었는지 두 줄로.', 'Two lines, same time of day.'],
  [2,'길을 잘못 들어서 오히려 좋았던 날', 'A wrong turn you would take again', '도착했던 낯선 곳부터 시작해요.', 'Open with the unexpected destination.'],
  [3,'내가 매일 5분을 아끼는 작은 습관', 'A tiny habit that saves five minutes', '바로 따라 할 수 있게 첫 동작을 적어요.', 'Describe the first step someone can try.'],
  [4,'한 달 동안 매일 먹을 수 있는 메뉴 하나만 고르면?', 'One meal for a whole month?', '내 답부터 쓰고 단 하나의 조건을 붙여요.', 'Go first, then add one condition.'],
  [1,'어릴 때 상상한 어른과 지금의 나', 'Adulthood as imagined by your younger self', '오늘 장바구니에 담은 것만으로 설명해봐요.', 'Explain it through your shopping list.'],
  [2,'나한테만 이상하게 쉬웠던 일', 'What came surprisingly easily to you?', '남이 놀랐던 순간을 떠올려봐요.', 'Recall the moment someone noticed.'],
  [3,'지난달에 가장 많이 받은 질문과 내 답', 'The question you keep getting', '한 문장으로 답하고 예외 하나를 적어요.', 'Give a short answer and an exception.'],
  [4,'내 이름을 잘못 들은 사람 중에 제일 창의적이었던 사람은?', 'What is the most creative way someone misheard your name?', '예전에 실제로 불렸던 별명부터 꺼내봐요.', 'Share a real nickname first.'],
  [1,'오늘 내가 한 일 중에 가장 생산적인 딴짓은?', 'What was your most productive distraction today?', '정작 해야 했던 일은 마지막에 밝혀요.', 'Reveal what you were avoiding at the end.'],
  [2,'내가 먼저 말을 걸어서 생긴 일', 'A time you said hello first', '그때 건넨 첫마디를 그대로 써봐요.', 'Quote your opening line.'],
  [3,'여행 갈 때 꼭 챙기는 엉뚱한 물건', 'The oddest item on your packing list', '언제 어떻게 썼는지 한 장면만 골라요.', 'Describe a moment when it came in handy.'],
  [4,'친구들은 나한테 무슨 일을 제일 많이 부탁해요?', 'What favor do your friends always ask of you?', '가장 최근에 받은 부탁은 뭐였나요?', 'Recall the last request you got.'],
  [1,'최근에 검색창에 쳤다가 스스로 웃은 말', 'The search that made you laugh at yourself', '사연은 두 번째 줄에 풀어봐요.', 'Tell the story on the second line.'],
  [2,'처음으로 혼자 해내서 뿌듯했던 것', 'The first thing you were proud to do alone', '남이 보기엔 사소할수록 좋아요.', 'Pick something small.'],
  [3,'이사할 때의 나에게 꼭 해주고 싶은 조언 하나', 'One thing you would tell yourself before moving', '짐 싸기 전과 후가 어떻게 달랐나요?', 'What changed once the boxes were packed?'],
  [4,'휴대폰 사진첩에서 유독 많이 찍는 건 뭐예요?', 'What keeps showing up in your camera roll?', '사진 대신 찍은 이유를 써도 좋아요.', 'Tell us why you took the picture.'],
  [1,'취미를 시작한 이유와 아직도 하는 이유', 'Why you started a hobby and why you still do it', '두 이유가 얼마나 달라졌는지 비교해봐요.', 'Put the two reasons side by side.'],
  [2,'초등학교 때 선생님이 해준 말 중 아직도 기억나는 말', 'A line from your first teacher that stuck', '어떤 상황이었는지부터 떠올려요.', 'Set the scene.'],
  [3,'배우기 전에 알았으면 좋았을 검색어 하나', 'One search term you wish you knew sooner', '그 말 덕분에 해결한 일을 적어요.', 'What did the search help you solve?'],
  [4,'다들 좋아하는데 나만 귀찮은 일', 'A popular activity you find exhausting', '이유 하나와 그래도 즐기는 순간을 덧붙여요.', 'Include one exception.'],
  [1,'나의 절약에 가장 큰 방해가 되는 절약 습관', 'The money-saving habit that costs you money', '무엇을 사려고 얼마나 돌아갔나요?', 'How far did you travel for a discount?'],
  [2,'낯선 도시에서 단골이 된 곳', 'A place where you became a regular far from home', '두 번째로 간 이유는 무엇이었나요?', 'Why did you go back?'],
  [3,'사소한 오해를 줄여준 한 문장', 'A sentence that prevents misunderstandings', '같은 상황에서 예전엔 뭐라고 했나요?', 'What did you use to say?'],
  [4,'다른 사람 집에 갔다가 처음 안 우리 집만의 규칙은?', 'What rule turned out to be unique to your family?', '평범하다고 믿었던 것부터.', 'Start with what you thought was normal.']
];
let filter=0, index=0, current;
function showPrompt(){
  const list=prompts.filter(p=>!filter||p[0]===filter);
  current=list[(day+index)%list.length];
  $('index').textContent=(index%list.length+1)+' / '+list.length;
  $('idea').textContent=current[en?2:1];
  $('hint').textContent=current[en?4:3];
  [...$('filters').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(filter===i)));
}
categories.forEach((name,i)=>{
  const b=document.createElement('button');
  b.textContent=name;
  b.onclick=()=>{ filter=i; index=0; showPrompt(); };
  $('filters').append(b);
});
showPrompt();
$('another').onclick=()=>{index++;showPrompt();};
const samples = t([
  ['저도 퇴근하고 운동하죠 ㅋㅋ 지하철에서 집까지 걸어가요.','퇴근 후 매일 걷기 운동을 합니다.\n\n지하철역을 조금 더 멀리 지었어야 했는데.'],
  ['처음 빵 구웠을 때 이스트를 안 넣었어요. 맛은 있던데요 ㅎㅎ','처음으로 빵을 구웠습니다.\n이스트를 깜빡했어요.\n\n과자 굽는 데 소질이 있더라고요.'],
  ['저는 메모 제목을 질문으로 써요. 다시 봐도 왜 적었는지 기억나서요.','제 메모장에는 “여행” 대신 “비 오는 날 어디 가지?”가 적혀 있어요.\n\n제목을 질문으로 쓰면 나중에 열어도 무슨 생각이었는지 기억나더라고요.']
],[
  ['My walk home from the train counts as exercise, right?','I walk every day after work.\n\nI wish they had built the station a little farther away.'],
  ['I forgot the yeast the first time I baked bread.','My first loaf of bread had no yeast.\n\nTurns out I make excellent crackers.'],
  ['I use questions for note titles because I forget why I saved them.','Instead of “Travel” I wrote “What if it rains?”\n\nA question reminds me why I took the note.']
]);
const source=$('source'), draft=$('draft');
let sample=0, theme=0, example=true;
function update(){
  const len=[...draft.value.trim()].length;
  $('length').textContent=len+' / 500';
  $('preview').disabled=!len||len>500;
  $('copy').disabled=!len;
  $('extract').disabled=!source.value.trim();
  $('status').textContent=len>500?t('카드는 500자까지 만들 수 있어요.','Shorten to 500 characters for a card.'):'';
  $('result').hidden=true;
  $('download').removeAttribute('href');
  $('art').replaceChildren();
  $('sourceLabel').textContent=example?t('예시 댓글 · 가상','Sample reply · fictional'):t('내 댓글','My reply');
}
function reset(a,b,hint,isExample=false){
  source.value=a; draft.value=b; example=isExample; dirty=false;
  $('coach').textContent=hint;
  update();
}
function loadSample(){
  reset(...samples[sample],t('예시는 미리 쓴 글이에요. 직접 입력하면 원문을 옮겨서 마지막 한 줄을 고칠 수 있어요.','This example was edited by hand. Try revising the last line of your own reply.'),true);
}
loadSample();
$('sample').onclick=()=>{if(replace()){sample=(sample+1)%samples.length;loadSample();}};
$('own').onclick=()=>{if(replace()){reset('','',t('기억에 남는 내 댓글을 붙여넣어 보세요.','Paste a reply you wrote.'));source.focus();}};
function begin(idea,hint){
  if(!replace())return;
  reset('',idea+'\n\n',hint);
  $('write').scrollIntoView();
  draft.focus({preventScroll:true});
  draft.setSelectionRange(draft.value.length,draft.value.length);
}
$('begin').onclick=()=>begin($('idea').textContent,$('hint').textContent);
source.oninput=()=>{if(example && !dirty) draft.value=''; example=false;dirty=true;update();};
draft.oninput=()=>{dirty=true;update();};
$('extract').onclick=()=>{
  if(dirty && draft.value.trim() && !replace())return;
  const text=source.value.trim().replace(/^(@\S+\s+)+/u,'');
  draft.value=text;
  const hints = {
    humor: t('제일 웃긴 부분을 마지막 한 줄로 옮겨보세요.', 'Save the punchline for last.'),
    story: t('그날의 장소나 대사를 첫 줄에 넣어보세요.', 'Start with a place or a line of dialogue.'),
    tip: t('직접 해본 방법과 예외를 한 줄씩 적어보세요.', 'Add one step and one exception.'),
    question: t('내 답을 먼저 쓰고 질문을 붙여보세요.', 'Give your answer first, then ask the question.'),
    line: t('처음 읽는 사람도 이해하게 상황 설명을 한 줄 붙여요.', 'Add a line of context.')
  };
  $('coach').textContent=hints[category(text)];
  dirty=true;update();draft.focus();
};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(draft.value.trim());$('status').textContent=t('복사했어요.','Copied.');}
  catch{draft.select();$('status').textContent=t('선택한 글을 직접 복사해주세요.','Copy the selected text.');}
};
function preview(){
  const text=draft.value.trim();
  const image=draftCard(text,theme,en);
  if(!image){$('status').textContent=t('줄이 많아요. 줄바꿈을 줄여보세요.','Too many lines. Use fewer line breaks.');return;}
  image.setAttribute('aria-label',text);image.setAttribute('role','img');
  $('art').replaceChildren(image);$('download').href=image.toDataURL('image/png');
  $('result').hidden=false;
  $('result').scrollIntoView({block:'nearest'});
}
$('preview').onclick=preview;
$('color').onclick=()=>{theme=(theme+1)%3;preview();};
const tips=t([
  ['첫 문장에 설명을 다 넣어야 할까?','어제 있었던 일을 시간순으로 쓰다가 막혔다면, 제일 이상한 장면부터 써보세요.\n“어제 마트에 갔다” → “양파 한 개 사러 갔다가 장바구니를 샀다.”'],
  ['내 댓글에서 글감 고르는 법','설명이 길어진 답변, 나만 겪은 실수, 답글을 여러 번 받은 농담을 찾아보세요. 다른 사람의 말과 이름은 빼고, 처음 읽는 사람에게 필요한 상황만 보태요.'],
  ['대화가 이어지는 질문 만들기','“어떻게 생각하세요?”를 내가 궁금한 한 가지로 좁혀보세요.\n“첫 월급으로 뭐 샀어요? 저는 전기장판이요.”'],
  ['트렌딩을 보고 글을 쓸 때','검색량은 관심의 신호예요. 사실관계는 원 출처에서 확인하고, 직접 아는 부분과 추측을 구분해요. 경험이 닿지 않는 소재는 건너뛰어도 좋아요.'],
  ['어떤 글이 잘됐는지 비교하기','게시 후 같은 시간이 지난 글끼리 비교해요. 조회수와 실제로 말을 걸어온 계정 수를 따로 보세요. 답글이 많아도 한 사람과 긴 대화를 나눈 걸 수 있어요.'],
  ['다음 글로 이어가는 방법','답글에서 두 번 이상 받은 질문을 적어두세요. 질문 하나를 골라 내가 해본 방법, 실패한 경우, 지금 바꾼 점을 한 줄씩 쓰면 다음 글이 돼요.']
],[
  ['Where should I start?','Open with the odd detail. “I went out for one onion and came home with a shopping cart.”'],
  ['Which reply should I use?','Find an unusually long answer, a mistake you made, or a joke that drew replies. Leave other people’s names and words out.'],
  ['How do I invite conversation?','Ask about one concrete memory and offer yours first. What did you buy with your first paycheck?'],
  ['Writing about a trend','Search volume measures interest. Check original sources and distinguish experience from speculation.'],
  ['Comparing results','Compare posts of the same age. Count distinct people as well as views and replies.'],
  ['What comes next?','Pick a recurring question. Write a line each about what you tried, what failed and what changed.']
]);
for(const [title,text] of tips){
  const d=document.createElement('details'),s=document.createElement('summary'),p=document.createElement('p');
  s.textContent=title;p.textContent=text;d.append(s,p);$('lessons').append(d);
}
async function trends(){
  if(offline){$('trends').hidden=true;return;}
  try {
    const res=await fetch('/api/public-trends',{credentials:'omit'});
    if(!res.ok)throw Error();
    const rows=(await res.json()).trends;
    if(!rows.length)throw Error();
    const latest=rows[0].last;
    const stamp=new Date(latest*1000).toLocaleString(t('ko-KR','en-US'),{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
    $('stamp').textContent=t('급상승 검색어 · ','Trending searches · ')+stamp+' KST'+(Date.now()/1000-latest>5400?t(' · 갱신 지연',' · delayed'):'');
    let more=false;
    function show(){
      $('topics').replaceChildren();
      for(const {q} of rows.slice(0,more?12:5)){
        const li=document.createElement('li'),b=document.createElement('button'),link=document.createElement('a');
        b.textContent=q;
        b.onclick=()=>begin(q,t('이 키워드에 관해 직접 겪은 일이나 궁금한 점을 적어보세요.','Write about your experience or a question.'));
        link.href='https://www.threads.com/search?serp_type=default&q='+encodeURIComponent(q);
        link.target='_blank';link.rel='noopener noreferrer';link.textContent=t('쓰레드 검색 ↗','Threads ↗');
        li.append(b,link);$('topics').append(li);
      }
      $('expand').hidden=rows.length<=5;
      $('expand').textContent=more?t('접기 ↑','Show less ↑'):t('더 보기 ↓','Show more ↓');
    }
    $('expand').onclick=()=>{more=!more;show();};
    show();
  }catch{
    $('stamp').textContent=t('최근 검색어를 불러오지 못했어요. Google Trends에서 확인해 주세요.','No recent data. Check Google Trends.');
  }
}
trends();
