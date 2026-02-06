import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { store } from './store.js';
import { enqueueJob } from './worker.js';
import { getMJClient } from './mj-client.js';
import type { CreateJobResponse, GetJobResponse } from './types.js';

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
