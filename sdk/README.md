# Threads 10k SDK

Turn local JSON into an inbox, a reader report or a writing queue. ESM, TypeScript declarations, Node 22.15+ and modern browsers. No runtime dependencies, tokens or network calls. The mock server listens on loopback only.

[npm](https://www.npmjs.com/package/threads-10k-sdk) · [Playground](https://threads.jisong.dev/dev?lang=en) · [한국어 실험실](https://threads.jisong.dev/dev) · [Source](https://github.com/jsbang01357/threads-10k)

~~~sh
npm install threads-10k-sdk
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

## Input & Output

Edit synthetic JSON in the Playground, map custom column names, and export both results and code. The browser Playground supports files up to 5 MB and 5,000 rows per table — use the local CLI for larger exports. Keep outputs, backups, and full graphs containing usernames or raw text private. When filing a bug report, run the synthetic inbox reproduction test first.

- `me` is your username; `now`, `ts`, and `at` are UTC epoch seconds. IDs must be unique strings per table. Observed `0` views and unmeasured `null` views are distinct.
- `posts[]` holds your posts (`id`, `ts`, `text`). `replies[]` holds incoming comments and your answers (`id`, `post_id`, `parent_id`, `username`, `text`, `ts`). Top-level comments have `parent_id === post_id`. Renamed accounts may be counted separately.
- `outgoing[]` holds replies you wrote (`id`, `text`, `views`). `previous[]` lists prior texts to exclude; `limit` is candidate count `1–20`. `snapshots[]` holds `post_id`, `at`, `views`.
- `convert(raw, { id: "commentId", ts: "createdAt" })` renames table columns without altering values. `fromExport(raw, now)` extracts the required columns from a Threads 10k 2.2+ export JSON (raw Meta archives must be mapped manually). Default reference time is current execution time.
- `analyze(recipe, raw, { mapping, now, explain: true })` auto-detects Threads 10k exports and returns `value` + `scope`. `partial: true` marks incomplete data (`null` means unknown). Inbox results include `rows` with exclusion reasons and matched answer IDs. Incomplete inputs may miss real answers.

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

## Fork & Example ZIP

From the repository root, run `npm run sdk`, `npm run sdk:test`, and `npm run sdk:pack`. Source modules live in `web/` and built output goes to `sdk/dist/`. The GitHub release example ZIP includes prebuilt modules — unzip it and run `node example.mjs`, `node --test check.test.mjs`, and `node cli.mjs --help` inside `package/`. Fork the full repository to self-host the dashboard and remote MCP server on Cloudflare Workers.
