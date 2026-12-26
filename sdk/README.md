# Threads 10k SDK

Turn local JSON into an inbox, a reader report or a writing queue. ESM, TypeScript declarations, Node 22.15+ and modern browsers. No runtime dependencies, tokens or network calls. The mock server listens on loopback only.

[Playground](https://threads.jisong.dev/dev?lang=en) · [한국어 실험실](https://threads.jisong.dev/dev) · [Source](https://github.com/jsbang01357/threads-10k)

~~~sh
npm install https://github.com/jsbang01357/threads-10k/releases/download/v3.0.0/threads-10k-sdk-3.0.0.tgz
npx threads-10k inbox --sample --explain
~~~

~~~js
import { inbox, analyze } from 'threads-10k-sdk';
import { sample } from 'threads-10k-sdk/sample';

const data = sample(true);
console.log(inbox(data));                 // r1 has no answer in this sample
data.replies[2].parent_id = 'r1';
console.log(inbox(data));                 // now r2 remains
console.log(analyze('inbox', data, { explain: true }));
~~~

## 입력과 결과

Playground에서 가상 JSON을 고쳐 보고, 열 이름을 맞춰 변환한 뒤 결과와 코드를 따로 저장하세요. 화면은 파일 5 MB, 표마다 5,000행까지 지원합니다. 큰 파일은 로컬 CLI로 실행하세요. 이름과 원문이 담기는 결과, 백업, 그래프는 비공개로 보관하세요. 버그 제보에는 질문함에서 만든 합성 테스트를 먼저 실행해 보고 쓰세요.

- `me`는 작성자명이고 `now`, `ts`, `at`은 UTC 초입니다. ID는 표마다 고유한 문자열입니다. 조회수 0과 미측정 null은 다릅니다.
- `posts[]`는 내 글로 id, ts, text를 담습니다. `replies[]`는 받은 댓글과 내가 단 답변으로 id, post_id, parent_id, username, text, ts를 담습니다. 최상위 댓글은 parent_id가 post_id와 같습니다. 이름이 바뀌면 다른 계정으로 집계될 수 있습니다.
- `outgoing[]`은 내가 쓴 댓글로 id, text, views를 담습니다. `previous[]`는 제외할 이전 본문, `limit`은 후보 수 1~20입니다. `snapshots[]`는 post_id, at, views를 담습니다.
- `convert(raw, { id: "commentId", ts: "createdAt" })`는 표의 열 이름을 바꿉니다. 이름만 바꾸며 값은 그대로입니다. `fromExport(raw, now)`는 Threads 10k 2.2 백업의 필요한 열을 골라냅니다. Meta 원본 아카이브는 직접 매핑해야 합니다. 백업의 기준 시각은 기본적으로 실행 시각입니다.
- `analyze(recipe, raw, { mapping, now, explain: true })`는 백업을 자동 인식합니다. value와 scope에 결과와 입력 범위가 들어갑니다. partial이 true면 일부 자료이고 null이면 수집 상태를 모릅니다. 질문함은 rows에 제외 사유와 찾은 답변 ID도 담습니다. 입력이 불완전하면 실제 답변이 빠질 수 있습니다.

| Function | Use |
| --- | --- |
| inbox / explainInbox | Direct questions in the last 7×24h without a visible direct answer. Heuristic based on question marks, length and links. |
| returning | Distinct authors on multiple dates and posts in 28 Korean calendar days. Aggregate only. |
| ideas | Rank outgoing replies by variety and low views. Exclude used IDs and matching normalized phrases. |
| network | Weighted author → parent edges, nodes and missing parent count. Full graph contains usernames. |
| growth | Closest observation within ±1h of post age 24h. Includes timestamp and signed offset in seconds. |
| style | Code point length, question marks, multiline posts and normalized text counts. |
| overlap / alike | Draft vs. posts followed by previous texts. Bigram similarity, independent of meaning. |

## CLI and fixtures

~~~sh
npx threads-10k convert backup.json --now 1798167600 > input.json
npx threads-10k inbox input.json --explain
npx threads-10k network < input.json
npx threads-10k ideas custom.json --map columns.json
npx threads-10k simulate --mode retry
npx threads-10k mock --port 8788 --size 175 --mode failure
~~~

The last command serves synthetic GET responses at `http://127.0.0.1:8788/p1/conversation?limit=100`. Follow the relative paging.next URL. The mock also accepts /p1/replies and the optional /v1.0 prefix. Modes are ok, expired (401), rate (429), retry (one 429 after the first page), failure (503 after page one). This is a small test fixture. It never calls Meta. The simulator models one immediate retry without a real wait.

~~~js
import { createMock, simulate } from 'threads-10k-sdk/mock';
const request = createMock({ size: 175 });
const first = await (await request('/p1/conversation')).json();
const second = await (await request(first.paging.next)).json();
console.log(first.data.length, second.data.length); // 100 75
console.log(await simulate({ mode: 'retry' }));
~~~

## Browser components

~~~js
import { network } from 'threads-10k-sdk';
import { sample } from 'threads-10k-sdk/sample';
import { graph } from 'threads-10k-sdk/graph';
import { draftCard } from 'threads-10k-sdk/cards';
document.body.append(graph(network(sample(true))));
const card = draftCard('Hello from my app', 1, true);
if (card) document.body.append(card);
~~~

SVG previews show the first 40 nodes by default. The PNG canvas is 1080×1350, with three themes. A draft too long for the card returns null. For personal reader summaries, check group sizes and data completeness before sharing. Font sizing adapted from Dun-sin/Threstagram under MIT. License included in cards.mjs.

## 포크와 예제 ZIP

저장소 루트에서 `npm run sdk`, `npm run sdk:test`, `npm run sdk:pack`을 실행하세요. 원본은 web 폴더에 있습니다. sdk/dist는 빌드 결과물입니다. 릴리스의 예제 ZIP은 빌드된 모듈을 포함합니다. 압축을 풀고 package 폴더에서 `node example.mjs`, `node --test check.test.mjs`, `node cli.mjs --help`를 실행하세요. GitHub에 공개한 앱 전체를 포크하면 개인 대시보드와 MCP도 함께 쓸 수 있습니다.
