import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const BASE_URL = (process.env.GATEWAY_URL || 'http://127.0.0.1:8086').replace(/\/+$/, '');

const CERT_BARCODES = [
  '2000000003001',
  '2000000005001',
  '2000000005002',
  '2000000010001',
];

const BONUS_CARDS = [
  'KZ-100001',
  'KZ-100002',
  'KZ-100003',
  'KZ-100004',
  'KZ-100005',
  'KZ-100006',
];

function extFromContentType(ct) {
  const lower = (ct || '').toLowerCase();
  if (lower.includes('svg')) return '.svg';
  if (lower.includes('png')) return '.png';
  if (lower.includes('webp')) return '.webp';
  if (lower.includes('gif')) return '.gif';
  return '.jpg';
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

async function main() {
  console.log(`Exporting snapshot from ${BASE_URL} ...`);
  fs.mkdirSync(MEDIA_DIR, { recursive: true });

  // 1. OpenAPI schema
  const openapi = await fetchJson(`${BASE_URL}/openapi.json`);
  writeJson(path.join(DATA_DIR, 'openapi.json'), openapi);

  // 2. Stores
  const stores = await fetchJson(`${BASE_URL}/api/v1/stores`);
  writeJson(path.join(DATA_DIR, 'stores.json'), stores);

  // 3. Full paginated catalog
  const allItems = [];
  let offset = 0;
  let total = Infinity;
  while (offset < total) {
    const page = await fetchJson(`${BASE_URL}/api/v1/catalog?limit=100&offset=${offset}`);
    total = page.total;
    if (!Array.isArray(page.items) || page.items.length === 0) break;
    allItems.push(...page.items);
    offset += page.items.length;
  }
  writeJson(path.join(DATA_DIR, 'catalog.json'), {
    items: allItems,
    total: allItems.length,
  });

  // 4. All product media files
  const mediaIndex = {};
  const uniqueImages = new Map();
  for (const product of allItems) {
    for (const img of product.images || []) {
      if (img?.id && img?.url && !uniqueImages.has(img.id)) {
        uniqueImages.set(img.id, img.url);
      }
    }
  }

  for (const [imageId, relUrl] of uniqueImages.entries()) {
    const fullUrl = relUrl.startsWith('http') ? relUrl : `${BASE_URL}${relUrl}`;
    const res = await fetch(fullUrl);
    if (!res.ok) {
      console.warn(`WARN: skipped image ${imageId} (HTTP ${res.status})`);
      continue;
    }
    const contentType = res.headers.get('content-type') || 'application/octet-stream';
    const ext = extFromContentType(contentType);
    const filename = `${imageId}${ext}`;
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(path.join(MEDIA_DIR, filename), buf);
    mediaIndex[imageId] = { filename, contentType };
  }
  writeJson(path.join(DATA_DIR, 'media-index.json'), mediaIndex);

  // 5. Gift certificates
  const certificates = [];
  for (const barcode of CERT_BARCODES) {
    const data = await fetchJson(
      `${BASE_URL}/api/v1/cards/nominal?barcode=${encodeURIComponent(barcode)}`,
    );
    if (data?.found) certificates.push(data);
  }
  writeJson(path.join(DATA_DIR, 'certificates.json'), certificates);

  // 6. Bonus cards
  const bonusCards = [];
  for (const card of BONUS_CARDS) {
    const data = await fetchJson(
      `${BASE_URL}/api/v1/bonus/balance?query=${encodeURIComponent(card)}`,
    );
    if (data?.found) bonusCards.push(data);
  }
  writeJson(path.join(DATA_DIR, 'bonus-cards.json'), bonusCards);

  // 7. Count barcodes
  const barcodes = new Set();
  for (const product of allItems) {
    for (const sg of product.sizes || []) {
      for (const st of sg.stores || []) {
        if (st.barcode) barcodes.add(st.barcode);
      }
    }
  }

  const meta = {
    exportedAt: new Date().toISOString(),
    source: BASE_URL,
    counts: {
      stores: stores.items?.length ?? 0,
      products: allItems.length,
      barcodes: barcodes.size,
      images: Object.keys(mediaIndex).length,
      certificates: certificates.length,
      bonusCards: bonusCards.length,
    },
  };
  writeJson(path.join(DATA_DIR, 'meta.json'), meta);

  console.log('Snapshot exported successfully:');
  console.log(JSON.stringify(meta, null, 2));
}

main().catch((err) => {
  console.error('Export failed:', err);
  process.exit(1);
});
