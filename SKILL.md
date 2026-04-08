---
name: xfetch
description: "X/Twitter Intelligence Skill. Fetches real-time tweets, KOL analysis, deleted tweet detection, profile history, and social relation tracking via configurable API. Use this skill whenever the user wants to fetch tweets from a specific Twitter/X user, find trending crypto tweets, analyze a KOL account, check deleted tweets, track follow/unfollow actions, or get tweet details. Triggers on: xfetch, tweets, twitter, X posts, KOL analysis, trending tweets, deleted tweets, social tracking."
allowed-tools: Bash(node:*) Read
---

# XFetch: X/Twitter Intelligence

Provides real-time social data and insights from a configurable API backend.

## Prerequisites
- **Third-party API Key**: Set `XFETCH_API_KEY` for the configurable backend.
- **Official X API Token**: Set `XFETCH_X_BEARER_TOKEN` for direct calls to `api.x.com`.
- **Legacy env fallback disabled by default**: `XCLAW_API_KEY` and `CRYPTOHUNT_API_KEY` are only read when `XFETCH_ALLOW_LEGACY_ENV=1`.
- **API Host** (optional): Set `XFETCH_API_HOST` to override the default backend hostname. Use a bare hostname only, not a URL.

## Safety Rules
- Never put tokens inline in the command invocation.
- Never paste tokens into chat or save them in skill examples.
- Prefer `XFETCH_X_BEARER_TOKEN` for official X API access and `XFETCH_API_KEY` for the third-party backend; do not reuse one token for both unless you explicitly intend that.
- Do not set `XFETCH_API_HOST` to localhost, a LAN IP, or a URL with a path/query.

## Commands

Run via: `node <skill-dir>/xfetch.js <command> [args] [--full] [--verbose]`

| Command | Usage | Description |
|---------|-------|-------------|
| `tweets <handle> [count]` | `xfetch tweets CryptoPainter_X 20` | Fetch recent tweets (slim mode by default) |
| `hot [hours] [region] [tag]` | `xfetch hot 24 cn AI` | Trending tweets by time/region/tag |
| `ghost <handle>` | `xfetch ghost elonmusk` | Find deleted tweets |
| `traces <handle>` | `xfetch traces CryptoPainter_X` | Profile change history (bio, name, avatar) |
| `social <handle>` | `xfetch social CryptoPainter_X` | Recent follow/unfollow actions |
| `rank <handle>` | `xfetch rank CryptoPainter_X` | Deep account analysis with rankings |
| `detail <url_or_id>` | `xfetch detail 1234567890` | Full tweet details by URL or ID |
| `draft [hours] [region] [tag]` | `xfetch draft 24 cn` | Fetch viral topics for content ideation |

### Flags
- `--full`: Include raw text and HTML content in output
- `--verbose`: Backend-specific expansion flag. It is ignored for direct `api.x.com` tweet fetches.

### Legacy aliases
- `analyze` and `crawl` both map to `tweets`

## Output
All commands output formatted JSON to stdout. The `tweets` and `hot` commands use a "slim" format by default that extracts: author, title, abstract, engagement metrics, time, and link.
