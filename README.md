# XFetch - X/Twitter Intelligence Skill for Claude Code

A Claude Code skill that provides real-time X/Twitter social data and insights via the [XClaw](https://apidashboard.xclaw.info) API.

## Features

- **Tweets**: Fetch recent tweets from any user
- **Hot/Trending**: Find trending tweets by time, region, and tag
- **Ghost Tweets**: Detect deleted tweets
- **Profile Traces**: Track profile change history (bio, name, avatar)
- **Social Tracking**: Monitor follow/unfollow actions
- **KOL Ranking**: Deep account analysis with rankings and MBTI
- **Tweet Detail**: Get full details of any tweet by URL or ID
- **Content Draft**: Generate tweet ideas from viral topics

## Prerequisites

- Node.js
- **API Key**: Set `XCLAW_API_KEY` in your environment
- **Get your Key**: Visit [apidashboard.xclaw.info](https://apidashboard.xclaw.info) and login with Twitter to claim free credits

## Installation as Claude Code Skill

Copy the `xfetch.js` and `SKILL.md` files into your Claude Code skills directory:

```bash
mkdir -p ~/.claude/skills/xfetch
cp xfetch.js SKILL.md ~/.claude/skills/xfetch/
```

## Usage

```bash
# Fetch recent tweets
node xfetch.js tweets CryptoPainter_X 20

# Trending tweets (last 24h, CN region)
node xfetch.js hot 24 cn AI

# Deleted tweets
node xfetch.js ghost elonmusk

# Profile change history
node xfetch.js traces CryptoPainter_X

# Follow/unfollow tracking
node xfetch.js social CryptoPainter_X

# Deep KOL analysis
node xfetch.js rank CryptoPainter_X

# Tweet detail
node xfetch.js detail 1234567890

# Content ideation from viral topics
node xfetch.js draft 24 cn
```

### Flags

- `--full`: Include raw text and HTML content in output
- `--verbose`: Include reply tweets (for `tweets` command)

## Output

All commands output formatted JSON to stdout. The `tweets` and `hot` commands use a "slim" format by default that extracts: author, title, abstract, engagement metrics, time, and link.

## License

MIT
