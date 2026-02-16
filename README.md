# mjproxy

**Self-hosted MidJourney API — your Discord bot, your server, your images.**

A REST API proxy + CLI that lets you programmatically control MidJourney through your Discord account. Generate images, upscale, create variations, manage styles — all from your terminal or any HTTP client.

Drop-in compatible with the ImagineAPI format.

## Features

- 🎨 **REST API** — `POST /items/images/` to generate, `GET` to check status
- 🖥️ **CLI** — `mj imagine "prompt"`, `mj upscale`, `mj status`, and more
- ⚡ **Auto-upscale** — automatically upscale all 4 grid images on completion
- 🎭 **Style management** — catalog and reuse `--sref` style references
- 🔄 **Full MJ actions** — upscale, variations, zoom, pan, reroll, vary region
- 📡 **Webhooks** — optional callback URL on job completion
- 🧩 **ImagineAPI compatible** — swap in as a self-hosted replacement

## Quick Start

### 1. Install

```bash
npm install -g mjproxy
```

Or run directly:

```bash
npx mjproxy
```

### 2. Get Your Discord Token

You need your Discord user token (not a bot token) and a server/channel where MidJourney bot is active.

1. Open Discord in your browser
2. Open DevTools (F12) → Network tab
3. Send any message, find a request to `discord.com/api`
4. Copy the `Authorization` header value — that's your token

To find your server and channel IDs:
1. Enable Developer Mode in Discord settings (Advanced → Developer Mode)
2. Right-click your MidJourney server → Copy Server ID
3. Right-click the channel → Copy Channel ID

### 3. Configure

Create a `.env` file:

```env
# Required
DISCORD_SALAI_TOKEN=your_discord_token
DISCORD_SERVER_ID=your_server_id
DISCORD_CHANNEL_ID=your_channel_id

# Optional
PORT=3010
HOST=0.0.0.0
AUTO_UPSCALE=true
MAX_CONCURRENT=3
WEBHOOK_URL=
```

### 4. Start the Server

```bash
mj start
# or
mjproxy start
# or
npm start
```

```
╔══════════════════════════════════════════╗
║    MidJourney Proxy — Self-hosted API    ║
╚══════════════════════════════════════════╝

🎊 ws ready!!! Connected to Discord
[server] Listening on http://0.0.0.0:3010
```

## CLI Usage

```bash
# Generate an image
mj imagine "a castle on a floating island, sunset --ar 16:9 --v 6.1"

# Generate and wait for completion
mj imagine "a castle on a floating island" --wait

# Check job status
mj status <jobId>

# List all jobs
mj list

# Upscale a specific quadrant (1-4)
mj upscale <jobId> 1

# Create a variation
mj variation <jobId> 2

# Advanced actions
mj actions <jobId>              # List available actions
mj do <jobId> "Vary (Strong)"  # Execute any action
mj vary-subtle <jobId>         # Shortcut: subtle variation
mj vary-strong <jobId>         # Shortcut: strong variation
mj zoom2x <jobId>              # Shortcut: zoom out 2x
mj pan-left <jobId>            # Shortcut: expand left
mj reroll <jobId>              # Shortcut: regenerate

# Style management
mj sref <jobId>                # Get --sref code from a job
mj sref                        # List recent sref codes from Discord
mj style list                  # List saved styles
mj style create "My Style" --sref abc123 --desc "Oil painting look"
mj style show "my-style"

# Server health
mj health
```

## REST API

### Generate Image

```bash
curl -X POST http://localhost:3010/items/images/ \
  -H "Content-Type: application/json" \
  -d '{"prompt": "a castle on a floating island, sunset --ar 16:9"}'
```

Response:
```json
{
  "data": {
    "id": "a4a6143a-...",
    "prompt": "a castle on a floating island, sunset --ar 16:9",
    "status": "in-progress"
  }
}
```

### Check Status

```bash
curl http://localhost:3010/items/images/<jobId>
```

Response (completed):
```json
{
  "data": {
    "id": "a4a6143a-...",
    "prompt": "...",
    "status": "completed",
    "url": "https://cdn.discordapp.com/.../grid.png",
    "upscaled_urls": [
      "https://cdn.discordapp.com/.../u1.png",
      "https://cdn.discordapp.com/.../u2.png",
      "https://cdn.discordapp.com/.../u3.png",
      "https://cdn.discordapp.com/.../u4.png"
    ],
    "sref": null,
    "created_at": "2026-02-16T06:33:03.949Z"
  }
}
```

### List Jobs

```bash
curl http://localhost:3010/items/images/
```

### Upscale

```bash
curl -X POST http://localhost:3010/items/images/<jobId>/upscale \
  -H "Content-Type: application/json" \
  -d '{"index": 1}'
```

### Create Variation

```bash
curl -X POST http://localhost:3010/items/images/<jobId>/variation \
  -H "Content-Type: application/json" \
  -d '{"index": 2}'
```

### Execute Action

```bash
curl -X POST http://localhost:3010/items/images/<jobId>/action \
  -H "Content-Type: application/json" \
  -d '{"label": "Vary (Strong)"}'
```

### Health Check

```bash
curl http://localhost:3010/health
```

## API Authentication

Optional API key authentication:

```env
MJ_API_KEY=your_secret_key
```

Then include in requests:
```bash
curl -H "Authorization: Bearer your_secret_key" http://localhost:3010/items/images/
```

## Webhooks

Set `WEBHOOK_URL` in your `.env` to receive callbacks when jobs complete:

```env
WEBHOOK_URL=https://your-app.com/api/mj-webhook
```

Payload matches the ImagineAPI webhook format for easy migration.

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `DISCORD_SALAI_TOKEN` | *required* | Your Discord user token |
| `DISCORD_SERVER_ID` | *required* | Discord server with MJ bot |
| `DISCORD_CHANNEL_ID` | *required* | Channel to use for generations |
| `PORT` | `3010` | API server port |
| `HOST` | `0.0.0.0` | Bind address |
| `AUTO_UPSCALE` | `true` | Auto-upscale all 4 images |
| `MAX_CONCURRENT` | `3` | Max simultaneous MJ jobs |
| `MJ_API_KEY` | *none* | Optional API authentication |
| `WEBHOOK_URL` | *none* | Webhook callback URL |

## How It Works

mjproxy connects to Discord as your user account and communicates with the MidJourney bot. When you send a prompt through the API, it:

1. Sends `/imagine` to MJ via Discord
2. Watches for the bot's response (the 4-image grid)
3. Optionally auto-upscales all 4 quadrants
4. Stores job state and image URLs
5. Returns results via API / fires webhook

All images are hosted on Discord's CDN. No additional storage needed for basic usage.

## Requirements

- Node.js 18+
- An active MidJourney subscription
- A Discord server where MidJourney bot is present

## License

MIT — do whatever you want with it.

## Author

**Chris Crabtree** ([@retrodigio](https://github.com/retrodigio))
