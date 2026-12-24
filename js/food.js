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
  return D.rankFood(query, pool).slice(0, limit);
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
