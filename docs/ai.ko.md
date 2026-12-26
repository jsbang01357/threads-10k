# AI 연결 안내

[English](ai.md) | 한국어

내 AI가 이 사이트의 기록을 읽게 하는 방법입니다. 메뉴 이름은 2026년 12월에 각 회사의 공식 안내에서 확인했습니다. 앱 버전, 요금제, 지역, 회사 계정의 관리자 설정에 따라 메뉴가 다르거나 없을 수 있습니다.

## 시작하기 전에

1. [설명서](../README.ko.md)의 2단계대로 쓰레드를 연결합니다
2. `더보기 → 설정 → 내 AI 연결`에서 내 주소를 복사합니다. `https://내주소/mcp`처럼 끝에 `/mcp`가 붙습니다

연결하는 방식은 둘입니다.

| 방식 | 어떻게 | 언제 |
|---|---|---|
| 로그인(OAuth) | 주소만 넣으면 이 사이트의 허락 화면이 열림 | ChatGPT 웹, Claude처럼 로그인 창을 띄우는 앱. 키를 다루지 않아 이쪽을 권함 |
| 접속 키 | 설정에서 만든 키를 앱에 넣음 | 로그인 창을 띄우지 못하는 앱, 스크립트 |

어느 쪽이든 설정의 목록에 보이고, `끊기`를 누르면 바로 막힙니다. 한 사람이 10개까지 연결할 수 있습니다.

## ChatGPT 웹

공식 안내: [Connect and test your plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt), [인증](https://developers.openai.com/plugins/build/auth)

1. 컴퓨터의 웹 브라우저에서 [플러그인 화면](https://chatgpt.com/plugins)을 엽니다
2. 더하기 단추를 누르고 `Add custom MCP server`를 고릅니다
3. 이름과 설명을 적고, `Connection`에 `https://내주소/mcp`를 넣습니다
4. 인증은 OAuth를 고릅니다. 아이디와 시크릿 칸이 보이면 비워 둡니다
5. 위험 안내를 읽고 `I understand and want to continue`를 누릅니다
6. `Create as a plugin`을 누르고, 찾은 도구 18개를 확인합니다
7. 만든 플러그인을 설치하고, 이 사이트가 열리면 `허락하기`를 누릅니다
8. 새 대화에서 `@`를 눌러 플러그인을 고르고 "내 댓글에서 글감 3개 찾아 줘"라고 말해 봅니다

사이트를 업데이트했으면 플러그인 화면에서 연결을 열고 `Refresh`를 누른 뒤 새 대화를 시작합니다. 새로 받지 않으면 예전 도구만 보입니다.

공식 안내에는 접속 키를 붙여 넣는 방법이 나오지 않습니다. 웹에서는 로그인 방식으로 연결하세요.

## ChatGPT 데스크톱 앱

공식 안내: [Model Context Protocol](https://learn.chatgpt.com/docs/extend/mcp)

1. `Settings`에서 `MCP servers`를 열고 `Add server`를 누릅니다
2. 이름을 적고 `Streamable HTTP`를 고른 뒤 `https://내주소/mcp`를 넣습니다
3. 저장하고 `Restart`를 누릅니다
4. 목록에 `Authenticate`가 보이면 누르고, 이 사이트가 열리면 `허락하기`를 누릅니다
5. 대화창에 `/mcp`를 입력해 연결됐는지 봅니다

사이트를 업데이트했으면 `MCP servers`에서 `Restart`를 누릅니다. 데스크톱 앱의 설정은 ChatGPT 웹에 옮겨지지 않습니다. 웹에서도 쓰려면 위의 순서로 따로 연결합니다.

## Codex

데스크톱 앱, Codex CLI, 편집기 확장은 `~/.codex/config.toml`을 함께 씁니다. 한 곳에서 연결하면 다른 곳에서도 보입니다.

로그인으로 연결할 때는 두 줄이면 됩니다.

```bash
codex mcp add threads_10k --url https://내주소/mcp
```

```bash
codex mcp login threads_10k
```

접속 키로 연결할 때는 설정 파일에 키가 든 환경변수의 이름만 적습니다. 키 자체는 적지 않습니다.

```toml
[mcp_servers.threads_10k]
url = "https://YOUR_DOMAIN/mcp"
bearer_token_env_var = "THREADS_10K_API_KEY"
```

터미널에서 쓸 때는 아래 명령을 실행하고 키를 붙여 넣은 뒤 Enter를 누릅니다. 키가 화면과 명령 기록에 남지 않습니다. 그 터미널에서 Codex를 켭니다.

```bash
read -rs THREADS_10K_API_KEY && export THREADS_10K_API_KEY
```

데스크톱 앱은 터미널에서 정한 환경변수를 읽지 못할 수 있습니다. 그럴 때는 로그인 방식을 씁니다.

## Claude

웹과 데스크톱, 휴대폰 앱:

1. [커넥터 화면](https://claude.ai/customize/connectors)에서 `Add`, `Add custom connector`를 누릅니다
2. `https://내주소/mcp`를 넣고 계속합니다. 로그인 방식은 OAuth입니다
3. `Connect`를 누르고, 이 사이트가 열리면 `허락하기`를 누릅니다

Claude Code:

```bash
claude mcp add --transport http threads https://내주소/mcp
```

```bash
claude mcp login threads
```

## 다른 AI

| AI | 주소를 넣는 곳 |
|---|---|
| Perplexity | `Plugins` → `Add custom` → `Add MCP connector` → `Remote` |
| Mistral | `Connectors` → `+ Add Connector` → `Custom MCP Connector` |
| Grok | [커넥터 화면](https://grok.com/connectors) → `New Connector` → `Custom` |

Gemini CLI는 아래 명령을 넣은 뒤 Gemini 안에서 `/mcp auth threads`를 입력합니다.

```bash
gemini mcp add --transport http threads https://내주소/mcp
```

그 밖에 원격 MCP 서버(Streamable HTTP)와 OAuth를 받는 앱은 같은 주소로 연결합니다.

## 접속 키 만들기

1. `더보기 → 설정 → 내 AI 연결`에서 `로그인 창이 없는 앱은 접속 키로`를 엽니다
2. 어디에 쓸 키인지 적고 만듭니다. 키는 이때 한 번만 보입니다
3. 앱에는 `Authorization: Bearer 접속키` 헤더로 넣습니다

키를 주소 뒤에 붙이지 마세요. 이 사이트는 주소에 든 키를 받지 않습니다. 키가 새었다면 설정에서 `끊기`를 누르고 새로 만듭니다.

## 연결이 되지 않을 때

[MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector)로 주소가 살아 있는지 볼 수 있습니다.

```bash
npx @modelcontextprotocol/inspector@latest
```

- `401`: 로그인하지 않았거나 키가 지워졌습니다. 다시 로그인하거나 새 키를 넣습니다
- 도구가 0개: 주소 끝의 `/mcp`를 확인합니다
- 새 도구가 없음: `Refresh`나 `Restart`로 도구 목록을 새로 받고 새 대화를 시작합니다
- 허락 화면에서 멈춤: AI에서 연결을 지우고 다시 추가합니다

## 로그인 방식이 하는 일

- 허락하기를 눌러야 연결이 생깁니다. 교환권은 2분 동안 한 번만 쓸 수 있습니다
- 이용권은 하루 뒤 끝나고, AI 앱이 갱신표로 새것을 받습니다. 갱신표도 쓸 때마다 바뀝니다. 이미 쓴 갱신표가 나중에 다시 오면 새어 나간 것으로 보고 연결을 끊습니다
- 90일 동안 쓰지 않으면 연결이 끝납니다. 직접 만든 접속 키는 끊을 때까지 씁니다
- AI는 연결을 허락한 사람의 기록만 읽습니다. 쓸 수 있는 것은 글감 담기 하나입니다
