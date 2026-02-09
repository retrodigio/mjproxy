#!/usr/bin/env node

// Load .env from the midjourney-proxy project directory
import { config } from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: join(__dirname, '..', '.env') });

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

// ─── actions ─────────────────────────────────────────────
program
  .command('actions <jobId>')
  .alias('a')
  .description('List available actions for a job')
  .action(async (jobId) => {
    try {
      const { data } = await apiFetch(`/items/images/${jobId}/actions`);
      
      if (!data.actions?.length) {
        console.log(chalk.dim('\n  No actions available\n'));
        return;
      }

      console.log(`\n  ${chalk.bold('Available Actions')} for ${chalk.cyan(jobId.slice(0, 8))}\n`);
      data.actions.forEach((action, i) => {
        console.log(`  ${chalk.dim((i + 1) + '.')} ${chalk.cyan(action.label)}`);
      });
      console.log(`\n  Run: ${chalk.dim(`mj do ${jobId.slice(0, 8)}... "Action Label"`)}\n`);
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── do (generic action) ─────────────────────────────────
program
  .command('do <jobId> <action>')
  .description('Execute any action by label (e.g. "Vary (Strong)", "Zoom Out 2x")')
  .option('-p, --prompt <prompt>', 'Custom prompt (for remix/custom zoom)')
  .option('-w, --wait', 'Wait for completion')
  .action(async (jobId, action, opts) => {
    try {
      console.log(`Executing "${chalk.cyan(action)}" on ${jobId.slice(0, 8)}...`);
      
      const body = { label: action };
      if (opts.prompt) body.prompt = opts.prompt;
      
      const { data } = await apiFetch(`/items/images/${jobId}/action`, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      console.log(`${chalk.green('✓')} ${data.action}: ${data.url}`);
      console.log(`  New job: ${chalk.cyan(data.id)}`);
      
      if (data.actions?.length) {
        console.log(`\n  ${chalk.bold('Next actions:')}`);
        data.actions.forEach(a => console.log(`    • ${a}`));
      }
      console.log('');
    } catch (err) {
      // Try to show available actions on error
      try {
        const errBody = JSON.parse(err.message.split(': ').slice(1).join(': '));
        if (errBody.available) {
          console.error(chalk.red(`✗ Action "${action}" not found`));
          console.error(`\n  ${chalk.bold('Available:')}`);
          errBody.available.forEach(a => console.error(`    • ${a}`));
          console.error('');
          process.exit(1);
        }
      } catch {}
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── Shortcut commands for common actions ────────────────
const shortcuts = [
  { cmd: 'upscale-subtle',  alias: 'us',  label: 'Upscale (Subtle)',   desc: 'Upscale with subtle enhancement' },
  { cmd: 'upscale-creative', alias: 'uc', label: 'Upscale (Creative)', desc: 'Upscale with creative enhancement' },
  { cmd: 'vary-subtle',     alias: 'vs',  label: 'Vary (Subtle)',      desc: 'Create subtle variation' },
  { cmd: 'vary-strong',     alias: 'vv',  label: 'Vary (Strong)',      desc: 'Create strong variation' },
  { cmd: 'vary-region',     alias: 'vr',  label: 'Vary (Region)',      desc: 'Vary a specific region' },
  { cmd: 'zoom2x',          alias: 'z2',  label: 'Zoom Out 2x',       desc: 'Zoom out 2x' },
  { cmd: 'zoom1.5x',        alias: 'z15', label: 'Zoom Out 1.5x',     desc: 'Zoom out 1.5x' },
  { cmd: 'pan-left',        alias: 'pl',  label: '⬅️',                 desc: 'Expand image left' },
  { cmd: 'pan-right',       alias: 'pr',  label: '➡️',                 desc: 'Expand image right' },
  { cmd: 'pan-up',          alias: 'pu',  label: '⬆️',                 desc: 'Expand image up' },
  { cmd: 'pan-down',        alias: 'pd',  label: '⬇️',                 desc: 'Expand image down' },
  { cmd: 'reroll',          alias: 'rr',  label: '🔄',                 desc: 'Reroll (regenerate)' },
];

for (const sc of shortcuts) {
  program
    .command(`${sc.cmd} <jobId>`)
    .alias(sc.alias)
    .description(sc.desc)
    .option('-p, --prompt <prompt>', 'Custom prompt (for remix mode)')
    .action(async (jobId, opts) => {
      try {
        console.log(`${sc.desc} on ${jobId.slice(0, 8)}...`);
        
        const body = { label: sc.label };
        if (opts.prompt) body.prompt = opts.prompt;
        
        const { data } = await apiFetch(`/items/images/${jobId}/action`, {
          method: 'POST',
          body: JSON.stringify(body),
        });

        console.log(`${chalk.green('✓')} ${data.action || sc.desc}: ${data.url}`);
        console.log(`  New job: ${chalk.cyan(data.id)}`);
        console.log('');
      } catch (err) {
        console.error(chalk.red(`✗ ${err.message}`));
        process.exit(1);
      }
    });
}

// ─── assign ──────────────────────────────────────────────
program
  .command('assign <jobId> <entityId>')
  .description('Assign a MJ image to a LetterGnome wordset or pack')
  .option('-t, --type <type>', 'Entity type: wordset (ws) or pack (p)', 'wordset')
  .option('-u, --upscale <index>', 'Use specific upscale (1-4) instead of main image')
  .option('--url <url>', 'Use a specific image URL instead of job lookup')
  .action(async (jobId, entityId, opts) => {
    try {
      const { assignMJImage } = await import('./lib/supabase.js');
      
      let imageUrl = opts.url;
      
      if (!imageUrl) {
        // Look up the job to get the image URL
        const { data } = await apiFetch(`/items/images/${jobId}`);
        
        if (opts.upscale) {
          const idx = parseInt(opts.upscale) - 1;
          if (!data.upscaled_urls?.[idx]) {
            console.error(chalk.red(`No upscale U${opts.upscale} found for this job`));
            process.exit(1);
          }
          imageUrl = data.upscaled_urls[idx];
        } else if (data.upscaled_urls?.length) {
          // Default to first upscale
          imageUrl = data.upscaled_urls[0];
        } else if (data.url) {
          imageUrl = data.url;
        } else {
          console.error(chalk.red('Job has no image URL'));
          process.exit(1);
        }
      }

      const entityType = (opts.type === 'p' || opts.type === 'pack') ? 'pack' : 'wordset';
      const id = parseInt(entityId);
      
      console.log(`Assigning image to ${entityType} #${id}...`);
      console.log(`  Source: ${chalk.dim(truncate(imageUrl, 70))}`);
      
      const supabaseUrl = await assignMJImage({
        imageUrl,
        entityType,
        entityId: id,
      });
      
      console.log(`${chalk.green('✓')} Assigned to ${entityType} #${id}`);
      console.log(`  URL: ${supabaseUrl}`);
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── generate-and-assign (one-shot) ─────────────────────
program
  .command('gen <entityType> <entityId> <prompt>')
  .description('Generate image and assign to wordset/pack in one step')
  .option('--upscale <index>', 'Which upscale to use (1-4, default: 1)', '1')
  .action(async (entityType, entityId, prompt, opts) => {
    try {
      const { assignMJImage } = await import('./lib/supabase.js');
      const type = (entityType === 'p' || entityType === 'pack') ? 'pack' : 'wordset';
      const id = parseInt(entityId);
      
      // 1. Generate
      console.log(`Generating image for ${type} #${id}...`);
      const { data: job } = await apiFetch('/items/images/', {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      });
      console.log(`  Job: ${chalk.cyan(job.id)}`);
      
      // 2. Wait for completion
      let status = job.status;
      while (status !== 'completed' && status !== 'failed') {
        await new Promise(r => setTimeout(r, 5000));
        const { data } = await apiFetch(`/items/images/${job.id}`);
        status = data.status;
        const progress = data.progress !== null ? ` ${data.progress}%` : '';
        process.stdout.write(`\r  ${statusColor(status)}${progress}   `);
        
        if (status === 'completed') {
          console.log('');
          
          // 3. Assign
          const idx = parseInt(opts.upscale) - 1;
          const imageUrl = data.upscaled_urls?.[idx] || data.url;
          
          console.log(`Assigning U${opts.upscale} to ${type} #${id}...`);
          const supabaseUrl = await assignMJImage({ imageUrl, entityType: type, entityId: id });
          
          console.log(`${chalk.green('✓')} Done! ${type} #${id} → ${supabaseUrl}`);
          
          if (data.upscaled_urls?.length > 1) {
            console.log(`\n  Other upscales available:`);
            data.upscaled_urls.forEach((url, i) => {
              const marker = i === idx ? chalk.green(' ← assigned') : '';
              console.log(`    U${i + 1}: ${chalk.dim(truncate(url, 60))}${marker}`);
            });
          }
        } else if (status === 'failed') {
          console.log(`\n${chalk.red('✗')} Generation failed: ${data.error}`);
          process.exit(1);
        }
      }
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

// ─── sref ──────────────────────────────────────────────
program
  .command('sref [jobId]')
  .description('Show --sref code for a job, or list recent sref codes from Discord')
  .option('--discord', 'Read directly from Discord channel messages')
  .option('-n, --count <n>', 'Number of Discord messages to scan', '20')
  .action(async (jobId, opts) => {
    try {
      if (jobId) {
        // Get sref from a specific job
        const data = await apiFetch(`/items/images/${jobId}`);
        const job = data.data || data;
        if (job.sref) {
          console.log(`\n  Job: ${chalk.dim(jobId.slice(0, 8))}`);
          console.log(`  SREF: ${chalk.bold.cyan(job.sref)}`);
          if (job.content) {
            console.log(`  Content: ${chalk.dim(job.content.slice(0, 200))}`);
          }
        } else {
          console.log(`  No --sref code found for job ${jobId.slice(0, 8)}`);
          if (job.content) {
            console.log(`  Content: ${chalk.dim(job.content.slice(0, 300))}`);
          } else {
            console.log(`  ${chalk.dim('(No content captured — job may predate sref capture)')}`);
          }
        }
        console.log('');
      } else {
        // Read from Discord channel
        const data = await apiFetch(`/discord/messages?limit=${opts.count}`);
        const messages = data.data || [];
        
        const withSref = messages.filter(m => m.sref);
        if (withSref.length === 0) {
          console.log(`\n  No --sref codes found in last ${opts.count} Discord messages.`);
          console.log(`  ${chalk.dim('(Try --count 50 to scan more)')}\n`);
          return;
        }

        console.log(`\n  ${chalk.bold('Recent --sref codes from Discord:')}\n`);
        for (const msg of withSref) {
          const time = new Date(msg.timestamp).toLocaleString();
          const prompt = msg.content?.slice(0, 80) || '(no content)';
          console.log(`  ${chalk.bold.cyan(msg.sref)} — ${chalk.dim(time)}`);
          console.log(`    ${chalk.dim(prompt)}`);
          if (msg.attachments?.[0]) {
            console.log(`    ${chalk.dim(truncate(msg.attachments[0].url, 70))}`);
          }
          console.log('');
        }
      }
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── style ──────────────────────────────────────────────
const styleCmd = program
  .command('style')
  .description('Manage the style catalog');

styleCmd
  .command('list')
  .description('List all styles')
  .option('-s, --status <status>', 'Filter by status (draft, active, archived)')
  .action(async (opts) => {
    try {
      const { listStyles } = await import('./lib/supabase.js');
      const styles = await listStyles(opts.status || null);
      
      if (styles.length === 0) {
        console.log('\n  No styles found. Create one with: mj style create\n');
        return;
      }

      console.log(`\n  ${chalk.bold('Style Catalog')} (${styles.length} styles)\n`);
      for (const s of styles) {
        const status = s.status === 'active' ? chalk.green(s.status) : chalk.dim(s.status);
        const sref = s.mj_sref ? chalk.cyan(`sref:${s.mj_sref}`) : chalk.dim('no sref');
        console.log(`  ${chalk.bold(`#${s.id}`)} ${s.name} [${status}] ${sref}`);
        if (s.description) console.log(`    ${chalk.dim(s.description)}`);
        console.log('');
      }
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

styleCmd
  .command('create <name>')
  .description('Create a new style')
  .option('--sref <code>', 'MJ --sref code')
  .option('--desc <text>', 'Description')
  .option('--prefix <text>', 'Prompt prefix')
  .option('--suffix <text>', 'Prompt suffix')
  .option('--negative <text>', 'Negative prompt (things to exclude)')
  .option('--model <model>', 'Preferred model (midjourney, nano-banana-pro, gpt-image)', 'midjourney')
  .option('-s, --stylize <n>', 'MJ --s value')
  .option('-c, --chaos <n>', 'MJ --c value')
  .action(async (name, opts) => {
    try {
      const { createStyle } = await import('./lib/supabase.js');
      
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const mjParams = {};
      if (opts.stylize) mjParams.s = parseInt(opts.stylize);
      if (opts.chaos) mjParams.c = parseInt(opts.chaos);

      const style = await createStyle({
        name,
        slug,
        description: opts.desc || null,
        mj_sref: opts.sref || null,
        mj_params: mjParams,
        prompt_prefix: opts.prefix || null,
        prompt_suffix: opts.suffix || null,
        negative: opts.negative || null,
        preferred_model: opts.model,
        status: 'draft',
      });

      console.log(`\n  ${chalk.green('✓')} Created style: ${chalk.bold(style.name)} (${chalk.dim(`#${style.id}`)})`);
      console.log(`    Slug: ${style.slug}`);
      if (style.mj_sref) console.log(`    SREF: ${chalk.cyan(style.mj_sref)}`);
      console.log(`    Status: ${style.status}`);
      console.log('');
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

styleCmd
  .command('show <idOrSlug>')
  .description('Show style details')
  .action(async (idOrSlug) => {
    try {
      const { getStyle, getStyleSamples } = await import('./lib/supabase.js');
      const style = await getStyle(idOrSlug);
      
      if (!style) {
        console.error(chalk.red(`✗ Style "${idOrSlug}" not found`));
        process.exit(1);
      }

      const status = style.status === 'active' ? chalk.green(style.status) : chalk.dim(style.status);
      console.log(`\n  ${chalk.bold(style.name)} ${chalk.dim(`#${style.id}`)} [${status}]`);
      console.log(`  Slug: ${style.slug}`);
      if (style.description) console.log(`  ${chalk.dim(style.description)}`);
      console.log('');
      
      if (style.mj_sref) console.log(`  MJ SREF:  ${chalk.cyan(style.mj_sref)}`);
      if (style.mj_sv) console.log(`  MJ SV:    ${style.mj_sv}`);
      if (Object.keys(style.mj_params || {}).length) console.log(`  MJ Params: ${JSON.stringify(style.mj_params)}`);
      if (style.prompt_prefix) console.log(`  Prefix:   ${chalk.dim(style.prompt_prefix)}`);
      if (style.prompt_suffix) console.log(`  Suffix:   ${chalk.dim(style.prompt_suffix)}`);
      if (style.negative) console.log(`  Negative: ${chalk.dim(style.negative)}`);
      console.log(`  Model:    ${style.preferred_model}`);
      
      if (style.reference_images?.length) {
        console.log(`\n  Reference images:`);
        for (const ref of style.reference_images) {
          console.log(`    ${chalk.dim(truncate(ref.url, 60))} — ${ref.description || ''}`);
        }
      }

      const samples = await getStyleSamples(style.id);
      if (samples.length) {
        console.log(`\n  Samples (${samples.length}):`);
        for (const s of samples.slice(0, 5)) {
          const hero = s.is_hero ? chalk.yellow(' ★') : '';
          console.log(`    ${chalk.dim(truncate(s.image_url, 60))}${hero}`);
          if (s.prompt_used) console.log(`      ${chalk.dim(truncate(s.prompt_used, 70))}`);
        }
      }
      console.log('');
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

styleCmd
  .command('activate <idOrSlug>')
  .description('Set a style to active status')
  .action(async (idOrSlug) => {
    try {
      const { getStyle, updateStyle } = await import('./lib/supabase.js');
      const style = await getStyle(idOrSlug);
      if (!style) { console.error(chalk.red(`✗ Style "${idOrSlug}" not found`)); process.exit(1); }
      
      await updateStyle(style.id, { status: 'active' });
      console.log(`  ${chalk.green('✓')} Style "${style.name}" is now ${chalk.green('active')}`);
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

styleCmd
  .command('assign <idOrSlug> <packId>')
  .description('Assign a style to a pack')
  .action(async (idOrSlug, packId) => {
    try {
      const { getStyle, assignStyleToPack } = await import('./lib/supabase.js');
      const style = await getStyle(idOrSlug);
      if (!style) { console.error(chalk.red(`✗ Style "${idOrSlug}" not found`)); process.exit(1); }
      
      await assignStyleToPack(packId, style.id);
      console.log(`  ${chalk.green('✓')} Pack #${packId} → style "${style.name}" (${chalk.cyan(`sref:${style.mj_sref || 'none'}`)})`);
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

// ─── discord ──────────────────────────────────────────────
program
  .command('discord')
  .description('Read recent MidJourney Discord channel messages')
  .option('-n, --count <n>', 'Number of messages', '10')
  .action(async (opts) => {
    try {
      const data = await apiFetch(`/discord/messages?limit=${opts.count}`);
      const messages = data.data || [];
      
      if (messages.length === 0) {
        console.log('  No messages found.');
        return;
      }

      console.log(`\n  ${chalk.bold('Recent Discord messages:')}\n`);
      for (const msg of messages) {
        const time = new Date(msg.timestamp).toLocaleString();
        const srefBadge = msg.sref ? chalk.cyan(` [sref:${msg.sref}]`) : '';
        console.log(`  ${chalk.bold(msg.author)} — ${chalk.dim(time)}${srefBadge}`);
        console.log(`    ${chalk.dim(msg.content || '(no text)')}`);
        for (const att of (msg.attachments || [])) {
          console.log(`    📎 ${chalk.dim(truncate(att.url, 70))}`);
        }
        console.log('');
      }
    } catch (err) {
      console.error(chalk.red(`✗ ${err.message}`));
      process.exit(1);
    }
  });

program.parse();
