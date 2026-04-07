---
name: xfetch
description: "X/Twitter Intelligence Skill. Fetches real-time tweets, KOL analysis, deleted tweet detection, profile history, and social relation tracking via XClaw API. Use this skill whenever the user wants to fetch tweets from a specific Twitter/X user, find trending crypto tweets, analyze a KOL account, check deleted tweets, track follow/unfollow actions, or get tweet details. Triggers on: xclaw, xfetch, tweets, twitter, X posts, KOL analysis, trending tweets, deleted tweets, social tracking."
allowed-tools: Bash(node:*) Read
---

# XFetch: X/Twitter Intelligence

Provides real-time social data and insights from the XClaw engine.

## Prerequisites
- **API Key Required**: Set `XCLAW_API_KEY` in your environment. (`CRYPTOHUNT_API_KEY` is supported as legacy fallback.)
- **Get your Key**: Visit [apidashboard.xclaw.info](https://apidashboard.xclaw.info) and login with Twitter to claim free credits.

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
- `--verbose`: Include reply tweets (for `tweets` command)

### Legacy aliases
- `analyze` and `crawl` both map to `tweets`

## Output
All commands output formatted JSON to stdout. The `tweets` and `hot` commands use a "slim" format by default that extracts: author, title, abstract, engagement metrics, time, and link.
