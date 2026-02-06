import { Job, WebhookPayload } from './types.js';

/**
 * Fire a webhook notification matching ImagineAPI's format.
 */
export async function fireWebhook(job: Job): Promise<void> {
  const webhookUrl = process.env.WEBHOOK_URL;
  if (!webhookUrl) return;

  const payload: WebhookPayload = {
    event: 'images.items.update',
    payload: {
      id: job.id,
      prompt: job.prompt,
      status: job.status,
      progress: job.status === 'completed' ? 100 : job.status === 'failed' ? null : 50,
      url: job.url || null,
      error: job.error || null,
      upscaled_urls: job.upscaled_urls || null,
      upscaled: job.upscaled_urls || [],
      ref: null,
      results: job.url || null,
      user_created: 'system',
      date_created: job.created_at,
    },
  };

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (process.env.WEBHOOK_SECRET) {
      headers['X-Webhook-Secret'] = process.env.WEBHOOK_SECRET;
    }

    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    console.log(`[webhook] Fired to ${webhookUrl} — ${resp.status} ${resp.statusText}`);
  } catch (err) {
    console.error(`[webhook] Failed to fire:`, err);
  }
}
