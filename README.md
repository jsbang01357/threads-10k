# Threads 10k

English | [한국어](README.ko.md)

**Self-hosted Threads MCP server & growth analytics on Cloudflare Workers Free Tier ($0/mo).**

Automatically collects your Threads posts, hourly insights, and full reply history (thousands of past replies) every 10 minutes into your own Cloudflare D1 database, then exposes **20 MCP tools + 5 prompts** over **stateless OAuth 2.1 + Streamable HTTP** so Claude, ChatGPT, Codex, Gemini CLI, and Antigravity can audit your growth, mine forgotten replies for post ideas, and learn your real writing voice. Read-only Threads API — no auto-posting, no scraping.

[Activity Grass Generator](https://threads.jisong.dev/grass?lang=en) · [Live Demo (EN)](https://threads.jisong.dev/demo?lang=en) · [Writing Editor](https://threads.jisong.dev/explore?lang=en) · [SDK Playground](https://threads.jisong.dev/dev?lang=en) · [npm SDK](https://www.npmjs.com/package/threads-10k-sdk) · [AI Setup Guide](docs/ai.md) · [Tool Reference](docs/tools.md)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/jsbang01357/threads-10k)

<p>
<img src="docs/today.en.png" width="250" alt="Today screen: follower goal, today's recommended post and why it was picked">
<img src="docs/road.en.png" width="250" alt="10K screen: change posts and replies per day to see when you would reach your goal">
<img src="docs/network.en.png" width="250" alt="People screen: a map where the most frequent repliers sit closest to you">
</p>

<p>
<img src="docs/grass.png" width="520" alt="GitHub README Threads activity graph SVG generated from synthetic data">
</p>

*Screenshots show the real app with fictional data. The whole app works in English and Korean: it follows your browser language, and you can switch in Settings. Try the [live demo](https://threads.jisong.dev/demo?lang=en) without signing in. App v4.7, npm SDK v3.0.0, see [UPDATES.md](UPDATES.md).*

---

## Why self-host this?

- **$0/mo on Cloudflare Free Tier**: Runs on Cloudflare Workers + D1 + Durable Objects with zero runtime dependencies (~5ms CPU per cron cycle). Your data stays in your own Cloudflare account.
- **Remote MCP with stateless OAuth 2.1**: Supports Streamable HTTP MCP (`2026-07-28`, `2025-11-25`, `2025-06-18`, `2025-03-26`), PKCE (`S256`), dynamic client registration, rotating refresh tokens, and Bearer API keys. Works out of the box with Claude, ChatGPT (Web & Desktop), Codex, Claude Code, Gemini CLI, and Antigravity.
- **Full reply mining & voice learning**: Backfills your entire outgoing reply history (300 replies per 10 min) and tracks views/likes so AI can uncover buried stories, recurring themes, and your actual writing style — with automatic overlap checks against past posts and drafts.
- **Follower attribution (v4.1)**: Estimates which posts and replies brought followers. Pick your Meta export zip in Settings to use real follow times. The zip is read in your browser, and only hourly counts are stored.
- **Daily decision engine (v4.0)**: Picks one draft for today based on past topic performance, flags spreading posts with unanswered questions, sets a daily reply budget so you stop doom-replying, and gives a weekly review with one concrete change.
- **Multi-user friend isolation & GitHub activity grass**: Invite friends with one-time links (each user gets an isolated Durable Object) and embed an auto-updating SVG activity graph in your GitHub README.
- **Threads recap (v4.7)**: Turn a year or a month into 1080×1350 images: posts sized by views, replies as dots, active hours, favorite words, follower growth, and a thank-you. Drawn in your browser and saved as PNG.
- **Read-only by design**: Uses only `threads_basic`, `threads_manage_insights`, and `threads_read_replies`. Never auto-posts, never auto-replies, and never scrapes Threads.

---

## Quickstart (3 Steps)

### Prerequisites

- A Cloudflare account (free tier is enough for personal use)
- Node.js 22.15+
- A public Threads account
- A Meta Developer account (created in Step 2)

### 1. Deploy to Cloudflare

Click **Deploy to Cloudflare** above, or clone and deploy from your terminal:

```bash
npm install
npx wrangler login
npm run deploy
```

The first deploy creates your D1 database and prints your Worker URL (e.g., `https://threads-10k.<subdomain>.workers.dev`).

Next, generate a strong secret and save it as `PASSWORD`. This acts as both your initial login password and the encryption key for stored Threads tokens — save it in a password manager (changing it later requires re-setting your password and re-linking Threads):

```bash
openssl rand -base64 24
npx wrangler secret put PASSWORD
```

Open your deployed URL, sign in with username `me` and your `PASSWORD`, then update your username and password under **More → Settings**.

### 2. Connect the Threads API

1. Sign in at [Meta for Developers](https://developers.facebook.com/) (complete [developer registration](https://developers.facebook.com/documentation/development/register) if it is your first time).
2. Open [My Apps](https://developers.facebook.com/apps) and [create a Threads app](https://developers.facebook.com/documentation/development/create-an-app/threads-use-case).
3. Add these three read-only permissions: `threads_basic`, `threads_manage_insights`, `threads_read_replies`.
4. Go to **App roles → Roles → Add People** and invite your Threads account as a **Threads Tester**.
5. Accept the invitation in Threads under [Account Settings](https://www.threads.com/settings/account) → **Website permissions**.

Then connect via either method:

- **Paste a token (fastest for solo use)**: Generate a user token in your Meta App's Threads settings and paste it on the **Today** screen or under **Settings → Threads Connection**.
- **Official OAuth connect button (best when inviting friends)**: Register `https://<your-domain>/connect/done` as an OAuth redirect URI in Meta App Threads settings and store your app credentials:

```bash
npx wrangler secret put THREADS_APP_ID
npx wrangler secret put THREADS_APP_SECRET
```

Tokens are encrypted at rest and automatically refreshed before the 60-day expiry. Never share or commit tokens or secrets.

### 3. Connect Your AI (MCP)

Use your single remote MCP endpoint (also shown under **Settings → Connect AI**):

```text
https://<your-domain>/mcp
```

When your AI client opens the authorization screen, click **Allow**. For full client-by-client instructions, Bearer API keys, and troubleshooting, see the **[AI Setup Guide](docs/ai.md)**.

- **Claude (Web / Desktop / Mobile)**: Open [Connectors](https://claude.ai/customize/connectors) → **Add → Add custom connector** → paste `https://<your-domain>/mcp` → **Connect**.
- **Claude Code**:
  ```bash
  claude mcp add --transport http threads https://<your-domain>/mcp
  claude mcp login threads
  ```
- **ChatGPT Web**: Open [Plugins](https://chatgpt.com/plugins) → **+ → Add custom MCP server** → paste URL → select **OAuth** → **Create as a plugin**, then select with `@` in a new chat.
- **ChatGPT Desktop**: **Settings → MCP servers → Add server** → **Streamable HTTP** → paste URL → **Restart** → **Authenticate**.
- **Codex**:
  ```bash
  codex mcp add threads_10k --url https://<your-domain>/mcp
  codex mcp login threads_10k
  ```
- **Gemini CLI**:
  ```bash
  gemini mcp add --transport http threads https://<your-domain>/mcp
  # then inside Gemini run: /mcp auth threads
  ```
- **Antigravity**: Add to `~/.gemini/config/mcp_config.json`, then authenticate under **Plugins → Installed → MCP Servers**:
  ```json
  {
    "mcpServers": {
      "threads": {
        "url": "https://<your-domain>/mcp"
      }
    }
  }
  ```

---

## Example Prompts to Try

**Growth Audit (Followers over Views)**
```text
Analyze my Threads account over the last 30 days. Focus on new follower conversion rather than raw views, and tell me what to change next week.
```

**Full Reply History Analysis**
```text
Read through my full reply history using list_replies. Tell me how many replies you actually read, my coverage rate, recurring themes, and how my writing style shows up in replies.
```

**Mine 30 Post Ideas from Forgotten Replies**
```text
Mine 30 standalone post ideas from my past replies — include low-view replies too, and filter out anything that overlaps with my published posts or existing drafts.
```

**Find Hidden Gems**
```text
Find 20 low-view replies that have original stories, strong humor, or sharp insights worth turning into standalone posts.
```

**Extract Your Writing Voice Guide**
```text
Analyze my published posts and replies to create a concise writing-voice guide (sentence length, humor patterns, openings, and what to avoid), then draft a post in that voice.
```

**Weekly Review**
```text
Run my weekly Threads review using get_today_plan and get_growth_report. Give me 3 bullets: numbers, what worked vs. what didn't, and one concrete change for next week.
```

---

## 20 MCP Tools & 5 Prompts

17 tools are read-only; only `save_idea`, `update_idea`, and `star_idea` write to your draft queue (and never publish to Threads). See the **[Tool Reference](docs/tools.md)** for full schemas, parameters, and built-in prompts (`find_ideas`, `weekly_review`, `polish_draft`, `mine_reply_ideas`, `learn_voice`).

| Tool | Purpose |
|---|---|
| `get_today_plan` | Today's recommended draft, spreading-post follow-up, daily reply budget, and weekly review |
| `get_growth_report` | Period-over-period (7/28/90d) observed 1/6/24/72h views, format breakdown, and reader retention |
| `get_status` | Follower count, goal pace, weekly comparison, and reply collection coverage |
| `list_posts` | Published posts with metrics, sortable by recency, views, estimated followers, or comment rate |
| `get_post` | Full post text, hourly view curve, and all replies |
| `compare_formats` | Performance medians by opening style, length, tone, media, topic, and posting hour |
| `list_comments` | Incoming comments on your posts (unanswered by default, or full-history keyword/question search) |
| `list_replies` | Cursor-paginated reader for your entire outgoing reply history (`compact` mode for bulk reading) |
| `search_replies` | Keyword and phrase search across all your outgoing replies (including low-view/unmeasured) |
| `get_reply_context` | Original post, parent comment, follow-up replies, and linked drafts for a single reply |
| `get_reply_stats` | Activity by month/week/day/hour, view percentiles (top 1/5/10%), and length breakdown |
| `find_reply_idea_candidates` | Curated reply candidates across 7 modes (`balanced`, `hidden_gems`, `short_humor`, `unexplored`, etc.) |
| `check_idea_overlap` | Bigram overlap check against all published posts, saved drafts, and already-mined replies |
| `list_best_replies` | Top outgoing replies on other people's posts (300+ views) |
| `list_trends` | Google Trends rising topics in Korea matched against your configured interests |
| `list_ideas` | Saved drafts filtered by status and topic with cursor pagination |
| `check_draft` | Pre-publish check: 500-char limit, placeholders, muted words, similarity to past posts |
| `update_idea` | Edit a saved draft or change its status |
| `star_idea` | Give waiting drafts a yellow (starred) or green (promising) star, or remove it |
| `save_idea` | Save an approved draft to your queue with optional `reply_ids` provenance (never posts to Threads) |

---

## Standalone SDK & CLI (`threads-10k-sdk`)

Want just the analytics engine without deploying the dashboard? Install the zero-dependency ESM + TypeScript SDK (works in Node 22.15+ and browsers, no API key required):

```bash
npm install threads-10k-sdk
npx threads-10k inbox --sample --explain
npx threads-10k simulate --mode retry
```

Try it locally without installing anything via the repo's built-in demos:

```bash
npm run demo
npm run ideas
```

See **[sdk/README.md](sdk/README.md)**, the **[SDK Playground](https://threads.jisong.dev/dev?lang=en)**, and [examples/reply-to-post](examples/reply-to-post/README.md) for details.

---

## Privacy, Security & Non-Goals

- **Self-hosted ownership**: All records live in your own Cloudflare D1 / Durable Objects. Tokens are AES-GCM encrypted; passwords and API keys are stored hashed.
- **Prompt-injection boundary**: External comments and trend headlines are explicitly labeled as untrusted data in MCP responses.
- **AI data boundary**: When you connect an AI client via MCP, data read by that client is sent to that AI provider. This app does not call any third-party AI API on its own. Revoke any connection immediately under **Settings**.
- **Read-only non-goals**: No auto-posting, no auto-replying, no auto-following, and no browser scraping.

---

## Local Development, Updating & Inviting Friends

### Local Development

Copy `.dev.vars.example` to `.dev.vars`, set a local password, and run:

```bash
npm run dev
npm test
```

### Updating

Pull the latest files and redeploy — existing data is preserved and only new tables/indexes are added:

```bash
npm run deploy
```

Then refresh tools in your AI client (ChatGPT Web: **Refresh**; ChatGPT Desktop / Antigravity: **Restart**; Claude: reconnect if new tools don't appear).

### Inviting Friends

Generate a one-time invite link under **Settings → Friends**. Each friend gets an isolated Durable Object storage that other users cannot read. Add each friend's Threads account as a **Threads Tester** in your Meta App and have them connect via the OAuth button (never send access tokens over chat).

### Troubleshooting

- **Forgot password**: Run `npm run reset-login -- https://<your-domain>` to generate a 24-hour one-time reset link.
- **401 from AI client**: Re-authenticate via OAuth or generate a new Bearer key under **Settings → Connect AI**.
- **Missing old replies / blank views**: Backfill collects 300 replies and measures ~30 reply insights per 10 minutes (a 5,000-reply history takes a few hours to collect and ~1 day to measure). Unmeasured views are `null`, never `0`.
- **Architecture & Credits**: See [Tool Reference → File Structure](docs/tools.md#file-structure), [Open-Source Credits](docs/credits.md), and [Contributing](CONTRIBUTING.md).

## License

MIT. Recap headings use [Black Han Sans](https://github.com/zesstype/Black-Han-Sans) (SIL OFL 1.1, `web/bhs-OFL.txt`). Independent personal project — not affiliated with Meta, Threads, Google, Anthropic, or OpenAI.
