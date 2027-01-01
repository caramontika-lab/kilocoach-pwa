import test from 'node:test';
import assert from 'node:assert/strict';
import { normText, searchMcd, searchFood, searchOpenFoodFacts } from '../js/food.js';

const items = [
  { name: 'McMuffin Bacon and Egg', kcal: 397 },
  { name: 'McMuffin Cheese and Egg', kcal: 283 },
  { name: 'Big Mac®', kcal: 550 },
  { name: 'Hüttenburger Junior', kcal: 378 },
];

test('normText normalisiert Umlaute, ß und Sonderzeichen', () => {
  assert.equal(normText('Hüttenburger Junior'), 'huttenburger junior');
  assert.equal(normText('Big Mac®'), 'big mac');
  assert.equal(normText('Caffè Latte'), 'caffe latte');
});

test('searchMcd findet „mcmuffin bacon" ohne Rücksicht auf Schreibweise', () => {
  const r = searchMcd(items, 'mcmuffin bacon');
  assert.equal(r.length, 1);
  assert.equal(r[0].name, 'McMuffin Bacon and Egg');
});

test('searchMcd findet Umlaut-Namen auch ohne Umlaut', () => {
  assert.equal(searchMcd(items, 'huttenburger')[0].kcal, 378);
});

test('searchMcd verlangt alle Suchwörter; ohne Treffer Rückfall aufs längste Wort', () => {
  assert.equal(searchMcd(items, 'mcmuffin bacon').length, 1);
  // kein Eintrag enthält alle drei Wörter -> Rückfall aufs längste Wort („mcmuffin")
  assert.equal(searchMcd(items, 'mcmuffin bacon schinken').length, 2);
});

test('searchFood: Rückfall aufs längste Wort (Orangensaft frisch gepresst)', async () => {
  const tsv = 'code\tname\tkcal\nF603600\tOrangensaft\t41\nP3A2000\tSekt mit Orangensaft\t58\n';
  globalThis.fetch = async () => ({ ok: true, text: async () => tsv });
  const r = await searchFood('Orangensaft frisch gepresst', 5);
  assert.equal(r.length, 2);
  assert.equal(r[0].name, 'Orangensaft');
  assert.equal(r[0].kcal, 41);
});

test('searchOpenFoodFacts: Rückfall, wenn Treffer keine kcal haben', async () => {
  globalThis.fetch = async (url) => {
    const hits = String(url).includes('frisch')
      ? [{ product_name: 'Frisch gepresster Orangensaft', nutriments: {}, code: '1' }]
      : [{ product_name: 'Orangensaft', nutriments: { 'energy-kcal_100g': 41 }, code: '2' }];
    return { ok: true, json: async () => ({ hits }) };
  };
  const r = await searchOpenFoodFacts('Orangensaft frisch gepresst', 5);
  assert.equal(r.ok, true);
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].kcal100, 41);
});
