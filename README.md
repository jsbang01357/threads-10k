# 쓰레드 1만

내 쓰레드 기록을 스스로 모아, 팔로워 1만 명까지 무엇을 하면 좋을지 알려 주는 개인용 웹앱입니다. 내 Cloudflare 계정에 설치하므로 기록은 나만 갖습니다.

<p>
<img src="docs/today.png" width="250" alt="오늘 화면. 팔로워 수와 지금 가장 도움이 되는 일, 올릴 글이 보인다">
<img src="docs/road.png" width="250" alt="1만 화면. 하루에 올리는 글과 답글 수를 바꾸면 언제 닿는지 계산한다">
<img src="docs/network.png" width="250" alt="관계망 화면. 댓글을 자주 단 사람일수록 가운데에 가깝다">
</p>

차례로 `오늘`, `1만`, `관계망` 화면입니다. 사진 속 계정과 숫자는 모두 지어낸 것입니다.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/jsbang01357/threads-10k)

## 할 수 있는 일

| 화면 | 하는 일 |
|---|---|
| 오늘 | 지금 가장 도움이 되는 일, 올릴 글, 답할 댓글을 한곳에 |
| 이슈 | 한국에서 뜨는 검색어를 30분마다 받아 내 관심 말과 닿은 것을 먼저 보여 줌 |
| 답글 | 답하지 않은 댓글과 잘 퍼진 내 답글 |
| 글감 | 떠오른 이야기 적기, 올릴 날 정하기, 올리기 전 점검 |
| 1만 | 하루에 올리는 수를 바꿔 보며 언제 닿는지 계산, 지난주와 비교, 이어 쓸 글 |
| 성과·관계망·실험 | 글마다 새 팔로워 추정, 자주 오는 사람, 두 방식 견주기 |
| 휴대폰 알림 | 글이 퍼질 때, 올릴 시각, 관심 말이 이슈로 떴을 때 알려 줌. 아이폰은 홈 화면에 추가해야 켤 수 있음 |
| 내 AI 연결 | Claude 같은 AI가 내 성적을 읽고 글감을 담아 줌(MCP) |

글을 올리거나 답글을 다는 기능은 없습니다. 읽기 권한만 쓰고, 올리는 일은 직접 합니다.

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

- 토큰 붙여 넣기: 앱의 Threads 설정에서 내 계정의 토큰을 만들어 `설정 → 쓰레드 연결`에 넣습니다. 혼자 쓸 때 가장 빠릅니다
- 연결 단추 쓰기: 앱의 Threads 설정에 있는 앱 아이디와 시크릿을 아래 명령으로 넣고, OAuth 리디렉션 주소에 `https://내주소/connect/done`을 등록합니다. 친구와 함께 쓸 때 편합니다

```bash
npx wrangler secret put THREADS_APP_ID
```

```bash
npx wrangler secret put THREADS_APP_SECRET
```

토큰은 암호화해 보관하고 60일이 되기 전에 스스로 늘립니다. 토큰과 시크릿은 다른 사람에게 보내거나 커밋하지 마세요.

## 3. 내 AI 연결하기

ChatGPT, Claude처럼 로그인 창을 띄우는 AI는 주소만 넣으면 됩니다. 이 사이트의 허락 화면이 열리고, `허락하기`를 누르면 연결됩니다.

- 주소: `https://내주소/mcp`
- 인증 방식: OAuth. 아이디와 시크릿 칸은 비워 둡니다

| AI | 주소를 넣는 곳 |
|---|---|
| ChatGPT | 컴퓨터 웹에서 [플러그인 화면](https://chatgpt.com/plugins) → 더하기 → `Add custom MCP server` → `Server URL` → `Create as a plugin`. 만든 뒤 설치하고 대화에서 `@`로 고릅니다 |
| Claude | [커넥터 화면](https://claude.ai/customize/connectors) → `Add` → `Add custom connector` → 추가한 뒤 `Connect` |
| Perplexity | `Plugins` → `Add custom` → `Add MCP connector` → `Remote` |
| Mistral | `Connectors` → `+ Add Connector` → `Custom MCP Connector` |
| Grok | [커넥터 화면](https://grok.com/connectors) → `New Connector` → `Custom` |

터미널에서 쓰는 AI는 명령 두 줄로 연결합니다.

```bash
claude mcp add --transport http threads https://내주소/mcp
```

```bash
claude mcp login threads
```

```bash
codex mcp add threads --url https://내주소/mcp
```

```bash
codex mcp login threads
```

Gemini CLI는 아래 명령을 넣은 뒤 Gemini 안에서 `/mcp auth threads`를 입력합니다.

```bash
gemini mcp add --transport http threads https://내주소/mcp
```

로그인 창이 없는 앱에는 `설정 → 내 AI 연결`에서 만든 접속 키를 `Authorization: Bearer 접속키` 헤더로 넣습니다.

연결한 AI는 설정에 모두 보이고, `끊기`를 누르면 바로 읽지 못합니다. AI가 할 수 있는 일은 기록 읽기와 글감 담기뿐입니다. AI가 읽은 내용은 그 AI를 만든 회사로 전해집니다.

메뉴 이름은 2026년 12월에 각 회사 안내에서 확인한 것이라 바뀔 수 있습니다. 요금제나 지역에 따라 메뉴가 없을 수도 있습니다.

## 4. 친구와 함께 쓰기

`설정 → 함께 쓰는 친구`에서 일회용 초대 주소를 만들어 보냅니다. 기록은 사람마다 따로 보관하고 서로 볼 수 없습니다. 다만 설치한 사람은 자기 Cloudflare 저장소를 다룰 수 있으니, 친구에게 그 점을 알려 주세요.

- 친구의 쓰레드 계정도 내 앱의 Threads Tester로 초대해야 연결됩니다
- 친구의 토큰을 메신저로 받지 마세요. Meta [플랫폼 약관](https://developers.facebook.com/terms/)은 접근 토큰을 주고받는 것을 제한합니다. 친구가 직접 연결 단추를 누르는 편이 안전합니다
- 누구나 가입하는 서비스로 열려면 Meta의 앱 심사가 필요합니다. 이 앱은 그런 용도로 만들지 않았습니다

## 비밀번호를 잊었을 때

```bash
npm run reset-login -- https://내주소
```

## 내 컴퓨터에서 먼저 보기

`.dev.vars.example`을 `.dev.vars`로 복사해 비밀번호를 바꾼 뒤 실행합니다.

```bash
npm run dev
```

```bash
npm test
```

## 숫자를 읽을 때

- 글마다 새 팔로워는 추정입니다. 쓰레드가 알려 주지 않아, 같은 시간에 늘어난 사람을 조회수가 늘어난 비율로 나눕니다
- 1만 명까지 걸리는 날은 지금까지의 평균으로 셈한 값입니다. 많이 올리면 글 하나의 힘이 줄 수 있습니다
- 뜨는 이슈는 구글 트렌드가 공개한 한국 급상승 검색어입니다. 쓰레드 안의 순위는 공식 API로 받을 수 없어, 쓰레드 검색을 여는 단추를 두었습니다
- 앱 통계의 하루는 미국 서부 시각으로 끊겨 한국 시각 오후 5시(여름 4시)에 바뀝니다

## 구조

| 파일 | 역할 |
|---|---|
| `hosted/worker.js` | 주소마다 할 일을 나눔 |
| `hosted/auth.mjs` | 로그인, 초대, 접속 키, 토큰 잠그기 |
| `hosted/home.mjs` | 사람마다 따로 있는 저장소 |
| `hosted/collect.mjs`, `hosted/trends.mjs` | 쓰레드 기록과 뜨는 이슈 모으기 |
| `hosted/mcp.mjs`, `hosted/tools.mjs` | AI가 쓰는 도구 |
| `hosted/link.mjs` | 쓰레드 공식 로그인 |
| `hosted/push.mjs`, `web/sw.js` | 알릴 일 고르기와 휴대폰 알림. 푸시 서버에는 내용을 보내지 않음 |
| `web/analytics.mjs`, `web/coach.mjs` | 지표와 조언 계산 |
| `web/app.js`, `web/map.js` | 화면과 관계망 지도 |
| `config.json` | 처음 목표와 소재. 사람마다 설정에서 바꿀 수 있음 |

## 라이선스

MIT. Meta, Threads, Google, Anthropic과 관계없는 개인 프로젝트입니다.
