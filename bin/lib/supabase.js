/**
 * Supabase integration for uploading MJ images to LetterGnome.
 */

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://oulyiwkcussatimqzudc.supabase.co';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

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
  const uploadRes = await fetch(`${SUPABASE_URL}/storage/v1/object/puzzle-images/${filename}`, {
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

  return `${SUPABASE_URL}/storage/v1/object/public/puzzle-images/${filename}`;
}

/**
 * Assign an image URL to a wordset:
 * 1. Unset existing preferred images
 * 2. Insert new image record as preferred
 * 3. Update wordset.image_url
 */
export async function assignToWordset(wordsetId, imageUrl) {
  // Unset existing preferred (table: wordset_images, entity: wordset)
  await fetch(`${SUPABASE_URL}/rest/v1/wordset_images?wordset_id=eq.${wordsetId}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ is_preferred: false }),
  });

  // Insert new image record as preferred
  const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/wordset_images`, {
    method: 'POST',
    headers: { ...headers(), 'Prefer': 'return=representation' },
    body: JSON.stringify({
      wordset_id: wordsetId,
      image_url: imageUrl,
      is_preferred: true,
    }),
  });

  if (!insertRes.ok) {
    const err = await insertRes.text();
    throw new Error(`Insert image record failed: ${err}`);
  }

  return imageUrl;
}

/**
 * Assign an image URL to a pack:
 * 1. Unset existing preferred images
 * 2. Insert new image record as preferred
 * 3. Update pack.image_url
 */
export async function assignToPack(packId, imageUrl) {
  // Unset existing preferred
  await fetch(`${SUPABASE_URL}/rest/v1/pack_images?pack_id=eq.${packId}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ is_preferred: false }),
  });

  // Insert new image record as preferred
  const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/pack_images`, {
    method: 'POST',
    headers: { ...headers(), 'Prefer': 'return=representation' },
    body: JSON.stringify({
      pack_id: packId,
      image_url: imageUrl,
      is_preferred: true,
    }),
  });

  if (!insertRes.ok) {
    const err = await insertRes.text();
    throw new Error(`Insert pack image record failed: ${err}`);
  }

  return imageUrl;
}

/**
 * Full pipeline: download MJ image → upload to Supabase → assign to entity.
 */
// ─── Style Catalog ───────────────────────────────────────────

/**
 * Create a new style in the catalog.
 */
export async function createStyle(style) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/style`, {
    method: 'POST',
    headers: { ...headers(), 'Prefer': 'return=representation' },
    body: JSON.stringify(style),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Create style failed: ${err}`);
  }
  const [row] = await res.json();
  return row;
}

/**
 * List styles (optionally filter by status).
 */
export async function listStyles(status = null) {
  let url = `${SUPABASE_URL}/rest/v1/style?select=*&order=name.asc`;
  if (status) url += `&status=eq.${status}`;
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(`List styles failed: ${await res.text()}`);
  return res.json();
}

/**
 * Get a single style by ID or slug.
 */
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

/**
 * Update a style by ID.
 */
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

/**
 * Add a sample image to a style.
 */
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

/**
 * Get sample images for a style.
 */
export async function getStyleSamples(styleId) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/style_sample?style_id=eq.${styleId}&select=*&order=created_at.desc`,
    { headers: headers() }
  );
  if (!res.ok) throw new Error(`Get samples failed: ${await res.text()}`);
  return res.json();
}

/**
 * Assign a style to a pack.
 */
export async function assignStyleToPack(packId, styleId) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/pack?id=eq.${packId}`, {
    method: 'PATCH',
    headers: { ...headers(), 'Prefer': 'return=representation' },
    body: JSON.stringify({ style_id: styleId }),
  });
  if (!res.ok) throw new Error(`Assign style to pack failed: ${await res.text()}`);
  const [row] = await res.json();
  return row;
}

// ─── Image Assignment ────────────────────────────────────────

export async function assignMJImage({ imageUrl, entityType, entityId }) {
  // 1. Download from Discord CDN
  const { buffer, contentType } = await downloadImage(imageUrl);
  const ext = contentType.includes('webp') ? 'webp' : 'png';
  const filename = `${entityType}-${entityId}-mj-${Date.now()}.${ext}`;

  // 2. Upload to Supabase
  const supabaseUrl = await uploadToSupabase(buffer, filename, contentType);

  // 3. Assign to entity
  if (entityType === 'wordset') {
    await assignToWordset(entityId, supabaseUrl);
  } else if (entityType === 'pack') {
    await assignToPack(entityId, supabaseUrl);
  } else {
    throw new Error(`Unknown entity type: ${entityType}`);
  }

  return supabaseUrl;
}
