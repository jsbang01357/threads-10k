# Threads 10k · 쓰레드 1만

[English](README.md) | 한국어

[npm](https://www.npmjs.com/package/threads-10k-sdk) · [SDK Playground](https://threads.jisong.dev/dev?lang=en) · [한국어 실험실](https://threads.jisong.dev/dev) · [SDK reference](sdk/README.md) · [Example ZIP](https://github.com/jsbang01357/threads-10k/releases/download/v3.0.0/threads-10k-kit-3.0.0.zip)

**Build your own Threads tools.** Move a reply from one question to another and watch the open inbox change from `r1` to `r2`. Take the same code into Node or a browser. No API key needed.

~~~sh
npm install threads-10k-sdk
npx threads-10k inbox --sample --explain
npx threads-10k simulate --mode retry
~~~

Node.js 22.15 이상에서 실행하세요. 오프라인에서는 예제 ZIP을 풀고 `node package/example.mjs`를 실행하면 됩니다.

SDK만 설치하면 질문함, 재방문, 글감, 관계망, 24시간 조회수, 문체, 유사도 분석을 가져다 쓸 수 있습니다. 브라우저용 SVG와 카드, 가상 API도 들어 있습니다. 이 저장소를 포크하면 대시보드와 [MCP 도구](docs/tools.ko.md)까지 직접 운영할 수 있습니다.

**Turn forgotten replies into posts in your own voice.** Try the English or Korean editor, download a 4:5 card, or run the reply picker locally. The whole app works in English and Korean.

**[쓰레드 잔디 만들기](https://threads.jisong.dev/grass)** · **[Live demo, no sign-in](https://threads.jisong.dev/demo?lang=en)** · [가상 계정 체험판](https://threads.jisong.dev/demo) · [Try the editor](https://threads.jisong.dev/explore?lang=en) · [무료 체험](https://threads.jisong.dev/explore) · [Developer example](examples/reply-to-post/README.md)

```sh
# Node 22.15+ · no API key, install or account needed
npm run demo
npm run ideas
```

`threads-demo.html`을 브라우저에서 열면 댓글로 글을 써 보고 카드로 저장할 수 있습니다. 한국 급상승 검색어는 온라인에서만 제공됩니다. 아래 설치 단계는 내 계정 기록을 자동 수집할 때 진행하세요.

[오픈소스 출처](docs/credits.md) · [기여하기 / Contributing](CONTRIBUTING.md)

내 쓰레드 기록을 스스로 모아, 팔로워 1만 명까지 무엇을 하면 좋을지 알려 주는 개인용 웹앱입니다. 지금까지 쓴 댓글 수천 개도 모두 모아 두고, ChatGPT나 Claude가 그 안에서 글감을 찾게 합니다. 내 Cloudflare 계정에 설치하므로 기록은 나만 갖습니다.

<p>
<img src="docs/today.png" width="250" alt="오늘 화면. 팔로워 수와 지금 가장 도움이 되는 일, 올릴 글이 보인다">
<img src="docs/road.png" width="250" alt="1만 화면. 하루에 올리는 글과 답글 수를 바꾸면 언제 닿는지 계산한다">
<img src="docs/network.png" width="250" alt="관계망 화면. 댓글을 자주 단 사람일수록 가운데에 가깝다">
</p>

차례로 `오늘`, `1만`, `관계망` 화면입니다. 사진 속 계정과 숫자는 모두 지어낸 것입니다.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/jsbang01357/threads-10k)

앱은 4.7이고 한국어와 영어로 볼 수 있습니다. npm SDK는 3.0.0입니다. 달라진 점은 [업데이트 노트](UPDATES.md)에 있습니다.

## 4.0 · 오늘 할 일만 남기기

- **오늘 올릴 글:** 초안 가운데 하나를 소재별 지난 조회수와 새 팔로워로 고릅니다. 글감에 소재를 적어 두어야 견줄 수 있습니다.
- **지금 퍼지는 글:** 먼저 답할 댓글과 이어 올릴 초안을 보여 줍니다.
- **답글 수:** 조회 300회를 넘긴 비율로 하루 권장 수를 정합니다. 잰 답글이 50개 모이면 나옵니다.
- **주간 점검:** 통한 것 하나와 바꿀 것 하나만 줍니다. 경향일 뿐 원인을 확정하지 않습니다.

## 4.7 · 쓰레드 결산

**더보기 → 쓰레드 결산**에서 한 해나 한 달을 고르면 글, 답글, 시간대, 말버릇, 팔로워를 1080×1350 그림으로 그립니다. 표지 제목과 답글에서 세어 볼 말은 직접 적습니다. 그림은 내 기기에서 그리고, PNG로 한 장씩 또는 한꺼번에 저장합니다.

## 3.3 · GitHub 활동 잔디와 종합 분석

![합성 데이터로 만든 잔디](docs/grass.png)

1. 로그인 후 **오늘**에서 내 Threads 토큰을 한 번 입력하세요. 권한 검사 후 글과 댓글을 수집합니다. 목표 설정은 선택입니다.
2. **활동 잔디**에서 글, 내가 쓴 댓글, 전체 중 하나를 골라 SVG를 저장하세요. 자동 갱신을 원하면 공개 링크를 만들어 복사한 한 줄을 GitHub README에 붙입니다. 날짜별 활동량이 공개됩니다. 요청 시 한 시간 단위로 다시 계산합니다. 링크 교체와 공개 중지 후에도 외부 캐시는 남을 수 있습니다.
3. **종합 분석**에서 7일·28일·90일의 조회수와 독자를 직전 같은 기간과 비교하세요. AI에게 집계만 복사하거나 MCP로 `get_growth_report`를 요청하세요. 앱이 직접 AI에게 보내지 않습니다.

## 이런 때 씁니다

- 조회수는 나오는데 팔로워가 늘지 않아, 어떤 글이 사람을 데려왔는지 알고 싶을 때
- 쓸거리가 떨어졌는데, 예전에 댓글로 쓴 재미있는 이야기가 기억나지 않을 때
- 내 AI에게 글을 부탁하면 내 말투도, 이미 쓴 이야기도 몰라 늘 비슷한 글이 나올 때

## 할 수 있는 일

| 화면 | 하는 일 |
|---|---|
| 공개 홈 | 비로그인 한영 편집기, 구글 한국 급상승 검색어와 글감, 꿀팁, 이미지 저장 |
| 오늘 | 댓글에서 뽑은 오늘의 글감, 지금 가장 도움이 되는 일, 올릴 글, 답할 댓글을 한곳에 |
| 이슈 | 한국에서 뜨는 검색어를 30분마다 받아 내 관심 말과 닿은 것을 먼저 보여 줌 |
| 답글 | 답하지 않은 댓글과 잘 퍼진 내 답글 |
| 글감 | 떠오른 이야기 적기, 올릴 날 정하기, 올리기 전 점검 |
| 내 댓글 | 지금까지 쓴 댓글 전부에서 찾기, 시간대와 길이별 성적, 댓글을 글감으로 담기 |
| 1만 | 하루에 올리는 수를 바꿔 보며 언제 닿는지 계산, 지난주와 비교, 이어 쓸 글 |
| 성과·관계망·실험 | 글마다 새 팔로워 추정, 자주 오는 사람, 두 방식 견주기 |
| 휴대폰 알림 | 글이 퍼질 때, 올릴 시각, 관심 말이 이슈로 떴을 때 알려 줌. 아이폰은 홈 화면에 추가해야 켤 수 있음 |
| 내 AI 연결 | ChatGPT, Claude, Codex가 내 기록을 읽고 글감을 담아 줌(MCP) |

글을 올리거나 답글을 다는 기능은 없습니다. 읽기 권한만 쓰고, 올리는 일은 직접 합니다.

## 댓글을 모두 모으면 할 수 있는 일

- 조회수가 낮아 묻힌 댓글에서 새 글감을 찾습니다
- 여러 날 되풀이해 쓴 이야기를 모아 긴 글 하나로 만듭니다
- 이미 올린 글이나 담아 둔 글감과 겹치는 이야기를 걸러 냅니다
- 글감마다 근거가 된 댓글이 남아, AI가 지어낸 이야기인지 확인할 수 있습니다
- 내 문체와 유머를 정리해 초안에 씁니다

웹 화면에서 직접 찾아도 되고, AI를 연결해 "내 댓글에서 글감 찾아 줘"라고 말해도 됩니다.

## 준비물

- Cloudflare 계정. 혼자 쓰는 정도는 무료 요금제로 시작할 수 있습니다
- Node.js 22.15 이상
- 공개로 설정한 쓰레드 계정
- Meta 개발자 계정과 앱. 아래 2단계에서 만듭니다

## 1. 설치하기

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npm run deploy
```

처음 배포하면 저장소가 만들어지고 `wrangler.jsonc`에 번호가 적힙니다. 끝에 나오는 `https://threads-10k.….workers.dev`가 내 사이트 주소입니다.

이제 비밀번호를 만들어 넣습니다. 이 값은 처음 로그인할 비밀번호이면서 토큰을 잠그는 열쇠입니다. 나중에 바꾸면 비밀번호와 쓰레드 연결을 다시 해야 하니 비밀번호 관리 앱에 적어 두세요.

```bash
openssl rand -base64 24
```

```bash
npx wrangler secret put PASSWORD
```

사이트를 열어 아이디 `me`와 방금 넣은 비밀번호로 로그인합니다. `더보기 → 설정`에서 아이디와 비밀번호를 바꿉니다.

## 2. 쓰레드 연결하기

1. [Meta 개발자 사이트](https://developers.facebook.com/)에서 오른쪽 위 `Login`을 눌러 Facebook 계정으로 로그인합니다. 처음이면 [개발자 등록](https://developers.facebook.com/documentation/development/register)도 합니다
2. [내 앱 목록](https://developers.facebook.com/apps)에서 [Threads 용도](https://developers.facebook.com/documentation/development/create-an-app/threads-use-case)로 앱을 만듭니다. 로그인하지 않으면 이 목록은 "링크가 잘못되었거나 페이지가 삭제되었습니다"라고 나옵니다
3. 권한에 `threads_basic`, `threads_manage_insights`, `threads_read_replies`를 넣습니다. 다른 권한은 필요 없습니다
4. `앱 역할(App roles) → 역할(Roles) → 사람 추가(Add People)`에서 내 계정을 **Threads Tester**로 초대합니다
5. 쓰레드의 [계정 설정](https://www.threads.com/settings/account)에 있는 `웹사이트 권한(Website permissions)`에서 초대를 수락합니다

그다음 둘 중 하나로 연결합니다.

- 토큰 붙여 넣기: 앱의 Threads 설정에서 내 계정의 토큰을 만들어 `오늘` 또는 `설정 → 쓰레드 연결`에 넣습니다. 혼자 쓸 때 가장 빠릅니다
- 연결 단추 쓰기: 앱의 Threads 설정에 있는 앱 아이디와 시크릿을 아래 명령으로 넣고, OAuth 리디렉션 주소에 `https://내주소/connect/done`을 등록합니다. 친구와 함께 쓸 때 편합니다

```bash
npx wrangler secret put THREADS_APP_ID
```

```bash
npx wrangler secret put THREADS_APP_SECRET
```

토큰은 암호화해 보관하고 60일이 되기 전에 스스로 늘립니다. 토큰과 시크릿은 다른 사람에게 보내거나 커밋하지 마세요.

## 3. 내 AI 연결하기

AI에 넣을 주소는 하나입니다. `더보기 → 설정 → 내 AI 연결`에서 복사할 수 있습니다.

```text
https://내주소/mcp
```

주소를 넣으면 이 사이트의 허락 화면이 열리고, `허락하기`를 누르면 연결됩니다. 여기서는 짧게 적었습니다. 화면별 순서, 접속 키를 쓰는 방법, 다른 AI는 [AI 연결 안내](docs/ai.ko.md)에 있습니다.

### Claude

[커넥터 화면](https://claude.ai/customize/connectors)에서 `Add → Add custom connector`를 누르고 주소를 넣은 뒤 `Connect`를 누릅니다.

### ChatGPT 웹

[플러그인 화면](https://chatgpt.com/plugins)에서 더하기 → `Add custom MCP server`를 누르고 주소를 넣습니다. 인증은 OAuth를 고르고 `Create as a plugin`을 누릅니다. 새 대화에서 `@`로 고릅니다.

### ChatGPT 데스크톱 앱

`Settings → MCP servers → Add server`에서 `Streamable HTTP`를 고르고 주소를 넣습니다. 저장하고 `Restart`를 누른 뒤, 목록에 `Authenticate`가 보이면 누릅니다.

### Codex

```bash
codex mcp add threads_10k --url https://내주소/mcp
```

```bash
codex mcp login threads_10k
```

### 접속 키

로그인 창을 띄우지 못하는 앱에는 키를 씁니다. `설정 → 내 AI 연결 → 로그인 창이 없는 앱은 접속 키로`에서 만들고, 앱에는 `Authorization: Bearer 접속키` 헤더로 넣습니다. 키는 만들 때 한 번만 보입니다. 주소 뒤에 붙이거나 파일에 적어 GitHub에 올리지 마세요.

## 4. AI에게 이렇게 말해 보세요

**계정 분석**

```text
내 Threads 계정의 최근 30일 성과를 분석해줘. 조회수가 아니라 신규 팔로워 증가를 중심으로 개선 방향을 제안해줘.
```

**댓글 전수 분석**

```text
내가 지금까지 작성한 댓글을 전부 읽어줘. 실제로 읽은 댓글 수와 분석 커버리지를 알려주고, 내 관심사와 문체, 반복적으로 등장하는 경험을 분석해줘.
```

**글감 발굴**

```text
내가 작성한 전체 댓글에서 아직 독립 게시물로 작성하지 않은 글감 30개를 발굴해줘. 조회수가 낮았던 댓글도 반드시 포함하고, 기존 게시물과 글감의 중복을 제거해줘.
```

**숨은 명작 발굴**

```text
조회수는 낮았지만 내용 자체가 독창적이거나 웃긴 댓글을 찾아줘. 독립 게시물로 발전시킬 수 있는 후보 20개를 추천해줘.
```

**개인 브랜드 분석**

```text
내 게시물과 댓글을 종합적으로 분석해서 사람들이 나를 어떤 사람으로 인식할 가능성이 높은지 알려줘. 내 계정만의 차별점과 개인 브랜딩 방향을 제안해줘.
```

**드립 분석**

```text
내가 지금까지 작성한 댓글 중 가장 웃긴 드립 30개를 찾아줘. 조회수뿐 아니라 표현의 독창성과 반전도 평가하고, 내 유머 스타일의 공통점을 분석해줘.
```

**콘텐츠 재활용**

```text
과거에 작성한 댓글 중 전문적인 지식이나 독특한 경험이 담긴 내용을 찾아서 짧은 게시물, 긴 이야기, 정보성 글로 발전시킬 방법을 제안해줘.
```

**문체 분석**

```text
내가 작성한 게시물과 댓글을 분석해서 내 문체 가이드를 만들어줘. 앞으로 내가 부탁하는 게시물 초안에 그 문체를 반영해줘.
```

## AI가 쓰는 도구

도구는 20개이고, 기록을 바꾸는 것은 `save_idea`, `update_idea`, `star_idea`뿐입니다. 넣을 수 있는 조건은 [도구 안내](docs/tools.ko.md)에 있습니다.

| 도구 | 하는 일 |
|---|---|
| `get_today_plan` | 오늘 올릴 글, 퍼지는 글의 후속, 하루 답글 수, 주간 점검 |
| `get_growth_report` | 게시 후 경과 시간별 실측 조회수, 콘텐츠와 독자 비교 |
| `get_status` | 팔로워와 목표, 이번 주와 지난주, 댓글 수집 상태 |
| `list_posts` | 내 글 목록과 성적 |
| `get_post` | 글 하나의 시간대별 조회수와 달린 댓글 |
| `compare_formats` | 첫 문장, 길이, 소재, 시간별 성적 |
| `list_comments` | 내 글에 달린 댓글 |
| `list_replies` | 내가 쓴 댓글을 처음부터 끝까지 읽기 |
| `search_replies` | 내가 쓴 댓글에서 낱말 찾기 |
| `get_reply_context` | 댓글 하나의 앞뒤 맥락 |
| `get_reply_stats` | 댓글의 양, 조회수 분포, 길이별 성적 |
| `find_reply_idea_candidates` | 글로 키울 만한 댓글 고르기 |
| `check_idea_overlap` | 이미 쓴 이야기인지 보기 |
| `list_best_replies` | 조회 300회를 넘긴 내 댓글 |
| `list_trends` | 지금 뜨는 이슈 |
| `list_ideas` | 주제별 글감, `next_cursor`로 이어 읽기 |
| `check_draft` | 초안을 내 옛 글과 견주기 |
| `update_idea` | 담아 둔 글감 고치기와 상태 바꾸기 |
| `star_idea` | 대기 중인 글감에 노란별(찜)이나 초록별(가능성 있음) 달기와 떼기 |
| `save_idea` | 글감 담기. 쓰레드에 올라가지는 않음 |

## 기록이 모이는 데 걸리는 시간

- 글과 댓글은 10분마다 받습니다. 올린 지 얼마 안 된 글일수록 조회수를 자주 잽니다
- 예전 댓글은 10분에 300개까지 받습니다. 5,000개면 두세 시간이고, 글이 많은 계정은 더 걸립니다
- 예전 댓글의 조회수는 10분에 30개 안팎으로 잽니다. 5,000개면 하루가 넘게 걸립니다. 그 전에는 0이 아니라 `아직 재지 않음`으로 보입니다
- 얼마나 모였는지는 `내 댓글` 화면 아래의 수집 상태와 AI의 `get_reply_stats`에서 볼 수 있습니다

## 할 수 없는 일

- 남의 글에 단 댓글은 원래 글의 내용을 알 수 없습니다. 쓰레드 공식 API가 주지 않습니다
- 쓰레드에서 이미 지운 댓글은 새로 받을 수 없습니다. 모은 뒤에 사라진 것은 최근 50개 안에서만 알아챕니다
- 찾기는 적은 글자가 그대로 들어 있는 댓글만 찾습니다. 비슷한 말은 함께 넣어야 합니다
- 글감 후보는 낱말, 길이, 조회수로 고릅니다. 정말 재미있는지는 AI와 내가 읽고 정합니다

## 개인정보

- 기록은 내 Cloudflare 저장소에만 있습니다. 토큰은 암호화하고, 비밀번호와 접속 키는 알아볼 수 없게 바꾼 값만 보관합니다
- AI가 읽은 댓글은 그 AI를 만든 회사로 전해집니다. 이 앱이 따로 다른 AI에 보내는 것은 없습니다
- 연결한 AI는 설정에 모두 보이고, `끊기`를 누르면 바로 읽지 못합니다. 로그인으로 연결한 AI는 90일 동안 쓰지 않으면 저절로 끊깁니다
- 댓글에 적힌 말은 자료로만 다루라고 AI에게 알려 줍니다. 그래도 AI가 만든 글은 올리기 전에 직접 읽어 주세요

## 친구와 함께 쓰기

`설정 → 함께 쓰는 친구`에서 일회용 초대 주소를 만들어 보냅니다. 기록은 사람마다 따로 보관하고 서로 볼 수 없습니다. 다만 설치한 사람은 자기 Cloudflare 저장소를 다룰 수 있으니, 친구에게 그 점을 알려 주세요.

- 친구의 쓰레드 계정도 내 앱의 Threads Tester로 초대해야 연결됩니다
- 친구의 토큰을 메신저로 받지 마세요. Meta [플랫폼 약관](https://developers.facebook.com/terms/)은 접근 토큰을 주고받는 것을 제한합니다. 친구가 직접 연결 단추를 누르는 편이 안전합니다
- 누구나 가입하는 서비스로 열려면 Meta의 앱 심사가 필요합니다. 이 앱은 그런 용도로 만들지 않았습니다

## 업데이트하기

새 파일을 받은 폴더에서 다시 배포합니다. 기록은 그대로 있고 새 표만 더해집니다.

```bash
npm run deploy
```

그다음 연결한 AI에서 도구 목록을 새로 받습니다.

- ChatGPT 웹: [플러그인 화면](https://chatgpt.com/plugins)에서 연결을 열고 `Refresh`를 누른 뒤 새 대화를 시작합니다
- ChatGPT 데스크톱 앱: `Settings → MCP servers`에서 `Restart`를 누릅니다
- Claude: 새 대화에서 새 도구가 보이지 않으면 커넥터를 끊고 다시 연결합니다
- Codex와 Claude Code: 껐다가 다시 켭니다

## 자주 묻는 것

**비밀번호를 잊었습니다**

```bash
npm run reset-login -- https://내주소
```

**AI가 도구를 찾지 못합니다**

주소 끝에 `/mcp`가 있는지, 대화에서 연결을 골랐는지 봅니다. 업데이트한 뒤라면 위의 순서로 도구 목록을 새로 받습니다.

**AI에서 401 오류가 나옵니다**

연결이 끊겼거나 키가 지워진 것입니다. AI에서 다시 로그인하거나, 설정에서 새 키를 만들어 넣습니다.

**댓글이 몇 개밖에 보이지 않습니다**

아직 받는 중일 수 있습니다. `내 댓글` 화면 아래의 수집 상태에 `옛 댓글까지 받음`이 나오는지 봅니다. 쓰레드 연결이 끊겼다면 `설정 → 쓰레드 연결`에 까닭이 나옵니다.

**AI가 댓글을 전부 읽지 않은 것 같습니다**

"`list_replies`를 `has_more`가 `false`일 때까지 이어서 읽고, 읽은 개수를 알려 줘"라고 말합니다. 댓글이 아주 많으면 AI가 한 대화에서 다 읽지 못합니다. 기간을 나누어 달라고 하거나 `글감 발굴`처럼 후보부터 고르게 합니다.

**조회수가 비어 있습니다**

아직 재지 않았거나, 지운 댓글이라 잴 수 없는 것입니다.

## 숫자를 읽을 때

- 글마다 새 팔로워는 추정입니다. 쓰레드가 알려 주지 않아, 팔로워가 늘어난 때와 조회수에 가장 잘 맞게 나눕니다. 설정에서 Meta 내보내기 zip을 고르면 실제 팔로우 시각을 써서 더 정확해집니다. zip은 브라우저 안에서만 읽고 계정 이름은 저장하지 않습니다
- 1만 명까지 걸리는 날은 지금까지의 평균으로 셈한 값입니다. 많이 올리면 글 하나의 힘이 줄 수 있습니다
- 뜨는 이슈는 구글 트렌드가 공개한 한국 급상승 검색어입니다. 쓰레드 안의 순위는 공식 API로 받을 수 없어, 쓰레드 검색을 여는 단추를 두었습니다
- 앱 통계의 하루는 미국 서부 시각으로 끊겨 한국 시각 오후 5시(여름 4시)에 바뀝니다

## 내 컴퓨터에서 먼저 보기

`.dev.vars.example`을 `.dev.vars`로 복사해 비밀번호를 바꾼 뒤 실행합니다.

```bash
npm run dev
```

```bash
npm test
```

파일마다 하는 일은 [도구 안내](docs/tools.ko.md#파일-구조)에 있습니다.

## 라이선스

MIT. 결산 그림의 제목 글꼴은 [Black Han Sans](https://github.com/zesstype/Black-Han-Sans)(SIL OFL 1.1, `web/bhs-OFL.txt`)입니다. Meta, Threads, Google, Anthropic, OpenAI와 관계없는 개인 프로젝트입니다.
