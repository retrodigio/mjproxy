import 'dotenv/config';
import express from 'express';
import { router } from './routes.js';
import { getMJClient, closeMJClient } from './mj-client.js';

const PORT = parseInt(process.env.PORT || '3010', 10);
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
app.use(express.json());

// Simple auth middleware — if IMAGINE_API_KEY is set, require Bearer token
app.use((req, res, next) => {
  const apiKey = process.env.IMAGINE_API_KEY;
  if (!apiKey) return next();

  const auth = req.headers.authorization;
  if (!auth) {
    return res.status(401).json({ error: 'Authorization header required' });
  }

  const token = auth.replace(/^Bearer\s+/i, '');
  if (token !== apiKey) {
    return res.status(403).json({ error: 'Invalid API key' });
  }

  next();
});

// Mount routes
app.use('/', router);

// Start
async function start() {
  console.log('╔══════════════════════════════════════════╗');
  console.log('║    MidJourney Proxy — Self-hosted API    ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log('');

  // Pre-initialize the MJ client (connects WebSocket)
  try {
    await getMJClient();
  } catch (err) {
    console.error('[server] Failed to initialize MJ client:', err);
    console.error('[server] The server will start but jobs will fail until Discord credentials are correct.');
  }

  app.listen(PORT, HOST, () => {
    console.log(`[server] Listening on http://${HOST}:${PORT}`);
    console.log(`[server] API base: http://localhost:${PORT}/items/images/`);
    console.log('');
    console.log('[server] Endpoints:');
    console.log('  POST /items/images/          — Create image generation job');
    console.log('  GET  /items/images/:id        — Check job status');
    console.log('  GET  /items/images/           — List all jobs');
    console.log('  POST /items/images/:id/upscale    — Manual upscale');
    console.log('  POST /items/images/:id/variation  — Create variation');
    console.log('  GET  /health                  — Health check');
    console.log('');
  });
}

// Log unhandled rejections but don't swallow them
process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled rejection:', reason);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n[server] Shutting down...');
  closeMJClient();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n[server] Shutting down...');
  closeMJClient();
  process.exit(0);
});

start();
