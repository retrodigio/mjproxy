import { v4 as uuidv4 } from 'uuid';
import { getMJClient } from './mj-client.js';
import { store } from './store.js';
import { fireWebhook } from './webhook.js';

/**
 * Extract --sref code(s) from MJ content string.
 * MJ reveals random sref codes in the message content like: "--sref 1234567890"
 */
function extractSref(content?: string): string | undefined {
  if (!content) return undefined;
  const match = content.match(/--sref\s+([\d\s]+)/);
  if (match) return match[1].trim();
  return undefined;
}

const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT || '3', 10);
const AUTO_UPSCALE = process.env.AUTO_UPSCALE !== 'false';

let activeJobs = 0;
const queue: string[] = [];

/**
 * Enqueue a job for processing.
 */
export function enqueueJob(jobId: string): void {
  queue.push(jobId);
  drainQueue();
}

/**
 * Process jobs from the queue up to MAX_CONCURRENT.
 */
function drainQueue(): void {
  while (activeJobs < MAX_CONCURRENT && queue.length > 0) {
    const jobId = queue.shift()!;
    activeJobs++;
    processJob(jobId)
      .catch(err => console.error(`[worker] Uncaught error for ${jobId}:`, err))
      .finally(() => {
        activeJobs--;
        drainQueue();
      });
  }
}

/**
 * Process a single job: Imagine → (optional auto-upscale) → done.
 */
async function processJob(jobId: string): Promise<void> {
  const job = store.get(jobId);
  if (!job) return;

  try {
    // Update status
    store.update(jobId, { status: 'in-progress' });

    const mj = await getMJClient();

    console.log(`[worker] Starting Imagine for ${jobId}: "${job.prompt.slice(0, 80)}..."`);

    // Run /imagine
    const result = await mj.Imagine(job.prompt, (uri: string, progress: string) => {
      store.update(jobId, { progress, url: uri });
    });

    if (!result) {
      throw new Error('MidJourney returned no result');
    }

    console.log(`[worker] Imagine complete for ${jobId}, grid URL: ${result.uri}`);

    // Store the grid result + content (contains revealed --sref codes)
    const sref = extractSref(result.content);
    if (sref) {
      console.log(`[worker] Detected --sref code: ${sref}`);
    }
    store.update(jobId, {
      url: result.uri,
      content: result.content,
      sref,
      _mjMessageId: result.id,
      _mjFlags: result.flags,
      _mjHash: result.hash,
      _mjOptions: result.options,
    });

    // Auto-upscale all 4 quadrants
    if (AUTO_UPSCALE && result.options && result.id && result.hash) {
      console.log(`[worker] Auto-upscaling all 4 images for ${jobId}...`);
      const upscaledUrls: string[] = [];
      const upscaleJobIds: string[] = [];

      for (const index of [1, 2, 3, 4] as const) {
        try {
          const upscaled = await mj.Upscale({
            index,
            msgId: result.id,
            hash: result.hash,
            flags: result.flags,
            loading: (uri: string, progress: string) => {
              store.update(jobId, { progress: `Upscaling U${index}: ${progress}` });
            },
          });

          if (upscaled?.uri) {
            upscaledUrls.push(upscaled.uri);
            console.log(`[worker]   U${index} done: ${upscaled.uri}`);

            // Create a sub-job for each upscale so its actions are accessible
            const subId = uuidv4();
            store.create(subId, job.prompt);
            store.update(subId, {
              status: 'completed',
              url: upscaled.uri,
              _mjMessageId: upscaled.id,
              _mjFlags: upscaled.flags,
              _mjHash: upscaled.hash,
              _mjOptions: upscaled.options,
            });
            upscaleJobIds.push(subId);
            console.log(`[worker]   U${index} sub-job: ${subId}`);
          }
        } catch (upErr) {
          console.error(`[worker]   U${index} failed:`, upErr);
          // Continue with other upscales even if one fails
        }
      }

      store.update(jobId, {
        status: 'completed',
        upscaled_urls: upscaledUrls.length > 0 ? upscaledUrls : undefined,
        _upscaleJobIds: upscaleJobIds,
      });
    } else {
      // No auto-upscale — just mark grid as complete
      store.update(jobId, { status: 'completed' });
    }

    console.log(`[worker] Job ${jobId} completed ✓`);
    await fireWebhook(store.get(jobId)!);

  } catch (err: any) {
    console.error(`[worker] Job ${jobId} failed:`, err);
    store.update(jobId, {
      status: 'failed',
      error: err?.message || String(err),
    });
    await fireWebhook(store.get(jobId)!);
  }
}
