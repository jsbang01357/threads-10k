# Tool Reference

English | [한국어](tools.ko.md)

Complete reference for the 20 MCP tools, 5 built-in prompts, and project file structure. Your AI client selects tools automatically — use this page when tuning prompts or inspecting parameters.

---

## Daily Plan & Growth Reports

### `get_today_plan`
No arguments. Returns today's recommended draft (and reasoning based on past topic performance), any spreading post with unanswered questions to prioritize, your daily reply budget, and the weekly review (what worked + one change for next week).

### `get_growth_report`
Compares a recent window (`current`) against the immediately preceding window (`previous`), excluding today (KST).
- `days`: `7`, `28` (default), or `90`.
- `exposure`: `eligible` = mature posts past each checkpoint (1h/6h/24h/72h); `n` = posts with observed snapshots; `median` = observed median views (missing points are never filled).
- `content`: 24-hour observed view medians grouped by style, length, media, line breaks, emoji, and posting interval.
- `returning` / `retained`: Accounts commenting on multiple days and multiple posts within the window / retained across both windows. No raw text or usernames are exported.

### `get_status`
No arguments. Returns follower count, goal pace, weekly comparison, reply collection coverage, active nudges, and configured interests/topics.

---

## Posts, Formats & Incoming Comments

### `list_posts`
Lists your published posts and metrics.
- `sort`: `recent` (default), `views`, `followers`, or `comments`.
- `query`: Substring filter on post text.
- `days`: Restrict to the last N days.
- `limit`: 1–50 (default 15).

### `get_post`
Full post text, 1/6/24/72h view curve, format features, and up to 150 replies.
- `id` (required): Post ID from `list_posts`.

### `compare_formats`
No arguments. Compares median views, estimated new followers, and comment rates across title style, opening sentence, length, tone, media, posting time, type, and topic (posts 3+ days old), plus sequel candidates with reader questions.

### `list_comments`
Incoming comments on your posts (unanswered comments from the last 7 days by default; searches full comment history when `query` or `questions` is passed).
- `query`: Substring filter.
- `questions`: `true` to return only question comments.
- `limit`: 1–100 (default 30).

---

## Full Outgoing Reply History

### `list_replies`
Reads your entire outgoing reply history with cursor pagination (up to 200 items / 30k chars per call). Pass `next_cursor` until `has_more` is `false` for complete coverage without duplicates or gaps.

| Parameter | Description |
|---|---|
| `limit`, `cursor` | Page size (1–200, default 50) and continuation cursor |
| `date_from`, `date_to` | Date range in KST (`YYYY-MM-DD`) |
| `sort_by`, `sort_order` | `date`, `views`, or `likes` + `desc` / `asc` |
| `scope` | `all` (default), `own_posts`, or `others_posts` |
| `min_views`, `min_likes` | Minimum metric thresholds |
| `include_unknown_metrics` | Include replies whose metrics haven't been measured yet (`null`, not `0`) |
| `compact` | Omit repeated column names and URLs for fast bulk reading |

### `search_replies`
Keyword/phrase search across all outgoing replies (including low-view and unmeasured replies).
- `query` (required unless `cursor` is passed): Space-separated terms or `"quoted phrases"` (up to 10 terms).
- `match`: `all` (default), `any`, or `phrase`.
- `min_length`: Minimum character count.
- Also accepts all `list_replies` pagination, date, scope, and metric filters.

### `get_reply_stats`
Collection coverage, activity counts (month/week/day/hour), view distribution and top 1/5/10% thresholds, performance by length and text pattern, and follower correlation. Accepts `date_from`, `date_to`, `scope`.

### `get_reply_context`
Original post, parent comment, follow-up replies, metrics, and linked drafts for one reply (`id` required). For replies on other people's posts, the original post is unavailable via the Threads API and explicitly marked as missing.

---

## Idea Mining, Drafts & Trends

### `find_reply_idea_candidates`
Selects post-worthy candidates from your entire outgoing reply history, excluding replies already linked to saved ideas (`include_used: true` to include them).

| `mode` | What it surfaces |
|---|---|
| `balanced` | Mix of buried stories, high performers, long stories, humor, recurring topics, and unexplored themes |
| `high_performing` | High-view replies |
| `hidden_gems` | Low-view and unmeasured replies with story substance |
| `long_form` | Longer narrative replies |
| `short_humor` | Punchy short jokes/quips |
| `recurring_topics` | Themes repeated across multiple days |
| `unexplored` | Words frequent in your replies that have never appeared in your posts or drafts |

Also supports `limit` (1–60), `page`, `query`, `match`, `date_from`, `date_to`, `scope`.

### `check_idea_overlap`
Compares up to 30 candidate texts (`texts` array, required) against all published posts, saved drafts, and previously mined replies, categorizing exact matches, phrasing overlap, and similar topics.

### `list_best_replies`
No arguments. Top 30 outgoing replies on other people's posts with 300+ views, plus length/timing pattern breakdowns.

### `list_trends`
Google Trends rising search topics in Korea with related news headlines and interest matches (`limit`: 1–60, default 25).

### `list_ideas`
Lists saved drafts with cursor pagination.
- `status`: `대기` (default / queued), `사용함` (used), `보류` (paused), or `매운맛` (spicy: stories you keep apart so they are not posted by accident; left out of default lists and suggestions).
- `topic`: Optional topic filter. `starred`: `true` for yellow-starred drafts only. `star`: `yellow` (starred), `green` (promising), or `none`.
- `id`: Return one draft with its full body. Lists cut bodies at 300 characters.
- `limit`: 1–200 (default 50), `cursor`: `next_cursor` from previous response.

### `check_draft`
Pre-publish check (`text` required, does not save): 500-character limit, bracketed placeholders, muted words, similarity to past posts, and format medians.

### `update_idea`
`id` (required), plus any of `title`, `body`, `topic`, `status`, `due`, `hour`, `reason`. Set `status` to `매운맛` to move a draft into Spicy, or `대기` to take it out. Changes only the fields you send and returns the draft before and after. `body` replaces the whole text (up to 500 chars). `due` and `hour` are refused when your queue has no dates. Never changes a published post.

### `star_idea`
`id` or `ids` (up to 200), `starred` (default `true`), `color` (`yellow` = starred, the default; `green` = promising). Each waiting draft has one star, so a new color replaces the old one. `starred: false` removes it. Never edits or posts a draft.

### `save_idea`
Saves an approved draft to your queue (never posts to Threads) and returns its `id`.
- `title` (required), `body` (up to 500 chars), `topic`, `due` (`YYYY-MM-DD`), `hour` (0–23), `reason`, `reply_ids` (up to 30 source reply IDs for provenance & deduplication), `format`, `starred` (`true` also stars it), `spicy` (`true` saves it apart as `매운맛`; cannot be combined with `starred`).

---

## Built-in MCP Prompts

In clients that support MCP prompts, these 5 workflows appear in the prompt menu:

- `find_ideas`: Review your growth, reader questions, trends, and reply candidates to draft 3 distinct post ideas.
- `weekly_review`: Compare this week vs. last week using `get_today_plan` and `get_growth_report`, and pick one change for next week.
- `polish_draft`: Check and refine a draft against your past top-performing posts.
- `mine_reply_ideas`: Mine 10–30 original post ideas from your reply history (either curated candidates or full history).
- `learn_voice`: Distill your writing style from your posts and replies, optionally drafting a new post in that voice.

---

## File Structure

| File | Role |
|---|---|
| `hosted/worker.js` | HTTP router, security headers, 10-minute cron orchestrator |
| `hosted/auth.mjs` | Login, password hashing, one-time friend invites, API keys, AES-GCM token encryption |
| `hosted/home.mjs` | Per-user isolated Durable Object storage (`Home`) |
| `hosted/collect.mjs`, `hosted/trends.mjs` | Read-only Threads API collector (with backfill) and Google Trends fetcher |
| `hosted/mcp.mjs`, `hosted/tools.mjs`, `hosted/mine.mjs` | Streamable HTTP MCP server, 20 tool definitions, and reply mining engine |
| `hosted/allow.mjs` | Stateless OAuth 2.1 (PKCE `S256`, dynamic client registration, rotating refresh tokens) |
| `hosted/link.mjs` | Official Threads OAuth connect flow |
| `hosted/grass.mjs`, `hosted/report.mjs` | GitHub README activity SVG generator and 7/28/90-day growth report |
| `hosted/push.mjs`, `web/sw.js` | Web Push notifications (zero-content wake pings) |
| `web/analytics.mjs`, `web/coach.mjs`, `web/growth.mjs` | Shared analytics, draft checks, and v4.0 daily decision engine |
| `web/app.js`, `web/map.js`, `web/demo.mjs`, `web/explore.js`, `web/dev.mjs` | Private dashboard, audience network map, live demo, writing editor, and SDK playground |
| `web/updates.mjs` | Version & release notes (generates `UPDATES.md`) |
| `config.json` | Default starter goals and topics (overridden per user in Settings) |
