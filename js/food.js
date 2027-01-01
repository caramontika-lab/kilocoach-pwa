// Kilocoach PWA – BLS-Katalog, Open Food Facts, KI-Schätzung (OpenRouter).
import * as D from './domain.js';

let catalog = null;
let catalogPromise = null;

export function loadCatalog() {
  if (catalog) return Promise.resolve(catalog);
  if (!catalogPromise) {
    catalogPromise = fetch('data/bls_4_0.tsv').then((r) => r.text()).then((text) => {
      const items = [];
      const lines = text.split('\n');
      for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split('\t');
        if (parts.length < 3) continue;
        const kcal = Number(parts[2]);
        if (!parts[0] || !parts[1] || !isFinite(kcal)) continue;
        items.push({ code: parts[0], name: parts[1], kcal });
      }
      catalog = items;
      return items;
    }).catch((e) => { catalogPromise = null; throw e; });
  }
  return catalogPromise;
}

export async function searchFood(query, limit = 200, codePrefixes = null) {
  const items = await loadCatalog();
  const pool = codePrefixes ? items.filter((it) => codePrefixes.includes(it.code[0])) : items;
  let r = D.rankFood(query, pool);
  if (!r.length) {
    for (const w of fallbackWords(query)) {
      r = D.rankFood(w, pool);
      if (r.length) break;
    }
  }
  return r.slice(0, limit);
}

export async function bestMatch(name) {
  const items = await loadCatalog();
  const r = D.rankFood(name, items, true);
  return r.length ? r[0] : null;
}

// Löst die KI-Bestandteile gegen den BLS auf (ResolveComponents)
export async function resolveComponents(estimate) {
  if (!estimate.components.length) return null;
  await loadCatalog();
  const out = [];
  for (let i = 0; i < estimate.components.length; i++) {
    const c = estimate.components[i];
    const m = await bestMatch(c.name);
    if (m) out.push({ id: 'c' + i, name: c.name, grams: c.grams, kcalPer100g: m.kcal, locked: false, source: 'BLS', blsCode: m.code });
    else out.push({ id: 'c' + i, name: c.name, grams: c.grams, kcalPer100g: c.kcalPer100g, locked: false, source: 'AI', blsCode: null });
  }
  return out;
}

// Bild verkleinern: längste Kante 1024, JPEG 80 % (ImagePreparer)
export async function prepareImage(file) {
  const bitmap = await createImageBitmap(file);
  const max = 1024;
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > max ? max / longest : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
  return dataUrl;
}

export const DEFAULT_AI_URL = 'https://openrouter.ai/api/v1/chat/completions';

export async function estimateMeal(dataUrl, apiKey, model, baseUrl) {
  if (!apiKey) return { ok: false, error: 'NO_KEY' };
  let url = (baseUrl || '').trim() || DEFAULT_AI_URL;
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  // Modellnamen sind bei entrim groß/klein-sensitiv; iOS schreibt „Deepseek"
  const mName = (model || 'google/gemma-4-31b-it:free').replace(/^deepseek-ai\/deepseek-/i, 'deepseek-ai/DeepSeek-');
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: mName,
        temperature: 0.2,
        messages: [{ role: 'user', content: [{ type: 'text', text: D.MEAL_PROMPT }, { type: 'image_url', image_url: { url: dataUrl } }] }],
      }),
    });
  } catch (e) {
    return { ok: false, error: 'NETWORK' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, error: 'NO_KEY' };
  if (res.status === 429) return { ok: false, error: 'RATE_LIMITED' };
  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = j?.error?.message || j?.detail || j?.error || '';
      if (typeof detail !== 'string') detail = JSON.stringify(detail);
    } catch (e) { /* keine JSON-Antwort */ }
    return { ok: false, error: 'UNAVAILABLE', status: res.status, detail: String(detail).slice(0, 240) };
  }
  let body;
  try { body = await res.json(); } catch (e) { return { ok: false, error: 'INVALID_RESPONSE' }; }
  const content = body?.choices?.[0]?.message?.content;
  const est = content ? D.parseEstimate(content) : null;
  if (!est) return { ok: false, error: 'INVALID_RESPONSE' };
  return { ok: true, estimate: est, model: mName };
}

export async function lookupBarcode(code) {
  const clean = String(code).replace(/\D/g, '');
  if (!clean) return { kind: 'NOT_FOUND' };
  let res;
  try {
    res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json?fields=product_name,product_name_de,brands,nutriments,serving_quantity,quantity`, {
      headers: { Accept: 'application/json' },
    });
  } catch (e) { return { kind: 'NETWORK' }; }
  if (!res.ok) return { kind: res.status === 404 ? 'NOT_FOUND' : 'NETWORK' };
  let json;
  try { json = await res.json(); } catch (e) { return { kind: 'NETWORK' }; }
  if (json.status === 0 || !json.product) return { kind: 'NOT_FOUND' };
  const p = json.product;
  const name = (p.product_name_de || p.product_name || p.brands || '').trim();
  const kcal = Number(p.nutriments?.['energy-kcal_100g'] ?? NaN);
  if (!name) return { kind: 'NOT_FOUND' };
  const serving = Number(p.serving_quantity);
  const pack = parseFloat(String(p.quantity || '').replace(',', '.'));
  if (!isFinite(kcal)) {
    return { kind: 'NO_KCAL', product: { name, kcalPer100g: null, servingGrams: isFinite(serving) ? Math.round(serving) : null, packageGrams: isFinite(pack) ? Math.round(pack * 1000 > 0 && pack < 50 ? pack * 1000 : pack) : null } };
  }
  return {
    kind: 'FOUND',
    product: {
      name,
      kcalPer100g: Math.round(kcal),
      servingGrams: isFinite(serving) ? Math.round(serving) : null,
      packageGrams: isFinite(pack) ? Math.round(pack) : null,
    },
  };
}


// ---- Websuche (McDonald's Österreich als mitgelieferte Nährwertliste, sonst Open Food Facts)

export function normText(v) {
  return String(v == null ? '' : v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
}

// Suchrückfall: die Suchwörter absteigend nach Länge (nur bei mehreren Wörtern).
function fallbackWords(query) {
  const toks = String(query == null ? '' : query).trim().split(/\s+/).filter(Boolean);
  if (toks.length < 2) return [];
  return toks.slice().sort((a, b) => b.length - a.length);
}

let mcdPromise = null;

export function loadMcd() {
  if (!mcdPromise) {
    mcdPromise = fetch('data/mcdonalds_at.json')
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((d) => (d.items || []).filter((it) => it && it.name && isFinite(it.kcal)))
      .catch(() => { mcdPromise = null; return []; });
  }
  return mcdPromise;
}

export function searchMcd(items, query, limit = 12) {
  const qn = normText(query);
  let r = mcdRank(items, qn, limit);
  if (!r.length) {
    for (const w of fallbackWords(query)) {
      const wn = normText(w);
      if (!wn || wn === qn) continue;
      r = mcdRank(items, wn, limit);
      if (r.length) break;
    }
  }
  return r;
}

function mcdRank(items, qn, limit) {
  const toks = qn.split(' ').filter(Boolean);
  if (!toks.length) return [];
  const scored = [];
  for (const it of items || []) {
    const nn = normText(it.name);
    if (!toks.every((t) => nn.includes(t))) continue;
    let sc = 0;
    if (nn === qn) sc += 100;
    else if (nn.startsWith(qn)) sc += 40;
    const words = nn.split(' ');
    for (const t of toks) if (words.some((w) => w.startsWith(t))) sc += 10;
    sc -= nn.length * 0.05;
    scored.push([sc, it]);
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name, 'de'));
  return scored.slice(0, limit).map((x) => x[1]);
}

async function offSearchOnce(query, limit) {
  const url = 'https://search.openfoodfacts.org/search?q=' + encodeURIComponent(query) +
    '&page_size=' + Math.min(Math.max(limit, 5), 20) +
    '&fields=product_name,brands,nutriments,serving_quantity,quantity,code';
  let res;
  try { res = await fetch(url, { headers: { Accept: 'application/json' } }); } catch (e) { return { error: 'NETWORK' }; }
  if (!res.ok) return { error: 'HTTP ' + res.status };
  let json;
  try { json = await res.json(); } catch (e) { return { error: 'JSON' }; }
  return { hits: json.hits || [] };
}

function offMapHits(hits, limit) {
  const out = []; const seen = new Set();
  for (const h of hits) {
    const kcal = Number(h.nutriments && h.nutriments['energy-kcal_100g']);
    const name = String(h.product_name || '').trim();
    if (!name || !isFinite(kcal) || kcal < 1) continue;
    const key = String(h.code || name);
    if (seen.has(key)) continue;
    seen.add(key);
    const brands = (Array.isArray(h.brands) ? h.brands : [h.brands]).filter(Boolean)
      .map((b) => String(b).replace(/^[a-z]{2}:/, '')).filter(Boolean);
    out.push({
      name,
      brand: brands.join(', ').slice(0, 40),
      kcal100: Math.round(kcal),
      serving: Number(h.serving_quantity) || null,
      code: String(h.code || ''),
    });
    if (out.length >= limit) break;
  }
  return out;
}

export async function searchOpenFoodFacts(query, limit = 12) {
  let r = await offSearchOnce(query, limit);
  if (r.error) return { ok: false, error: r.error };
  let out = offMapHits(r.hits, limit);
  // OFF sucht wörtlich: wenn nichts Verwertbares übrig bleibt (keine Treffer oder
  // Treffer ohne kcal), notfalls nur mit dem längsten Wort weitersuchen
  if (!out.length) {
    for (const w of fallbackWords(query)) {
      r = await offSearchOnce(w, limit);
      if (r.error) return { ok: false, error: r.error };
      out = offMapHits(r.hits, limit);
      if (out.length) break;
    }
  }
  return { ok: true, results: out };
}
