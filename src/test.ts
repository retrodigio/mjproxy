/**
 * Quick smoke test — sends a prompt and polls for completion.
 * 
 * Usage: 
 *   # Start the server first, then:
 *   tsx src/test.ts "a gnome riding a bicycle through a field of sunflowers --ar 1:1"
 */

const BASE_URL = process.env.BASE_URL || 'http://localhost:3010';
const API_KEY = process.env.IMAGINE_API_KEY || '';

const testPrompt = process.argv[2] || 'a tiny garden gnome contemplating the meaning of letters, watercolor style --ar 1:1';

const headers: Record<string, string> = {
  'Content-Type': 'application/json',
};
if (API_KEY) {
  headers['Authorization'] = `Bearer ${API_KEY}`;
}

async function main() {
  console.log(`🎨 Sending prompt: "${testPrompt}"`);
  console.log(`   Base URL: ${BASE_URL}`);
  console.log('');

  // Create job
  const createResp = await fetch(`${BASE_URL}/items/images/`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt: testPrompt }),
  });

  if (!createResp.ok) {
    console.error('❌ Failed to create job:', await createResp.text());
    process.exit(1);
  }

  const { data: job } = await createResp.json();
  console.log(`✅ Job created: ${job.id}`);
  console.log('');

  // Poll for completion
  let status = job.status;
  while (status !== 'completed' && status !== 'failed') {
    await new Promise(r => setTimeout(r, 5000));

    const statusResp = await fetch(`${BASE_URL}/items/images/${job.id}`, { headers });
    const { data } = await statusResp.json();
    status = data.status;

    const progressStr = data.progress !== null ? ` (${data.progress}%)` : '';
    console.log(`⏳ Status: ${status}${progressStr}`);

    if (status === 'completed') {
      console.log('');
      console.log('🖼️  Grid URL:', data.url);
      if (data.upscaled_urls?.length) {
        console.log('📐 Upscaled URLs:');
        data.upscaled_urls.forEach((url: string, i: number) => {
          console.log(`   U${i + 1}: ${url}`);
        });
      }
    } else if (status === 'failed') {
      console.log('');
      console.error('❌ Error:', data.error);
    }
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
