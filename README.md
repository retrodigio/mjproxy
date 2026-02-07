# MidJourney Proxy

Self-hosted MidJourney API that communicates through Discord — a drop-in replacement for ImagineAPI.

## How It Works

```
Your App  →  MJ Proxy  →  Discord API  →  MidJourney Bot  →  Images
                ↓
         Webhook callback
                ↓
            Your App
```

The proxy uses your Discord user token to send `/imagine` commands to MidJourney Bot in a private Discord server channel. It listens for responses via WebSocket and auto-upscales all 4 grid images.

## Prerequisites

1. **MidJourney subscription** (any plan — Basic $10/mo works)
2. **Discord server** with MidJourney Bot added
3. **Discord credentials:**
   - **Server ID** — Right-click server → Copy Server ID
   - **Channel ID** — Right-click channel → Copy Channel ID
   - **User Token (SalaiToken)** — Your Discord auth token (see below)

### Getting Your Discord Token

1. Open Discord in browser (discord.com)
2. Open DevTools (F12) → Network tab
3. Send any message in Discord
4. Find a request to `discord.com/api` → look at the `Authorization` header
5. That's your token

⚠️ **Keep this token secret.** It provides full access to your Discord account.

### ⚠️ Disable Remix Mode

In your Discord MJ channel, type `/settings` and make sure **Remix mode is OFF**. Remix mode triggers interactive modals that break programmatic access — actions like Vary, Pan, Zoom, and Animate will hang forever if it's on.

## Setup

```bash
# Clone and install
cd midjourney-proxy
npm install

# Configure
cp .env.example .env
# Edit .env with your credentials

# Start
npm run dev     # Development (auto-reload)
npm start       # Production
```

## API — ImagineAPI-Compatible

### Create Job

```bash
POST /items/images/
Authorization: Bearer YOUR_API_KEY
Content-Type: application/json

{"prompt": "a gnome in a cozy library --ar 1:1"}
```

Response:
```json
{
  "data": {
    "id": "uuid",
    "prompt": "a gnome in a cozy library --ar 1:1",
    "status": "pending"
  }
}
```

### Check Status

```bash
GET /items/images/:id
Authorization: Bearer YOUR_API_KEY
```

Response (completed):
```json
{
  "data": {
    "id": "uuid",
    "prompt": "...",
    "status": "completed",
    "progress": 100,
    "url": "https://cdn.discordapp.com/attachments/.../grid.png",
    "upscaled_urls": [
      "https://cdn.discordapp.com/attachments/.../u1.png",
      "https://cdn.discordapp.com/attachments/.../u2.png",
      "https://cdn.discordapp.com/attachments/.../u3.png",
      "https://cdn.discordapp.com/attachments/.../u4.png"
    ]
  }
}
```

### List Jobs

```bash
GET /items/images/
```

### Manual Upscale

```bash
POST /items/images/:id/upscale
{"index": 1}  # 1-4
```

### Create Variation

```bash
POST /items/images/:id/variation
{"index": 1}  # 1-4
```

### Health Check

```bash
GET /health
```

## Webhook

Set `WEBHOOK_URL` in `.env` to receive callbacks when jobs complete or fail. The payload matches ImagineAPI's format:

```json
{
  "event": "images.items.update",
  "payload": {
    "id": "uuid",
    "prompt": "...",
    "status": "completed",
    "url": "...",
    "upscaled_urls": ["...", "...", "...", "..."]
  }
}
```

## Integration with LetterGnome

To swap from ImagineAPI to this proxy, change two things in the NextLetter-WebApp:

1. **Base URL** in `lib/imageGeneration.ts`:
   ```diff
   - const response = await fetch('https://cl.imagineapi.dev/items/images/', {
   + const response = await fetch('http://localhost:3010/items/images/', {
   ```

2. **API key** in `.env`:
   ```
   IMAGINE_API_KEY=your_local_proxy_key
   ```

That's it. The response format is identical.

## Config

| Variable | Default | Description |
|---|---|---|
| `DISCORD_SERVER_ID` | required | Your Discord server ID |
| `DISCORD_CHANNEL_ID` | required | Channel with MJ Bot |
| `DISCORD_SALAI_TOKEN` | required | Discord user token |
| `PORT` | 3010 | Server port |
| `IMAGINE_API_KEY` | none | API key for auth (optional) |
| `WEBHOOK_URL` | none | Webhook callback URL |
| `AUTO_UPSCALE` | true | Auto-upscale all 4 images |
| `MAX_CONCURRENT` | 3 | Max parallel MJ jobs |
| `MJ_DEBUG` | false | Verbose MJ client logging |
