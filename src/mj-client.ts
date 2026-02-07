import { Midjourney } from 'midjourney';

let client: Midjourney | null = null;
let initPromise: Promise<Midjourney> | null = null;

/**
 * Get or create the singleton MidJourney client.
 * Lazy-initializes on first call and reuses the WebSocket connection.
 */
export async function getMJClient(): Promise<Midjourney> {
  if (client) return client;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const { DISCORD_SERVER_ID, DISCORD_CHANNEL_ID, DISCORD_SALAI_TOKEN } = process.env;

    if (!DISCORD_SALAI_TOKEN) {
      throw new Error('DISCORD_SALAI_TOKEN is required');
    }
    if (!DISCORD_SERVER_ID) {
      throw new Error('DISCORD_SERVER_ID is required');
    }
    if (!DISCORD_CHANNEL_ID) {
      throw new Error('DISCORD_CHANNEL_ID is required');
    }

    console.log('[mj] Initializing MidJourney client...');
    console.log(`[mj]   Server: ${DISCORD_SERVER_ID}`);
    console.log(`[mj]   Channel: ${DISCORD_CHANNEL_ID}`);

    const mj = new Midjourney({
      ServerId: DISCORD_SERVER_ID,
      ChannelId: DISCORD_CHANNEL_ID,
      SalaiToken: DISCORD_SALAI_TOKEN,
      Debug: process.env.MJ_DEBUG === 'true',
      Ws: true,  // WebSocket mode — required for reliable message tracking
    });

    await mj.init();
    
    // Force-disable Remix mode for the proxy.
    // Remix mode triggers modal submission flows that break programmatic access.
    // The proxy handles prompt variations directly via the content parameter.
    if (mj.config.Remix) {
      console.log('[mj] ⚠️  Remix mode detected on account — disabling for proxy use');
      mj.config.Remix = false;
    }
    console.log('[mj] Client initialized and connected ✓');

    client = mj;
    return mj;
  })();

  return initPromise;
}

/**
 * Shut down the MidJourney client cleanly.
 */
export function closeMJClient(): void {
  if (client) {
    client.Close();
    client = null;
    initPromise = null;
    console.log('[mj] Client closed');
  }
}
