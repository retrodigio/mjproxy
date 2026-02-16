/**
 * Supabase integration for mjproxy.
 * 
 * Optional — used by `mj assign`, `mj style`, and `mj gen` commands.
 * Configure via SUPABASE_URL and SUPABASE_SERVICE_KEY env vars.
 * 
 * The storage bucket and entity tables are configurable for any project.
 */

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const STORAGE_BUCKET = process.env.MJ_STORAGE_BUCKET || 'mj-images';

if (!SUPABASE_URL) {
  console.warn('[mjproxy] SUPABASE_URL not set — Supabase features disabled');
}

function headers(contentType = 'application/json') {
  return {
    'apikey': SERVICE_KEY,
    'Authorization': `Bearer ${SERVICE_KEY}`,
    'Content-Type': contentType,
  };
}

/**
 * Download an image from a URL and return as Buffer.
 */
export async function downloadImage(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Download failed: ${resp.status} ${resp.statusText}`);
  return {
    buffer: Buffer.from(await resp.arrayBuffer()),
    contentType: resp.headers.get('content-type') || 'image/png',
  };
}

/**
 * Upload image buffer to Supabase storage.
 * Returns the public URL.
 */
export async function uploadToSupabase(buffer, filename, contentType = 'image/png') {
  const uploadRes = await fetch(`${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${filename}`, {
    method: 'POST',
    headers: {
      'apikey': SERVICE_KEY,
      'Authorization': `Bearer ${SERVICE_KEY}`,
      'Content-Type': contentType,
    },
    body: buffer,
  });

  if (!uploadRes.ok) {
    const err = await uploadRes.text();
    throw new Error(`Upload to Supabase failed: ${err}`);
  }

  return `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${filename}`;
}

/**
 * Download an MJ image from Discord CDN and upload to Supabase storage.
 * Returns the public Supabase URL.
 */
export async function mirrorImage(imageUrl, prefix = 'mj') {
  const { buffer, contentType } = await downloadImage(imageUrl);
  const ext = contentType.includes('webp') ? 'webp' : 'png';
  const filename = `${prefix}-${Date.now()}.${ext}`;
  return uploadToSupabase(buffer, filename, contentType);
}

// ─── Style Catalog ───────────────────────────────────────────
// Uses a `style` table in Supabase. Create with sql/001-style-catalog.sql

export async function createStyle(style) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/style`, {
    method: 'POST',
    headers: { ...headers(), 'Prefer': 'return=representation' },
    body: JSON.stringify(style),
  });
  if (!res.ok) throw new Error(`Create style failed: ${await res.text()}`);
  const [row] = await res.json();
  return row;
}

export async function listStyles(status = null) {
  let url = `${SUPABASE_URL}/rest/v1/style?select=*&order=name.asc`;
  if (status) url += `&status=eq.${status}`;
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(`List styles failed: ${await res.text()}`);
  return res.json();
}

export async function getStyle(idOrSlug) {
  const isNumeric = /^\d+$/.test(idOrSlug);
  const filter = isNumeric ? `id=eq.${idOrSlug}` : `slug=eq.${idOrSlug}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/style?${filter}&select=*`, {
    headers: headers(),
  });
  if (!res.ok) throw new Error(`Get style failed: ${await res.text()}`);
  const rows = await res.json();
  return rows[0] || null;
}

export async function updateStyle(id, patch) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/style?id=eq.${id}`, {
    method: 'PATCH',
    headers: { ...headers(), 'Prefer': 'return=representation' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`Update style failed: ${await res.text()}`);
  const [row] = await res.json();
  return row;
}

export async function addStyleSample(styleId, sample) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/style_sample`, {
    method: 'POST',
    headers: { ...headers(), 'Prefer': 'return=representation' },
    body: JSON.stringify({ style_id: styleId, ...sample }),
  });
  if (!res.ok) throw new Error(`Add sample failed: ${await res.text()}`);
  const [row] = await res.json();
  return row;
}

export async function getStyleSamples(styleId) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/style_sample?style_id=eq.${styleId}&select=*&order=created_at.desc`,
    { headers: headers() }
  );
  if (!res.ok) throw new Error(`Get samples failed: ${await res.text()}`);
  return res.json();
}

export async function assignStyleToPack(packId, styleId) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/pack?id=eq.${packId}`, {
    method: 'PATCH',
    headers: { ...headers(), 'Prefer': 'return=representation' },
    body: JSON.stringify({ style_id: styleId }),
  });
  if (!res.ok) throw new Error(`Assign style failed: ${await res.text()}`);
  const [row] = await res.json();
  return row;
}

// ─── Generic Image Assignment ────────────────────────────────

/**
 * Download MJ image → upload to Supabase → return public URL.
 * The caller handles entity-specific assignment logic.
 */
export async function assignMJImage({ imageUrl, entityType, entityId }) {
  const { buffer, contentType } = await downloadImage(imageUrl);
  const ext = contentType.includes('webp') ? 'webp' : 'png';
  const filename = `${entityType}-${entityId}-mj-${Date.now()}.${ext}`;
  return uploadToSupabase(buffer, filename, contentType);
}
