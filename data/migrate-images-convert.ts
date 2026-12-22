import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';

const BACKUP_PATH = path.resolve('data/firestore-image-backup.json');
const MANIFEST_PATH = path.resolve('data/image-migration-manifest.json');
const OUT_DIR = path.resolve('public/toys');
const TMP_DIR = path.resolve('data/.img-migrate-tmp');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const backup = JSON.parse(fs.readFileSync(BACKUP_PATH, 'utf8'));
const manifest: {
  createdAt: string;
  updatedAt: string;
  imagesBySha: Record<string, {
    sha256: string;
    filename: string;
    url: string;
    originalMime: string;
    originalDataUrlBytes: number;
    originalBinaryBytes: number;
    webpBytes: number;
    lossless: boolean;
    width?: number;
    height?: number;
    usedBy: string[];
  }>;
  docUpdates: Record<string, Record<string, any>>;
} = fs.existsSync(MANIFEST_PATH)
  ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  : {
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      imagesBySha: {},
      docUpdates: {},
    };

function slugify(raw: string): string {
  return String(raw || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36) || 'item';
}

function parseFirestoreVal(v: any): any {
  if (!v || typeof v !== 'object') return undefined;
  if ('stringValue' in v) return String(v.stringValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(parseFirestoreVal);
  if ('mapValue' in v) {
    const out: Record<string, any> = {};
    for (const [k, val] of Object.entries(v.mapValue.fields || {})) out[k] = parseFirestoreVal(val);
    return out;
  }
  return undefined;
}

function extForMime(mime: string): string {
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  return 'jpg';
}

function decodeDataUrl(dataUrl: string): { mime: string; buffer: Buffer } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) return null;
  return { mime, buffer };
}

function ensureImageSaved(
  dataUrl: string,
  nameHint: string,
  usageRef: string,
  options: { lossless?: boolean } = {}
): { url: string; sha256: string; reused: boolean } {
  const decoded = decodeDataUrl(dataUrl);
  if (!decoded) {
    throw new Error(`Invalid data URL for ${usageRef}`);
  }
  const sha256 = crypto.createHash('sha256').update(decoded.buffer).digest('hex');
  const existing = manifest.imagesBySha[sha256];
  if (existing && fs.existsSync(path.join(OUT_DIR, existing.filename))) {
    if (!existing.usedBy.includes(usageRef)) {
      existing.usedBy.push(usageRef);
    }
    return { url: existing.url, sha256, reused: true };
  }

  const hash8 = sha256.slice(0, 8);
  const safeBase = slugify(nameHint);
  const filename = `${safeBase}-${hash8}.webp`;
  const outPath = path.join(OUT_DIR, filename);
  const tmpIn = path.join(TMP_DIR, `${hash8}.${extForMime(decoded.mime)}`);

  if (!fs.existsSync(outPath)) {
    fs.writeFileSync(tmpIn, decoded.buffer);
    const args = options.lossless
      ? [tmpIn, '-auto-orient', '-define', 'webp:lossless=true', '-define', 'webp:method=6', outPath]
      : [tmpIn, '-auto-orient', '-strip', '-quality', '82', '-define', 'webp:method=5', outPath];
    execFileSync('convert', args, { stdio: 'pipe' });
    fs.rmSync(tmpIn, { force: true });
  }

  const stat = fs.statSync(outPath);
  if (stat.size <= 0) {
    throw new Error(`Converted WebP is empty: ${outPath}`);
  }

  let width: number | undefined;
  let height: number | undefined;
  try {
    const dims = execFileSync('identify', ['-format', '%w %h', outPath], { encoding: 'utf8' }).trim();
    const [w, h] = dims.split(' ').map(Number);
    if (Number.isFinite(w) && Number.isFinite(h)) {
      width = w;
      height = h;
    }
  } catch {}

  const entry = {
    sha256,
    filename,
    url: `/toys/${filename}`,
    originalMime: decoded.mime,
    originalDataUrlBytes: dataUrl.length,
    originalBinaryBytes: decoded.buffer.length,
    webpBytes: stat.size,
    lossless: Boolean(options.lossless),
    width,
    height,
    usedBy: [usageRef],
  };
  manifest.imagesBySha[sha256] = entry;
  return { url: entry.url, sha256, reused: false };
}

let totalOccurrences = 0;
let newlyConverted = 0;
let deduplicatedReuses = 0;
let failedCount = 0;
const failures: Array<{ ref: string; error: string }> = [];

// Process products FIRST so orders/rescueDeals/cartItems reuse clean product-slugged filenames!
const orderedCollections = ['products', 'rescueDeals', 'orders', 'cartItems', 'settings'];

for (const col of orderedCollections) {
  const docs = backup.collections[col];
  if (!Array.isArray(docs)) continue;
  manifest.docUpdates[col] = manifest.docUpdates[col] || {};

  for (const docRecord of docs) {
    const docId = docRecord.docId;
    const rawFields = docRecord.rawFields || {};
    const parsed: Record<string, any> = {};
    for (const [k, v] of Object.entries(rawFields)) {
      parsed[k] = parseFirestoreVal(v);
    }

    const nameHint =
      col === 'settings'
        ? 'playnix-payment-qr'
        : parsed.slug || parsed.name || parsed.productName || parsed.title || `${col}-${docId}`;

    const patch: Record<string, any> = {};
    const maskFields: string[] = [];

    const replaceField = (fieldName: string, lossless = false) => {
      const val = parsed[fieldName];
      if (typeof val === 'string' && val.startsWith('data:image/')) {
        totalOccurrences++;
        try {
          const res = ensureImageSaved(val, String(nameHint), `${col}/${docId}.${fieldName}`, { lossless });
          if (res.reused) deduplicatedReuses++;
          else newlyConverted++;
          patch[fieldName] = res.url;
          maskFields.push(fieldName);
        } catch (err: any) {
          failedCount++;
          failures.push({ ref: `${col}/${docId}.${fieldName}`, error: String(err?.message || err) });
        }
      }
    };

    if (col === 'products' || col === 'rescueDeals') {
      replaceField('imageUrl');
      if (Array.isArray(parsed.imageUrls)) {
        let changed = false;
        const nextUrls = parsed.imageUrls.map((u: any, idx: number) => {
          if (typeof u === 'string' && u.startsWith('data:image/')) {
            totalOccurrences++;
            try {
              const res = ensureImageSaved(u, String(nameHint), `${col}/${docId}.imageUrls[${idx}]`);
              if (res.reused) deduplicatedReuses++;
              else newlyConverted++;
              changed = true;
              return res.url;
            } catch (err: any) {
              failedCount++;
              failures.push({ ref: `${col}/${docId}.imageUrls[${idx}]`, error: String(err?.message || err) });
              return u;
            }
          }
          return u;
        });
        if (changed) {
          patch.imageUrls = nextUrls;
          maskFields.push('imageUrls');
        }
      }
    } else if (col === 'orders') {
      replaceField('productImageUrl');
      if (Array.isArray(parsed.items)) {
        let changed = false;
        const nextItems = parsed.items.map((it: any, idx: number) => {
          if (it && typeof it.productImage === 'string' && it.productImage.startsWith('data:image/')) {
            totalOccurrences++;
            try {
              const res = ensureImageSaved(
                it.productImage,
                String(it.productName || nameHint),
                `${col}/${docId}.items[${idx}].productImage`
              );
              if (res.reused) deduplicatedReuses++;
              else newlyConverted++;
              changed = true;
              return { ...it, productImage: res.url };
            } catch (err: any) {
              failedCount++;
              failures.push({ ref: `${col}/${docId}.items[${idx}].productImage`, error: String(err?.message || err) });
              return it;
            }
          }
          return it;
        });
        if (changed) {
          patch.items = nextItems;
          maskFields.push('items');
        }
      }
    } else if (col === 'cartItems') {
      replaceField('productImageUrl');
    } else if (col === 'settings') {
      replaceField('paymentQrUrl', true);
    }

    if (maskFields.length > 0) {
      manifest.docUpdates[col][docId] = { patch, maskFields };
    }
  }
}

manifest.updatedAt = new Date().toISOString();
fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
fs.rmSync(TMP_DIR, { recursive: true, force: true });

const allEntries = Object.values(manifest.imagesBySha);
const totalOrigDataUrlBytes = allEntries.reduce((a, e) => a + e.originalDataUrlBytes, 0);
const totalOrigBinaryBytes = allEntries.reduce((a, e) => a + e.originalBinaryBytes, 0);
const totalWebpBytes = allEntries.reduce((a, e) => a + e.webpBytes, 0);

console.log('=== PHASE 2 CONVERSION SUMMARY ===');
console.log({
  totalOccurrences,
  uniqueFilesCreated: allEntries.length,
  newlyConverted,
  deduplicatedReuses,
  failedCount,
  originalUniqueDataUrlKiB: (totalOrigDataUrlBytes / 1024).toFixed(1),
  originalUniqueBinaryKiB: (totalOrigBinaryBytes / 1024).toFixed(1),
  newWebpDirectoryKiB: (totalWebpBytes / 1024).toFixed(1),
  savingsVsBinaryPct: ((1 - totalWebpBytes / Math.max(1, totalOrigBinaryBytes)) * 100).toFixed(1) + '%',
  docsPrepared: Object.fromEntries(Object.entries(manifest.docUpdates).map(([k, v]) => [k, Object.keys(v).length])),
});
if (failures.length > 0) {
  console.log('FAILURES:', failures);
  process.exit(1);
}
