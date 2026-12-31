# 도구 안내

[English](tools.md) | 한국어

AI가 부르는 도구와 넣을 수 있는 조건입니다. AI가 알아서 고르므로 외울 필요는 없습니다. 원하는 결과가 나오지 않을 때 참고하세요.

## 종합 분석

`get_today_plan`은 넣을 값이 없습니다. 오늘 올릴 글 추천과 까닭, 퍼지는 글에서 먼저 답할 댓글, 하루 답글 수, 주간 점검을 줍니다. 소재별 지난 성적으로 고른 경향이지 예측이 아닙니다.

`get_growth_report`는 days에 7, 28(기본), 90 중 하나를 받습니다. 한국 날짜로 오늘을 제외한 최근 기간(current)과 그 직전 기간(previous)의 조회수 중앙값을 비교합니다. exposure의 eligible은 관측 구간이 지난 글 수, n은 그중 실제로 측정한 글 수입니다. content는 24시간 조회수 기준입니다. retained는 두 기간 모두 댓글을 쓴 계정 수입니다. returning은 한 기간 안에 다른 날 다른 글에 댓글을 남긴 계정 수입니다. 원문과 계정명은 결과에 넣지 않습니다.

## 저장된 글감

`list_ideas`의 `status` 기본값은 대기입니다. 선택한 주제는 `topic`으로, 찜한 글감만은 `starred: true`로 지정합니다. `star`에 `yellow`(찜), `green`(가능성 있음), `none`(별 없음)을 넣어도 고릅니다. `id`를 넣으면 그 글감 하나의 본문을 끝까지 줍니다. `전체`와 `has_more`를 확인하고 다음 요청에 동일한 조건과 `cursor: next_cursor`를 넣으세요. 한 번에 최대 200개입니다. 도중에 정렬이나 상태가 바뀌면 처음부터 다시 받습니다.

## 내 댓글을 읽는 도구

### list_replies: 처음부터 끝까지 읽기

한 번에 200개, 3만 글자까지 줍니다. `has_more`가 `true`이면 `next_cursor`를 넣어 이어 읽습니다. 읽는 동안 새 댓글이 달려도 겹치거나 빠지지 않습니다.

| 조건 | 뜻 |
|---|---|
| `limit`, `cursor` | 한 번에 받을 수, 이어 읽을 자리 |
| `date_from`, `date_to` | 기간. 한국 날짜로 `2026-12-01`처럼 적음 |
| `sort_by`, `sort_order` | `date`, `views`, `likes`와 `desc`, `asc` |
| `scope` | `all`, 내 글에 단 `own_posts`, 남의 글에 단 `others_posts` |
| `min_views`, `min_likes` | 이만큼은 되는 것만 |
| `include_unknown_metrics` | 조회수를 재지 못한 댓글도 넣을지 |
| `compact` | 짧은 모양으로 받기. 전부 읽을 때 켬 |

### search_replies: 낱말로 찾기

`query`에 찾을 말을 띄어 적습니다. 큰따옴표로 묶으면 한 구절입니다. `match`가 `all`이면 모두 든 것, `any`이면 하나라도 든 것, `phrase`이면 그대로 이어진 것을 찾습니다. `min_length`와 위의 조건도 함께 쓸 수 있습니다.

### get_reply_stats: 숫자로 보기

얼마나 모였는지, 언제 많이 썼는지, 조회수가 어떻게 나뉘는지, 길이마다 어떤지 알려 줍니다. 댓글을 쓴 양과 그날 늘어난 팔로워를 나란히 놓지만, 함께 움직였다는 뜻이지 댓글 때문에 늘었다는 뜻은 아닙니다.

### get_reply_context: 앞뒤 맥락

내 글에 단 댓글이면 원래 글과 앞 댓글, 이어진 답글을 줍니다. 남의 글에 단 댓글은 원래 글을 알 수 없어 비워 두고 까닭을 적습니다.

## 글감을 캐는 도구

### find_reply_idea_candidates: 후보 고르기

| `mode` | 고르는 것 |
|---|---|
| `balanced` | 아래 것들을 골고루. 조회수가 낮은 이야기도 꼭 넣음 |
| `high_performing` | 잘 퍼진 것 |
| `hidden_gems` | 저조회 이야기와 미측정 후보. 미측정은 별도 표시 |
| `long_form` | 길게 쓴 것 |
| `short_humor` | 짧은 드립 |
| `recurring_topics` | 여러 날 되풀이한 말 |
| `unexplored` | 댓글에는 있는데 글로는 쓰지 않은 말 |

이미 글감에 쓴 댓글은 뺍니다. `include_used`를 켜면 다시 넣습니다. 더 보려면 `page`를 올립니다.

### check_idea_overlap: 이미 쓴 이야기인지 보기

글감을 30개까지 넣으면 올린 글, 담아 둔 글감, 글감에 쓴 댓글과 견줍니다. 똑같은 글, 표현이 겹치는 글, 소재가 비슷한 글을 나누어 줍니다. 글자만 견주므로 같은 일을 다른 말로 쓴 글은 놓칠 수 있습니다.

### update_idea: 고치기

`id`(필수)와 바꿀 칸(`title`, `body`, `topic`, `status`, `due`, `hour`, `reason`)을 넣습니다. 보낸 칸만 바꾸고, 고치기 전과 뒤를 함께 돌려줍니다. `status`를 `매운맛`으로 보내면 평소 목록과 추천에서 떼어 두고, `대기`로 보내면 되돌립니다. `body`는 통째로 바뀌므로 `list_ideas`에 `id`를 넣어 본문을 끝까지 읽은 뒤 전체를 보냅니다. 날짜를 정하지 않는 목록에서는 `due`와 `hour`를 받지 않습니다. 쓰레드에 올라간 글은 바뀌지 않습니다.

### star_idea: 별 달기
`id`나 `ids`(200개까지), `starred`(기본 `true`), `color`(기본 `yellow`는 찜, `green`은 가능성 있음). 대기 중인 글감에 별을 달아 위로 모으고, `starred`가 `false`면 뗍니다. 한 글감에 별은 하나라 새 색이 앞의 색을 바꿉니다. 글감 내용은 바뀌지 않고 쓰레드에 올라가지 않습니다.

### save_idea: 담기

담은 글감의 `id`를 돌려줍니다. `starred`를 `true`로 넣으면 담으면서 찜합니다. `spicy`를 `true`로 넣으면 매운맛에 따로 담습니다. 둘을 함께 쓸 수는 없습니다. `reply_ids`에 근거가 된 댓글을 넣으면 글감 화면에 원본 댓글이 함께 보이고, 다음에 캘 때 그 댓글은 빠집니다. `format`에는 어울리는 형식을 적습니다. 쓰레드에는 올라가지 않습니다.

## AI 앱의 명령 목록에 보이는 것

MCP 프롬프트를 받는 앱에서는 아래 다섯 가지를 목록에서 바로 고를 수 있습니다. 보이지 않는 앱에서는 같은 말을 직접 적으면 됩니다.

- `find_ideas` 글감 찾기: 내 성적과 댓글, 지금 뜨는 이슈를 보고 올릴 만한 글감 3개와 초안을 만든다
- `weekly_review` 이번 주 돌아보기: 이번 주 성적을 지난주와 견주고 다음 주에 할 일 세 가지를 고른다
- `polish_draft` 초안 다듬기: 초안을 내 옛 글의 성적과 견주어 고친다
- `mine_reply_ideas` 내 댓글에서 글감 캐기: 지금까지 쓴 댓글을 읽어 아직 글로 쓰지 않은 이야기를 찾고, 근거가 된 댓글과 초안을 함께 보여 준다
- `learn_voice` 내 문체 익히기: 내 글과 댓글을 읽어 문체 안내를 만들고, 원하면 그 문체로 초안을 쓴다

## 파일 구조

| 파일 | 역할 |
|---|---|
| `hosted/worker.js` | 주소마다 할 일을 나눔 |
| `hosted/auth.mjs` | 로그인, 초대, 접속 키, 토큰 잠그기 |
| `hosted/home.mjs` | 사람마다 따로 있는 저장소 |
| `hosted/collect.mjs`, `hosted/trends.mjs` | 쓰레드 기록과 뜨는 이슈 모으기 |
| `hosted/mcp.mjs`, `hosted/tools.mjs`, `hosted/mine.mjs` | AI가 쓰는 도구. 내 댓글 읽기, 찾기, 통계, 글감 후보는 `mine.mjs`에 있음 |
| `hosted/allow.mjs` | 로그인 창으로 AI 연결하기(OAuth) |
| `hosted/link.mjs` | 쓰레드 공식 로그인 |
| `hosted/push.mjs`, `web/sw.js` | 알릴 일 고르기와 휴대폰 알림. 푸시 서버에는 내용을 보내지 않음 |
| `web/analytics.mjs`, `web/coach.mjs` | 지표와 조언 계산 |
| `web/app.js`, `web/map.js` | 화면과 관계망 지도 |
| `web/updates.mjs` | 버전과 업데이트 노트. `UPDATES.md`도 여기에서 만듦 |
| `config.json` | 처음 목표와 소재. 사람마다 설정에서 바꿀 수 있음 |
