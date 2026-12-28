import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const MEDIA_DIR = path.join(DATA_DIR, 'media');

const HOST = process.env.MOCK_HOST || '0.0.0.0';
const PORT = Number(process.env.MOCK_PORT || 8086);

function readJson(name, fallback) {
  const fullPath = path.join(DATA_DIR, name);
  if (!fs.existsSync(fullPath)) return fallback;
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

const openapi = readJson('openapi.json', { openapi: '3.1.0', paths: {} });
const storesRaw = readJson('stores.json', { items: [], total: 0 });
const catalogRaw = readJson('catalog.json', { items: [], total: 0 });
const mediaIndex = readJson('media-index.json', {});
const certificates = readJson('certificates.json', []);
const bonusCards = readJson('bonus-cards.json', []);

// Mutable in-memory copies so 1C webhook endpoints work during dev session
const stores = Array.isArray(storesRaw.items) ? structuredClone(storesRaw.items) : [];
const products = Array.isArray(catalogRaw.items) ? structuredClone(catalogRaw.items) : [];

function normalizePhoneDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('9')) return `7${digits}`;
  if (digits.length === 11 && digits.startsWith('8')) return `7${digits.slice(1)}`;
  return digits;
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, X-Webhook-Secret');
}

function sendJson(res, status, payload) {
  setCors(res);
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function projectProduct(product, storeId) {
  if (!storeId) return product;
  const filteredSizes = (product.sizes || []).map((sg) => {
    const matchingStores = (sg.stores || []).filter((st) => st.store_id === storeId);
    const totalAvailable = matchingStores.reduce((s, st) => s + (st.qty_available || 0), 0);
    const totalFree = matchingStores.reduce((s, st) => s + (st.qty_free || 0), 0);
    return {
      ...sg,
      total_available: totalAvailable,
      total_free: totalFree,
      stores: matchingStores,
    };
  });
  const availableSizes = filteredSizes
    .filter((sg) => sg.total_free > 0)
    .map((sg) => sg.size);
  return {
    ...product,
    sizes: filteredSizes,
    available_sizes: availableSizes,
  };
}

function recomputeProductSizes(product) {
  const sizes = (product.sizes || []).map((sg) => {
    const totalAvailable = (sg.stores || []).reduce((s, st) => s + (st.qty_available || 0), 0);
    const totalFree = (sg.stores || []).reduce((s, st) => s + (st.qty_free || 0), 0);
    return { ...sg, total_available: totalAvailable, total_free: totalFree };
  });
  sizes.sort((a, b) => Number(a.size) - Number(b.size) || String(a.size).localeCompare(String(b.size)));
  product.sizes = sizes;
  product.available_sizes = sizes.filter((sg) => sg.total_free > 0).map((sg) => sg.size);
}

function applySyncBatch(body, isReconcile = false) {
  let storesUpserted = 0;
  let productsUpserted = 0;
  let sizesUpserted = 0;
  let pricesUpdated = 0;
  let imagesSaved = 0;
  let zeroedStockCount = 0;
  let deactivatedProductsCount = 0;

  for (const incomingStore of body.stores || []) {
    const idx = stores.findIndex((s) => s.id === incomingStore.id);
    if (idx >= 0) {
      stores[idx] = { ...stores[idx], ...incomingStore };
    } else {
      stores.push({ is_active: true, ...incomingStore });
    }
    storesUpserted += 1;
  }

  for (const incomingProd of body.products || []) {
    const idx = products.findIndex((p) => p.id === incomingProd.id);
    if (idx >= 0) {
      products[idx] = {
        ...products[idx],
        ...incomingProd,
        images: products[idx].images,
        sizes: products[idx].sizes,
        available_sizes: products[idx].available_sizes,
      };
    } else {
      products.push({
        gender: 'unisex',
        season: 'demi-season',
        price: 0,
        images: [],
        sizes: [],
        available_sizes: [],
        ...incomingProd,
      });
    }
    productsUpserted += 1;
  }

  for (const priceItem of body.prices || []) {
    const prod = products.find((p) => p.id === priceItem.product_id);
    if (prod) {
      prod.price = Number(priceItem.price);
      if (priceItem.old_price !== undefined) {
        prod.old_price = priceItem.old_price === null ? null : Number(priceItem.old_price);
      }
      pricesUpdated += 1;
    }
  }

  const touchedKeys = new Set();
  for (const stockItem of body.stock || []) {
    const prod = products.find((p) => p.id === stockItem.product_id);
    if (!prod) continue;
    let sizeGroup = prod.sizes.find((sg) => sg.size === String(stockItem.size));
    if (!sizeGroup) {
      sizeGroup = {
        size: String(stockItem.size),
        total_available: 0,
        total_free: 0,
        stores: [],
      };
      prod.sizes.push(sizeGroup);
    }
    const storeInfo = stores.find((s) => s.id === stockItem.store_id);
    const entry = {
      store_id: stockItem.store_id,
      store_name: storeInfo?.name || stockItem.store_id,
      qty_available: Number(stockItem.qty_available ?? 0),
      qty_free: Number(stockItem.qty_free ?? 0),
      barcode: stockItem.barcode ?? null,
    };
    const stIdx = sizeGroup.stores.findIndex((st) => st.store_id === stockItem.store_id);
    if (stIdx >= 0) sizeGroup.stores[stIdx] = entry;
    else sizeGroup.stores.push(entry);
    touchedKeys.add(`${prod.id}::${sizeGroup.size}::${stockItem.store_id}`);
    recomputeProductSizes(prod);
    sizesUpserted += 1;
  }

  if (Array.isArray(body.images)) {
    imagesSaved = body.images.length;
  }

  if (isReconcile) {
    for (const prod of products) {
      for (const sg of prod.sizes || []) {
        for (const st of sg.stores || []) {
          const key = `${prod.id}::${sg.size}::${st.store_id}`;
          if ((body.stock || []).length > 0 && !touchedKeys.has(key)) {
            if (st.qty_available > 0 || st.qty_free > 0) zeroedStockCount += 1;
            st.qty_available = 0;
            st.qty_free = 0;
          }
        }
      }
      recomputeProductSizes(prod);
    }
    if (body.deactivate_missing_products && Array.isArray(body.active_product_ids)) {
      const activeSet = new Set(body.active_product_ids);
      for (const prod of products) {
        if (!activeSet.has(prod.id)) deactivatedProductsCount += 1;
      }
    }
  }

  return {
    sync_id: body.batch_id || `mock-${crypto.randomUUID().slice(0, 8)}`,
    status: 'ok',
    stores_upserted: storesUpserted,
    products_upserted: productsUpserted,
    sizes_upserted: sizesUpserted,
    prices_updated: pricesUpdated,
    images_saved: imagesSaved,
    images_deduplicated: 0,
    ...(isReconcile
      ? {
          zeroed_stock_count: zeroedStockCount,
          deactivated_products_count: deactivatedProductsCount,
        }
      : {}),
  };
}

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = reqUrl.pathname;

  if (method === 'OPTIONS') {
    setCors(res);
    res.writeHead(204);
    res.end();
    return;
  }

  // Health & OpenAPI
  if (method === 'GET' && pathname === '/healthz') {
    sendJson(res, 200, { status: 'ok' });
    return;
  }

  if (method === 'GET' && pathname === '/readyz') {
    sendJson(res, 200, { status: 'ok', database: 'local-mock' });
    return;
  }

  if (method === 'GET' && pathname === '/openapi.json') {
    sendJson(res, 200, openapi);
    return;
  }

  // Stores
  if (method === 'GET' && pathname === '/api/v1/stores') {
    const active = stores.filter((s) => s.is_active !== false);
    sendJson(res, 200, { items: active, total: active.length });
    return;
  }

  // Full offline database snapshot (text-only: stores, products, certificates, bonus cards)
  if (method === 'GET' && pathname === '/api/v1/offline-snapshot') {
    const activeStores = stores.filter((s) => s.is_active !== false);
    sendJson(res, 200, {
      stores: activeStores,
      products,
      certificates,
      bonus_cards: bonusCards,
      generated_at: new Date().toISOString(),
    });
    return;
  }

  // Catalog list
  if (method === 'GET' && pathname === '/api/v1/catalog') {
    const size = reqUrl.searchParams.get('size')?.trim() || '';
    const gender = reqUrl.searchParams.get('gender')?.trim().toLowerCase() || '';
    const season = reqUrl.searchParams.get('season')?.trim().toLowerCase() || '';
    const storeId = reqUrl.searchParams.get('store_id')?.trim() || '';
    const search = reqUrl.searchParams.get('search')?.trim().toLowerCase() || '';
    const inStockOnly = reqUrl.searchParams.get('in_stock_only') === 'true';
    const limitRaw = Number(reqUrl.searchParams.get('limit') || 20);
    const offsetRaw = Number(reqUrl.searchParams.get('offset') || 0);
    const limit = Math.max(1, Math.min(100, Number.isFinite(limitRaw) ? limitRaw : 20));
    const offset = Math.max(0, Number.isFinite(offsetRaw) ? offsetRaw : 0);

    let list = products.map((p) => projectProduct(p, storeId || undefined));

    if (gender) {
      list = list.filter((p) => String(p.gender || '').toLowerCase() === gender);
    }
    if (season) {
      list = list.filter((p) => String(p.season || '').toLowerCase() === season);
    }
    if (size) {
      list = list.filter((p) =>
        (p.sizes || []).some((sg) => sg.size === size && (inStockOnly ? sg.total_free > 0 : sg.total_available > 0 || sg.total_free > 0)),
      );
    } else if (inStockOnly) {
      list = list.filter((p) => (p.sizes || []).some((sg) => sg.total_free > 0));
    }
    if (search) {
      const compact = search.replace(/\s+/g, '');
      list = list.filter((p) => {
        const hay = `${p.name} ${p.article} ${p.brand || ''} ${p.color || ''} ${p.material || ''}`.toLowerCase();
        if (hay.includes(search)) return true;
        return (p.sizes || []).some((sg) =>
          (sg.stores || []).some((st) => (st.barcode || '').toLowerCase().includes(compact)),
        );
      });
    }

    const total = list.length;
    const paged = list.slice(offset, offset + limit);
    sendJson(res, 200, { items: paged, total, limit, offset });
    return;
  }

  // Catalog item by id
  const productMatch = pathname.match(/^\/api\/v1\/catalog\/([^/]+)$/);
  if (method === 'GET' && productMatch) {
    const productId = decodeURIComponent(productMatch[1]);
    const storeId = reqUrl.searchParams.get('store_id')?.trim() || '';
    const found = products.find((p) => p.id === productId);
    if (!found) {
      sendJson(res, 404, { detail: `Product ${productId} not found` });
      return;
    }
    sendJson(res, 200, projectProduct(found, storeId || undefined));
    return;
  }

  // Media files
  const mediaMatch = pathname.match(/^\/api\/v1\/media\/([^/]+)$/);
  if (method === 'GET' && mediaMatch) {
    const imageId = decodeURIComponent(mediaMatch[1]);
    const meta = mediaIndex[imageId];
    if (!meta) {
      sendJson(res, 404, { detail: 'Image not found' });
      return;
    }
    const filePath = path.join(MEDIA_DIR, path.basename(meta.filename));
    if (!fs.existsSync(filePath)) {
      sendJson(res, 404, { detail: 'Image file missing' });
      return;
    }
    setCors(res);
    const data = fs.readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': meta.contentType || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'public, max-age=3600',
    });
    res.end(data);
    return;
  }

  // Gift card nominal
  if (method === 'GET' && pathname === '/api/v1/cards/nominal') {
    const barcode = reqUrl.searchParams.get('barcode')?.trim() || '';
    const hit = certificates.find((c) => c.barcode === barcode);
    if (hit) {
      sendJson(res, 200, hit);
    } else {
      sendJson(res, 200, { found: false, barcode, nominal: null, label: null });
    }
    return;
  }

  // Bonus card balance
  if (method === 'GET' && pathname === '/api/v1/bonus/balance') {
    const rawQuery = reqUrl.searchParams.get('query')?.trim() || '';
    const qLower = rawQuery.toLowerCase();
    const qDigits = normalizePhoneDigits(rawQuery);

    const hit = bonusCards.find((card) => {
      if (card.card_number && card.card_number.toLowerCase() === qLower) return true;
      if (card.barcode && card.barcode === rawQuery.replace(/\s+/g, '')) return true;
      if (qDigits && card.phone && normalizePhoneDigits(card.phone) === qDigits) return true;
      return false;
    });

    if (hit) {
      sendJson(res, 200, { ...hit, query: rawQuery });
    } else {
      sendJson(res, 200, {
        found: false,
        mode: 'mock',
        query: rawQuery,
        card_number: null,
        barcode: null,
        phone: null,
        client_name: null,
        balance: null,
        tier: null,
      });
    }
    return;
  }

  // 1C Webhook sync (in-memory mock)
  if (method === 'POST' && pathname === '/api/v1/webhooks/1c/sync') {
    try {
      const body = await readBody(req);
      sendJson(res, 200, applySyncBatch(body, false));
    } catch {
      sendJson(res, 400, { detail: 'Invalid JSON payload' });
    }
    return;
  }

  if (method === 'POST' && pathname === '/api/v1/webhooks/1c/full-reconcile') {
    try {
      const body = await readBody(req);
      sendJson(res, 200, applySyncBatch(body, true));
    } catch {
      sendJson(res, 400, { detail: 'Invalid JSON payload' });
    }
    return;
  }

  sendJson(res, 404, { detail: `Not found: ${method} ${pathname}` });
});

server.listen(PORT, HOST, () => {
  console.log(
    `[mock-api] Складариум local gateway running at http://127.0.0.1:${PORT} (stores=${stores.length}, products=${products.length}, certs=${certificates.length}, bonus=${bonusCards.length}, media=${Object.keys(mediaIndex).length})`,
  );
});
