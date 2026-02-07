#!/usr/bin/env node

/**
 * mj — CLI for the MidJourney Proxy
 * 
 * Usage:
 *   mj imagine "a gnome reading a book --ar 1:1"
 *   mj imagine "a gnome reading a book" --wait
 *   mj status <jobId>
 *   mj list
 *   mj upscale <jobId> 1
 *   mj variation <jobId> 2
 *   mj health
 */

import { Command } from 'commander';
import chalk from 'chalk';

const BASE_URL = process.env.MJ_PROXY_URL || 'http://localhost:3010';
const API_KEY = process.env.MJ_API_KEY || process.env.IMAGINE_API_KEY || '';

function headers() {
  const h = { 'Content-Type': 'application/json' };
  if (API_KEY) h['Authorization'] = `Bearer ${API_KEY}`;
  return h;
}

async function apiFetch(path, opts = {}) {
  const url = `${BASE_URL}${path}`;
  const resp = await fetch(url, { headers: headers(), ...opts });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`${resp.status} ${resp.statusText}: ${body}`);
  }
  return resp.json();
}

function statusColor(status) {
  switch (status) {
    case 'pending': return chalk.yellow(status);
    case 'in-progress': return chalk.blue(status);
    case 'completed': return chalk.green(status);
    case 'failed': return chalk.red(status);
    default: return status;
  }
}

function truncate(str, len = 60) {
  return str.length > len ? str.slice(0, len - 3) + '...' : str;
}

const program = new Command();
program
  .name('mj')
  .description('CLI for the self-hosted MidJourney Proxy')
  .version('1.0.0');

// ─── imagine ─────────────────────────────────────────────
program
  .command('imagine <prompt>')
  .alias('i')
  .description('Generate an image with MidJourney')
  .option('-w, --wait', 'Wait for completion and show results')
  .option('--poll-interval <ms>', 'Poll interval in ms (default: 5000)', '5000')
  .action(async (prompt, opts) => {
    try {
      const { data } = await apiFetch('/items/images/', {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      });

      console.log(`${chalk.green('✓')} Job created: ${chalk.cyan(data.id)}`);
      console.log(`  Prompt: ${chalk.dim(truncate(prompt, 80))}`);

      if (!opts.wait) {
        console.log(`\n  Check status: ${chalk.dim(`mj status ${data.id}`)}`);
        return;
      }

      // Wait mode
      console.log('');
      const interval = parseInt(opts.pollInterval);
      let status = data.status;
      
      while (status !== 'completed' && status !== 'failed') {
        await new Promise(r => setTimeout(r, interval));
        const { data: job } = await apiFetch(`/items/images/${data.id}`);
        status = job.status;
        
        const progress = job.progress !== null ? ` ${job.progress}%` : '';
        process.stdout.write(`\r  ${statusColor(status)}${progress}   `);

        if (status === 'completed') {
          console.log('\n');
          console.log(`  ${chalk.bold('Grid:')} ${job.url}`);
          if (job.upscaled_urls?.length) {
            console.log(`\n  ${chalk.bold('Upscaled:')}`);
            job.upscaled_urls.forEach((url, i) => {
              console.log(`    U${i + 1}: ${url}`);
            });
          }
          console.log('');
        } else if (status === 'failed') {
          console.log(`\n\n  ${chalk.red('Error:')} ${job.error}`);
        }
      }
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── status ──────────────────────────────────────────────
program
  .command('status <jobId>')
  .alias('s')
  .description('Check the status of a job')
  .option('--json', 'Output as JSON')
  .action(async (jobId, opts) => {
    try {
      const { data } = await apiFetch(`/items/images/${jobId}`);

      if (opts.json) {
        console.log(JSON.stringify(data, null, 2));
        return;
      }

      console.log(`\n  ${chalk.bold('Job')} ${chalk.cyan(data.id)}\n`);
      console.log(`  Status:  ${statusColor(data.status)}`);
      console.log(`  Prompt:  ${truncate(data.prompt, 70)}`);
      if (data.progress !== null) console.log(`  Progress: ${data.progress}%`);
      if (data.url) console.log(`  Grid:    ${data.url}`);
      if (data.upscaled_urls?.length) {
        console.log(`\n  ${chalk.bold('Upscaled:')}`);
        data.upscaled_urls.forEach((url, i) => {
          console.log(`    U${i + 1}: ${url}`);
        });
      }
      if (data.error) console.log(`  Error:   ${chalk.red(data.error)}`);
      console.log('');
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── list ────────────────────────────────────────────────
program
  .command('list')
  .alias('ls')
  .description('List all jobs')
  .option('--json', 'Output as JSON')
  .action(async (opts) => {
    try {
      const { data: jobs } = await apiFetch('/items/images/');

      if (opts.json) {
        console.log(JSON.stringify(jobs, null, 2));
        return;
      }

      if (jobs.length === 0) {
        console.log(chalk.dim('\n  No jobs\n'));
        return;
      }

      console.log(`\n  ${chalk.bold('Jobs')} (${jobs.length})\n`);

      for (const job of jobs) {
        const time = new Date(job.created_at).toLocaleTimeString();
        const imgs = job.upscaled_urls?.length ? ` [${job.upscaled_urls.length} images]` : '';
        console.log(`  ${statusColor(job.status.padEnd(12))} ${chalk.dim(time)} ${chalk.cyan(job.id.slice(0, 8))}  ${truncate(job.prompt, 50)}${chalk.green(imgs)}`);
      }
      console.log('');
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── upscale ─────────────────────────────────────────────
program
  .command('upscale <jobId> <index>')
  .alias('u')
  .description('Upscale a specific quadrant (1-4) of a completed grid')
  .action(async (jobId, index) => {
    try {
      const idx = parseInt(index);
      if (![1, 2, 3, 4].includes(idx)) {
        console.error(chalk.red('Index must be 1, 2, 3, or 4'));
        process.exit(1);
      }

      console.log(`Upscaling U${idx}...`);
      const { data } = await apiFetch(`/items/images/${jobId}/upscale`, {
        method: 'POST',
        body: JSON.stringify({ index: idx }),
      });

      console.log(`${chalk.green('✓')} Upscaled: ${data.url}`);
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── variation ───────────────────────────────────────────
program
  .command('variation <jobId> <index>')
  .alias('v')
  .description('Create a variation of a specific quadrant (1-4)')
  .action(async (jobId, index) => {
    try {
      const idx = parseInt(index);
      if (![1, 2, 3, 4].includes(idx)) {
        console.error(chalk.red('Index must be 1, 2, 3, or 4'));
        process.exit(1);
      }

      console.log(`Creating variation V${idx}...`);
      const { data } = await apiFetch(`/items/images/${jobId}/variation`, {
        method: 'POST',
        body: JSON.stringify({ index: idx }),
      });

      console.log(`${chalk.green('✓')} Variation: ${data.url}`);
      console.log(`  New job: ${chalk.cyan(data.id)}`);
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── health ──────────────────────────────────────────────
program
  .command('health')
  .description('Check proxy server health')
  .action(async () => {
    try {
      const data = await apiFetch('/health');
      console.log(`\n  ${chalk.bold('MidJourney Proxy')}\n`);
      console.log(`  Status:    ${chalk.green(data.status)}`);
      console.log(`  Uptime:    ${Math.floor(data.uptime)}s`);
      console.log(`  Active:    ${data.jobs.active}`);
      console.log(`  Completed: ${chalk.green(data.jobs.completed)}`);
      console.log(`  Failed:    ${chalk.red(data.jobs.failed)}`);
      console.log(`  Total:     ${data.jobs.total}`);
      console.log('');
    } catch (err) {
      console.error(chalk.red(`✗ Proxy not reachable at ${BASE_URL}`));
      console.error(chalk.dim(`  ${err.message}`));
      process.exit(1);
    }
  });

program.parse();
