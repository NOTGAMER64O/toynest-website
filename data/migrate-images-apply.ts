import fs from 'fs';
import path from 'path';

const MANIFEST_PATH = path.resolve('data/image-migration-manifest.json');
const APPLY_STATE_PATH = path.resolve('data/image-migration-applied.json');
const cfg = JSON.parse(fs.readFileSync('firebase-applet-config.json', 'utf8'));

function toFirestoreVal(v: any): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') {
    if (Number.isInteger(v)) return { integerValue: String(v) };
    return { doubleValue: v };
  }
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) {
    return { arrayValue: { values: v.map(toFirestoreVal) } };
  }
  if (typeof v === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, val] of Object.entries(v)) {
      if (val !== undefined) fields[k] = toFirestoreVal(val);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const applied: Record<string, { ok: boolean; updatedAt: string }> = fs.existsSync(APPLY_STATE_PATH)
  ? JSON.parse(fs.readFileSync(APPLY_STATE_PATH, 'utf8'))
  : {};

async function patchDoc(col: string, docId: string, patch: Record<string, any>, maskFields: string[]) {
  const key = `${col}/${docId}`;
  if (applied[key]?.ok) return { skipped: true, ok: true };

  // Safety guard: refuse to patch if any URL is missing on disk
  const urlsToCheck: string[] = [];
  if (typeof patch.imageUrl === 'string') urlsToCheck.push(patch.imageUrl);
  if (typeof patch.productImageUrl === 'string') urlsToCheck.push(patch.productImageUrl);
  if (typeof patch.paymentQrUrl === 'string') urlsToCheck.push(patch.paymentQrUrl);
  if (Array.isArray(patch.imageUrls)) urlsToCheck.push(...patch.imageUrls);
  if (Array.isArray(patch.items)) {
    for (const it of patch.items) if (typeof it?.productImage === 'string') urlsToCheck.push(it.productImage);
  }
  for (const u of urlsToCheck) {
    if (u.startsWith('/toys/')) {
      const p = path.resolve('public', u.slice(1));
      if (!fs.existsSync(p) || fs.statSync(p).size === 0) {
        return { skipped: false, ok: false, error: `Missing verified file on disk: ${u}` };
      }
    }
  }

  const params = new URLSearchParams();
  params.set('key', cfg.apiKey);
  for (const fp of maskFields) {
    params.append('updateMask.fieldPaths', fp);
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${encodeURIComponent(col)}/${encodeURIComponent(docId)}?${params.toString()}`;

  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(patch)) {
    fields[k] = toFirestoreVal(v);
  }

  const resp = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'x-firebase-gmpid': cfg.appId,
    },
    body: JSON.stringify({ fields }),
    signal: AbortSignal.timeout(12000),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    return { skipped: false, ok: false, error: `HTTP ${resp.status}: ${errText.slice(0, 200)}` };
  }

  applied[key] = { ok: true, updatedAt: new Date().toISOString() };
  fs.writeFileSync(APPLY_STATE_PATH, JSON.stringify(applied, null, 2));
  return { skipped: false, ok: true };
}

(async () => {
  const jobs: Array<{ col: string; docId: string; patch: Record<string, any>; maskFields: string[] }> = [];
  for (const [col, docs] of Object.entries(manifest.docUpdates || {})) {
    for (const [docId, entry] of Object.entries(docs as Record<string, any>)) {
      jobs.push({ col, docId, patch: entry.patch, maskFields: entry.maskFields });
    }
  }

  let updated = 0, skipped = 0, failed = 0;
  const failures: Array<{ key: string; error: string }> = [];

  // Process safely in batches of 5
  const BATCH_SIZE = 5;
  for (let i = 0; i < jobs.length; i += BATCH_SIZE) {
    const batch = jobs.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map((j) => patchDoc(j.col, j.docId, j.patch, j.maskFields).then((r) => ({ key: `${j.col}/${j.docId}`, ...r })))
    );
    for (const r of results) {
      if (r.skipped) skipped++;
      else if (r.ok) updated++;
      else {
        failed++;
        failures.push({ key: r.key, error: r.error || 'unknown' });
      }
    }
    if (i + BATCH_SIZE < jobs.length) {
      await new Promise((res) => setTimeout(res, 120));
    }
  }

  console.log('=== PHASE 2 FIRESTORE UPDATE SUMMARY ===');
  console.log({ totalDocs: jobs.length, updated, skipped, failed });
  if (failures.length > 0) {
    console.log('FAILURES:', failures);
    process.exit(1);
  }
})();
