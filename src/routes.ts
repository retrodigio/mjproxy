import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { store } from './store.js';
import { enqueueJob } from './worker.js';
import { getMJClient } from './mj-client.js';
import type { CreateJobResponse, GetJobResponse } from './types.js';

/**
 * Extract --sref code(s) from MJ content string.
 */
function extractSrefCode(content?: string): string | undefined {
  if (!content) return undefined;
  const match = content.match(/--sref\s+([\d\s]+)/);
  if (match) return match[1].trim();
  return undefined;
}

export const router = Router();

/** Safely extract a single string param from Express route params */
function param(req: Request, name: string): string {
  const v = req.params[name];
  return Array.isArray(v) ? v[0] : v;
}

/**
 * POST /items/images/
 * 
 * Create a new image generation job.
 * Compatible with ImagineAPI's endpoint.
 * 
 * Body: { prompt: string }
 * Returns: { data: { id, prompt, status } }
 */
router.post('/items/images/', (req: Request, res: Response) => {
  const { prompt } = req.body;

  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'prompt is required' });
  }

  const id = uuidv4();
  const job = store.create(id, prompt.trim());

  // Queue the job for async processing
  enqueueJob(id);

  const response: CreateJobResponse = {
    data: {
      id: job.id,
      prompt: job.prompt,
      status: job.status,
    },
  };

  return res.status(201).json(response);
});

/**
 * GET /items/images/:id
 * 
 * Check the status of an image generation job.
 * Compatible with ImagineAPI's endpoint.
 * 
 * Returns: { data: { id, prompt, status, progress, url, upscaled_urls, error, ... } }
 */
router.get('/items/images/:id', (req: Request, res: Response) => {
  const job = store.get(param(req, "id"));

  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  const response: GetJobResponse = {
    data: {
      id: job.id,
      prompt: job.prompt,
      status: job.status,
      progress: job.status === 'completed' ? 100
        : job.status === 'failed' ? null
        : job.progress ? parseInt(job.progress) || 50 : 0,
      url: job.url || null,
      upscaled_urls: job.upscaled_urls || null,
      upscale_jobs: job._upscaleJobIds || null,
      content: job.content || null,
      sref: job.sref || null,
      error: job.error || null,
      created_at: job.created_at,
      updated_at: job.updated_at,
    },
  };

  return res.json(response);
});

/**
 * GET /items/images/
 * 
 * List all jobs (most recent first).
 * Not in original ImagineAPI but useful for debugging.
 */
router.get('/items/images/', (_req: Request, res: Response) => {
  const jobs = store.list()
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(job => ({
      id: job.id,
      prompt: job.prompt,
      status: job.status,
      url: job.url || null,
      upscaled_urls: job.upscaled_urls || null,
      created_at: job.created_at,
      updated_at: job.updated_at,
    }));

  return res.json({ data: jobs });
});

/**
 * POST /items/images/:id/upscale
 * 
 * Manually upscale a specific quadrant (1-4) of a completed grid.
 * Not in original ImagineAPI — bonus endpoint.
 * 
 * Body: { index: 1|2|3|4 }
 */
router.post('/items/images/:id/upscale', async (req: Request, res: Response) => {
  const job = store.get(param(req, "id"));
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  if (!job._mjMessageId || !job._mjHash) {
    return res.status(400).json({ error: 'Job has no grid result to upscale' });
  }

  const index = req.body.index as 1 | 2 | 3 | 4;
  if (![1, 2, 3, 4].includes(index)) {
    return res.status(400).json({ error: 'index must be 1, 2, 3, or 4' });
  }

  try {
    const mj = await getMJClient();
    const upscaled = await mj.Upscale({
      index,
      msgId: job._mjMessageId,
      hash: job._mjHash,
      flags: job._mjFlags || 0,
    });

    if (!upscaled?.uri) {
      return res.status(500).json({ error: 'Upscale returned no result' });
    }

    // Add to upscaled_urls
    const urls = job.upscaled_urls || [];
    urls.push(upscaled.uri);
    store.update(job.id, { upscaled_urls: urls });

    return res.json({ data: { url: upscaled.uri } });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Upscale failed' });
  }
});

/**
 * POST /items/images/:id/variation
 * 
 * Create a variation of a specific quadrant (1-4).
 * 
 * Body: { index: 1|2|3|4 }
 */
router.post('/items/images/:id/variation', async (req: Request, res: Response) => {
  const job = store.get(param(req, "id"));
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  if (!job._mjMessageId || !job._mjHash) {
    return res.status(400).json({ error: 'Job has no grid result' });
  }

  const index = req.body.index as 1 | 2 | 3 | 4;
  if (![1, 2, 3, 4].includes(index)) {
    return res.status(400).json({ error: 'index must be 1, 2, 3, or 4' });
  }

  try {
    const mj = await getMJClient();

    // Create a new job for the variation
    const newId = uuidv4();
    store.create(newId, `[variation:${index}] ${job.prompt}`);
    store.update(newId, { status: 'in-progress' });

    const variation = await mj.Variation({
      index,
      msgId: job._mjMessageId,
      hash: job._mjHash,
      flags: job._mjFlags || 0,
      content: job.prompt,
    });

    if (!variation?.uri) {
      store.update(newId, { status: 'failed', error: 'Variation returned no result' });
      return res.status(500).json({ error: 'Variation returned no result' });
    }

    store.update(newId, {
      status: 'completed',
      url: variation.uri,
      _mjMessageId: variation.id,
      _mjFlags: variation.flags,
      _mjHash: variation.hash,
      _mjOptions: variation.options,
    });

    return res.json({
      data: {
        id: newId,
        url: variation.uri,
        status: 'completed',
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Variation failed' });
  }
});

/**
 * GET /items/images/:id/actions
 * 
 * List available actions for a job (buttons MidJourney provides).
 */
router.get('/items/images/:id/actions', (req: Request, res: Response) => {
  const job = store.get(param(req, "id"));
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  if (!job._mjOptions || job._mjOptions.length === 0) {
    return res.json({ data: { actions: [], message: 'No actions available (job may still be processing)' } });
  }

  const actions = job._mjOptions.map((opt: any) => ({
    label: opt.label,
    custom: opt.custom,
    type: opt.type,
    style: opt.style,
  }));

  return res.json({ data: { id: job.id, status: job.status, actions } });
});

/**
 * POST /items/images/:id/action
 * 
 * Execute any available MidJourney action by label or custom_id.
 * This is the generic handler for ALL button actions including:
 *   - Upscale (Subtle), Upscale (Creative)
 *   - Vary (Subtle), Vary (Strong), Vary (Region)
 *   - Zoom Out 2x, Zoom Out 1.5x, Custom Zoom
 *   - ⬅️ ➡️ ⬆️ ⬇️ (pan/expand)
 *   - 🔄 (reroll)
 *   - U1-U4, V1-V4
 * 
 * Body: { label: string } OR { customId: string }
 * Optional: { prompt: string } — required for remix/custom zoom
 */
router.post('/items/images/:id/action', async (req: Request, res: Response) => {
  const job = store.get(param(req, "id"));
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  if (!job._mjMessageId || !job._mjOptions?.length) {
    return res.status(400).json({ error: 'No actions available for this job' });
  }

  const { label, customId, prompt } = req.body;

  if (!label && !customId) {
    return res.status(400).json({ error: 'Provide "label" or "customId"' });
  }

  // Find the matching option
  const option = job._mjOptions.find((opt: any) => {
    if (customId) return opt.custom === customId;
    // Match by label (case-insensitive, trim)
    return opt.label?.toLowerCase().trim() === label?.toLowerCase().trim();
  });

  if (!option) {
    const available = job._mjOptions.map((o: any) => o.label).filter(Boolean);
    return res.status(400).json({
      error: `Action "${label || customId}" not found`,
      available,
    });
  }

  try {
    const mj = await getMJClient();

    // Create a new job for the result
    const newId = uuidv4();
    const actionLabel = option.label || 'action';
    store.create(newId, `[${actionLabel}] ${job.prompt}`);
    store.update(newId, { status: 'in-progress' });

    console.log(`[routes] Executing action "${actionLabel}" (${option.custom}) on job ${job.id.slice(0, 8)}`);

    // For zoom actions, append the zoom parameter to the prompt
    let actionPrompt = prompt || job.prompt || '';
    if (option.custom.includes('Outpaint::50')) {
      // Zoom Out 2x
      actionPrompt = `${actionPrompt} --zoom 2`.trim();
    } else if (option.custom.includes('Outpaint::75')) {
      // Zoom Out 1.5x
      actionPrompt = `${actionPrompt} --zoom 1.5`.trim();
    }

    const result = await mj.Custom({
      msgId: job._mjMessageId!,
      customId: option.custom,
      flags: job._mjFlags || 0,
      content: actionPrompt,
      loading: (uri: string, progress: string) => {
        store.update(newId, { progress, url: uri });
      },
    });

    if (!result?.uri) {
      store.update(newId, { status: 'failed', error: `${actionLabel} returned no result` });
      return res.status(500).json({ error: `${actionLabel} returned no result` });
    }

    // Extract sref from action result content too
    const srefCode = extractSrefCode(result.content);
    if (srefCode) {
      console.log(`[routes] Detected --sref code in action result: ${srefCode}`);
    }

    store.update(newId, {
      status: 'completed',
      url: result.uri,
      content: result.content,
      sref: srefCode,
      _mjMessageId: result.id,
      _mjFlags: result.flags,
      _mjHash: result.hash,
      _mjOptions: result.options,
    });

    console.log(`[routes] Action "${actionLabel}" completed: ${result.uri}`);

    return res.json({
      data: {
        id: newId,
        action: actionLabel,
        url: result.uri,
        status: 'completed',
        // Include new available actions from this result
        actions: result.options?.map((o: any) => o.label).filter(Boolean) || [],
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Action failed' });
  }
});

/**
 * GET /discord/messages
 * 
 * Read recent messages from the MJ Discord channel directly via Discord API.
 * Useful for retroactively grabbing --sref codes and MJ metadata.
 * 
 * Query: ?limit=10&before=<message_id>
 */
router.get('/discord/messages', async (_req: Request, res: Response) => {
  const token = process.env.DISCORD_SALAI_TOKEN || process.env.SALAI_TOKEN;
  const channelId = process.env.DISCORD_CHANNEL_ID;

  if (!token || !channelId) {
    return res.status(500).json({ error: 'Discord credentials not configured' });
  }

  const limit = Math.min(parseInt(_req.query.limit as string) || 10, 50);
  const before = _req.query.before as string || '';

  try {
    const url = `https://discord.com/api/v10/channels/${channelId}/messages?limit=${limit}${before ? `&before=${before}` : ''}`;
    const response = await fetch(url, {
      headers: { 'Authorization': token },
    });

    if (!response.ok) {
      const err = await response.text();
      return res.status(response.status).json({ error: `Discord API error: ${err}` });
    }

    const messages: any[] = await response.json();

    // Extract useful info from each message
    const parsed = messages.map(msg => {
      const sref = extractSrefCode(msg.content);
      return {
        id: msg.id,
        content: msg.content?.slice(0, 500),
        sref,
        author: msg.author?.username,
        timestamp: msg.timestamp,
        attachments: msg.attachments?.map((a: any) => ({
          url: a.url,
          filename: a.filename,
          width: a.width,
          height: a.height,
        })),
        embeds: msg.embeds?.length || 0,
      };
    });

    return res.json({ data: parsed });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to fetch Discord messages' });
  }
});

/**
 * GET /health
 * 
 * Health check endpoint.
 */
router.get('/health', (_req: Request, res: Response) => {
  const jobs = store.list();
  const active = jobs.filter(j => j.status === 'pending' || j.status === 'in-progress').length;
  const completed = jobs.filter(j => j.status === 'completed').length;
  const failed = jobs.filter(j => j.status === 'failed').length;

  return res.json({
    status: 'ok',
    uptime: process.uptime(),
    jobs: { active, completed, failed, total: jobs.length },
  });
});
