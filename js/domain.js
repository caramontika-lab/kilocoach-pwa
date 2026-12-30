// Kilocoach PWA – Abbild des Kotlin-Kerns (core-domain) aus github.com/dgi-ct/kilocoach.
// Alle Formeln und Regeln stehen hier, die Oberfläche (app.js) rechnet nie selbst.
// Datumswerte ("logischer Tag") sind ISO-Strings JJJJ-MM-TT in Ortszeit.

// ---------------------------------------------------------------- Zahlen und Datum

export const roundToInt = (x) => Math.round(x);

export function iso(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
export function parseIso(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export function addDays(s, n) {
  const d = parseIso(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}
export function diffDays(a, b) {
  return Math.round((parseIso(b) - parseIso(a)) / 86400000);
}
export function weekdayMon0(s) {
  return (parseIso(s).getUTCDay() + 6) % 7; // 0 = Montag
}
export function todayLogical(now = new Date()) {
  // [T1] Tag wechselt um 03:00 Ortszeit
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (now.getHours() < 3) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function formatDateDe(s) {
  const [y, m, d] = s.split('-');
  return `${d}.${m}.${y}`;
}
export function formatDateShort(s) {
  const [, m, d] = s.split('-');
  return `${d}.${m}.`;
}

// ISO-Woche [T6]
export function isoWeek(s) {
  const d = parseIso(s);
  const day = (d.getUTCDay() + 6) % 7; // Mo=0
  d.setUTCDate(d.getUTCDate() + 3 - day); // Donnerstag der Woche
  const year = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4day = (jan4.getUTCDay() + 6) % 7;
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - jan4day);
  const week = Math.floor((d - week1Monday) / (7 * 86400000)) + 1;
  return { year, week };
}
export function weekIdString(s) {
  const w = isoWeek(s);
  return `${w.year}-W${String(w.week).padStart(2, '0')}`;
}
export function mondayOfWeek(s) {
  return addDays(s, -weekdayMon0(s));
}
export function weekDays(s) {
  const mon = mondayOfWeek(s);
  return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(mon, i));
}
export function mondayOfIsoWeek(weekStr) {
  // "2026-W52": 4. Januar liegt immer in Woche 1
  const [y, w] = weekStr.split('-W').map(Number);
  const jan4 = `${y}-01-04`;
  return addDays(mondayOfWeek(jan4), (w - 1) * 7);
}
export function weekDaysOfWeekId(weekStr) {
  const mon = mondayOfIsoWeek(weekStr);
  return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(mon, i));
}

// ---------------------------------------------------------------- Energie [P1]-[E8]

export const E = {
  MIFFLIN_WEIGHT_FACTOR: 10.0,
  MIFFLIN_HEIGHT_FACTOR: 6.25,
  MIFFLIN_AGE_FACTOR: 5.0,
  MIFFLIN_MALE_CONSTANT: 5.0,
  MIFFLIN_FEMALE_CONSTANT: -161.0,
  MIN_INTAKE_OFFSET_KCAL: 200,
  KCAL_PER_KG: 7700,
  SIX_MONTH_DAYS: 182,
  BMI_TARGET_MIN: 18.5,
  BMI_TARGET_MAX: 24.9,
  DEFICIT_MIN: 100,
  DEFICIT_MAX: 500,
  DEFICIT_STEP: 25,
  DEFICIT_HISTORY_DAYS: 14,
  BASE_FACTOR_MIN: 1.0,
  BASE_FACTOR_MAX: 1.6,
  BASE_FACTOR_STEP: 0.05,
  DEFAULT_BASE_FACTOR: 1.2,
};

export function bmr(sex, kg, heightCm, age) {
  const c = sex === 'MALE' ? E.MIFFLIN_MALE_CONSTANT : E.MIFFLIN_FEMALE_CONSTANT;
  return E.MIFFLIN_WEIGHT_FACTOR * kg + E.MIFFLIN_HEIGHT_FACTOR * heightCm - E.MIFFLIN_AGE_FACTOR * age + c;
}
export function ageAt(birthYear, dateIso) {
  return Number(dateIso.slice(0, 4)) - birthYear;
}
export function bmi(kg, heightCm) {
  const m = heightCm / 100;
  return kg / (m * m);
}
export function tdee(bmrVal, baseFactor, activityKcal) {
  return roundToInt(bmrVal * baseFactor + activityKcal);
}
export function minIntake(bmrVal) {
  return roundToInt(bmrVal - E.MIN_INTAKE_OFFSET_KCAL);
}
export function sixMonthLossKg(deficit) {
  return (deficit * E.SIX_MONTH_DAYS) / E.KCAL_PER_KG;
}
export function targetWeightRange(heightCm) {
  const m = heightCm / 100;
  const sq = m * m;
  const lower = Math.ceil(E.BMI_TARGET_MIN * sq * 10 - 1e-9) / 10;
  const upper = Math.floor(E.BMI_TARGET_MAX * sq * 10 + 1e-9) / 10;
  return { lower, upper };
}

export function baseFactorValues() {
  const out = [];
  for (let i = 0; i <= 12; i++) out.push(Math.round((1.0 + i * 0.05) * 100) / 100);
  return out;
}
export function baseFactorSnap(x) {
  const i = Math.min(12, Math.max(0, Math.round((x - 1.0) / 0.05)));
  return Math.round((1.0 + i * 0.05) * 100) / 100;
}

// [E4] netto kcal
export function activityNetKcal(met, bmrVal, durationMin) {
  return ((met - 1.0) * bmrVal) / 24 * durationMin / 60;
}

// [E6] Defizit-Obergrenze
export function maxDeficit(avgTdee, bmrVal, baseFactor) {
  const base = avgTdee == null ? bmrVal * baseFactor : avgTdee;
  const diff = base - minIntake(bmrVal);
  const floored = Math.floor(diff / E.DEFICIT_STEP) * E.DEFICIT_STEP;
  const value = Math.max(0, Math.min(E.DEFICIT_MAX, floored));
  return { valueKcal: value, locked: value < E.DEFICIT_MIN };
}
export function deficitSteps(max) {
  const out = [];
  for (let v = E.DEFICIT_MIN; v <= max; v += E.DEFICIT_STEP) out.push(v);
  return out;
}

// ---------------------------------------------------------------- Gewicht [G2][G3]

export const ALPHA_DAY = 0.1;

export function weightSeries(measurements) {
  const sorted = [...measurements].sort((a, b) => (a.logicalDate < b.logicalDate ? -1 : a.logicalDate > b.logicalDate ? 1 : (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : 0)));
  const byDay = new Map();
  for (const m of sorted) {
    if (!byDay.has(m.logicalDate)) byDay.set(m.logicalDate, []);
    byDay.get(m.logicalDate).push(m.kg);
  }
  const points = [];
  for (const [date, kgs] of byDay) {
    const mean = kgs.reduce((s, v) => s + v, 0) / kgs.length;
    const prev = points[points.length - 1];
    let trend;
    if (!prev) trend = mean;
    else {
      const days = diffDays(prev.date, date);
      const alpha = 1 - Math.pow(1 - ALPHA_DAY, days);
      trend = prev.trendKg + alpha * (mean - prev.trendKg);
    }
    points.push({ date, trendKg: trend });
  }
  return points;
}
export function trendAtSeries(date, series) {
  if (!series.length) return null;
  let last = null;
  for (const p of series) { if (p.date <= date) last = p; else break; }
  return (last || series[0]).trendKg;
}
export function trendAt(date, measurements) {
  return trendAtSeries(date, weightSeries(measurements));
}
export function weeklyChangeKg(today, measurements) {
  if (!measurements.length) return null;
  const first = measurements.reduce((min, m) => (m.logicalDate < min ? m.logicalDate : min), measurements[0].logicalDate);
  const start = addDays(today, -14);
  if (first > start) return null;
  const now = trendAt(today, measurements);
  const before = trendAt(start, measurements);
  if (now == null || before == null) return null;
  return (now - before) / 2;
}

// ---------------------------------------------------------------- Bilanz [T2]-[T8]

export function dayStatus(isPast, hasIntake, intakeKcal, minIntakeVal) {
  if (!isPast || !hasIntake) return 'OPEN';
  if (intakeKcal < minIntakeVal) return 'INVALID';
  return 'CLOSED';
}

export function settingsAt(date, periods) {
  if (!periods || !periods.length) return null;
  const before = periods.filter((p) => p.validFrom <= date).sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1));
  if (before.length) return before[before.length - 1];
  return [...periods].sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1))[0];
}

export function summarizeWeek(weekIso, days, startDate, today) {
  // weekIso = weekIdString; days = DaySummary[]
  const daysInWeek = weekDaysOfWeekId(weekIso).filter((d) => d >= startDate && d <= today);
  const closed = days.filter((d) => d.status === 'CLOSED' && d.date >= startDate && d.date <= today && weekIdString(d.date) === weekIso);
  const x = closed.length;
  const enough = x >= 3;
  const sum = closed.reduce((s, d) => s + d.balance, 0);
  return {
    week: weekIso,
    daysInWeek: daysInWeek.length,
    closedDays: x,
    enoughData: enough,
    avgBalance: enough ? roundToInt(sum / x) : null,
    sumBalance: enough ? sum : null,
  };
}

export function cumulativeBalance(days) {
  const closed = days.filter((d) => d.status === 'CLOSED');
  if (!closed.length) return { closedDays: 0, soll: 0, ist: 0, differenz: 0, avgBalance: null };
  const soll = -closed.reduce((s, d) => s + d.targetDeficit, 0);
  const ist = closed.reduce((s, d) => s + d.balance, 0);
  return {
    closedDays: closed.length,
    soll,
    ist,
    differenz: ist - soll,
    avgBalance: roundToInt(ist / closed.length),
  };
}

export function openPastDays(summaries, today, startDate) {
  const from = addDays(today, -7) > startDate ? addDays(today, -7) : startDate;
  const to = addDays(today, -1);
  const seen = new Set();
  const out = [];
  for (const s of summaries) {
    if (s.status === 'OPEN' && s.date >= from && s.date <= to && !seen.has(s.date)) { seen.add(s.date); out.push(s.date); }
  }
  return out.sort();
}

// ---------------------------------------------------------------- Prognose [G5]

export const FORECAST_WINDOW_DAYS = 28;
export const FORECAST_MIN_DAYS = 7;

function daysFor(diffKg, deficitPerDay) {
  return Math.ceil((diffKg * E.KCAL_PER_KG) / deficitPerDay - 1e-9);
}
export function forecastPlan(trendKg, targetKg, targetDeficitKcal, today) {
  if (targetDeficitKcal <= 0) return null;
  if (trendKg <= targetKg) return { kind: 'REACHED' };
  const days = daysFor(trendKg - targetKg, targetDeficitKcal);
  return { kind: 'ON_DATE', date: addDays(today, days), days };
}
export function forecastActual(summaries, trendKg, targetKg, today) {
  if (trendKg <= targetKg) return { kind: 'REACHED' };
  const from = addDays(today, -FORECAST_WINDOW_DAYS);
  const to = addDays(today, -1);
  const seen = new Set();
  const balances = [];
  for (const s of summaries) {
    if (s.status === 'CLOSED' && s.date >= from && s.date <= to && !seen.has(s.date)) {
      seen.add(s.date);
      balances.push(s.balance);
    }
  }
  const n = balances.length;
  if (n < FORECAST_MIN_DAYS) return { kind: 'TOO_LITTLE_DATA' };
  const mean = balances.reduce((a, b) => a + b, 0) / n;
  if (mean >= 0) return { kind: 'NOT_REACHABLE' };
  const sd = Math.sqrt(balances.reduce((s, b) => s + (b - mean) ** 2, 0) / (n - 1));
  const se = sd / Math.sqrt(n);
  const diff = trendKg - targetKg;
  const deficit = -mean;
  const at = (rate) => addDays(today, daysFor(diff, rate));
  return {
    kind: 'RANGE',
    mid: at(deficit),
    earliest: at(deficit + se),
    latest: mean + se >= 0 ? null : at(deficit - se),
  };
}

// ---------------------------------------------------------------- Streak [U5]

export const GOAL_MIN_BALANCE = -500;
export const GOAL_FACTOR_PERCENT = 80;

export function isGoalReached(s) {
  return s.status === 'CLOSED' && s.balance >= GOAL_MIN_BALANCE && 100 * s.balance <= -GOAL_FACTOR_PERCENT * s.targetDeficit;
}
export function dayCategory(s) {
  if (s.status === 'OPEN') return null;
  if (s.status === 'INVALID') return 'INVALID';
  if (s.balance < GOAL_MIN_BALANCE) return 'VERY_LARGE_DEFICIT';
  if (isGoalReached(s)) return 'GOAL';
  if (s.balance < 0) return 'SLIGHT_DEFICIT';
  if (s.balance === 0) return 'BALANCED';
  if (s.balance <= 200) return 'SMALL_SURPLUS';
  return 'SURPLUS';
}
export function streakState(summaries, today, startDate) {
  if (today <= startDate) return { kind: 'NONE' };
  const byDate = new Map(summaries.map((s) => [s.date, s]));
  const entered = (d) => { const s = byDate.get(d); return !!s && s.status !== 'OPEN'; };
  const runEndingAt = (end) => { let n = 0; let d = end; while (d >= startDate && entered(d)) { n++; d = addDays(d, -1); } return n; };
  const yesterday = addDays(today, -1);
  if (entered(yesterday)) return { kind: 'RUNNING', days: runEndingAt(yesterday) };
  const dayBefore = addDays(yesterday, -1);
  if (dayBefore >= startDate && entered(dayBefore)) return { kind: 'WAITING', days: runEndingAt(dayBefore) };
  return { kind: 'FRESH' };
}
export function nextMilestone(days) {
  const fixed = [3, 7, 14, 30, 50, 100];
  const m = fixed.find((x) => x > days);
  return m != null ? m : (Math.floor(days / 100) + 1) * 100;
}

// ---------------------------------------------------------------- Essen und Trinken

export const ALLOWED_ML = [20, 100, 200, 330, 400, 500, 700, 750, 1000];
export const DEFAULT_ML = [200, 330, 500];
export const MAX_ML_PER_DAY = 10000;

export function drinkKcal(liters, kcalPerLiter) {
  return roundToInt(liters * kcalPerLiter);
}
export function parseKcalPerLiter(text) {
  const t = String(text).trim();
  if (!/^\d{1,5}$/.test(t)) return null;
  const v = Number(t);
  return v >= 1 && v <= 9000 ? v : null;
}
export function addLiters(currentLiters, addMl) {
  return Math.min(roundToInt(currentLiters * 1000) + addMl, MAX_ML_PER_DAY) / 1000;
}
export function formatLiters(liters) {
  const ml = roundToInt(liters * 1000);
  let s = (ml / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return s.replace('.', ',');
}
export function formatMl(ml) { return formatLiters(ml / 1000); }
export function sanitizeAmounts(amountsMl) {
  const out = ALLOWED_ML.filter((a) => amountsMl.includes(a));
  return out.length ? out : [...DEFAULT_ML];
}

export const SEED_DRINK_TYPES = [
  { id: '6f1a0c1e-0101-4a14-9b00-000000000101', name: 'Cola', kcalPerLiter: 420, amountsMl: [330, 500, 1000], favorite: false },
  { id: '6f1a0c1e-0102-4a14-9b00-000000000102', name: 'Saft', kcalPerLiter: 450, amountsMl: [200, 330], favorite: false },
  { id: '6f1a0c1e-0103-4a14-9b00-000000000103', name: 'Bier', kcalPerLiter: 430, amountsMl: [330, 500], favorite: false },
];
export const SEED_ACTIVITY_TYPES = [
  { id: '6f1a0c1e-0001-4a14-9b00-000000000001', name: 'Gehen', met: 3.8 },
  { id: '6f1a0c1e-0002-4a14-9b00-000000000002', name: 'Joggen', met: 7.5 },
  { id: '6f1a0c1e-0003-4a14-9b00-000000000003', name: 'Radfahren 20 km/h', met: 8.0 },
];

// ---------------------------------------------------------------- Prüfungen

export function validateIntake(name, kcalText) {
  const errors = {};
  const trimmed = String(name).trim();
  if (!trimmed) errors.name = 'REQUIRED';
  else if (trimmed.length > 60) errors.name = 'TOO_LONG';
  const text = String(kcalText).trim();
  let kcal = null;
  if (!text) errors.kcal = 'REQUIRED';
  else if (!/^-?\d{1,9}$/.test(text)) errors.kcal = 'INVALID';
  else {
    const v = Number(text);
    if (v < 1 || v > 5000) errors.kcal = 'OUT_OF_RANGE';
    else kcal = v;
  }
  if (Object.keys(errors).length) return { input: null, errors };
  return { input: { name: trimmed, kcal }, errors };
}

export function validateDish(name, kcalText, existing, ownId = null) {
  const base = validateIntake(name, kcalText);
  const trimmed = String(name).trim().toLowerCase();
  if (!base.errors.name && existing.some((d) => d.id !== ownId && d.name.trim().toLowerCase() === trimmed)) {
    return { input: null, errors: { ...base.errors, name: 'DUPLICATE' } };
  }
  return base;
}

export function validateDrinkType(name, kcalText, amountsMl, existing, ownId = null) {
  const trimmed = String(name).trim();
  let nameError = null;
  if (!trimmed) nameError = 'REQUIRED';
  else if (trimmed.length > 60) nameError = 'TOO_LONG';
  else if (existing.some((t) => t.id !== ownId && t.name.trim().toLowerCase() === trimmed.toLowerCase())) nameError = 'DUPLICATE';
  const kcalTextTrimmed = String(kcalText).trim();
  const kcal = parseKcalPerLiter(kcalTextTrimmed);
  let kcalError = null;
  if (kcal == null) kcalError = kcalTextTrimmed === '' ? 'REQUIRED' : /^\d{1,5}$/.test(kcalTextTrimmed) ? 'OUT_OF_RANGE' : 'INVALID';
  const sorted = ALLOWED_ML.filter((a) => amountsMl.includes(a));
  const amountsInvalid = sorted.length === 0 || sorted.length !== amountsMl.length;
  if (nameError || kcalError || amountsInvalid) return { input: null, nameError, kcalError, amountsInvalid };
  return { input: { name: trimmed, kcalPerLiter: kcal, amountsMl: sorted } };
}

export function validateActivityType(name, metText, existing, ownId = null) {
  const errors = {};
  const trimmed = String(name).trim();
  if (!trimmed) errors.name = 'REQUIRED';
  else if (trimmed.length > 60) errors.name = 'TOO_LONG';
  else if (existing.some((t) => t.id !== ownId && t.name.trim().toLowerCase() === trimmed.toLowerCase())) errors.name = 'DUPLICATE';
  const t = String(metText).trim().replace(',', '.');
  let met = null;
  if (!t) errors.met = 'REQUIRED';
  else if (!/^\d{1,9}(\.\d{1,6})?$/.test(t)) errors.met = 'INVALID';
  else {
    const v = Number(t);
    if (v < 1 || v > 23) errors.met = 'OUT_OF_RANGE';
    else met = v;
  }
  if (Object.keys(errors).length) return { input: null, errors };
  return { input: { name: trimmed, met }, errors };
}

export function validateDuration(text) {
  const t = String(text).trim();
  if (!t) return { durationMin: null, error: 'REQUIRED' };
  if (!/^\d{1,9}$/.test(t)) return { durationMin: null, error: 'INVALID' };
  const v = Number(t);
  if (v < 1 || v > 600) return { durationMin: null, error: 'OUT_OF_RANGE' };
  return { durationMin: v, error: null };
}

export function validateProfile(height, birthYear, sex, weight, today) {
  const errors = {};
  const whole = (v) => v != null && isFinite(v) && Math.floor(v) === v;
  if (height == null || height === '') errors.height = 'REQUIRED';
  else if (!whole(height)) errors.height = 'INVALID';
  else if (height < 120 || height > 230) errors.height = 'OUT_OF_RANGE';
  if (birthYear == null || birthYear === '') errors.birthYear = 'REQUIRED';
  else if (!whole(birthYear)) errors.birthYear = 'INVALID';
  else {
    const age = ageAt(birthYear, today);
    if (age < 14 || age > 100) errors.birthYear = 'OUT_OF_RANGE';
  }
  if (!sex) errors.sex = 'REQUIRED';
  if (weight == null || weight === '') errors.weight = 'REQUIRED';
  else if (!isFinite(weight)) errors.weight = 'INVALID';
  else if (weight < 30 || weight > 300) errors.weight = 'OUT_OF_RANGE';
  return errors;
}

// ---------------------------------------------------------------- Komposition (Gerichte/Fotos)

export function largestRemainder(total, weights) {
  if (!weights.length) return [];
  const sum = weights.reduce((a, b) => a + b, 0);
  const n = weights.length;
  if (sum === 0) return weights.map((_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
  const floors = weights.map((w) => Math.floor((total * w) / sum));
  const remainders = weights.map((w) => (total * w) % sum);
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = weights.map((_, i) => i).sort((a, b) => remainders[b] - remainders[a] || a - b);
  const winners = new Set(order.slice(0, left));
  return floors.map((f, i) => (winners.has(i) ? f + 1 : f));
}

export function componentKcal(grams, kcalPer100g) {
  return (grams * kcalPer100g) / 100;
}

export function compositionKcal(comp) {
  if (!comp.editable) return roundToInt((comp.portionFactor || 1) * (comp.fallbackKcal || 0));
  return roundToInt(comp.components.reduce((s, c) => s + componentKcal(c.grams, c.kcalPer100g), 0));
}

export function newComposition(name) {
  return { name, components: [], totalGrams: 0, portion: 'MEDIUM', baseline: { components: [], totalGrams: 0 }, editable: true, fallbackKcal: null, portionFactor: 1, totalOpen: false };
}

// MealComposition.fromEstimate: Bestandteile der KI sind frei (nicht gesperrt)
export function compositionFromEstimate(estimate, resolved = null) {
  const comps = resolved || estimate.components.map((c, i) => ({ id: 'c' + i, name: c.name, grams: c.grams, kcalPer100g: c.kcalPer100g, locked: false, source: 'AI', blsCode: null }));
  const total = comps.reduce((s, c) => s + c.grams, 0);
  return {
    name: estimate.name,
    components: comps,
    totalGrams: total,
    baseline: { components: comps, totalGrams: total },
    portion: 'MEDIUM',
    editable: comps.length > 0,
    fallbackKcal: comps.length === 0 ? estimate.fallbackKcal : null,
    portionFactor: 1,
    totalOpen: false,
  };
}

function nextCompId(comp) {
  let n = comp.components.reduce((max, c) => Math.max(max, Number(String(c.id).replace('c', '')) || 0), 0);
  let id;
  do { id = 'c' + n; n++; } while (comp.components.some((c) => c.id === id));
  return id;
}

export function distributeFree(comp, total) {
  const free = comp.components.filter((c) => !c.locked);
  if (!free.length) return comp;
  const lockedGrams = comp.components.filter((c) => c.locked).reduce((s, c) => s + c.grams, 0);
  const shares = largestRemainder(total - lockedGrams, free.map((c) => c.grams));
  const byId = new Map(free.map((c, i) => [c.id, shares[i]]));
  return { ...comp, components: comp.components.map((c) => (byId.has(c.id) ? { ...c, grams: byId.get(c.id) } : c)) };
}

export function minTotalGrams(comp) {
  return comp.components.filter((c) => c.locked).reduce((s, c) => s + c.grams, 0);
}
export function withTotal(comp, grams) {
  const g = Math.max(grams, minTotalGrams(comp));
  return distributeFree({ ...comp, totalGrams: g }, g);
}
export function setTotalGrams(comp, grams) {
  if (!comp.editable || !comp.components.some((c) => !c.locked)) return comp;
  return { ...withTotal(comp, grams), portion: 'ADJUSTED' };
}
export function setComponentGrams(comp, id, grams) {
  if (!comp.editable || !comp.components.some((c) => c.id === id)) return comp;
  if (comp.totalOpen) {
    const g = Math.max(0, grams);
    const components = comp.components.map((c) => (c.id === id ? { ...c, grams: g, locked: true } : c));
    return { ...comp, components, totalGrams: components.reduce((s, c) => s + c.grams, 0), portion: 'ADJUSTED' };
  }
  const others = comp.components.filter((c) => c.id !== id);
  const freeOthers = others.some((c) => !c.locked);
  const lockedOthers = others.filter((c) => c.locked).reduce((s, c) => s + c.grams, 0);
  const max = freeOthers ? comp.totalGrams - lockedOthers : Infinity;
  const g = Math.max(0, Math.min(max, Math.floor(grams)));
  const components = comp.components.map((c) => (c.id === id ? { ...c, grams: g, locked: true } : c));
  const newTotal = freeOthers ? comp.totalGrams : lockedOthers + g;
  const result = freeOthers ? distributeFree({ ...comp, components, totalGrams: newTotal }, newTotal) : { ...comp, components, totalGrams: newTotal };
  return result;
}
export function toggleLock(comp, id) {
  if (!comp.editable) return comp;
  return { ...comp, components: comp.components.map((c) => (c.id === id ? { ...c, locked: !c.locked } : c)) };
}
export function toggleTotalLock(comp) {
  return comp.editable ? { ...comp, totalOpen: !comp.totalOpen } : comp;
}
export function addComponent(comp, name, grams, kcalPer100g, source, blsCode = null) {
  if (!comp.editable) return comp;
  const id = nextCompId(comp);
  const g = Math.max(0, grams);
  const c = { id, name, grams: g, kcalPer100g, locked: true, source, blsCode };
  return { ...comp, components: [...comp.components, c], totalGrams: comp.totalGrams + g };
}
export function removeComponent(comp, id) {
  const c = comp.components.find((x) => x.id === id);
  if (!comp.editable || !c || comp.components.length <= 1) return comp;
  return { ...comp, components: comp.components.filter((x) => x.id !== id), totalGrams: comp.totalGrams - c.grams };
}
export function setFood(comp, id, name, kcalPer100g, source, blsCode = null) {
  if (!comp.editable) return comp;
  return { ...comp, components: comp.components.map((c) => (c.id === id ? { ...c, name, kcalPer100g, source, blsCode } : c)) };
}
export function setKcalPer100g(comp, id, value, source, blsCode = null) {
  if (!comp.editable) return comp;
  return { ...comp, components: comp.components.map((c) => (c.id === id ? { ...c, kcalPer100g: value, source, blsCode } : c)) };
}
export function applyPortion(comp, choice, factors) {
  const factor = choice === 'SMALL' ? factors.small : choice === 'MEDIUM' ? 1 : choice === 'LARGE' ? factors.large : null;
  if (factor == null) return comp;
  if (!comp.editable) return { ...comp, portion: choice, portionFactor: factor };
  const g = roundToInt(factor * comp.baseline.totalGrams);
  return { ...withTotal(comp, g), portion: choice, portionFactor: factor };
}
export function resetComposition(comp) {
  const comps = comp.baseline.components.map((c) => ({ ...c, locked: false }));
  return { ...comp, components: comps, totalGrams: comp.baseline.totalGrams, portion: 'MEDIUM', portionFactor: 1, totalOpen: false };
}

// ---------------------------------------------------------------- KI-Schätzung

export const MEAL_PROMPT = `Du siehst ein Foto einer Mahlzeit oder eines Getränks. Bestimme die Mahlzeit und zerlege sie in ihre Bestandteile. Schätze für jeden Bestandteil das Gewicht in Gramm und den Brennwert in kcal pro 100 g.
Regeln:
- Verwende einfache deutsche Bezeichnungen wie in einer Nährwerttabelle, mit Zubereitungszustand, z. B. "Spaghetti, gekocht" oder "Hähnchenbrust, gebraten".
- Nutze nach Möglichkeit die Bezeichnungen des Bundeslebensmittelschlüssels, z. B. "Teigwaren gekocht" (statt Spaghetti/Nudeln), "Hafer Flocken", "Speisequark Magerstufe", "Joghurt mild 3,5 % Fett", "Roggenvollkornbrot", "Tomatensoße".
- Führe versteckte Fette und Soßen als eigene Bestandteile auf, wenn sie wahrscheinlich enthalten sind, z. B. Öl, Butter, Dressing, Mayonnaise.
- Schätze die Menge anhand von Teller, Besteck, Glas oder Verpackung im Bild.
- Bei Getränken ist das Gewicht die Menge in ml (1 ml = 1 g).
- Nenne höchstens 15 Bestandteile.
- Ist keine Mahlzeit zu erkennen, gib "components" als leere Liste zurück.
Antworte ausschließlich mit JSON, ohne Erklärung und ohne Markdown, genau in dieser Form:
{"name": "Spaghetti Bolognese", "components": [{"name": "Spaghetti, gekocht", "grams": 250, "kcalPer100g": 150}]}`;

function firstJsonObject(text) {
  let start = text.indexOf('{');
  while (start >= 0) {
    let depth = 0, inString = false, escaped = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (escaped) { escaped = false; continue; }
      if (inString) { if (c === '\\') escaped = true; else if (c === '"') inString = false; continue; }
      if (c === '"') inString = true;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { try { return JSON.parse(text.slice(start, i + 1)); } catch { break; } } }
    }
    start = text.indexOf('{', start + 1);
  }
  return null;
}

export function parseEstimate(text) {
  const obj = firstJsonObject(String(text));
  if (!obj || typeof obj.name !== 'string' || !obj.name.trim()) return null;
  const name = obj.name.trim();
  const num = (v) => {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'string') { const m = v.match(/-?\d+(?:[.,]\d+)?/); if (m) { const n = Number(m[0].replace(',', '.')); return isFinite(n) ? n : null; } }
    return null;
  };
  const comps = Array.isArray(obj.components) ? obj.components.map((c) => {
    if (!c || typeof c !== 'object') return null;
    const cn = typeof c.name === 'string' ? c.name.trim() : '';
    if (!cn || cn.length > 60) return null;
    const grams = num(c.grams);
    const kc = num(c.kcalPer100g);
    if (grams == null || kc == null) return null;
    const g = roundToInt(grams);
    if (g < 1 || g > 2000 || kc < 0 || kc > 900) return null;
    return { name: cn, grams: g, kcalPer100g: kc };
  }).filter(Boolean).slice(0, 15) : [];
  if (comps.length) {
    const totalGrams = comps.reduce((s, c) => s + c.grams, 0);
    const kcal = roundToInt(comps.reduce((s, c) => s + componentKcal(c.grams, c.kcalPer100g), 0));
    if (totalGrams > 3000 || kcal < 1 || kcal > 5000) return null;
    return { name, components: comps, fallbackKcal: null };
  }
  const kcal = num(obj.kcal);
  if (kcal == null) return null;
  const k = roundToInt(kcal);
  if (k < 1 || k > 5000) return null;
  return { name, components: [], fallbackKcal: k };
}

// ---------------------------------------------------------------- Nährwertsuche (BLS)

export function normalizeFood(text) {
  let out = '';
  for (const ch of String(text).toLowerCase()) {
    if (ch === 'ä') out += 'ae';
    else if (ch === 'ö') out += 'oe';
    else if (ch === 'ü') out += 'ue';
    else if (ch === 'ß') out += 'ss';
    else if (/[\p{L}\p{N}]/u.test(ch)) out += ch;
    else out += ' ';
  }
  return out.trim().replace(/ +/g, ' ');
}
export function foodWords(text) {
  return normalizeFood(text).split(' ').filter(Boolean);
}

const PREPARED_PREFIXES = ['gekocht', 'gegart', 'gebraten', 'zubereitet'];
const CONNECTORS = new Set(['mit', 'in', 'auf', 'und']);
const isContentWord = (w) => w.length > 2 && !/^\d+$/.test(w);
// Kompositum-Ende zählt als Treffer (Kochschinken → Schinken), aber erst ab 5 Zeichen,
// damit kurze Wörter nicht in anderen stecken (Wein → Schwein, Eis → Reis).
const wordHit = (w, qw) => w.startsWith(qw) || (qw.length >= 5 && w.endsWith(qw));

function plainMatch(q, rawName, words) {
  const connector = words.findIndex((w) => CONNECTORS.has(w));
  if (connector >= 0 && q.every((qw) => words.findIndex((w) => wordHit(w, qw)) > connector)) return false;
  if (q.some((qw) => !words.some((w) => w === qw || (wordHit(w, qw) && w.length - qw.length < 6)))) return false;
  for (const token of rawName.split(/[\s,;()/]+/)) {
    if (!token.includes('-')) continue;
    const parts = foodWords(token);
    const hits = parts.map((part) => q.some((qw) => wordHit(part, qw)));
    if (hits.some((h) => h) && !hits.every((h) => h)) return false;
  }
  return true;
}

export function rankFood(query, candidates, strict = false) {
  const q = foodWords(query);
  if (!q.length) return [];
  const scored = [];
  for (const item of candidates) {
    const words = foodWords(item.name);
    if (!q.every((qw) => words.some((w) => wordHit(w, qw)))) continue;
    if (strict && !plainMatch(q, item.name, words)) continue;
    const exact = q.filter((qw) => words.includes(qw)).length;
    const direct = words.findIndex((w) => q.some((qw) => w.startsWith(qw)));
    const firstIdx = direct >= 0 ? direct : words.findIndex((w) => q.some((qw) => wordHit(w, qw)));
    const suffixOnly = direct >= 0 ? 0 : 1;
    const extra = Math.max(0, words.filter(isContentWord).length - q.length);
    const prepared = words.some((w) => PREPARED_PREFIXES.some((p) => w.startsWith(p))) ? 0 : 1;
    const len = normalizeFood(item.name).length;
    scored.push({ item, exact, suffixOnly, firstIdx, extra, prepared, len });
  }
  scored.sort((a, b) => b.exact - a.exact || a.suffixOnly - b.suffixOnly || a.firstIdx - b.firstIdx || a.extra - b.extra || a.prepared - b.prepared || a.len - b.len || (a.item.code < b.item.code ? -1 : a.item.code > b.item.code ? 1 : 0));
  return scored.map((s) => s.item);
}
