/**
 * Job status — mirrors ImagineAPI's status values for drop-in compatibility.
 */
export type JobStatus = 'pending' | 'in-progress' | 'completed' | 'failed';

/**
 * Stored job record.
 */
export interface Job {
  id: string;
  prompt: string;
  status: JobStatus;
  progress?: string;
  url?: string;               // grid image URL
  upscaled_urls?: string[];   // individual upscaled image URLs
  error?: string;
  created_at: string;
  updated_at: string;

  // MJ metadata (exposed in API)
  content?: string;            // Full MJ content string (contains revealed --sref codes etc.)
  sref?: string;               // Extracted --sref code if present

  // Internal MJ state
  _mjMessageId?: string;
  _mjFlags?: number;
  _mjHash?: string;
  _mjOptions?: any[];
  _upscaleJobIds?: string[];
}

/**
 * Webhook payload — matches ImagineAPI's webhook format.
 */
export interface WebhookPayload {
  event: 'images.items.create' | 'images.items.update';
  payload: {
    id: string;
    prompt: string;
    status: JobStatus;
    progress: number | null;
    url: string | null;
    error: string | null;
    upscaled_urls: string[] | null;
    upscaled: string[];
    ref: string | null;
    results: string | null;
    user_created: string;
    date_created: string;
  };
}

/**
 * API response for POST /items/images/ (create job)
 */
export interface CreateJobResponse {
  data: {
    id: string;
    prompt: string;
    status: JobStatus;
  };
}

/**
 * API response for GET /items/images/:id (check status)
 */
export interface GetJobResponse {
  data: {
    id: string;
    prompt: string;
    status: JobStatus;
    progress: number | null;
    url: string | null;
    upscaled_urls: string[] | null;
    upscale_jobs: string[] | null;
    content: string | null;
    sref: string | null;
    error: string | null;
    created_at: string;
    updated_at: string;
  };
}
