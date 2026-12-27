# AI Setup Guide (MCP)

English | [한국어](ai.ko.md)

Connect your self-hosted Threads 10k instance to Claude, ChatGPT, Codex, Gemini CLI, Antigravity, or any remote Streamable HTTP MCP client. Menu names were verified in December 2026 and may vary by plan, app version, or workspace policy.

## Before You Start

1. Complete Step 2 in the [README](../README.md) to connect your Threads account.
2. Copy your MCP endpoint URL from **More → Settings → Connect AI**. It ends with `/mcp`:

```text
https://YOUR_DOMAIN/mcp
```

Two authentication modes are supported:

| Mode | How it works | Recommended for |
|---|---|---|
| **OAuth 2.1 (Sign-in)** | Enter only the `/mcp` URL; your site opens an **Allow** screen | Claude, ChatGPT, Codex, Gemini CLI, Antigravity (no manual key handling) |
| **Bearer API Key** | Create a key in **Settings → Connect AI** and pass `Authorization: Bearer <key>` | Clients without OAuth sign-in, scripts, custom integrations |

Every connected AI appears in **Settings**, where you can revoke access instantly. Up to 10 active connections per user.

---

## Claude (Web, Desktop, Mobile)

1. Open [Claude Connectors](https://claude.ai/customize/connectors) and click **Add → Add custom connector**.
2. Enter `https://YOUR_DOMAIN/mcp` (OAuth is detected automatically).
3. Click **Connect** and approve access on your site's **Allow** screen.

### Claude Code

```bash
claude mcp add --transport http threads https://YOUR_DOMAIN/mcp
claude mcp login threads
```

---

## ChatGPT Web

Official docs: [Connect and test your plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt), [Auth](https://developers.openai.com/plugins/build/auth)

1. Open [ChatGPT Plugins](https://chatgpt.com/plugins) in a desktop browser.
2. Click **+** and choose **Add custom MCP server**.
3. Enter a name and description, and set **Connection** to `https://YOUR_DOMAIN/mcp`.
4. Choose **OAuth** (leave Client ID and Client Secret blank).
5. Acknowledge the notice (**I understand and want to continue**) and click **Create as a plugin** (verify 20 tools are discovered).
6. Install the plugin and click **Allow** when your site opens.
7. In a new chat, type `@` to select the plugin and ask: *"Mine 3 post ideas from my past replies."*

After upgrading your site, open the plugin settings and click **Refresh**, then start a new chat.

---

## ChatGPT Desktop

Official docs: [Model Context Protocol](https://learn.chatgpt.com/docs/extend/mcp)

1. Go to **Settings → MCP servers → Add server**.
2. Enter a name, select **Streamable HTTP**, and set the URL to `https://YOUR_DOMAIN/mcp`.
3. Save and click **Restart**.
4. Click **Authenticate** when it appears, then click **Allow** on your site.
5. Type `/mcp` in a chat to verify the connection.

*Note: ChatGPT Desktop MCP settings do not sync to ChatGPT Web; connect each separately if you use both.*

---

## Codex (CLI, Desktop, IDE Extension)

All Codex surfaces share `~/.codex/config.toml`.

### OAuth (recommended)

```bash
codex mcp add threads_10k --url https://YOUR_DOMAIN/mcp
codex mcp login threads_10k
```

### Bearer API Key

Store only the environment variable name in `~/.codex/config.toml` (never paste the raw key into the file):

```toml
[mcp_servers.threads_10k]
url = "https://YOUR_DOMAIN/mcp"
bearer_token_env_var = "THREADS_10K_API_KEY"
```

Set the key in your shell without echoing it to history:

```bash
read -rs THREADS_10K_API_KEY && export THREADS_10K_API_KEY
```

---

## Gemini CLI

```bash
gemini mcp add --transport http threads https://YOUR_DOMAIN/mcp
```

Then inside Gemini CLI, run `/mcp auth threads`.

---

## Antigravity

Add the remote server to `~/.gemini/config/mcp_config.json`:

```json
{
  "mcpServers": {
    "threads": {
      "url": "https://YOUR_DOMAIN/mcp"
    }
  }
}
```

Then open **Plugins → Installed → MCP Servers** in the left sidebar (restart Antigravity if `threads` doesn't appear yet) and click **Authenticate**.

---

## Other AI Clients

| Client | Where to add `https://YOUR_DOMAIN/mcp` |
|---|---|
| **Perplexity** | **Plugins → Add custom → Add MCP connector → Remote** |
| **Mistral** | **Connectors → + Add Connector → Custom MCP Connector** |
| **Grok** | [Connectors](https://grok.com/connectors) → **New Connector → Custom** |

Any client supporting remote Streamable HTTP MCP and OAuth 2.1 (PKCE `S256`) works with the same `/mcp` URL.

---

## Creating a Bearer API Key

1. Open **More → Settings → Connect AI** and expand the API key option.
2. Enter a label and generate the key (shown once only).
3. Send it as an HTTP header: `Authorization: Bearer <your-key>`.

Do not pass keys in query parameters — the server rejects them. If a key leaks, revoke it immediately under **Settings**.

---

## Troubleshooting

You can inspect your endpoint directly with [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector):

```bash
npx @modelcontextprotocol/inspector@latest
```

- **401 Unauthorized**: Sign-in expired or key was revoked. Re-authenticate or issue a new Bearer key.
- **0 tools discovered**: Check that the URL ends with `/mcp`.
- **New tools missing after an update**: Click **Refresh** (ChatGPT Web) or **Restart** (ChatGPT Desktop / Antigravity), then start a new chat.
- **Stuck on Allow screen**: Remove the connector in your AI client and add it again.

## OAuth 2.1 Security Model

- Access is granted only after you explicitly click **Allow**. Authorization codes are single-use and expire in 2 minutes.
- Access tokens expire after 24 hours and rotate via refresh tokens. Refresh tokens rotate on every use; reuse of an already-rotated token immediately revokes the connection.
- Unused OAuth connections expire automatically after 90 days. Manual Bearer keys remain active until revoked.
- Each connection can only read the authorizing user's own data; the only write actions are `save_idea`, `update_idea`, and `star_idea`.
