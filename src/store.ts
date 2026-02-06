import { Job, JobStatus } from './types.js';

/**
 * Simple in-memory job store.
 * For production, swap with SQLite/Redis/etc.
 */
class JobStore {
  private jobs: Map<string, Job> = new Map();

  create(id: string, prompt: string): Job {
    const now = new Date().toISOString();
    const job: Job = {
      id,
      prompt,
      status: 'pending',
      created_at: now,
      updated_at: now,
    };
    this.jobs.set(id, job);
    return job;
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  update(id: string, updates: Partial<Job>): Job | undefined {
    const job = this.jobs.get(id);
    if (!job) return undefined;
    Object.assign(job, updates, { updated_at: new Date().toISOString() });
    return job;
  }

  list(): Job[] {
    return Array.from(this.jobs.values());
  }

  /** Clean up old completed/failed jobs (keep last N) */
  prune(keepLast: number = 100): void {
    const all = this.list()
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    
    if (all.length <= keepLast) return;
    
    const toRemove = all.slice(keepLast);
    for (const job of toRemove) {
      if (job.status === 'completed' || job.status === 'failed') {
        this.jobs.delete(job.id);
      }
    }
  }
}

export const store = new JobStore();
