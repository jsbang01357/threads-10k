// Fictional data. Never derived from a user session.
export function sample(en=false) {
  const t = (ko,english)=>en ? english : ko;
  const now=1798167600, day=86400;
  return {me:'writer',now,partial:false,
    posts:[
      {id:'p1',ts:now-3*day,text:t('댓글을 모아 질문함을 만들었어요.','I built an inbox for replies.')},
      {id:'p2',ts:now-6*day,text:t('코드 리뷰, 언제 하세요?\n저는 아침이요.','When do you review code?\nI like mornings.')}
    ],
    replies:[
      {id:'r1',post_id:'p1',parent_id:'p1',username:'kim',text:t('API 키 없이 로컬 실행도 되나요?','Can I run this without an API key?'),ts:now-2*day},
      {id:'r2',post_id:'p1',parent_id:'p1',username:'lee',text:t('다크 모드는 어디 있나요?','Where is dark mode?'),ts:now-day},
      {id:'r3',post_id:'p1',parent_id:'r2',username:'writer',text:t('설정에서 켜시면 돼요.','Look in Settings.'),ts:now-3600},
      {id:'r4',post_id:'p2',parent_id:'p2',username:'kim',text:t('저도 아침이요.','Mornings here too.'),ts:now-4*day},
      {id:'r5',post_id:'p2',parent_id:'p2',username:'park',text:t('비공개인가요?','Is this private?'),ts:now-2*day,hidden:true}
    ],
    outgoing:[
      {id:'m0',text:t('댓글을 모아 질문함을 만들었어요!','I built an inbox for replies!'),views:120},
      {id:'m1',text:t('작년에 기차에 노트북을 두고 내렸어요.','Last year I left my laptop on a train.'),views:null},
      {id:'m2',text:t('배터리를 아끼려면 화면 밝기부터 조절해 보세요.','Tip: reduce brightness to save power.'),views:3},
      {id:'m3',text:t('야근을 줄이는 자동화를 야근하면서 만들었음ㅋㅋ','I worked late to automate overtime lol'),views:14}
    ],
    snapshots:[{post_id:'p1',at:now-2*day+360,views:1330},{post_id:'p2',at:now-5*day,views:490}],
    draft:t('댓글을 모아 질문함을 만들었어요!','I built an inbox for replies!')
  };
}
