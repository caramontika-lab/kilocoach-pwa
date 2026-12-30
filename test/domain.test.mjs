import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/domain.js';

test('BMR und TDEE nach Mifflin-St Jeor', () => {
  const b = D.bmr('MALE', 80, 180, 30);
  assert.equal(b, 1780);
  assert.equal(D.bmr('FEMALE', 60, 165, 30), 10 * 60 + 6.25 * 165 - 5 * 30 - 161);
  assert.equal(D.tdee(b, 1.2, 0), 2136);
  assert.equal(D.minIntake(b), 1580);
  assert.equal(D.activityNetKcal(8, b, 60), (8 - 1) * b / 24);
  assert.equal(D.activityNetKcal(1, b, 60), 0);
});

test('BMI und Zielgewichtsspanne', () => {
  assert.ok(Math.abs(D.bmi(80, 180) - 24.69) < 0.01);
  const r = D.targetWeightRange(180);
  assert.equal(r.lower, 60.0);
  assert.equal(r.upper, 80.6);
});

test('Basisfaktor-Raster', () => {
  const v = D.baseFactorValues();
  assert.equal(v.length, 13);
  assert.equal(v[0], 1.0);
  assert.equal(v[12], 1.6);
  assert.equal(D.baseFactorSnap(1.22), 1.2);
  assert.equal(D.baseFactorSnap(1.28), 1.3);
  assert.equal(D.baseFactorSnap(0.5), 1.0);
});

test('Defizitgrenze [E6]', () => {
  assert.deepEqual(D.maxDeficit(null, 1780, 1.2), { valueKcal: 500, locked: false });
  assert.deepEqual(D.maxDeficit(null, 1780, 1.0), { valueKcal: 200, locked: false });
  assert.deepEqual(D.maxDeficit(null, 1780, 1.0).valueKcal, 200);
  // knapp unter 100 → gesperrt
  assert.deepEqual(D.maxDeficit(1600, 1780, 1.2), { valueKcal: 0, locked: true });
  assert.deepEqual(D.deficitSteps(200), [100, 125, 150, 175, 200]);
  assert.deepEqual(D.deficitSteps(75), []);
  assert.equal(D.sixMonthLossKg(500), (500 * 182) / 7700);
});

test('Gewichtstrend EWMA [G2] und Wochenänderung [G3]', () => {
  const ms = [
    { logicalDate: '2026-12-01', timestamp: 1, kg: 80 },
    { logicalDate: '2026-12-02', timestamp: 2, kg: 79 },
  ];
  const s = D.weightSeries(ms);
  assert.equal(s.length, 2);
  assert.equal(s[0].trendKg, 80);
  assert.ok(Math.abs(s[1].trendKg - (80 + 0.1 * (79 - 80))) < 1e-9);
  // Lücke: Δ = 5 Tage → α = 1 − 0,9^5
  const s2 = D.weightSeries([ms[0], { logicalDate: '2026-12-06', timestamp: 3, kg: 78 }]);
  assert.ok(Math.abs(s2[1].trendKg - (80 + (1 - Math.pow(0.9, 5)) * (78 - 80))) < 1e-9);
  // Vor der ersten Messung gilt die erste
  assert.equal(D.trendAt('2026-11-01', ms), 80);
  // Wochenänderung braucht 14 Tage Historie
  assert.equal(D.weeklyChangeKg('2026-12-02', ms), null);
  const long = [{ logicalDate: '2026-11-01', timestamp: 1, kg: 82 }, { logicalDate: '2026-11-29', timestamp: 2, kg: 80 }];
  const ch = D.weeklyChangeKg('2026-12-01', long);
  // Trend am 29.11. = 82 + (1-0.9^28)*(80-82); Trend am 17.11. = 82
  const t29 = 82 + (1 - Math.pow(0.9, 28)) * (80 - 82);
  assert.ok(Math.abs(ch - (t29 - 82) / 2) < 1e-9);
  // Reihenfolge egal
  assert.deepEqual(D.weightSeries([...ms].reverse()), s);
});

test('Logischer Tag und ISO-Woche', () => {
  assert.equal(D.todayLogical(new Date(2026, 11, 21, 2, 30)), '2026-12-20');
  assert.equal(D.todayLogical(new Date(2026, 11, 21, 3, 0)), '2026-12-21');
  assert.equal(D.weekIdString('2026-12-21'), '2026-W52');
  assert.equal(D.weekIdString('2027-01-01'), '2026-W53');
  assert.equal(D.mondayOfWeek('2026-12-21'), '2026-12-21');
  assert.equal(D.mondayOfWeek('2026-12-27'), '2026-12-21');
  assert.equal(D.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(D.diffDays('2026-12-01', '2026-12-21'), 20);
});

test('Tagesstatus, Woche [T9] und kumulierte Bilanz', () => {
  assert.equal(D.dayStatus(false, true, 1000, 1500), 'OPEN');
  assert.equal(D.dayStatus(true, false, 0, 1500), 'OPEN');
  assert.equal(D.dayStatus(true, true, 1400, 1500), 'INVALID');
  assert.equal(D.dayStatus(true, true, 1500, 1500), 'CLOSED');

  const mk = (date, balance, targetDeficit = 300) => ({ date, balance, targetDeficit, status: 'CLOSED', tdee: 2000, intakeKcal: 2000 + balance, minIntake: 1500 });
  const days = [mk('2026-12-21', -150), mk('2026-12-22', -120), mk('2026-12-23', 30)];
  const w = D.summarizeWeek('2026-W52', days, '2026-12-21', '2026-12-23');
  assert.equal(w.closedDays, 3);
  assert.equal(w.daysInWeek, 3);
  assert.equal(w.enoughData, true);
  assert.equal(w.avgBalance, -80);
  assert.equal(w.sumBalance, -240);
  const w2 = D.summarizeWeek('2026-W52', days.slice(0, 2), '2026-12-21', '2026-12-22');
  assert.equal(w2.enoughData, false);
  assert.equal(w2.avgBalance, null);

  const c = D.cumulativeBalance(days);
  assert.equal(c.soll, -900);
  assert.equal(c.ist, -240);
  assert.equal(c.differenz, 660);
  assert.equal(c.closedDays, 3);
  assert.deepEqual(D.cumulativeBalance([]), { closedDays: 0, soll: 0, ist: 0, differenz: 0, avgBalance: null });
});

test('Vortage ohne Einträge [N4]', () => {
  const s = [
    { date: '2026-12-18', status: 'OPEN' },
    { date: '2026-12-19', status: 'CLOSED' },
    { date: '2026-12-20', status: 'OPEN' },
    { date: '2026-12-21', status: 'OPEN' },
  ];
  assert.deepEqual(D.openPastDays(s, '2026-12-21', '2026-12-10'), ['2026-12-18', '2026-12-20']);
});

test('Prognose Plan und Ist [G5]', () => {
  const p = D.forecastPlan(80, 75, 500, '2026-12-21');
  assert.deepEqual(p, { kind: 'ON_DATE', date: D.addDays('2026-12-21', 77), days: 77 });
  assert.deepEqual(D.forecastPlan(74, 75, 500, '2026-12-21'), { kind: 'REACHED' });
  assert.equal(D.forecastPlan(80, 75, 0, '2026-12-21'), null);

  const mk = (date, balance) => ({ date, balance, status: 'CLOSED' });
  const summaries = [];
  for (let i = 1; i <= 10; i++) summaries.push(mk(D.addDays('2026-12-21', -i), -400));
  const a = D.forecastActual(summaries, 80, 75, '2026-12-21');
  assert.equal(a.kind, 'RANGE');
  assert.equal(a.mid, D.addDays('2026-12-21', Math.ceil((5 * 7700) / 400 - 1e-9)));
  assert.equal(a.earliest, a.mid); // keine Streuung
  assert.equal(D.forecastActual(summaries.slice(0, 5), 80, 75, '2026-12-21').kind, 'TOO_LITTLE_DATA');
  assert.equal(D.forecastActual(summaries.map((s) => ({ ...s, balance: 100 })), 80, 75, '2026-12-21').kind, 'NOT_REACHABLE');
  assert.equal(D.forecastActual(summaries, 74, 75, '2026-12-21').kind, 'REACHED');
  // heute zählt nie
  const withToday = [...summaries, mk('2026-12-21', -400)];
  assert.deepEqual(D.forecastActual(withToday, 80, 75, '2026-12-21'), a);
});

test('Streak', () => {
  const days = [
    { date: '2026-12-19', status: 'CLOSED' },
    { date: '2026-12-20', status: 'CLOSED' },
  ];
  assert.deepEqual(D.streakState(days, '2026-12-21', '2026-12-01'), { kind: 'RUNNING', days: 2 });
  assert.deepEqual(D.streakState([days[0]], '2026-12-21', '2026-12-01'), { kind: 'WAITING', days: 1 });
  assert.deepEqual(D.streakState([], '2026-12-21', '2026-12-01'), { kind: 'FRESH' });
  assert.deepEqual(D.streakState(days, '2026-12-21', '2026-12-21'), { kind: 'NONE' });
  assert.equal(D.nextMilestone(2), 3);
  assert.equal(D.nextMilestone(100), 200);
});

test('Getränke', () => {
  assert.equal(D.drinkKcal(0.5, 420), 210);
  assert.equal(D.addLiters(0.2, 330), 0.53);
  assert.equal(D.addLiters(9.9, 500), 10);
  assert.equal(D.formatLiters(0.53), '0,53');
  assert.equal(D.formatMl(500), '0,5');
  assert.equal(D.parseKcalPerLiter('420'), 420);
  assert.equal(D.parseKcalPerLiter('0'), null);
  assert.equal(D.parseKcalPerLiter('9001'), null);
  assert.deepEqual(D.sanitizeAmounts([500, 999]), [500]);
  assert.deepEqual(D.sanitizeAmounts([]), [200, 330, 500]);
});

test('Eingabeprüfungen', () => {
  assert.deepEqual(D.validateIntake(' Quesadilla ', '700').input, { name: 'Quesadilla', kcal: 700 });
  assert.equal(D.validateIntake('', '700').errors.name, 'REQUIRED');
  assert.equal(D.validateIntake('x', '').errors.kcal, 'REQUIRED');
  assert.equal(D.validateIntake('x', '7.5').errors.kcal, 'INVALID');
  assert.equal(D.validateIntake('x', '5001').errors.kcal, 'OUT_OF_RANGE');
  assert.equal(D.validateIntake('x', '0').errors.kcal, 'OUT_OF_RANGE');

  const dishes = [{ id: 'a', name: 'Pizza', kcal: 600 }];
  assert.equal(D.validateDish('pizza', '500', dishes).errors.name, 'DUPLICATE');
  assert.deepEqual(D.validateDish('Pizza', '500', dishes, 'a').input, { name: 'Pizza', kcal: 500 });

  const types = [{ id: 't1', name: 'Cola' }];
  assert.equal(D.validateDrinkType('cola', '420', [500], types).nameError, 'DUPLICATE');
  assert.equal(D.validateDrinkType('Fanta', '420', [], types).amountsInvalid, true);
  assert.deepEqual(D.validateDrinkType('Fanta', '420', [330, 500], types).input, { name: 'Fanta', kcalPerLiter: 420, amountsMl: [330, 500] });

  assert.deepEqual(D.validateActivityType('Laufen', '9,5', []).input, { name: 'Laufen', met: 9.5 });
  assert.equal(D.validateActivityType('Laufen', '24', []).errors.met, 'OUT_OF_RANGE');
  assert.equal(D.validateActivityType('X', '0.5', []).errors.met, 'OUT_OF_RANGE');
  assert.deepEqual(D.validateDuration('45'), { durationMin: 45, error: null });
  assert.equal(D.validateDuration('0').error, 'OUT_OF_RANGE');
  assert.equal(D.validateDuration('601').error, 'OUT_OF_RANGE');

  assert.deepEqual(D.validateProfile(180, 1980, 'MALE', 80, '2026-12-21'), {});
  assert.equal(D.validateProfile(80, 1980, 'MALE', 80, '2026-12-21').height, 'OUT_OF_RANGE');
  assert.equal(D.validateProfile(180, 2020, 'MALE', 80, '2026-12-21').birthYear, 'OUT_OF_RANGE');
  assert.equal(D.validateProfile(180, 1980, null, 80, '2026-12-21').sex, 'REQUIRED');
  assert.equal(D.validateProfile(180, 1980, 'MALE', 20, '2026-12-21').weight, 'OUT_OF_RANGE');
});

test('Komposition: Portionen und Verteilung', () => {
  assert.deepEqual(D.largestRemainder(520, [250, 250]), [260, 260]);
  assert.deepEqual(D.largestRemainder(10, [1, 1, 1]), [4, 3, 3]);
  const est = { name: 'Spaghetti Bolognese', components: [{ name: 'Spaghetti, gekocht', grams: 250, kcalPer100g: 150 }, { name: 'Tomatensoße', grams: 150, kcalPer100g: 40 }] };
  let comp = D.compositionFromEstimate(est);
  assert.equal(comp.totalGrams, 400);
  assert.equal(D.compositionKcal(comp), Math.round(250 * 1.5 + 150 * 0.4));
  // klein 0,75 → 300 g, Verhältnis verteilt
  const small = D.applyPortion(comp, 'SMALL', { small: 0.75, large: 1.25 });
  assert.equal(small.totalGrams, 300);
  assert.equal(small.components.reduce((s, c) => s + c.grams, 0), 300);
  assert.deepEqual(small.components.map((c) => c.grams), [188, 112]);
  assert.equal(small.portion, 'SMALL');
  // Bestandteil sperren und Gesamt ändern
  comp = D.setComponentGrams(small, 'c0', 200);
  assert.deepEqual(comp.components.map((c) => c.grams), [200, 100]);
  comp = D.setTotalGrams(comp, 500);
  assert.equal(comp.components.reduce((s, c) => s + c.grams, 0), 500);
  assert.equal(comp.components.find((c) => c.id === 'c0').grams, 200);
  // Kürzen unter das Gesperrte wird gekappt
  comp = D.setComponentGrams(comp, 'c0', 900);
  assert.equal(comp.components.find((c) => c.id === 'c0').grams, 500);
  // Manuell hinzugefügt ist gesperrt und erhöht das Gesamtgewicht
  const manual = D.addComponent(D.newComposition('X'), 'Öl', 10, 900, 'USER');
  assert.equal(manual.totalGrams, 10);
  assert.equal(manual.components[0].locked, true);
});

test('KI-Antwort parsen', () => {
  const ok = D.parseEstimate('```json\n{"name":"Spaghetti Bolognese","components":[{"name":"Spaghetti, gekocht","grams":250,"kcalPer100g":150},{"name":"Soße","grams":"150","kcalPer100g":"40"}]}\n```');
  assert.equal(ok.name, 'Spaghetti Bolognese');
  assert.equal(ok.components.length, 2);
  assert.equal(ok.components[1].grams, 150);
  const fallback = D.parseEstimate('{"name":"Pizza","kcal":638}');
  assert.deepEqual(fallback, { name: 'Pizza', components: [], fallbackKcal: 638 });
  assert.equal(D.parseEstimate('kein json'), null);
  assert.equal(D.parseEstimate('{"name":"X","components":[{"name":"A","grams":5000,"kcalPer100g":100}]}'), null);
});

test('BLS-Rangfolge', () => {
  const items = [
    { code: 'B1', name: 'Butterreis', kcal: 120 },
    { code: 'B2', name: 'Butter', kcal: 740 },
    { code: 'B3', name: 'Reiskroketten mit Parmesan', kcal: 250 },
    { code: 'B4', name: 'Parmesan', kcal: 400 },
    { code: 'B5', name: 'Hähnchenbrust, gebraten', kcal: 165 },
    { code: 'B6', name: 'Hähnchenbrust, roh', kcal: 110 },
  ];
  assert.equal(D.rankFood('butter', items)[0].name, 'Butter');
  assert.equal(D.rankFood('parmesan', items)[0].name, 'Parmesan');
  assert.equal(D.rankFood('hähnchenbrust', items)[0].name, 'Hähnchenbrust, gebraten');
  assert.equal(D.normalizeFood('Hähnchenbrust, gebraten'), 'haehnchenbrust gebraten');
  // Kleinschreibung und Umlaute
  assert.equal(D.rankFood('haehnchenbrust', items).length, 2);
});

test('BLS-Suche findet Komposita am Wortende (Schinken Käse Toast)', () => {
  const items = [
    { code: 'X1', name: 'Toast mit Kochschinken, Käse und Tomaten, gebacken', kcal: 204 },
    { code: 'X2', name: 'Toast Hawaii', kcal: 206 },
    { code: 'X3', name: 'Schweinebraten', kcal: 250 },
  ];
  const r = D.rankFood('Schinken Käse Toast', items);
  assert.equal(r.length, 1);
  assert.equal(r[0].code, 'X1');
  assert.equal(D.rankFood('Schinken Käse Toast', items, true)[0].code, 'X1');
  // kurze Suchwörter treffen nur am Wortanfang (Wein ≠ Schwein)
  assert.equal(D.rankFood('wein', items).length, 0);
  // Kompositum-Ende ab 5 Zeichen zählt
  assert.equal(D.rankFood('schinken', items).length, 1);
});
