import test from 'node:test';
import assert from 'node:assert/strict';
import { normText, searchMcd } from '../js/food.js';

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

test('searchMcd verlangt alle Suchwörter', () => {
  assert.equal(searchMcd(items, 'mcmuffin bacon schinken').length, 0);
});
