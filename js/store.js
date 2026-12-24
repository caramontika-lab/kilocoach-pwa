// Kilocoach PWA – Zustand, Speicherung und Tagesberechnung.
// Alle Daten liegen nur auf dem Gerät (localStorage). Es gibt kein Konto und keine Cloud.
import * as D from './domain.js';

const KEY = 'kilocoach.v1';

export function uid() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function today() { return D.todayLogical(); }
export function nowMs() { return Date.now(); }

export function emptyState() {
  return {
    v: 1,
    profile: null,
    settings: { startDate: null, targetWeightKg: null, portionSmall: 0.75, portionLarge: 1.25, aiModel: 'google/gemma-4-31b-it:free', aiBase: '' },
    aiKey: '',
    periods: [],
    measurements: [],
    intake: [],
    dishes: [],
    drinkTypes: [],
    activityTypes: [],
    activities: [],
    watchKcal: {},       // logischer Tag → Aktivitätsenergie der Apple Watch (kcal)
  };
}

export function load() {
  let s;
  try {
    const raw = localStorage.getItem(KEY);
    s = raw ? { ...emptyState(), ...JSON.parse(raw) } : emptyState();
  } catch (e) {
    console.error('Laden fehlgeschlagen', e);
    s = emptyState();
  }
  s.settings = { ...emptyState().settings, ...(s.settings || {}) };
  if (!s.drinkTypes || !s.drinkTypes.length) s.drinkTypes = D.SEED_DRINK_TYPES.map((t) => ({ ...t, updatedAt: 0 }));
  if (!s.activityTypes || !s.activityTypes.length) s.activityTypes = D.SEED_ACTIVITY_TYPES.map((t) => ({ ...t, updatedAt: 0 }));
  if (!s.watchKcal || typeof s.watchKcal !== 'object' || Array.isArray(s.watchKcal)) s.watchKcal = {};
  return s;
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.error('Speichern fehlgeschlagen', e);
  }
}

export function bmrForDay(state, date, trendKg) {
  const p = state.profile;
  return D.bmr(p.sex, trendKg, p.heightCm, D.ageAt(p.birthYear, date));
}

// Entspricht ObserveDaySummaries: alle abgeleiteten Werte, nichts gespeichert.
export function daySummaries(state, from, to, todayIso) {
  if (!state.profile || !state.settings.startDate || !state.periods.length || !state.measurements.length) return [];
  const startDate = state.settings.startDate;
  const first = from > startDate ? from : startDate;
  if (first > to) return [];
  const series = D.weightSeries(state.measurements);

  const intakeByDay = new Map();
  for (const e of state.intake) {
    if (e.logicalDate < first || e.logicalDate > to) continue;
    if (!intakeByDay.has(e.logicalDate)) intakeByDay.set(e.logicalDate, []);
    intakeByDay.get(e.logicalDate).push(e);
  }
  const actByDay = new Map();
  const typeById = new Map(state.activityTypes.map((t) => [t.id, t]));
  for (const a of state.activities) {
    if (a.logicalDate < first || a.logicalDate > to) continue;
    if (!actByDay.has(a.logicalDate)) actByDay.set(a.logicalDate, []);
    actByDay.get(a.logicalDate).push(a);
  }

  const out = [];
  let date = first;
  while (date <= to) {
    const trendKg = D.trendAtSeries(date, series);
    const bmrVal = bmrForDay(state, date, trendKg);
    const period = D.settingsAt(date, state.periods);
    const baseFactor = period ? period.baseFactor : 1.2;
    const targetDeficit = period ? period.targetDeficitKcal : 300;
    let activityKcal = 0;
    for (const a of actByDay.get(date) || []) {
      const t = typeById.get(a.typeId);
      if (t && t.met != null) activityKcal += D.activityNetKcal(t.met, bmrVal, a.durationMin);
    }
    const watchKcalVal = Number((state.watchKcal || {})[date]) || 0;
    activityKcal += watchKcalVal;
    const tdeeVal = D.tdee(bmrVal, baseFactor, activityKcal);
    const minIntakeVal = D.minIntake(bmrVal);
    const entries = intakeByDay.get(date) || [];
    const intakeKcal = entries.reduce((s, e) => s + e.kcal, 0);
    const status = D.dayStatus(date < todayIso, entries.length > 0, intakeKcal, minIntakeVal);
    out.push({
      date, trendKg, bmr: bmrVal, baseFactor, targetDeficit,
      activityKcal, watchKcal: watchKcalVal, tdee: tdeeVal, intakeKcal, minIntake: minIntakeVal,
      balance: intakeKcal - tdeeVal, status,
    });
    date = D.addDays(date, 1);
  }
  return out;
}

// [E6]: Obergrenze des Defizitreglers (⌀ TDEE der letzten 14 Tage, nur CLOSED-Tage)
export function deficitMax(state, todayIso) {
  const from = D.addDays(todayIso, -(D.E.DEFICIT_HISTORY_DAYS - 1));
  const sums = daySummaries(state, from, todayIso, todayIso);
  const closed = sums.filter((s) => s.status === 'CLOSED');
  const avgTdee = closed.length ? closed.reduce((s, d) => s + d.tdee, 0) / closed.length : null;
  const todaySum = sums.find((s) => s.date === todayIso);
  const bmrVal = todaySum ? todaySum.bmr : (state.profile ? bmrForDay(state, todayIso, D.trendAt(todayIso, state.measurements) ?? state.measurements[0]?.kg ?? 70) : 0);
  const bf = todaySum ? todaySum.baseFactor : (D.settingsAt(todayIso, state.periods)?.baseFactor ?? D.E.BASE_FACTOR_MIN + 0.2);
  return D.maxDeficit(avgTdee, bmrVal, bf);
}

export function periodToday(state, todayIso) {
  return D.settingsAt(todayIso, state.periods);
}

// UpdateSettingsPeriod: legt die heutige Periode an oder ersetzt sie
export function updateSettingsPeriod(state, todayIso, changes) {
  const cur = D.settingsAt(todayIso, state.periods);
  if (!cur) return;
  const next = {
    validFrom: todayIso,
    baseFactor: changes.baseFactor != null ? D.baseFactorSnap(changes.baseFactor) : cur.baseFactor,
    targetDeficitKcal: changes.targetDeficitKcal != null ? changes.targetDeficitKcal : cur.targetDeficitKcal,
  };
  if (next.baseFactor === cur.baseFactor && next.targetDeficitKcal === cur.targetDeficitKcal && cur.validFrom === todayIso) return;
  // Ersetzt eine gleiche Periode des Tages, sonst anhängen
  const others = state.periods.filter((p) => p.validFrom !== todayIso);
  state.periods = [...others, next].sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1));
}

export function initialDeficit(max) {
  if (max.locked) return 0;
  return Math.min(300, max.valueKcal);
}

// Onboarding [P1]/09
export function completeOnboarding(state, { heightCm, birthYear, sex, weightKg }, todayIso) {
  const ts = Date.now();
  state.measurements = [{ id: uid(), updatedAt: ts, logicalDate: todayIso, timestamp: ts, kg: weightKg }];
  state.settings.startDate = todayIso;
  state.profile = { heightCm, birthYear, sex, createdDate: todayIso };
  const bmrVal = D.bmr(sex, weightKg, heightCm, D.ageAt(birthYear, todayIso));
  const max = D.maxDeficit(null, bmrVal, D.E.BASE_FACTOR_MIN + 0.2);
  state.periods = [{ validFrom: todayIso, baseFactor: 1.2, targetDeficitKcal: initialDeficit(max) }];
}

export function addIntake(state, date, name, kcal, source = 'MANUAL', extra = {}) {
  const ts = Date.now();
  const entry = { id: uid(), updatedAt: ts, logicalDate: date, timestamp: ts, name, kcal, source, ...extra };
  state.intake.push(entry);
  return entry;
}

export function findDayEntries(state, date) {
  return state.intake.filter((e) => e.logicalDate === date).sort((a, b) => a.timestamp - b.timestamp);
}

export function drinksForDay(state, date) {
  return state.intake.filter((e) => e.logicalDate === date && e.source === 'DRINK');
}

export function todaySummary(state, date) {
  const sums = daySummaries(state, date, date, today());
  return sums[0] || null;
}

export function lastMeasurementBefore(state, date) {
  const ms = state.measurements.filter((m) => m.logicalDate <= date).sort((a, b) => (a.logicalDate < b.logicalDate ? -1 : a.logicalDate > b.logicalDate ? 1 : a.timestamp - b.timestamp));
  return ms.length ? ms[ms.length - 1] : null;
}

export function weightReminderDays(state, todayIso) {
  const last = [...state.measurements].sort((a, b) => (a.logicalDate < b.logicalDate ? 1 : -1))[0];
  const base = last ? last.logicalDate : state.settings.startDate;
  if (!base) return null;
  const days = D.diffDays(base, todayIso);
  return days >= 2 ? days : null;
}

export function addWeight(state, date, kg, editId = null, todayIso = today()) {
  const ts = Date.now();
  const round = (v) => Math.round(v * 10) / 10;
  kg = round(kg);
  if (editId) {
    const m = state.measurements.find((x) => x.id === editId);
    if (m) { m.kg = kg; m.updatedAt = ts; }
    return;
  }
  if (date === state.settings.startDate) {
    const start = state.measurements.find((m) => m.logicalDate === state.settings.startDate);
    if (start) { start.kg = kg; start.updatedAt = ts; return; }
  }
  // 12:00 Ortszeit des Tages, für heute der aktuelle Zeitpunkt
  let tsForDay;
  if (date === todayIso) tsForDay = ts;
  else {
    const [y, m, d] = date.split('-').map(Number);
    tsForDay = new Date(y, m - 1, d, 12, 0, 0).getTime();
  }
  state.measurements.push({ id: uid(), updatedAt: ts, logicalDate: date, timestamp: tsForDay, kg });
}

export function validateWeight(kg, date, state, todayIso) {
  if (kg == null || !isFinite(kg)) return 'KG_INVALID';
  const r = Math.round(kg * 10) / 10;
  if (r < 30 || r > 300) return 'KG_OUT_OF_RANGE';
  if (date < state.settings.startDate) return 'DATE_BEFORE_START';
  if (date > todayIso) return 'DATE_IN_FUTURE';
  return null;
}

// Getränke speichern [I7] – je Typ und Tag höchstens ein DRINK-Eintrag
export function saveDrinks(state, date, litersByType, tapsByType = {}) {
  const ts = Date.now();
  const removeIds = new Set();
  for (const t of state.drinkTypes) {
    const liters = litersByType[t.id];
    const existing = state.intake.find((e) => e.logicalDate === date && e.source === 'DRINK' && e.drinkTypeId === t.id);
    if (liters == null || liters <= 0) {
      if (existing) removeIds.add(existing.id);
      continue;
    }
    const taps = tapsByType[t.id] || (existing ? existing.drinkTaps || {} : {});
    const kcal = D.drinkKcal(liters, t.kcalPerLiter);
    if (existing) {
      existing.liters = liters; existing.kcal = kcal; existing.name = t.name; existing.drinkTaps = taps; existing.updatedAt = ts;
    } else {
      state.intake.push({ id: uid(), updatedAt: ts, logicalDate: date, timestamp: ts, name: t.name, kcal, source: 'DRINK', drinkTypeId: t.id, liters, drinkTaps: taps });
    }
  }
  if (removeIds.size) state.intake = state.intake.filter((e) => !removeIds.has(e.id));
}

export function jsonBackup(state) {
  const copy = JSON.parse(JSON.stringify(state));
  delete copy.aiKey;
  return { schemaVersion: 1, exportedAt: new Date().toISOString(), data: copy };
}

export function importBackup(state, obj, mode = 'REPLACE') {
  if (!obj || obj.schemaVersion !== 1 || !obj.data) throw new Error('Ungültige Sicherungsdatei');
  const d = obj.data;
  const todayIso = today();
  if (mode === 'REPLACE') {
    const fresh = { ...emptyState(), ...d, v: 1 };
    fresh.settings = { ...emptyState().settings, ...(d.settings || {}) };
    fresh.aiKey = state.aiKey;
    if (!fresh.drinkTypes.length) fresh.drinkTypes = D.SEED_DRINK_TYPES.map((t) => ({ ...t, updatedAt: 0 }));
    if (!fresh.activityTypes.length) fresh.activityTypes = D.SEED_ACTIVITY_TYPES.map((t) => ({ ...t, updatedAt: 0 }));
    Object.assign(state, fresh);
    return { added: (d.intake || []).length, mode };
  }
  // MERGE: neue IDs ergänzen, bestehende behalten
  const seen = (arr) => new Set(arr.map((x) => x.id));
  for (const key of ['measurements', 'intake', 'dishes', 'drinkTypes', 'activityTypes', 'activities']) {
    const target = state[key] || (state[key] = []);
    const ids = seen(target);
    for (const item of d[key] || []) if (!ids.has(item.id)) { target.push(item); ids.add(item.id); }
  }
  if (!state.profile && d.profile) state.profile = d.profile;
  if (!state.periods.length && d.periods) state.periods = d.periods;
  if (d.settings) {
    if (!state.settings.startDate) state.settings.startDate = d.settings.startDate;
    if (state.settings.targetWeightKg == null) state.settings.targetWeightKg = d.settings.targetWeightKg;
  }
  return { added: 0, mode };
}

// --- CSV (vier Dateien in einem ZIP, ohne Kompression) ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function strBytes(s) { return new TextEncoder().encode(s); }
export function makeZip(files) {
  // files: [{name, content}]
  const chunks = [];
  const central = [];
  let offset = 0;
  const dosTime = (() => { const d = new Date(); return ((d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)) & 0xffff; })();
  const dosDate = (() => { const d = new Date(); return (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff; })();
  for (const f of files) {
    const name = strBytes(f.name);
    const data = strBytes(f.content);
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true); lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true);
    local.set(name, 30);
    chunks.push(local, data);
    const c = new Uint8Array(46 + name.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true); cv.setUint16(14, dosDate, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    c.set(name, 46);
    central.push(c);
    offset += local.length + data.length;
  }
  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, end], { type: 'application/zip' });
}
