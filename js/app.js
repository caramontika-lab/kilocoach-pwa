// Kilocoach PWA – Oberfläche. Alle Berechnungen kommen aus domain.js/store.js.
import * as D from './domain.js';
import * as S from './store.js';
import * as F from './food.js';

let state = S.load();
let drinkState = null;
let toastTimer = null;

const ui = {
  tab: 'today',
  screen: null,          // null | 'daycheck' | 'drinkTypes'
  day: S.today(),        // gewählter Tag im Erfassen-Tab
  logMode: 'manual',     // manual | dishes | photo | barcode | drinks
  daycheckDate: null,
  modal: null,           // {type, ...}
  toast: null,
  onboardErrors: {},
  formErrors: {},
  dishSearch: '',
  dishList: null,
  photo: null,
  bc: null,
  drinkSheet: null,
  weightRange: '1W',
  sheetQuery: '',
  sheetResults: null,
};

const app = document.getElementById('app');

// iOS: Die Bildschirmtastatur verkleinert nur den visuellen Viewport. Die feste Maske wird
// deshalb an visualViewport.offsetTop/-height ausgerichtet (CSS-Variablen), sonst liegt das
// aktive Eingabefeld hinter der Tastatur und die Seite scrollt darunter weg.
const vv = window.visualViewport || null;
function syncViewport() {
  if (!vv) return;
  const st = document.documentElement.style;
  st.setProperty('--vv-top', Math.round(vv.offsetTop) + 'px');
  st.setProperty('--vv-height', Math.round(vv.height) + 'px');
}
function keepFieldVisible() {
  const el = document.activeElement;
  const modal = el && el.closest ? el.closest('.modal') : null;
  if (!modal) return;
  const r = el.getBoundingClientRect();
  const m = modal.getBoundingClientRect();
  if (r.top < m.top + 12) modal.scrollTop += r.top - m.top - 24;
  else if (r.bottom > m.bottom - 12) modal.scrollTop += r.bottom - m.bottom + 24;
}
if (vv) {
  vv.addEventListener('resize', () => { syncViewport(); setTimeout(keepFieldVisible, 80); });
  vv.addEventListener('scroll', syncViewport);
  syncViewport();
}
app.addEventListener('focusin', (e) => {
  if (e.target.closest && e.target.closest('.modal')) setTimeout(keepFieldVisible, 300);
});

// ------------------------------------------------------------------ Helfer

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtKcal(n) {
  const v = Math.round(n || 0);
  const s = Math.abs(v).toLocaleString('de-DE');
  return (v < 0 ? '−' : '') + s;
}
function fmtSigned(n) { return (n > 0 ? '+' : '') + fmtKcal(n); }
function num(v) { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : NaN; }
function one(v) { return v == null ? '–' : v.toFixed(1).replace('.', ','); }
function two(v) { return v == null ? '–' : v.toFixed(2).replace('.', ','); }
function kgStr(v) { return v == null ? '–' : `${one(v)} kg`; }
function dateStr(s) { return s === S.today() ? 'Heute' : D.formatDateDe(s); }

const IC = {
  camera: '<svg viewBox="0 0 24 24" class="ic"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>',
  barcode: '<svg viewBox="0 0 24 24" class="ic"><path d="M4 5v14M7 5v14M10 5v9M13 5v14M16 5v9M19 5v14"/></svg>',
  globe: '<svg viewBox="0 0 24 24" class="ic"><circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.6 2.6 2.6 13.4 0 16M12 4c-2.6 2.6-2.6 13.4 0 16"/></svg>',
  note: '<svg viewBox="0 0 24 24" class="ic"><rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 9h8M8 13h6"/></svg>',
  drink: '<svg viewBox="0 0 24 24" class="ic"><path d="M7 4h10l-1.5 15h-7z"/><path d="M8 9h8"/></svg>',
  star: '<svg viewBox="0 0 24 24" class="ic"><path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/></svg>',
  starOff: '<svg viewBox="0 0 24 24" class="ic"><path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/></svg>',
  pens: '<svg viewBox="0 0 24 24" class="ic"><path d="M4 20h4l11-11-4-4L4 16z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" class="ic"><path d="M5 7h14M10 4h4M8 7l1 13h6l1-13"/></svg>',
  plus: '<svg viewBox="0 0 24 24" class="ic"><path d="M12 5v14M5 12h14"/></svg>',
  lock: '<svg viewBox="0 0 24 24" class="ic"><rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 016 0v3"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" class="ic"><rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 015.8-1"/></svg>',
};

function originIcon(entry) {
  if (entry.source === 'PHOTO_AI') return IC.camera;
  if (entry.source === 'BARCODE') return IC.barcode;
  if (entry.source === 'WEB') return IC.globe;
  if (entry.source === 'DRINK') return IC.drink;
  if (entry.source === 'DISH') {
    const dish = state.dishes.find((d) => d.id === entry.dishId);
    if (dish && dish.origin === 'PHOTO') return IC.camera;
    if (dish && dish.origin === 'BARCODE') return IC.barcode;
    return IC.note;
  }
  return IC.note;
}

function showToast(msg, undo = null) {
  ui.toast = { msg, undo };
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { ui.toast = null; render(); }, 6000);
}

function toastHtml() {
  if (!ui.toast) return '';
  return `<div class="toast"><span>${esc(ui.toast.msg)}</span>${ui.toast.undo ? '<button data-act="toastUndo" class="toast-btn">Rückgängig</button>' : ''}</div>`;
}

// ------------------------------------------------------------------ Berechnungen

function summariesFor(from, to) {
  return S.daySummaries(state, from, to, S.today());
}

function weekLine(week) {
  if (!week) return '';
  if (!week.enoughData) return `zu wenig Daten · ${week.closedDays} von ${week.daysInWeek} Tagen`;
  return `⌀ ${fmtKcal(week.avgBalance)} kcal/Tag · Summe ${fmtKcal(week.sumBalance)} kcal · ${week.closedDays} von ${week.daysInWeek} Tagen`;
}

function statusLine(sum) {
  if (sum.date === S.today()) return 'Heute – zählt ab 03:00';
  if (sum.status === 'CLOSED') return 'Zählt in der Auswertung';
  if (sum.status === 'INVALID') return 'Ungültig (zählt nicht)';
  return 'Ohne Einträge – zählt nicht';
}

function balanceClass(sum) {
  if (sum.status === 'INVALID') return 'muted';
  if (sum.balance < -500) return 'warn';
  if (sum.balance < 0) return 'deficit';
  if (sum.balance === 0) return 'neutral';
  return 'surplus';
}

function activityKcalOfEntry(a, date) {
  const t = state.activityTypes.find((x) => x.id === a.typeId);
  if (!t || t.met == null) return 0;
  const trend = D.trendAt(date, state.measurements);
  const bmrVal = S.bmrForDay(state, date, trend);
  return D.activityNetKcal(t.met, bmrVal, a.durationMin);
}

// Apple Watch: Aktivitätsenergie je logischem Tag (kcal), z. B. aus Kurzbefehlen
function setWatchKcal(date, kcal) {
  if (!state.watchKcal) state.watchKcal = {};
  if (kcal == null) delete state.watchKcal[date];
  else state.watchKcal[date] = Math.round(kcal);
  S.save(state);
}

function parseWatchKcal(text) {
  const m = String(text == null ? '' : text).replace(/\u00a0/g, ' ').match(/-?\d+(?:[.,]\d+)?/);
  if (!m) return null;
  const v = Math.round(num(m[0]));
  return (v >= 1 && v <= 5000) ? v : null;
}

async function watchFromClipboard(date) {
  try {
    const txt = await navigator.clipboard.readText();
    const v = parseWatchKcal(txt);
    if (v == null) { showToast('Keine brauchbare Zahl in der Zwischenablage'); render(); return; }
    setWatchKcal(date, v);
    showToast(`Watch: ${v} kcal übernommen`);
    render();
  } catch (err) {
    showToast('Zwischenablage nicht verfügbar: ' + (err && err.message ? err.message : err));
    render();
  }
}

// Aufruf aus einem Kurzbefehl: …/kilocoach-pwa/#watch=412&date=2026-12-24
function importWatchFromHash() {
  const h = String(location.hash || '').replace(/^#/, '');
  if (!h) return;
  let q;
  try { q = new URLSearchParams(h); } catch (e) { return; }
  if (!q.has('watch')) return;
  let date = q.get('date') || S.today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = S.today();
  const v = parseWatchKcal(q.get('watch'));
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  if (v == null) { showToast('Watch-Wert im Link unbrauchbar'); return; }
  setWatchKcal(date, v);
  showToast(`Watch: ${v} kcal übernommen`);
}

// Getränke-Tageszustand (flüchtig, wird beim Verlassen zurückgesetzt)
function ensureDrinkState(date) {
  if (drinkState && drinkState.date === date) return drinkState;
  const rows = {};
  for (const t of state.drinkTypes) {
    const e = state.intake.find((x) => x.logicalDate === date && x.source === 'DRINK' && x.drinkTypeId === t.id);
    if (e) rows[t.id] = { liters: e.liters || 0, taps: { ...(e.drinkTaps || {}) }, undo: [] };
  }
  drinkState = { date, rows };
  return drinkState;
}
function persistDrinks() {
  const litersByType = {};
  const tapsByType = {};
  for (const [id, r] of Object.entries(drinkState.rows)) { litersByType[id] = r.liters; tapsByType[id] = r.taps; }
  S.saveDrinks(state, drinkState.date, litersByType, tapsByType);
  S.save(state);
}

// ------------------------------------------------------------------ Kleine Bausteine

function balanceRing(sum) {
  const r = 50;
  const c = 2 * Math.PI * r;
  const target = sum.targetDeficit || 300;
  const frac = Math.min(1, Math.max(0.12, Math.abs(sum.balance) / (2 * target)));
  const cls = balanceClass(sum);
  return `<svg class="ring ${cls}" viewBox="0 0 120 120" role="img" aria-label="Bilanz ${fmtKcal(sum.balance)} kcal">
    <circle cx="60" cy="60" r="${r}" class="ring-bg"></circle>
    <circle cx="60" cy="60" r="${r}" class="ring-fg" stroke-dasharray="${(frac * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 60 60)"></circle>
    <text x="60" y="60" class="ring-val">${fmtKcal(sum.balance)}</text>
    <text x="60" y="76" class="ring-unit">kcal</text>
  </svg>`;
}

function dayNav(date, today, startDate, opts) {
  const prev = D.addDays(date, -1) >= startDate;
  const next = date < today;
  return `<div class="daynav">
    <button class="nav-btn" data-act="dayPrev" ${prev ? '' : 'disabled'} aria-label="Vortag">‹</button>
    <input class="date-input" type="date" data-change="logDate" value="${date}" min="${startDate}" max="${today}" aria-label="Tag wählen">
    <button class="nav-btn" data-act="dayNext" ${next ? '' : 'disabled'} aria-label="Folgetag">›</button>
  </div>`;
}

function tabBar() {
  const tabs = [
    ['today', 'Heute', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>'],
    ['log', 'Erfassen', '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>'],
    ['weight', 'Gewicht', '<svg viewBox="0 0 24 24"><path d="M4 20h16l-2.2-9H6.2z"/><circle cx="12" cy="10" r="2.6"/></svg>'],
    ['profile', 'Profil', '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c.8-3.8 3.9-5.6 7.5-5.6s6.7 1.8 7.5 5.6"/></svg>'],
  ];
  return `<nav class="tabs">${tabs.map(([id, label, icon]) => `<button class="tab ${ui.tab === id && !ui.screen ? 'active' : ''}" data-act="tab" data-tab="${id}">${icon}<span>${label}</span></button>`).join('')}</nav>`;
}

function modalShell(title, body) {
  return `<div class="modal-backdrop" data-act="backdrop">
    <div class="modal" role="dialog" aria-label="${esc(title)}">
      <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-act="closeModal" aria-label="Schließen">✕</button></div>
      <div class="modal-body">${body}</div>
    </div>
  </div>`;
}

const ERRTXT = {
  REQUIRED: 'Pflichtfeld', TOO_LONG: 'zu lang', INVALID: 'ungültige Eingabe', OUT_OF_RANGE: 'außerhalb des gültigen Bereichs', DUPLICATE: 'gibt es schon',
  KG_INVALID: 'Bitte eine Zahl eingeben.', KG_OUT_OF_RANGE: 'Gewicht muss zwischen 30 und 300 kg liegen.', DATE_BEFORE_START: 'Datum liegt vor dem Starttag.', DATE_IN_FUTURE: 'Datum liegt in der Zukunft.',
};
function errText(code) { return ERRTXT[code] || code || ''; }

// ------------------------------------------------------------------ Onboarding

function viewOnboarding() {
  const e = ui.onboardErrors || {};
  const err = (k) => (e[k] ? `<div class="error">${esc(errText(e[k]))}</div>` : '');
  return `<div class="screen onboarding">
    <div class="brand">
      <div class="logo">K</div>
      <h1>Kilocoach</h1>
      <p class="muted">Kalorienbilanz für dich – Grundumsatz, Aktivitäten, Mahlzeiten und Gewichtstrend. Alle Daten bleiben auf diesem Gerät.</p>
    </div>
    <form class="card" data-form="onboarding" novalidate>
      <div class="field"><label>Größe (cm)</label><input name="height" inputmode="numeric" autocomplete="off" placeholder="180">${err('height')}</div>
      <div class="field"><label>Geburtsjahr</label><input name="birthYear" inputmode="numeric" autocomplete="off" placeholder="1980">${err('birthYear')}</div>
      <div class="field"><label>Geschlecht</label><select name="sex"><option value="MALE">männlich</option><option value="FEMALE">weiblich</option></select>${err('sex')}</div>
      <div class="field"><label>Gewicht (kg)</label><input name="weight" inputmode="decimal" autocomplete="off" placeholder="80,0">${err('weight')}</div>
      <button class="btn primary full" type="submit">Starten</button>
    </form>
    <p class="small muted center">Vorlage: Kilocoach von c't/heise (MIT-Lizenz). Keine Cloud, kein Konto.</p>
  </div>`;
}

// ------------------------------------------------------------------ Heute

function viewToday() {
  const today = S.today();
  const startDate = state.settings.startDate;
  const sums = summariesFor(startDate, today);
  const todaySum = sums.find((s) => s.date === today);
  if (!todaySum) return viewOnboarding();
  const week = D.summarizeWeek(D.weekIdString(today), sums, startDate, today);
  const cum = D.cumulativeBalance(sums);
  const openDays = D.openPastDays(sums, today, startDate);
  const streak = D.streakState(sums, today, startDate);
  const wr = S.weightReminderDays(state, today);
  const trend = D.trendAt(today, state.measurements);
  const target = state.settings.targetWeightKg;

  let streakLine;
  if (streak.kind === 'RUNNING') streakLine = `${streak.days} ${streak.days === 1 ? 'Tag' : 'Tage'} am Stück`;
  else if (streak.kind === 'WAITING') streakLine = `Gestern fehlt noch – dann zählt die Serie (${streak.days}) weiter`;
  else if (streak.kind === 'FRESH') streakLine = 'Heute eintragen startet die Serie';
  else streakLine = 'Serie startet nach dem Starttag';

  let forecastHtml = '';
  if (target != null && trend != null) {
    const plan = D.forecastPlan(trend, target, todaySum.targetDeficit, today);
    const act = D.forecastActual(sums, trend, target, today);
    const lines = [];
    if (plan && plan.kind === 'REACHED') lines.push('Plan: Zielgewicht laut Trend erreicht');
    else if (plan) lines.push(`Plan: Ziel am <b>${D.formatDateDe(plan.date)}</b> (${plan.days} Tage, Schätzung)`);
    if (act.kind === 'REACHED') { if (!(plan && plan.kind === 'REACHED')) lines.push('Zielgewicht laut Trend erreicht'); }
    else if (act.kind === 'TOO_LITTLE_DATA') lines.push('Ist: zu wenig Daten für eine Prognose');
    else if (act.kind === 'NOT_REACHABLE') lines.push('Ist: mit derzeitiger Bilanz nicht erreichbar');
    else if (act.kind === 'RANGE') {
      lines.push(`Ist: <b>${D.formatDateDe(act.mid)}</b>` + (act.latest != null ? ` (frühestens ${D.formatDateDe(act.earliest)}, spätestens ${D.formatDateDe(act.latest)})` : ` (frühestens ${D.formatDateDe(act.earliest)})`));
    }
    forecastHtml = `<div class="card"><div class="card-title">Prognose <span class="muted small">Ziel ${kgStr(target)} · Trend ${kgStr(trend)}</span></div>${lines.map((l) => `<div class="line">${l}</div>`).join('')}<div class="small muted">Schätzung, keine Zusage.</div></div>`;
  }

  return `<div class="screen">
    <header class="topbar"><h2>Heute</h2><span class="muted small">${D.formatDateDe(today)}</span></header>
    <div class="content">
      ${openDays.length ? `<button class="hint" data-act="openDaycheck" data-date="${openDays[0]}">${openDays.length} ${openDays.length === 1 ? 'Vortag' : 'Vortage'} ohne Einträge</button>` : ''}
      ${wr != null ? `<div class="hint row"><span>Letzte Wägung vor ${wr} Tagen</span><button class="link" data-act="weightNew">Gewicht eintragen</button></div>` : ''}

      <div class="card balance-card">
        <div class="balance-wrap">
          ${balanceRing(todaySum)}
          <div class="balance-side">
            <div class="card-title">Bilanz heute</div>
            <div class="line">Zufuhr <b>${fmtKcal(todaySum.intakeKcal)}</b> kcal</div>
            <div class="line">Verbrauch <b>${fmtKcal(todaySum.tdee)}</b> kcal</div>
            ${todaySum.watchKcal ? `<div class="small muted">davon Watch-Aktivität ${fmtKcal(todaySum.watchKcal)} kcal</div>` : ''}
            <div class="small muted">${statusLine(todaySum)}</div>
            ${todaySum.intakeKcal === 0 && Math.round(todaySum.activityKcal) === 0 ? '<div class="small muted">Noch nichts erfasst</div>' : ''}
          </div>
        </div>
      </div>

      <div class="quick">
        <button class="quick-btn" data-act="openLog" data-date="${today}" data-mode="manual">${IC.plus}<span>Mahlzeit</span></button>
        <button class="quick-btn" data-act="activityNew" data-date="${today}">${IC.plus}<span>Aktivität</span></button>
        <button class="quick-btn" data-act="openLog" data-date="${today}" data-mode="drinks">${IC.plus}<span>Getränk</span></button>
      </div>
      <button class="btn ghost full" data-act="openDaycheck" data-date="${today}">Tagescheck</button>

      <div class="card">
        <div class="card-title">Diese Woche <span class="muted small">KW ${D.isoWeek(today).week}</span></div>
        <div class="line">${weekLine(week)}</div>
      </div>

      <div class="card">
        <div class="card-title">Dranbleiben</div>
        <div class="line">${esc(streakLine)}</div>
        ${streak.kind === 'RUNNING' ? `<div class="progress"><div class="progress-bar" style="width:${Math.min(100, (streak.days / D.nextMilestone(streak.days)) * 100)}%"></div></div><div class="small muted">Nächstes Ziel: ${D.nextMilestone(streak.days)} Tage</div>` : ''}
      </div>

      <div class="card">
        <div class="card-title">Seit Start</div>
        ${cum.closedDays === 0 ? '<div class="line muted">Noch keine abgeschlossenen Tage</div>' : `
          <div class="line">Soll <b>${fmtKcal(cum.soll)}</b> kcal · Ist <b>${fmtKcal(cum.ist)}</b> kcal</div>
          <div class="line">Differenz <b>${fmtSigned(cum.differenz)}</b> kcal${cum.differenz > 0 ? ' (weniger Defizit als geplant)' : cum.differenz < 0 ? ' (mehr Defizit als geplant)' : ''}</div>
          <div class="small muted">⌀ ${fmtKcal(cum.avgBalance)} kcal/Tag · ${cum.closedDays} abgeschlossene ${cum.closedDays === 1 ? 'Tag' : 'Tage'}</div>`}
      </div>

      ${forecastHtml}
    </div>
  </div>${tabBar()}`;
}

// ------------------------------------------------------------------ Tagescheck

function viewDaycheck() {
  const today = S.today();
  const startDate = state.settings.startDate;
  let date = ui.daycheckDate || today;
  if (date < startDate) date = startDate;
  if (date > today) date = today;
  ui.daycheckDate = date;
  const sum = summariesFor(date, date)[0];
  if (!sum) { ui.screen = null; return viewToday(); }
  const entries = S.findDayEntries(state, date);
  const meals = entries.filter((e) => e.source !== 'DRINK');
  const drinks = entries.filter((e) => e.source === 'DRINK');
  const acts = state.activities.filter((a) => a.logicalDate === date);
  const mealsKcal = meals.reduce((s, e) => s + e.kcal, 0);
  const drinksKcal = drinks.reduce((s, e) => s + e.kcal, 0);

  return `<div class="screen">
    <header class="topbar"><button class="icon-btn" data-act="back">‹</button><h2>Tagescheck</h2><span class="spacer"></span></header>
    <div class="content">
      ${dayNav(date, today, startDate)}
      <div class="card">
        <div class="balance-wrap">
          ${balanceRing(sum)}
          <div class="balance-side">
            <div class="line">Zufuhr <b>${fmtKcal(sum.intakeKcal)}</b> kcal</div>
            <div class="line">Verbrauch <b>${fmtKcal(sum.tdee)}</b> kcal</div>
            <div class="line">Aktivität ${fmtKcal(Math.round(sum.activityKcal))} kcal · Mindestzufuhr ${fmtKcal(sum.minIntake)} kcal</div>
            <div class="small muted">${statusLine(sum)}</div>
          </div>
        </div>
        ${sum.status === 'INVALID' ? `<div class="hint">Zufuhr unter der Mindestzufuhr (${fmtKcal(sum.minIntake)} kcal) – der Tag zählt nicht in der Auswertung.</div>` : ''}
      </div>

      <div class="card">
        <div class="card-title">Mahlzeiten <span class="muted small">${fmtKcal(mealsKcal)} kcal</span></div>
        ${meals.length ? meals.map((e) => `<div class="item" data-act="editIntake" data-id="${e.id}">
          <span class="ic-wrap">${originIcon(e)}</span><span class="item-main">${esc(e.name)}</span><span class="kcal">${fmtKcal(e.kcal)}</span>
        </div>`).join('') : '<div class="small muted">Keine Einträge</div>'}
        <button class="btn ghost full mt" data-act="openLog" data-date="${date}" data-mode="manual">Mahlzeit ergänzen</button>
      </div>

      <div class="card">
        <div class="card-title">Getränke <span class="muted small">${fmtKcal(drinksKcal)} kcal</span></div>
        ${drinks.length ? drinks.map((e) => `<div class="item">
          <span class="ic-wrap">${IC.drink}</span><span class="item-main">${esc(e.name)}</span><span class="muted small">${D.formatLiters(e.liters || 0)} l</span><span class="kcal">${fmtKcal(e.kcal)}</span>
        </div>`).join('') : '<div class="small muted">Keine Einträge</div>'}
        <button class="btn ghost full mt" data-act="openLog" data-date="${date}" data-mode="drinks">Getränke bearbeiten</button>
      </div>

      <div class="card">
        <div class="card-title">Aktivitäten <span class="muted small">${fmtKcal(Math.round(sum.activityKcal))} kcal</span></div>
        ${acts.length ? acts.map((a) => {
          const t = state.activityTypes.find((x) => x.id === a.typeId);
          return `<div class="item"><span class="item-main">${esc(t ? t.name : 'Gelöschte Aktivität')}</span><span class="muted small">${a.durationMin} min</span><span class="kcal">${fmtKcal(activityKcalOfEntry(a, date))}</span><button class="icon-btn" data-act="actDel" data-id="${a.id}" aria-label="Löschen">${IC.trash}</button></div>`;
        }).join('') : (sum.watchKcal ? '' : '<div class="small muted">Keine Einträge</div>')}
        ${sum.watchKcal ? `<div class="item"><span class="item-main">Apple Watch</span><span class="muted small">Aktivitätsenergie</span><span class="kcal">${fmtKcal(sum.watchKcal)}</span><button class="icon-btn" data-act="watchDel" data-date="${date}" aria-label="Löschen">${IC.trash}</button></div>` : ''}
        <button class="btn ghost full mt" data-act="activityNew" data-date="${date}">Aktivität ergänzen</button>
      </div>
    </div>
  </div>`;
}

// ------------------------------------------------------------------ Erfassen: Mahlzeiten

function entryEditModal() {
  const entry = state.intake.find((e) => e.id === ui.modal.id);
  if (!entry) return '';
  const fe = ui.modal.errors || {};
  return modalShell('Eintrag bearbeiten', `
    <form data-form="intakeEdit" novalidate>
      <div class="field"><label>Name</label><input name="name" value="${esc(entry.name)}" maxlength="60">${fe.name ? `<div class="error">${esc(errText(fe.name))}</div>` : ''}</div>
      <div class="field"><label>kcal</label><input name="kcal" inputmode="numeric" value="${entry.kcal}">${fe.kcal ? `<div class="error">${esc(errText(fe.kcal))}</div>` : ''}</div>
      <div class="row gap">
        <button class="btn primary" type="submit">Speichern</button>
        <button class="btn danger" type="button" data-act="delIntake" data-id="${entry.id}">Löschen</button>
      </div>
    </form>`);
}

function viewLog() {
  const today = S.today();
  const startDate = state.settings.startDate;
  let date = ui.day;
  if (date < startDate) date = startDate;
  if (date > today) date = today;
  ui.day = date;

  const modes = [['manual', 'Manuell'], ['dishes', 'Gerichte'], ['photo', 'Foto'], ['barcode', 'Barcode'], ['search', 'Suche'], ['drinks', 'Getränke']];
  let body = '';
  if (ui.logMode === 'manual') body = logManual(date);
  else if (ui.logMode === 'dishes') body = logDishes(date);
  else if (ui.logMode === 'photo') body = logPhoto(date);
  else if (ui.logMode === 'barcode') body = logBarcode(date);
  else if (ui.logMode === 'search') body = logSearch(date);
  else body = logDrinks(date);

  return `<div class="screen">
    <header class="topbar"><h2>Erfassen</h2><span class="muted small">${dateStr(date)}</span></header>
    <div class="content">
      ${dayNav(date, today, startDate)}
      <div class="seg small-seg">${modes.map(([id, label]) => `<button class="seg-btn ${ui.logMode === id ? 'active' : ''}" data-act="logMode" data-mode="${id}">${label}</button>`).join('')}</div>
      ${body}
    </div>
  </div>${tabBar()}`;
}

function logManual(date) {
  const fe = ui.formErrors || {};
  const entries = S.findDayEntries(state, date).filter((e) => e.source !== 'DRINK');
  const sum = entries.reduce((s, e) => s + e.kcal, 0);
  return `
    <form class="card" data-form="addIntake" novalidate>
      <div class="field"><label>Name</label><input name="name" maxlength="60" placeholder="z. B. Quesadilla" autocomplete="off">${fe.name ? `<div class="error">${esc(errText(fe.name))}</div>` : ''}</div>
      <div class="field"><label>kcal</label><input name="kcal" inputmode="numeric" placeholder="700" autocomplete="off">${fe.kcal ? `<div class="error">${esc(errText(fe.kcal))}</div>` : ''}</div>
      <button class="btn primary full" type="submit">Hinzufügen</button>
    </form>
    <div class="section-line"><span>Tagessumme Mahlzeiten: <b>${fmtKcal(sum)} kcal</b></span></div>
    <div class="card list">
      ${entries.length ? entries.map((e) => `<div class="item">
        <button class="item-tap" data-act="editIntake" data-id="${e.id}"><span class="ic-wrap">${originIcon(e)}</span><span class="item-main">${esc(e.name)}</span><span class="kcal">${fmtKcal(e.kcal)}</span></button>
        <button class="icon-btn" data-act="repeatIntake" data-id="${e.id}" aria-label="Noch einmal">${IC.plus}</button>
      </div>`).join('') : '<div class="small muted">Noch keine Einträge an diesem Tag.</div>'}
    </div>`;
}

function logDishes(date) {
  const q = (ui.dishSearch || '').toLowerCase();
  const all = [...state.dishes];
  const fav = all.filter((d) => d.favorite).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const others = all.filter((d) => !d.favorite && d.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const row = (d) => `<div class="item">
      <button class="item-tap" data-act="dishAdd" data-id="${d.id}"><span class="ic-wrap">${d.origin === 'PHOTO' ? IC.camera : d.origin === 'BARCODE' ? IC.barcode : IC.note}</span><span class="item-main">${esc(d.name)}</span><span class="kcal">${fmtKcal(d.kcal)}</span></button>
      <button class="icon-btn" data-act="dishStar" data-id="${d.id}" aria-label="Favorit">${d.favorite ? IC.star : IC.starOff}${''}</button>
      <button class="icon-btn" data-act="dishEdit" data-id="${d.id}" aria-label="Bearbeiten">${IC.pens}</button>
    </div>`;
  return `
    <div class="row gap mb">
      <button class="btn primary" data-act="dishNew">Neues Gericht</button>
    </div>
    <div class="card list">
      <div class="card-title">Favoriten</div>
      ${fav.length ? fav.map(row).join('') : '<div class="small muted">Noch keine Favoriten.</div>'}
    </div>
    <div class="card list">
      <div class="card-title">Gericht hinzufügen</div>
      <input class="search" type="search" placeholder="Suchen" data-input="dishSearch" value="${esc(ui.dishSearch || '')}">
      <div id="dishList">${others.length ? others.map(row).join('') : '<div class="small muted">Keine Gerichte gefunden.</div>'}</div>
    </div>`;
}

function updateDishList() {
  const q = (ui.dishSearch || '').toLowerCase();
  const others = state.dishes.filter((d) => !d.favorite && d.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const el = document.getElementById('dishList');
  if (!el) return;
  el.innerHTML = others.length ? others.map((d) => `<div class="item">
      <button class="item-tap" data-act="dishAdd" data-id="${d.id}"><span class="ic-wrap">${d.origin === 'PHOTO' ? IC.camera : d.origin === 'BARCODE' ? IC.barcode : IC.note}</span><span class="item-main">${esc(d.name)}</span><span class="kcal">${fmtKcal(d.kcal)}</span></button>
      <button class="icon-btn" data-act="dishStar" data-id="${d.id}" aria-label="Favorit">${IC.starOff}</button>
      <button class="icon-btn" data-act="dishEdit" data-id="${d.id}" aria-label="Bearbeiten">${IC.pens}</button>
    </div>`).join('') : '<div class="small muted">Keine Gerichte gefunden.</div>';
}

// ---- Foto

function photoSuggestion(comp, factors) {
  const kcal = D.compositionKcal(comp);
  const portionBtn = (choice, label) => {
    const c = D.applyPortion(comp, choice, factors);
    const g = choice === 'MEDIUM' ? comp.baseline.totalGrams : Math.round((choice === 'SMALL' ? factors.small : factors.large) * comp.baseline.totalGrams);
    return `<button class="portion-btn ${comp.portion === choice ? 'active' : ''}" data-act="photoPortion" data-choice="${choice}"><b>${label}</b><span>${g} g · ${fmtKcal(D.compositionKcal(c))} kcal</span></button>`;
  };
  const srcLabel = (c) => (c.source === 'BLS' ? 'BLS' : c.source === 'USER' ? 'eigener Wert' : 'KI-Schätzung');
  return `
    <div class="card">
      <div class="field"><label>Name</label><input data-change="photoName" value="${esc(comp.name)}" maxlength="60"></div>
      <div class="big-line"><b class="big">${fmtKcal(kcal)} kcal</b><span class="muted">· ${comp.totalGrams} g</span></div>
      ${comp.editable ? `<div class="portions">${portionBtn('SMALL', 'Klein')}${portionBtn('MEDIUM', 'Mittel')}${portionBtn('LARGE', 'Groß')}</div>` : `<div class="small muted">Bearbeiten ist nur mit Bestandteilen möglich.</div>`}
      <div class="row gap mt">
        ${comp.editable ? `<button class="btn ghost" data-act="photoEdit">${ui.photo.editMode ? 'Fertig' : 'Bearbeiten'}</button>` : ''}
        <button class="btn ghost" data-act="photoToDish">Zur Gerichteliste</button>
      </div>
      <button class="btn primary full mt" data-act="photoSave">Speichern</button>
    </div>
    ${comp.editable ? `<div class="card list">
      <div class="card-title">Zutaten</div>
      ${comp.components.map((c) => ui.photo.editMode ? `
        <div class="comp-edit">
          <div class="row"><button class="link item-main" data-act="photoFoodOpen" data-id="${c.id}">${esc(c.name)}</button><span class="chip small">${srcLabel(c)}</span>
            <button class="icon-btn" data-act="photoLock" data-id="${c.id}" aria-label="Sperren">${c.locked ? IC.lock : IC.unlock}</button>
            ${comp.components.length > 1 ? `<button class="icon-btn" data-act="photoRemove" data-id="${c.id}" aria-label="Entfernen">${IC.trash}</button>` : ''}
          </div>
          <div class="row">
            <label class="mini">g <input inputmode="numeric" data-change="photoCompGrams" data-id="${c.id}" value="${c.grams}"></label>
            <label class="mini">kcal/100 g <input inputmode="decimal" data-change="photoCompKcal" data-id="${c.id}" value="${String(c.kcalPer100g).replace('.', ',')}"></label>
            <span class="kcal">${fmtKcal(Math.round(D.componentKcal(c.grams, c.kcalPer100g)))}</span>
          </div>
        </div>` : `
        <div class="item"><span class="item-main">${esc(c.name)} <span class="chip small">${srcLabel(c)}</span></span><span class="muted small">${c.grams} g · ${Math.round(c.kcalPer100g)} kcal/100 g</span><span class="kcal">${fmtKcal(Math.round(D.componentKcal(c.grams, c.kcalPer100g)))}</span></div>`).join('')}
      ${ui.photo.editMode ? `
        <div class="row gap mt">
          <label class="mini">Gesamt g <input inputmode="numeric" data-change="photoTotal" value="${comp.totalGrams}" ${comp.components.some((c) => !c.locked) ? '' : 'disabled'}></label>
          <button class="btn ghost" data-act="photoFoodOpen">Zutat hinzufügen</button>
          <button class="btn ghost" data-act="photoResetComp">Zurücksetzen</button>
        </div>
        <div class="small muted">Schloss zu: Bestandteil bleibt beim Ändern des Gesamtgewichts stehen.</div>` : ''}
    </div>` : ''}`;
}

function logPhoto(date) {
  const p = ui.photo;
  if (!p) {
    return `<div class="card">
      <p class="muted">Foto der Mahlzeit aufnehmen – die KI erkennt Bestandteile und Gewicht, die kcal kommen aus dem BLS.</p>
      <div class="row gap">
        <label class="btn primary">Foto aufnehmen<input type="file" accept="image/*" capture="environment" data-change="photoFile" hidden></label>
        <label class="btn ghost">Aus Galerie<input type="file" accept="image/*" data-change="photoFile" hidden></label>
      </div>
      <p class="small muted mt">Das Foto wird zur Schätzung an den KI-Anbieter übertragen. Ohne API-Key (Profil → KI) nur manuell erfassen.</p>
    </div>`;
  }
  if (p.stage === 'preview') {
    return `<div class="card">
      <img class="photo-preview" src="${p.dataUrl}" alt="Vorschau">
      <p class="small muted">Das Foto wird zur Schätzung an den KI-Anbieter übertragen.</p>
      ${!state.aiKey ? '<div class="hint">Kein API-Key hinterlegt – bitte in Profil → KI eintragen.</div>' : ''}
      <div class="row gap">
        <button class="btn primary" data-act="photoEstimate">Kalorien schätzen</button>
        <button class="btn ghost" data-act="photoReset">Anderes Foto</button>
      </div>
    </div>`;
  }
  if (p.stage === 'loading') {
    return `<div class="card center"><div class="spinner"></div><p>Schätze Mahlzeit …</p><button class="btn ghost" data-act="photoReset">Abbrechen</button></div>`;
  }
  if (p.stage === 'error') {
    const txt = { NO_KEY: 'Kein API-Key hinterlegt (Profil → KI).', RATE_LIMITED: 'Der Anbieter drosselt gerade – bitte später erneut.', NETWORK: 'Netzwerkfehler – keine Verbindung.', UNAVAILABLE: 'Der Anbieter ist nicht erreichbar.', INVALID_RESPONSE: 'Die Antwort war nicht verwertbar.' }[p.error] || 'Fehler bei der Schätzung.';
    const hint = p.error === 'UNAVAILABLE' && (p.status || p.detail) ? ` (HTTP ${p.status || '?'}${p.detail ? ': ' + p.detail : ''})` : '';
    return `<div class="card">
      <div class="error">${esc(txt + hint)}</div>
      <div class="row gap">
        <button class="btn primary" data-act="photoEstimate">Erneut versuchen</button>
        <button class="btn ghost" data-act="photoReset">Manuell eintragen</button>
      </div>
    </div>`;
  }
  // suggestion
  const factors = { small: state.settings.portionSmall, large: state.settings.portionLarge };
  const sheet = p.foodSheet ? foodSheetModal() : '';
  return `<div class="card">
      <img class="photo-preview" src="${p.dataUrl}" alt="Foto">
      ${p.model ? `<div class="small muted">Schätzung von ${esc(p.model)}</div>` : ''}
    </div>
    ${photoSuggestion(p.comp, factors)}
    ${sheet}`;
}

function foodSheetModal() {
  const fs = ui.photo.foodSheet;
  const results = fs.results || [];
  const title = fs.compId ? 'Lebensmittel wählen' : 'Zutat hinzufügen';
  const gramsField = fs.compId ? '' : `<div class="field"><label>Gramm</label><input inputmode="numeric" data-input="foodGrams" value="${fs.grams}" ></div>`;
  return modalShell(title, `
    ${gramsField}
    <input class="search" type="search" data-input="foodQuery" value="${esc(fs.query)}" placeholder="Im BLS suchen (z. B. Hafer Flocken)">
    <div id="foodResults" class="list">
      ${results.length ? results.map((it) => `<button class="item item-tap" data-act="photoFoodPick" data-code="${esc(it.code)}">
        <span class="item-main">${esc(it.name)}</span><span class="muted small">${Math.round(it.kcal)} kcal/100 g</span></button>`).join('') : (fs.query ? '<div class="small muted">Suche läuft oder kein Treffer.</div>' : '<div class="small muted">Suchbegriff eingeben.</div>')}
    </div>
    <div class="field mt"><label>Eigener Wert (kcal/100 g) – Name = Suchbegriff</label>
      <div class="row gap"><input inputmode="numeric" data-input="foodOwnKcal" value="${esc(fs.ownKcal || '')}" placeholder="0–900" ><button class="btn ghost" data-act="photoOwnKcal">Übernehmen</button></div>
    </div>`);
}

function updateFoodResults() {
  const fs = ui.photo && ui.photo.foodSheet;
  const el = document.getElementById('foodResults');
  if (!fs || !el) return;
  const results = fs.results || [];
  el.innerHTML = results.length ? results.map((it) => `<button class="item item-tap" data-act="photoFoodPick" data-code="${esc(it.code)}">
      <span class="item-main">${esc(it.name)}</span><span class="muted small">${Math.round(it.kcal)} kcal/100 g</span></button>`).join('')
    : (fs.query ? '<div class="small muted">Suche läuft oder kein Treffer.</div>' : '<div class="small muted">Suchbegriff eingeben.</div>');
}

// ---- Barcode

function logBarcode(date) {
  const bc = ui.bc || { stage: 'idle' };
  const canScan = 'BarcodeDetector' in window;
  let body = '';
  if (bc.stage === 'card' && bc.product) {
    const total = Math.round(D.componentKcal(num(bc.grams) || 0, num(bc.kcal) || 0));
    body = `<div class="card">
      <div class="field"><label>Produkt</label><input data-change="bcName" value="${esc(bc.name)}" maxlength="60"></div>
      <div class="row gap">
        <div class="field grow"><label>kcal/100 g</label><input data-change="bcKcal" inputmode="decimal" value="${esc(bc.kcal)}"></div>
        <div class="field grow"><label>Gramm</label><input data-change="bcGrams" inputmode="numeric" value="${esc(bc.grams)}"></div>
      </div>
      <div class="big-line"><b class="big">${fmtKcal(total)} kcal</b></div>
      <div class="row gap"><button class="btn primary" data-act="bcSave">Speichern</button><button class="btn ghost" data-act="bcReset">Neu scannen</button></div>
    </div>`;
  } else if (bc.stage === 'loading') {
    body = `<div class="card center"><div class="spinner"></div><p>Suche Produkt …</p></div>`;
  } else if (bc.stage === 'error') {
    const txt = { NOT_FOUND: 'Produkt nicht gefunden (Open Food Facts).', NETWORK: 'Open Food Facts ist nicht erreichbar.' }[bc.error] || 'Fehler bei der Abfrage.';
    body = `<div class="card"><div class="error">${esc(txt)}</div><div class="row gap"><button class="btn primary" data-act="bcReset">Erneut scannen</button><button class="btn ghost" data-act="bcReset">Manuell eintragen</button></div></div>`;
  } else {
    body = `<form class="card" data-form="bcLookup">
      <p class="small muted">Die Barcode-Nummer wird an Open Food Facts gesendet.</p>
      <div class="field"><label>Barcode (EAN)</label><input name="code" inputmode="numeric" autocomplete="off" value="${esc(bc.code || '')}" placeholder="z. B. 4062139001685"></div>
      <div class="row gap"><button class="btn primary" type="submit">Suchen</button>
      ${canScan ? '<label class="btn ghost">Mit Kamera scannen<input type="file" accept="image/*" capture="environment" data-change="bcFile" hidden></label>' : ''}</div>
      ${!canScan ? '<p class="small muted mt">Kamera-Scan geht im Browser auf dem iPhone noch nicht – Nummer eintippen.</p>' : ''}
    </form>`;
  }
  return body;
}

// ---- Suche (Internet)

function wsState() {
  if (!ui.ws) ui.ws = { q: '', stage: 'idle', mcd: [], off: [], bls: [], offErr: '', pick: null };
  return ui.ws;
}

function wsPickCard(p) {
  const total = Math.round(D.componentKcal(num(p.grams) || 0, num(p.kcal100) || 0));
  return `<div class="card">
    <div class="card-title">Übernehmen <span class="muted small">${esc(p.src || 'Open Food Facts')}</span></div>
    <div class="field"><label>Name</label><input data-change="wsPickName" value="${esc(p.name)}" maxlength="60"></div>
    <div class="row gap">
      <div class="field grow"><label>kcal/100 g</label><input data-change="wsPickKcal" inputmode="decimal" value="${esc(p.kcal100)}"></div>
      <div class="field grow"><label>Gramm</label><input data-change="wsPickGrams" inputmode="numeric" value="${esc(p.grams)}"></div>
    </div>
    <div class="big-line"><b class="big">${fmtKcal(total)} kcal</b></div>
    <div class="row gap"><button class="btn primary" data-act="wsPickSave">Speichern</button><button class="btn ghost" data-act="wsPickCancel">Abbrechen</button></div>
  </div>`;
}

function logSearch(date) {
  const ws = wsState();
  let body = `<form class="card" data-form="webSearch" novalidate>
      <div class="field"><label>Gericht oder Produkt</label><input name="q" type="search" enterkeyhint="search" autocomplete="off" value="${esc(ws.q || '')}" placeholder="z. B. McMuffin Bacon"></div>
      <button class="btn primary full" type="submit">Kalorien suchen</button>
      <div class="small muted mt">Sucht bei McDonald's Österreich (mcdonalds.at, je Portion), in Open Food Facts (je 100 g) und im BLS 4.0 (je 100 g).</div>
    </form>`;

  if (ws.stage === 'loading') {
    body += `<div class="card center"><div class="spinner"></div><p>Suche „${esc(ws.q)}" …</p></div>`;
  } else if (ws.stage === 'done') {
    if (ws.pick) body += wsPickCard(ws.pick);
    body += `<div class="card list">
      <div class="card-title">McDonald's Österreich <span class="muted small">je Portion</span></div>
      ${ws.mcd.length ? ws.mcd.map((it, i) => `<button class="item item-tap" data-act="wsAddMcd" data-i="${i}"><span class="item-main">${esc(it.name)}</span><span class="kcal">${fmtKcal(it.kcal)} kcal</span></button>`).join('')
        : `<div class="small muted">Kein Treffer auf mcdonalds.at für „${esc(ws.q)}".</div>`}
    </div>
    <div class="card list">
      <div class="card-title">Open Food Facts <span class="muted small">je 100 g</span></div>
      ${ws.offErr ? `<div class="small muted">Nicht erreichbar (${esc(ws.offErr)}).</div>`
        : (ws.off.length ? ws.off.map((it, i) => `<button class="item item-tap" data-act="wsPickOff" data-i="${i}"><span class="item-main">${esc(it.name)}${it.brand ? ` <span class="muted small">${esc(it.brand)}</span>` : ''}</span><span class="kcal">${fmtKcal(it.kcal100)} kcal/100 g</span></button>`).join('')
          : '<div class="small muted">Kein Treffer.</div>')}
    </div>
    <div class="card list">
      <div class="card-title">BLS 4.0 <span class="muted small">je 100 g</span></div>
      ${ws.bls && ws.bls.length ? ws.bls.map((it, i) => `<button class="item item-tap" data-act="wsPickBls" data-i="${i}"><span class="item-main">${esc(it.name)}</span><span class="kcal">${fmtKcal(it.kcal)} kcal/100 g</span></button>`).join('')
        : '<div class="small muted">Kein Treffer.</div>'}
    </div>`;
  }
  return body;
}

async function runWebSearch(q) {
  let items = [];
  try { items = await F.loadMcd(); } catch (e) { items = []; }
  const mcd = F.searchMcd(items, q, 12);
  let off = { ok: false, error: 'NETWORK' };
  try { off = await F.searchOpenFoodFacts(q, 12); } catch (e) { off = { ok: false, error: 'NETWORK' }; }
  let bls = [];
  try { bls = await F.searchFood(q, 12); } catch (e) { bls = []; }
  if (!ui.ws || ui.ws.q !== q) return;
  ui.ws.mcd = mcd;
  ui.ws.off = off.ok ? off.results : [];
  ui.ws.offErr = off.ok ? '' : (off.error || 'NETWORK');
  ui.ws.bls = bls;
  ui.ws.stage = 'done';
  render();
}

// ---- Getränke

function logDrinks(date) {
  const ds = ensureDrinkState(date);
  const today = S.today();
  const types = state.drinkTypes;
  const visible = types.filter((t) => ds.rows[t.id] || t.favorite).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const sumKcal = types.reduce((s, t) => s + (ds.rows[t.id] ? D.drinkKcal(ds.rows[t.id].liters, t.kcalPerLiter) : 0), 0);

  const cards = visible.map((t) => {
    const r = ds.rows[t.id] || { liters: 0, taps: {}, undo: [] };
    const kcal = D.drinkKcal(r.liters, t.kcalPerLiter);
    return `<div class="card drink-card">
      <div class="row"><b>${esc(t.name)}</b><span class="spacer"></span><span>${D.formatLiters(r.liters)} l · ${fmtKcal(kcal)} kcal</span></div>
      <div class="chips">${t.amountsMl.map((ml) => {
        const c = r.taps[ml] || 0;
        return `<button class="chip" data-act="drinkTap" data-id="${t.id}" data-ml="${ml}">+ ${D.formatMl(ml)} l${c ? ` ×${c}` : ''}</button>`;
      }).join('')}</div>
      <div class="row small"><button class="link" data-act="drinkReset" data-id="${t.id}" ${r.liters > 0 ? '' : 'disabled'}>Zurücksetzen</button><button class="link" data-act="drinkUndo" data-id="${t.id}" ${r.undo.length ? '' : 'disabled'}>Rückgängig</button></div>
    </div>`;
  }).join('');

  const sheet = ui.drinkSheet ? modalShell('Getränk hinzufügen', `
      <input class="search" type="search" data-input="drinkQuery" value="${esc(ui.drinkSheet.query || '')}" placeholder="Getränk suchen">
      <div id="drinkPickList" class="list">${drinkPickList()}</div>`) : '';

  return `${visible.length ? cards : '<div class="card"><div class="small muted">Keine Favoriten. Über „Getränk hinzufügen“ wählen oder Getränke verwalten.</div></div>'}
    <div class="section-line"><span>Getränke gesamt: <b>${fmtKcal(sumKcal)} kcal</b></span></div>
    <div class="row gap">
      <button class="btn primary" data-act="drinkAddSheet" ${types.some((t) => !visible.includes(t)) || visible.length === 0 ? '' : 'disabled'}>Getränk hinzufügen</button>
      <button class="btn ghost" data-act="drinkManage">Getränke verwalten</button>
    </div>
    ${sheet}`;
}

function drinkPickList() {
  const q = (ui.drinkSheet?.query || '').toLowerCase();
  const ds = ensureDrinkState(ui.day);
  const items = state.drinkTypes.filter((t) => !ds.rows[t.id] && t.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return items.length ? items.map((t) => `<button class="item item-tap" data-act="drinkPick" data-id="${t.id}"><span class="item-main">${esc(t.name)}</span><span class="muted small">${t.kcalPerLiter} kcal/l</span></button>`).join('') : '<div class="small muted">Keine weiteren Getränke.</div>';
}

function viewDrinkTypes() {
  const types = [...state.drinkTypes].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return `<div class="screen">
    <header class="topbar"><button class="icon-btn" data-act="back">‹</button><h2>Getränke verwalten</h2></header>
    <div class="content">
      <button class="btn primary full" data-act="drinkTypeNew">Neues Getränk</button>
      <div class="card list mt">
        ${types.map((t) => `<div class="item">
          <button class="icon-btn" data-act="drinkTypeStar" data-id="${t.id}" aria-label="Favorit">${t.favorite ? IC.star : IC.starOff}</button>
          <span class="item-main">${esc(t.name)}<span class="small muted"><br>${t.kcalPerLiter} kcal/l · ${t.amountsMl.map((m) => D.formatMl(m) + ' l').join(', ')}</span></span>
          <button class="icon-btn" data-act="drinkTypeEdit" data-id="${t.id}" aria-label="Bearbeiten">${IC.pens}</button>
          <button class="icon-btn" data-act="drinkTypeDelete" data-id="${t.id}" aria-label="Löschen">${IC.trash}</button>
        </div>`).join('')}
      </div>
      <p class="small muted">Änderungen wirken nur auf neu gespeicherte Einträge. Mengen mit 10-l-Tagesdeckel.</p>
    </div>
  </div>`;
}

// ------------------------------------------------------------------ Gewicht

function chartSvg(measurements, today, start) {
  const W = 340, H = 180, padL = 38, padR = 10, padT = 10, padB = 22;
  const series = D.weightSeries(measurements);
  const pts = measurements.filter((m) => m.logicalDate >= start && m.logicalDate <= today);
  let tr = series.filter((p) => p.date >= start && p.date <= today).map((p) => ({ ...p }));
  const before = D.trendAt(start, measurements);
  if (before != null && (!tr.length || tr[0].date > start)) tr = [{ date: start, trendKg: before }, ...tr];
  const vals = [...pts.map((p) => p.kg), ...tr.map((p) => p.trendKg)];
  if (!vals.length) return '<div class="small muted">Keine Messung in diesem Zeitraum</div>';
  let min = Math.min(...vals), max = Math.max(...vals);
  if (max - min < 1) { max += 0.5; min -= 0.5; }
  const pd = (max - min) * 0.1; min -= pd; max += pd;
  const days = Math.max(1, D.diffDays(start, today));
  const x = (d) => padL + (D.diffDays(start, d) / days) * (W - padL - padR);
  const y = (v) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const line = tr.map((p) => `${x(p.date).toFixed(1)},${y(p.trendKg).toFixed(1)}`).join(' ');
  const dots = pts.map((p) => `<circle cx="${x(p.logicalDate).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="3" class="dot"/>`).join('');
  const yTicks = [min + pd, (min + max) / 2, max - pd];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gewichtsdiagramm">
    ${yTicks.map((t) => `<line x1="${padL}" x2="${W - padR}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="grid"/><text x="2" y="${(y(t) + 3).toFixed(1)}" class="axis">${one(t)}</text>`).join('')}
    <polyline points="${line}" class="trend"/>
    ${dots}
    <text x="${padL}" y="${H - 6}" class="axis">${D.formatDateShort(start)}</text>
    <text x="${W - padR}" y="${H - 6}" class="axis" text-anchor="end">${D.formatDateShort(today)}</text>
  </svg>`;
}

function viewWeight() {
  const today = S.today();
  const startDate = state.settings.startDate;
  const ms = state.measurements;
  const trend = D.trendAt(today, ms);
  const weekly = D.weeklyChangeKg(today, ms);
  const target = state.settings.targetWeightKg;
  const ranges = [['1W', '1 W'], ['2W', '2 W'], ['4W', '4 W'], ['3M', '3 M'], ['ALL', 'Alles']];
  const rangeStart = () => {
    if (ui.weightRange === '1W') return D.addDays(today, -7);
    if (ui.weightRange === '2W') return D.addDays(today, -14);
    if (ui.weightRange === '4W') return D.addDays(today, -28);
    if (ui.weightRange === '3M') return D.addDays(today, -91);
    const first = ms.length ? ms.map((m) => m.logicalDate).sort()[0] : today;
    return first < startDate ? first : startDate;
  };
  const rows = [...ms].sort((a, b) => (a.logicalDate < b.logicalDate ? 1 : a.logicalDate > b.logicalDate ? -1 : b.timestamp - a.timestamp));

  let forecast = '';
  if (target != null && trend != null) {
    const sums = summariesFor(startDate, today);
    const todaySum = sums.find((s) => s.date === today);
    const plan = D.forecastPlan(trend, target, todaySum ? todaySum.targetDeficit : 300, today);
    const act = D.forecastActual(sums, trend, target, today);
    const lines = [];
    if (plan && plan.kind === 'REACHED') lines.push('Zielgewicht laut Trend erreicht');
    if (plan && plan.kind !== 'REACHED') lines.push(`Plan: <b>${D.formatDateDe(plan.date)}</b> (${plan.days} Tage, Schätzung)`);
    if (act.kind === 'REACHED') { if (!lines.length) lines.push('Zielgewicht laut Trend erreicht'); }
    else if (act.kind === 'TOO_LITTLE_DATA') lines.push('Ist: zu wenig Daten (mindestens 7 abgeschlossene Tage in 28 Tagen)');
    else if (act.kind === 'NOT_REACHABLE') lines.push('Ist: mit derzeitiger Bilanz nicht erreichbar');
    else if (act.kind === 'RANGE') lines.push(`Ist: <b>${D.formatDateDe(act.mid)}</b>` + (act.latest != null ? ` (frühestens ${D.formatDateDe(act.earliest)}, spätestens ${D.formatDateDe(act.latest)})` : ` (frühestens ${D.formatDateDe(act.earliest)})`));
    forecast = `<div class="card"><div class="card-title">Prognose <span class="muted small">Ziel ${kgStr(target)}</span></div>${lines.map((l) => `<div class="line">${l}</div>`).join('')}<div class="small muted">Schätzung, keine Zusage.</div></div>`;
  }

  return `<div class="screen">
    <header class="topbar"><h2>Gewicht</h2><span class="muted small">${D.formatDateDe(today)}</span></header>
    <div class="content">
      <div class="card">
        <div class="small muted">Trend</div>
        <div class="big-line"><b class="big">${trend == null ? '–' : one(trend)} kg</b></div>
        <div class="line ${weekly != null && weekly < 0 ? 'deficit' : ''}">${weekly == null ? '–' : `${weekly < 0 ? '−' : weekly > 0 ? '+' : ''}${two(Math.abs(weekly)).replace('−', '')} kg/Woche`}</div>
      </div>
      <div class="card">
        <div class="seg small-seg">${ranges.map(([id, label]) => `<button class="seg-btn ${ui.weightRange === id ? 'active' : ''}" data-act="weightRange" data-range="${id}">${label}</button>`).join('')}</div>
        ${chartSvg(ms, today, rangeStart())}
      </div>
      ${forecast}
      <button class="btn primary full" data-act="weightNew">Gewicht erfassen</button>
      <div class="card list mt">
        ${rows.map((m) => `<div class="item">
          <span class="item-main">${D.formatDateDe(m.logicalDate)}</span><span class="kcal">${one(m.kg)} kg</span>
          <button class="icon-btn" data-act="weightEdit" data-id="${m.id}" aria-label="Bearbeiten">${IC.pens}</button>
          ${m.logicalDate !== startDate ? `<button class="icon-btn" data-act="weightDel" data-id="${m.id}" aria-label="Löschen">${IC.trash}</button>` : ''}
        </div>`).join('')}
      </div>
    </div>
  </div>${tabBar()}`;
}

// ------------------------------------------------------------------ Profil

function viewProfile() {
  const today = S.today();
  const p = state.profile;
  const period = S.periodToday(state, today);
  const max = S.deficitMax(state, today);
  const bfValues = D.baseFactorValues();
  const fe = ui.formErrors || {};
  const curDeficit = period ? period.targetDeficitKcal : 300;
  const sliderMax = max.locked ? 0 : max.valueKcal;
  const sliderVal = sliderMax ? Math.min(Math.max(100, curDeficit), sliderMax) : 0;
  const range = D.targetWeightRange(p.heightCm);
  const loss = D.sixMonthLossKg(curDeficit);

  return `<div class="screen">
    <header class="topbar"><h2>Profil &amp; Einstellungen</h2></header>
    <div class="content">
      <div class="card">
        <div class="card-title">Profil</div>
        <form data-form="profile" novalidate>
          <div class="row gap">
            <div class="field grow"><label>Größe (cm)</label><input name="height" inputmode="numeric" value="${p.heightCm}"></div>
            <div class="field grow"><label>Geburtsjahr</label><input name="birthYear" inputmode="numeric" value="${p.birthYear}"></div>
            <div class="field grow"><label>Geschlecht</label><select name="sex"><option value="MALE" ${p.sex === 'MALE' ? 'selected' : ''}>männlich</option><option value="FEMALE" ${p.sex === 'FEMALE' ? 'selected' : ''}>weiblich</option></select></div>
          </div>
          ${fe.profile ? `<div class="error">${esc(fe.profile)}</div>` : ''}
          <button class="btn ghost" type="submit">Speichern</button>
        </form>
      </div>

      <div class="card">
        <div class="card-title">Zielgewicht <span class="muted small">optional</span></div>
        <form data-form="target" novalidate>
          <div class="row gap">
            <div class="field grow"><label>kg</label><input name="target" inputmode="decimal" value="${state.settings.targetWeightKg == null ? '' : one(state.settings.targetWeightKg)}" placeholder="z. B. 80,0"></div>
            <button class="btn ghost" type="submit">Speichern</button>
          </div>
          <div class="small muted">Untergrenze bei BMI 18,5: ${one(range.lower)} kg. Bereich bis BMI 24,9: ${one(range.upper)} kg.</div>
          ${fe.target ? `<div class="error">${esc(fe.target)}</div>` : ''}
        </form>
      </div>

      <div class="card">
        <div class="card-title">Basisfaktor <span class="muted small">Alltag ohne Sport</span></div>
        <select data-change="baseFactor">${bfValues.map((v) => `<option value="${v}" ${period && Math.abs(period.baseFactor - v) < 1e-9 ? 'selected' : ''}>${v.toFixed(2).replace('.', ',')}</option>`).join('')}</select>
        <div class="small muted mt">Standard 1,20. 1,00 = überwiegend sitzend, 1,60 = körperlich anstrengend. Wenn du Apple-Watch-Werte übernimmst: 1,00 wählen, sonst zählt der Alltag doppelt.</div>
      </div>

      <div class="card">
        <div class="card-title">Zieldefizit <span class="muted small">${fmtKcal(curDeficit)} kcal/Tag</span></div>
        ${max.locked
          ? `<div class="hint">Der Regler ist gesperrt: Der Spielraum (⌀ Verbrauch minus Mindestzufuhr) liegt unter 100 kcal.</div>`
          : `<input type="range" class="slider" min="100" max="${sliderMax}" step="25" value="${sliderVal}" data-change="deficit">
             <div class="row small muted"><span>100</span><span>${sliderMax}</span></div>`}
        <div class="line">Erwarteter Verlust in 6 Monaten: <b>${two(loss)} kg</b> (Schätzung)</div>
        <div class="small muted">Mindestzufuhr ${fmtKcal(D.minIntake(D.bmr(p.sex, D.trendAt(today, state.measurements) ?? state.measurements[0].kg, p.heightCm, D.ageAt(p.birthYear, today))))} kcal/Tag – darunter zählt ein Tag nicht.</div>
        ${fe.deficit ? `<div class="error">${esc(fe.deficit)}</div>` : ''}
      </div>

      <div class="card">
        <div class="card-title">Portionen</div>
        <form data-form="portions" novalidate>
          <div class="row gap">
            <div class="field grow"><label>klein (0,50–0,95)</label><input name="small" inputmode="decimal" value="${two(state.settings.portionSmall)}"></div>
            <div class="field grow"><label>groß (1,05–2,00)</label><input name="large" inputmode="decimal" value="${two(state.settings.portionLarge)}"></div>
            <button class="btn ghost" type="submit">Speichern</button>
          </div>
          ${fe.portions ? `<div class="error">${esc(fe.portions)}</div>` : ''}
        </form>
      </div>

      <div class="card">
        <div class="card-title">KI-Schätzung (Foto)</div>
        <form data-form="ai" novalidate>
          <div class="field"><label>API-Key</label><input name="key" type="password" value="${esc(state.aiKey)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="sk-or-…"></div>
          <div class="field"><label>Modell</label><input name="model" value="${esc(state.settings.aiModel)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div>
          <div class="field"><label>API-Adresse (leer = OpenRouter)</label><input name="base" value="${esc(state.settings.aiBase || '')}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://api.entrim.ai/v1/chat/completions"></div>
          <button class="btn ghost" type="submit">Speichern</button>
        </form>
        <div class="small muted mt">Key bleibt nur auf diesem Gerät und wird nur für die Foto-Schätzung an die eingestellte API-Adresse gesendet.</div>
        <div class="small muted">Beispiele — OpenRouter: Adresse leer, Modell <code>google/gemma-4-31b-it:free</code>. entrim: Adresse <code>https://api.entrim.ai/v1/chat/completions</code>, Modell <code>deepseek-ai/DeepSeek-V4.1-Flash-1214</code>.</div>
      </div>

      <div class="card">
        <div class="card-title">Daten</div>
        <div class="row gap wrap">
          <button class="btn ghost" data-act="backupExport">Backup exportieren</button>
          <label class="btn ghost">Backup importieren<input type="file" accept="application/json,.json" data-change="backupImport" hidden></label>
          <button class="btn ghost" data-act="csvExport">CSV exportieren</button>
          <button class="btn danger" data-act="resetAll">Alles löschen</button>
        </div>
        <div class="small muted mt">Starttag: ${D.formatDateDe(state.settings.startDate)} · ${state.intake.length} Einträge · ${state.measurements.length} Wiegungen</div>
      </div>

      <p class="small muted center">Kilocoach PWA · Vorlage: github.com/dgi-ct/kilocoach (MIT) · BLS 4.0 (CC BY 4.0) · Open Food Facts (ODbL)<br>Keine Cloud, kein Konto. Ersetzt keine medizinische oder ernährungsfachliche Beratung.</p>
    </div>
  </div>${tabBar()}`;
}

// ------------------------------------------------------------------ Modale

function modalForActivity() {
  const date = ui.modal.date;
  const fe = ui.modal.errors || {};
  const types = state.activityTypes;
  const acts = state.activities.filter((a) => a.logicalDate === date);
  const sum = summariesFor(date, date)[0] || {};
  return modalShell(`Aktivität · ${D.formatDateDe(date)}`, `
    <form data-form="actAdd" novalidate>
      <div class="field"><label>Art</label><select name="type">${types.filter((t) => t.met != null).map((t) => `<option value="${t.id}">${esc(t.name)} (MET ${String(t.met).replace('.', ',')})</option>`).join('')}</select></div>
      <div class="field"><label>Dauer (Minuten)</label><input name="duration" inputmode="numeric" placeholder="45">${fe.duration ? `<div class="error">${esc(errText(fe.duration))}</div>` : ''}</div>
      <button class="btn primary" type="submit">Eintragen</button>
    </form>
    <div class="list mt">
      ${acts.map((a) => {
        const t = state.activityTypes.find((x) => x.id === a.typeId);
        return `<div class="item"><span class="item-main">${esc(t ? t.name : '–')}</span><span class="muted small">${a.durationMin} min · ${fmtKcal(activityKcalOfEntry(a, date))} kcal</span><button class="icon-btn" data-act="actDel" data-id="${a.id}" aria-label="Löschen">${IC.trash}</button></div>`;
      }).join('')}
    </div>
    <button class="btn ghost full mt" data-act="actTypesOpen">Aktivitäten verwalten</button>
    <div class="section-line mt"><span>Apple Watch</span></div>
    <form data-form="watchSet" novalidate>
      <div class="row gap">
        <div class="field grow"><label>Aktivitätsenergie (kcal)</label><input name="watchKcal" inputmode="numeric" value="${sum.watchKcal ? sum.watchKcal : ''}" placeholder="z. B. 412">${fe.watch ? `<div class="error">${esc(fe.watch)}</div>` : ''}</div>
        <button class="btn ghost" type="submit">Speichern</button>
      </div>
    </form>
    <button class="btn ghost full mt" data-act="watchPaste">Aus Zwischenablage übernehmen</button>
    <div class="small muted mt">Wird wie eine Aktivität zum Verbrauch addiert. Für die Watch-Zahlen den Basisfaktor auf 1,00 stellen.</div>`);
}

function modalActTypes() {
  const types = [...state.activityTypes].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return modalShell('Aktivitäten verwalten', `
    <button class="btn primary full" data-act="actTypeNew">Neue Aktivität</button>
    <div class="list mt">
      ${types.map((t) => `<div class="item"><span class="item-main">${esc(t.name)}<span class="small muted"> · MET ${String(t.met == null ? '–' : t.met).replace('.', ',')}</span></span>
        <button class="icon-btn" data-act="actTypeEdit" data-id="${t.id}" aria-label="Bearbeiten">${IC.pens}</button>
        <button class="icon-btn" data-act="actTypeDelete" data-id="${t.id}" aria-label="Löschen">${IC.trash}</button></div>`).join('')}
    </div>`);
}

function modalActTypeEdit() {
  const t = ui.modal.id ? state.activityTypes.find((x) => x.id === ui.modal.id) : null;
  const fe = ui.modal.errors || {};
  return modalShell(t ? 'Aktivität bearbeiten' : 'Neue Aktivität', `
    <form data-form="actTypeSave" novalidate>
      <div class="field"><label>Name</label><input name="name" maxlength="60" value="${esc(t ? t.name : '')}">${fe.name ? `<div class="error">${esc(errText(fe.name))}</div>` : ''}</div>
      <div class="field"><label>MET-Wert (1–23)</label><input name="met" inputmode="decimal" value="${t && t.met != null ? String(t.met).replace('.', ',') : ''}">${fe.met ? `<div class="error">${esc(errText(fe.met))}</div>` : ''}</div>
      <button class="btn primary" type="submit">Speichern</button>
    </form>`);
}

function modalWeight() {
  const today = S.today();
  const m = ui.modal.id ? state.measurements.find((x) => x.id === ui.modal.id) : null;
  const date = m ? m.logicalDate : (ui.modal.date || today);
  const fe = ui.modal.errors || {};
  const kg = m ? one(m.kg) : ui.modal.kg != null ? ui.modal.kg : '';
  return modalShell(m ? 'Gewicht bearbeiten' : 'Gewicht erfassen', `
    <form data-form="weightSave" novalidate>
      <div class="field"><label>Datum</label>${m ? `<div>${D.formatDateDe(date)}</div>` : `<input type="date" name="date" value="${date}" min="${state.settings.startDate}" max="${today}">`}</div>
      <div class="field"><label>kg</label><input name="kg" inputmode="decimal" value="${kg}" placeholder="79,6">${fe.kg ? `<div class="error">${esc(errText(fe.kg))}</div>` : ''}</div>
      <button class="btn primary" type="submit">Speichern</button>
    </form>`);
}

function modalDishEdit() {
  const d = ui.modal.id ? state.dishes.find((x) => x.id === ui.modal.id) : null;
  const fe = ui.modal.errors || {};
  return modalShell(d ? 'Gericht bearbeiten' : 'Neues Gericht', `
    <form data-form="dishSave" novalidate>
      <div class="field"><label>Name</label><input name="name" maxlength="60" value="${esc(d ? d.name : '')}">${fe.name ? `<div class="error">${esc(errText(fe.name))}</div>` : ''}</div>
      <div class="field"><label>kcal</label><input name="kcal" inputmode="numeric" value="${d ? d.kcal : ''}">${fe.kcal ? `<div class="error">${esc(errText(fe.kcal))}</div>` : ''}</div>
      <div class="row gap">
        <button class="btn primary" type="submit">Speichern</button>
        ${d ? `<button class="btn danger" type="button" data-act="dishDelete" data-id="${d.id}">Löschen</button>` : ''}
      </div>
    </form>`);
}

function modalDrinkTypeEdit() {
  const t = ui.modal.id ? state.drinkTypes.find((x) => x.id === ui.modal.id) : null;
  const fe = ui.modal.errors || {};
  const amounts = t ? t.amountsMl : [...D.DEFAULT_ML];
  return modalShell(t ? 'Getränk bearbeiten' : 'Neues Getränk', `
    <form data-form="drinkTypeSave" novalidate>
      <div class="field"><label>Name</label><input name="name" maxlength="60" value="${esc(t ? t.name : '')}">${fe.name ? `<div class="error">${esc(errText(fe.name))}</div>` : ''}</div>
      <div class="field"><label>kcal pro Liter (1–9000)</label><input name="kcal" inputmode="numeric" value="${t ? t.kcalPerLiter : ''}">${fe.kcal ? `<div class="error">${esc(errText(fe.kcal))}</div>` : ''}</div>
      <div class="field"><label>Mengen</label>
        <div class="chips wrap">${D.ALLOWED_ML.map((ml) => `<label class="chip-check"><input type="checkbox" name="amounts" value="${ml}" ${amounts.includes(ml) ? 'checked' : ''}><span>${D.formatMl(ml)} l</span></label>`).join('')}</div>
        ${fe.amounts ? `<div class="error">Bitte mindestens eine Menge wählen.</div>` : ''}
      </div>
      <label class="row"><input type="checkbox" name="favorite" ${t && t.favorite ? 'checked' : ''}> <span>Favorit (immer im Getränke-Reiter)</span></label>
      <button class="btn primary mt" type="submit">Speichern</button>
    </form>`);
}

function modalHtml() {
  if (!ui.modal) return '';
  const t = ui.modal.type;
  if (t === 'editIntake') return entryEditModal();
  if (t === 'activity') return modalForActivity();
  if (t === 'actTypes') return modalActTypes();
  if (t === 'actTypeEdit') return modalActTypeEdit();
  if (t === 'weight') return modalWeight();
  if (t === 'dishEdit') return modalDishEdit();
  if (t === 'drinkTypeEdit') return modalDrinkTypeEdit();
  return '';
}

// ------------------------------------------------------------------ Render

function render() {
  let html;
  if (!state.profile) html = viewOnboarding();
  else if (ui.screen === 'daycheck') html = viewDaycheck();
  else if (ui.screen === 'drinkTypes') html = viewDrinkTypes();
  else if (ui.tab === 'today') html = viewToday();
  else if (ui.tab === 'log') html = viewLog();
  else if (ui.tab === 'weight') html = viewWeight();
  else html = viewProfile();
  app.innerHTML = html + modalHtml() + toastHtml();
  document.body.classList.toggle('modal-open', !!app.querySelector('.modal-backdrop'));
}

// ------------------------------------------------------------------ Aktionen

function openLog(date, mode) {
  ui.tab = 'log';
  ui.screen = null;
  ui.day = date;
  ui.logMode = mode || 'manual';
  ui.formErrors = {};
  ui.dishSearch = '';
  if (mode === 'drinks' || ui.logMode === 'drinks') drinkState = null;
  if (mode !== 'photo') ui.photo = null;
  if (mode !== 'barcode') ui.bc = null;
  ui.modal = null;
  render();
}

async function handlePhotoFile(file) {
  if (!file) return;
  try {
    const dataUrl = await F.prepareImage(file);
    ui.photo = { dataUrl, stage: 'preview' };
  } catch (e) {
    ui.photo = { dataUrl: null, stage: 'error', error: 'UNREADABLE' };
  }
  render();
}

async function runEstimate() {
  const p = ui.photo;
  if (!p || !p.dataUrl) return;
  if (!state.aiKey) { ui.photo = { ...p, stage: 'error', error: 'NO_KEY' }; render(); return; }
  ui.photo = { ...p, stage: 'loading' };
  render();
  const res = await F.estimateMeal(p.dataUrl, state.aiKey, state.settings.aiModel, state.settings.aiBase);
  if (ui.photo !== null && ui.photo.stage !== 'loading') return; // abgebrochen
  if (!res.ok) { ui.photo = { ...p, stage: 'error', error: res.error, status: res.status, detail: res.detail }; render(); return; }
  let comp;
  try {
    const resolved = await F.resolveComponents(res.estimate);
    comp = D.compositionFromEstimate(res.estimate, resolved);
  } catch (e) {
    comp = D.compositionFromEstimate(res.estimate);
  }
  ui.photo = { dataUrl: p.dataUrl, stage: 'suggestion', comp, editMode: false, model: res.model, foodSheet: null };
  render();
}

let foodSearchTimer = null;
function scheduleFoodSearch(q) {
  const fs = ui.photo.foodSheet;
  fs.query = q;
  if (foodSearchTimer) clearTimeout(foodSearchTimer);
  foodSearchTimer = setTimeout(async () => {
    if (!ui.photo || !ui.photo.foodSheet) return;
    try {
      ui.photo.foodSheet.results = q.trim() ? await F.searchFood(q) : [];
    } catch (e) { ui.photo.foodSheet.results = []; }
    updateFoodResults();
  }, 300);
}

function applyFoodPick(code) {
  const fs = ui.photo.foodSheet;
  const item = (fs.results || []).find((r) => r.code === code);
  if (!item) return;
  let comp = ui.photo.comp;
  if (fs.compId) {
    comp = D.setFood(comp, fs.compId, item.name, item.kcal, 'BLS', item.code);
  } else {
    const grams = Math.round(num(fs.grams));
    if (!(grams >= 1 && grams <= 2000)) { showToast('Bitte Gramm zwischen 1 und 2000 angeben'); return; }
    comp = D.addComponent(comp, item.name, grams, item.kcal, 'BLS', item.code);
  }
  ui.photo.comp = comp;
  ui.photo.editMode = true;
  ui.photo.foodSheet = null;
  ui.modal = null;
  render();
}

function applyOwnKcal() {
  const fs = ui.photo.foodSheet;
  const k = num(fs.ownKcal);
  if (!(k >= 0 && k <= 900)) { showToast('kcal/100 g zwischen 0 und 900'); return; }
  const name = (fs.query || '').trim() || 'Eigener Wert';
  let comp = ui.photo.comp;
  if (fs.compId) comp = D.setFood(comp, fs.compId, name, k, 'USER', null);
  else {
    const grams = Math.round(num(fs.grams));
    if (!(grams >= 1 && grams <= 2000)) { showToast('Bitte Gramm zwischen 1 und 2000 angeben'); return; }
    comp = D.addComponent(comp, name.slice(0, 60), grams, k, 'USER', null);
  }
  ui.photo.comp = comp;
  ui.photo.editMode = true;
  ui.photo.foodSheet = null;
  ui.modal = null;
  render();
}

async function savePhotoEntry() {
  const comp = ui.photo.comp;
  const kcal = D.compositionKcal(comp);
  const name = (comp.name || '').trim();
  if (!name) { showToast('Bitte einen Namen angeben'); return; }
  if (kcal < 1 || kcal > 5000) { showToast('kcal muss zwischen 1 und 5000 liegen'); return; }
  const entry = S.addIntake(state, ui.day, name, kcal, 'PHOTO_AI', { composition: comp });
  S.save(state);
  ui.photo = null;
  ui.logMode = 'manual';
  ui.toast = { msg: 'Gespeichert', undo: { kind: 'intake', id: entry.id } };
  render();
}

async function lookupBarcodeFromCode(code) {
  ui.bc = { stage: 'loading', code };
  render();
  const res = await F.lookupBarcode(code);
  if (ui.bc.code !== code) return;
  if (res.kind === 'FOUND') {
    ui.bc = { stage: 'card', code, product: res.product, name: res.product.name, kcal: String(res.product.kcalPer100g), grams: String(res.product.servingGrams || res.product.packageGrams || 100) };
  } else if (res.kind === 'NO_KCAL') {
    ui.bc = { stage: 'card', code, product: res.product, name: res.product.name, kcal: '', grams: String(res.product.servingGrams || res.product.packageGrams || 100) };
  } else {
    ui.bc = { stage: 'error', code, error: res.kind === 'NOT_FOUND' ? 'NOT_FOUND' : 'NETWORK' };
  }
  render();
}

async function handleBarcodeFile(file) {
  if (!file) return;
  try {
    const bitmap = await createImageBitmap(file);
    const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    const codes = await det.detect(bitmap);
    if (codes.length) {
      const code = codes[0].rawValue;
      ui.bc = { stage: 'idle', code };
      await lookupBarcodeFromCode(code);
    } else {
      ui.bc = { stage: 'error', error: 'NOT_FOUND', code: '' };
      render();
    }
  } catch (e) {
    ui.bc = { stage: 'error', error: 'NOT_FOUND', code: '' };
    render();
  }
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function exportCsv() {
  const today = S.today();
  const sums = summariesFor(state.settings.startDate, today);
  const lines = (rows) => rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const tage = [['Datum', 'Status', 'Zufuhr_kcal', 'Verbrauch_kcal', 'Bilanz_kcal', 'Mindestzufuhr_kcal', 'Trendgewicht_kg']]
    .concat(sums.map((s) => [s.date, s.status, s.intakeKcal, s.tdee, s.balance, s.minIntake, s.trendKg.toFixed(2).replace('.', ',')]));
  const mahl = [['Datum', 'Name', 'kcal', 'Quelle']].concat(state.intake.map((e) => [e.logicalDate, e.name, e.kcal, e.source]));
  const akt = [['Datum', 'Art', 'Dauer_min', 'kcal']].concat(state.activities.map((a) => {
    const t = state.activityTypes.find((x) => x.id === a.typeId);
    return [a.logicalDate, t ? t.name : '', a.durationMin, Math.round(activityKcalOfEntry(a, a.logicalDate))];
  }));
  const gew = [['Datum', 'kg']].concat([...state.measurements].sort((a, b) => (a.logicalDate < b.logicalDate ? -1 : 1)).map((m) => [m.logicalDate, String(m.kg).replace('.', ',')]));
  const zip = S.makeZip([
    { name: 'tage.csv', content: '\ufeff' + lines(tage) },
    { name: 'mahlzeiten.csv', content: '\ufeff' + lines(mahl) },
    { name: 'aktivitaeten.csv', content: '\ufeff' + lines(akt) },
    { name: 'gewichte.csv', content: '\ufeff' + lines(gew) },
  ]);
  download(zip, `kilocoach-export-${today}.zip`);
}

// ------------------------------------------------------------------ Ereignisse

function handleClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const today = S.today();
  if (act === 'backdrop' && e.target !== el) return;

  switch (act) {
    case 'tab': {
      ui.tab = el.dataset.tab; ui.screen = null; ui.modal = null; ui.formErrors = {};
      if (ui.tab === 'log') { ui.day = today; drinkState = null; }
      if (ui.tab === 'today') { ui.day = today; }
      render(); break;
    }
    case 'back': ui.screen = null; render(); break;
    case 'dayPrev': if (ui.tab === 'log' || ui.screen === 'daycheck') { if (ui.screen === 'daycheck') ui.daycheckDate = D.addDays(ui.daycheckDate, -1); else { ui.day = D.addDays(ui.day, -1); ui.formErrors = {}; drinkState = null; } render(); } break;
    case 'dayNext': if (ui.screen === 'daycheck') { ui.daycheckDate = D.addDays(ui.daycheckDate, 1); } else { ui.day = D.addDays(ui.day, 1); ui.formErrors = {}; drinkState = null; } render(); break;
    case 'openDaycheck': ui.screen = 'daycheck'; ui.daycheckDate = el.dataset.date || today; ui.modal = null; render(); break;
    case 'logMode': ui.logMode = el.dataset.mode; ui.formErrors = {}; ui.photo = ui.logMode === 'photo' ? ui.photo : null; ui.bc = ui.logMode === 'barcode' ? ui.bc : null; ui.ws = ui.logMode === 'search' ? ui.ws : null; drinkState = ui.logMode === 'drinks' ? ensureDrinkState(ui.day) : drinkState; render(); break;
    case 'openLog': openLog(el.dataset.date || today, el.dataset.mode || 'manual'); break;
    case 'closeModal': case 'backdrop': ui.modal = null; if (ui.photo && ui.photo.foodSheet) ui.photo.foodSheet = null; render(); break;
    case 'toastUndo': {
      const u = ui.toast && ui.toast.undo;
      if (u && u.kind === 'intake') {
        if (u.restore) state.intake.push(u.entry);
        else state.intake = state.intake.filter((x) => x.id !== u.id);
        S.save(state);
      } else if (u && u.kind === 'weight') {
        state.measurements.push(u.entry);
        S.save(state);
      }
      ui.toast = null; render(); break;
    }
    // --- Einträge
    case 'editIntake': ui.modal = { type: 'editIntake', id: el.dataset.id, errors: {} }; render(); break;
    case 'delIntake': {
      const entry = state.intake.find((x) => x.id === el.dataset.id);
      if (!entry) break;
      state.intake = state.intake.filter((x) => x.id !== entry.id);
      S.save(state); ui.modal = null;
      render();
      showToast('Gelöscht', { kind: 'intake', restore: true, entry });
      render(); break;
    }
    case 'repeatIntake': {
      const entry = state.intake.find((x) => x.id === el.dataset.id);
      if (!entry) break;
      if (entry.composition) {
        // mit Zutaten: Kopie als neuer Eintrag mit neuer ID
        const e2 = S.addIntake(state, ui.day, entry.name, entry.kcal, entry.source, { composition: entry.composition });
        S.save(state); render(); showToast('Hinzugefügt', { kind: 'intake', id: e2.id }); render();
      } else {
        const e2 = S.addIntake(state, ui.day, entry.name, entry.kcal, entry.source, entry.dishId ? { dishId: entry.dishId } : {});
        S.save(state); render(); showToast('Hinzugefügt', { kind: 'intake', id: e2.id }); render();
      }
      break;
    }
    // --- Gerichte
    case 'dishNew': ui.modal = { type: 'dishEdit', errors: {} }; render(); break;
    case 'dishEdit': ui.modal = { type: 'dishEdit', id: el.dataset.id, errors: {} }; render(); break;
    case 'dishStar': {
      const d = state.dishes.find((x) => x.id === el.dataset.id);
      if (d) { d.favorite = !d.favorite; d.updatedAt = Date.now(); S.save(state); render(); }
      break;
    }
    case 'dishAdd': {
      const d = state.dishes.find((x) => x.id === el.dataset.id);
      if (!d) break;
      const e2 = S.addIntake(state, ui.day, d.name, d.kcal, 'DISH', { dishId: d.id });
      d.lastUsedAt = Date.now(); d.updatedAt = Date.now();
      S.save(state); render(); showToast('Hinzugefügt', { kind: 'intake', id: e2.id }); render();
      break;
    }
    case 'dishDelete': {
      const d = state.dishes.find((x) => x.id === ui.modal.id);
      if (d && confirm(`Gericht „${d.name}“ löschen?`)) {
        state.dishes = state.dishes.filter((x) => x.id !== d.id);
        S.save(state); ui.modal = null; render();
      }
      break;
    }
    // --- Getränke
    case 'drinkTap': {
      const ds = ensureDrinkState(ui.day);
      const id = el.dataset.id, ml = Number(el.dataset.ml);
      const t = state.drinkTypes.find((x) => x.id === id);
      if (!t) break;
      const r = ds.rows[id] || (ds.rows[id] = { liters: 0, taps: {}, undo: [] });
      const next = D.addLiters(r.liters, ml);
      if (next <= r.liters) { showToast('Tagesdeckel 10 l erreicht'); render(); break; }
      r.undo.push({ liters: r.liters, taps: { ...r.taps } });
      r.liters = next;
      r.taps = { ...r.taps, [ml]: (r.taps[ml] || 0) + 1 };
      persistDrinks(); render(); break;
    }
    case 'drinkReset': {
      const ds = ensureDrinkState(ui.day);
      const r = ds.rows[el.dataset.id];
      if (!r) break;
      r.undo.push({ liters: r.liters, taps: { ...r.taps } });
      r.liters = 0; r.taps = {};
      persistDrinks(); render(); break;
    }
    case 'drinkUndo': {
      const ds = ensureDrinkState(ui.day);
      const r = ds.rows[el.dataset.id];
      if (!r || !r.undo.length) break;
      const step = r.undo.pop();
      r.liters = step.liters; r.taps = step.taps;
      persistDrinks(); render(); break;
    }
    case 'drinkAddSheet': ui.drinkSheet = { query: '' }; render(); break;
    case 'drinkPick': {
      const ds = ensureDrinkState(ui.day);
      ds.rows[el.dataset.id] = { liters: 0, taps: {}, undo: [] };
      ui.drinkSheet = null; render(); break;
    }
    case 'drinkManage': ui.screen = 'drinkTypes'; ui.modal = null; render(); break;
    case 'drinkTypeNew': ui.modal = { type: 'drinkTypeEdit', errors: {} }; render(); break;
    case 'drinkTypeEdit': ui.modal = { type: 'drinkTypeEdit', id: el.dataset.id, errors: {} }; render(); break;
    case 'drinkTypeStar': {
      const t = state.drinkTypes.find((x) => x.id === el.dataset.id);
      if (t) { t.favorite = !t.favorite; t.updatedAt = Date.now(); S.save(state); render(); }
      break;
    }
    case 'drinkTypeDelete': {
      const t = state.drinkTypes.find((x) => x.id === el.dataset.id);
      if (t && confirm(`Getränk „${t.name}“ löschen? Bereits gespeicherte Einträge bleiben.`)) {
        state.drinkTypes = state.drinkTypes.filter((x) => x.id !== t.id);
        S.save(state); render();
      }
      break;
    }
    // --- Foto
    case 'photoReset': ui.photo = null; ui.modal = null; render(); break;
    case 'photoEstimate': runEstimate(); break;
    case 'photoPortion': {
      const factors = { small: state.settings.portionSmall, large: state.settings.portionLarge };
      ui.photo.comp = D.applyPortion(ui.photo.comp, el.dataset.choice, factors);
      render(); break;
    }
    case 'photoEdit': ui.photo.editMode = !ui.photo.editMode; render(); break;
    case 'photoLock': ui.photo.comp = D.toggleLock(ui.photo.comp, el.dataset.id); render(); break;
    case 'photoRemove': ui.photo.comp = D.removeComponent(ui.photo.comp, el.dataset.id); render(); break;
    case 'photoResetComp': ui.photo.comp = D.resetComposition(ui.photo.comp); render(); break;
    case 'photoFoodOpen': {
      ui.photo.foodSheet = { query: '', results: [], compId: el.dataset.id || null, grams: '100', ownKcal: '' };
      ui.modal = { type: 'photoFood' };
      render(); break;
    }
    case 'photoFoodPick': applyFoodPick(el.dataset.code); break;
    case 'photoOwnKcal': applyOwnKcal(); break;
    case 'photoSave': savePhotoEntry(); break;
    case 'photoToDish': {
      const comp = ui.photo.comp;
      const kcal = D.compositionKcal(comp);
      const name = (comp.name || '').trim();
      if (!name || kcal < 1 || kcal > 5000) { showToast('Name und 1–5000 kcal nötig'); break; }
      if (state.dishes.some((d) => d.name.trim().toLowerCase() === name.toLowerCase())) { showToast('Gibt es schon in der Gerichteliste'); break; }
      state.dishes.push({ id: S.uid(), updatedAt: Date.now(), name, kcal, composition: comp, origin: 'PHOTO', favorite: true });
      S.save(state); showToast('Zur Gerichteliste hinzugefügt'); render(); break;
    }
    // --- Suche (Internet)
    case 'wsAddMcd': {
      const it = ui.ws && ui.ws.mcd[+el.dataset.i];
      if (!it) break;
      const e2 = S.addIntake(state, ui.day, it.name, it.kcal, 'WEB');
      S.save(state); render();
      showToast(`${it.name}: ${fmtKcal(it.kcal)} kcal übernommen`, { kind: 'intake', id: e2.id }); render(); break;
    }
    case 'wsPickOff': {
      const it = ui.ws && ui.ws.off[+el.dataset.i];
      if (!it) break;
      const g = it.serving && it.serving >= 5 && it.serving <= 2000 ? Math.round(it.serving) : 100;
      ui.ws.pick = { name: it.name + (it.brand ? ` (${it.brand})` : ''), kcal100: it.kcal100, grams: g, src: 'Open Food Facts' };
      render(); break;
    }
    case 'wsPickBls': {
      const it = ui.ws && ui.ws.bls[+el.dataset.i];
      if (!it) break;
      ui.ws.pick = { name: it.name, kcal100: it.kcal, grams: 100, src: 'BLS 4.0' };
      render(); break;
    }
    case 'wsPickCancel': if (ui.ws) ui.ws.pick = null; render(); break;
    case 'wsPickSave': {
      const p = ui.ws && ui.ws.pick;
      if (!p) break;
      const name = String(p.name || '').trim();
      const k100 = num(p.kcal100), grams = Math.round(num(p.grams));
      if (!name) { showToast('Bitte Namen angeben'); break; }
      if (!(k100 >= 0 && k100 <= 900)) { showToast('kcal/100 g zwischen 0 und 900'); break; }
      if (!(grams >= 1 && grams <= 2000)) { showToast('Gramm zwischen 1 und 2000'); break; }
      const total = Math.round(D.componentKcal(grams, k100));
      if (total < 1 || total > 5000) { showToast('kcal muss zwischen 1 und 5000 liegen'); break; }
      const e2 = S.addIntake(state, ui.day, name, total, 'WEB');
      S.save(state); ui.ws.pick = null; render();
      showToast('Gespeichert', { kind: 'intake', id: e2.id }); render(); break;
    }
    // --- Barcode
    case 'bcReset': ui.bc = null; render(); break;
    case 'bcSave': {
      const bc = ui.bc;
      const name = (bc.name || '').trim();
      const k100 = num(bc.kcal), grams = Math.round(num(bc.grams));
      if (!name) { showToast('Bitte Namen angeben'); break; }
      if (!(k100 >= 0 && k100 <= 900)) { showToast('kcal/100 g zwischen 0 und 900'); break; }
      if (!(grams >= 1 && grams <= 2000)) { showToast('Gramm zwischen 1 und 2000'); break; }
      const total = Math.round(D.componentKcal(grams, k100));
      if (total < 1 || total > 5000) { showToast('kcal muss zwischen 1 und 5000 liegen'); break; }
      const e2 = S.addIntake(state, ui.day, name, total, 'BARCODE');
      S.save(state); ui.bc = null; ui.logMode = 'manual'; render();
      showToast('Gespeichert', { kind: 'intake', id: e2.id }); render(); break;
    }
    // --- Aktivitäten
    case 'activityNew': ui.modal = { type: 'activity', date: el.dataset.date || today, errors: {} }; render(); break;
    case 'actDel': {
      state.activities = state.activities.filter((a) => a.id !== el.dataset.id);
      S.save(state); render(); break;
    }
    case 'actTypesOpen': ui.modal = { type: 'actTypes' }; render(); break;
    case 'actTypeNew': ui.modal = { type: 'actTypeEdit', errors: {} }; render(); break;
    case 'actTypeEdit': ui.modal = { type: 'actTypeEdit', id: el.dataset.id, errors: {} }; render(); break;
    case 'actTypeDelete': {
      const t = state.activityTypes.find((x) => x.id === el.dataset.id);
      if (!t) break;
      if (state.activities.some((a) => a.typeId === t.id)) { showToast('Aktivität hat Einträge – erst Einträge löschen'); render(); break; }
      if (confirm(`Aktivität „${t.name}“ löschen?`)) {
        state.activityTypes = state.activityTypes.filter((x) => x.id !== t.id);
        S.save(state); render();
      }
      break;
    }
    // --- Gewicht
    case 'watchPaste': watchFromClipboard(ui.modal && ui.modal.date ? ui.modal.date : today); break;
    case 'watchDel': setWatchKcal(el.dataset.date, null); render(); break;
    case 'weightNew': ui.modal = { type: 'weight', errors: {}, date: today }; render(); break;
    case 'weightEdit': ui.modal = { type: 'weight', id: el.dataset.id, errors: {} }; render(); break;
    case 'weightDel': {
      const m = state.measurements.find((x) => x.id === el.dataset.id);
      if (!m) break;
      if (m.logicalDate === state.settings.startDate) { showToast('Die Startmessung lässt sich nicht löschen'); render(); break; }
      state.measurements = state.measurements.filter((x) => x.id !== m.id);
      S.save(state); render();
      showToast('Gelöscht', { kind: 'weight', entry: m });
      render(); break;
    }
    case 'weightRange': ui.weightRange = el.dataset.range; render(); break;
    // --- Daten
    case 'backupExport': {
      const blob = new Blob([JSON.stringify(S.jsonBackup(state), null, 1)], { type: 'application/json' });
      download(blob, `kilocoach-backup-${today}.json`);
      break;
    }
    case 'csvExport': exportCsv(); break;
    case 'resetAll': {
      if (confirm('Wirklich alle Daten löschen? Das lässt sich nicht rückgängig machen.')) {
        if (confirm('Letzte Bestätigung: Profil, Einträge, Gewichte – alles weg.')) {
          localStorage.removeItem('kilocoach.v1');
          state = S.load();
          ui.tab = 'today'; ui.screen = null; ui.modal = null; drinkState = null;
          render();
        }
      }
      break;
    }
    default: break;
  }
}

function handleChange(e) {
  const el = e.target;
  const kind = el.dataset.change;
  if (!kind) return;
  if (kind === 'logDate') {
    const v = el.value;
    if (v && v >= state.settings.startDate && v <= S.today()) { ui.day = v; ui.formErrors = {}; drinkState = null; ui.photo = null; ui.bc = null; ui.ws = null; }
    render();
    return;
  }
  if (kind === 'photoFile') { handlePhotoFile(el.files[0]); return; }
  if (kind === 'bcFile') { handleBarcodeFile(el.files[0]); return; }
  if (kind === 'backupImport') {
    const file = el.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(String(reader.result));
        if (!confirm('Sicherung importieren? Die vorhandenen Daten werden ersetzt.')) return;
        S.importBackup(state, obj, 'REPLACE');
        S.save(state); ui.modal = null; render(); showToast('Sicherung importiert');
      } catch (err) { alert('Sicherung konnte nicht gelesen werden: ' + err.message); }
    };
    reader.readAsText(file);
    return;
  }
  if (kind === 'baseFactor') {
    S.updateSettingsPeriod(state, S.today(), { baseFactor: Number(el.value) });
    S.save(state); render(); return;
  }
  if (kind === 'deficit') {
    S.updateSettingsPeriod(state, S.today(), { targetDeficitKcal: Number(el.value) });
    S.save(state); render(); return;
  }
  if (kind === 'photoName') { ui.photo.comp.name = el.value.slice(0, 60); return; }
  if (kind === 'photoCompGrams') {
    const g = Math.round(num(el.value));
    if (!(g >= 0 && g <= 2000)) { showToast('Gramm 1–2000'); render(); return; }
    ui.photo.comp = D.setComponentGrams(ui.photo.comp, el.dataset.id, g); render(); return;
  }
  if (kind === 'photoCompKcal') {
    const k = num(el.value);
    if (!(k >= 0 && k <= 900)) { showToast('kcal/100 g zwischen 0 und 900'); render(); return; }
    ui.photo.comp = D.setKcalPer100g(ui.photo.comp, el.dataset.id, k, 'USER', null); render(); return;
  }
  if (kind === 'photoTotal') {
    const g = Math.round(num(el.value));
    if (!(g >= 1 && g <= 3000)) { showToast('Gesamtgewicht 1–3000 g'); render(); return; }
    ui.photo.comp = D.setTotalGrams(ui.photo.comp, g); render(); return;
  }
  if (kind === 'bcName') { ui.bc.name = el.value.slice(0, 60); return; }
  if (kind === 'bcKcal') { ui.bc.kcal = el.value; render(); return; }
  if (kind === 'bcGrams') { ui.bc.grams = el.value; render(); return; }
  if (kind === 'wsPickName') { if (ui.ws && ui.ws.pick) ui.ws.pick.name = el.value.slice(0, 60); return; }
  if (kind === 'wsPickKcal') { if (ui.ws && ui.ws.pick) { ui.ws.pick.kcal100 = el.value; render(); } return; }
  if (kind === 'wsPickGrams') { if (ui.ws && ui.ws.pick) { ui.ws.pick.grams = el.value; render(); } return; }
}

function handleInput(e) {
  const el = e.target;
  const kind = el.dataset.input;
  if (!kind) return;
  if (kind === 'dishSearch') { ui.dishSearch = el.value; updateDishList(); return; }
  if (kind === 'drinkQuery') { ui.drinkSheet.query = el.value; const list = document.getElementById('drinkPickList'); if (list) list.innerHTML = drinkPickList(); return; }
  if (kind === 'foodQuery') { scheduleFoodSearch(el.value); return; }
  if (kind === 'foodGrams') { ui.photo.foodSheet.grams = el.value; return; }
  if (kind === 'foodOwnKcal') { ui.photo.foodSheet.ownKcal = el.value; return; }
}

function handleSubmit(e) {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.form;
  const fd = new FormData(form);

  if (kind === 'onboarding') {
    const height = num(fd.get('height')), birthYear = num(fd.get('birthYear')), weight = num(fd.get('weight'));
    const sex = fd.get('sex');
    const errors = D.validateProfile(isFinite(height) ? height : null, isFinite(birthYear) ? birthYear : null, sex, isFinite(weight) ? weight : null, S.today());
    ui.onboardErrors = errors;
    if (Object.keys(errors).length) { render(); return; }
    S.completeOnboarding(state, { heightCm: Math.round(height), birthYear: Math.round(birthYear), sex, weightKg: weight }, S.today());
    S.save(state);
    ui.onboardErrors = {};
    render();
    return;
  }
  if (kind === 'addIntake') {
    const v = D.validateIntake(fd.get('name'), fd.get('kcal'));
    ui.formErrors = v.errors;
    if (!v.input) { render(); return; }
    const entry = S.addIntake(state, ui.day, v.input.name, v.input.kcal, 'MANUAL');
    S.save(state); ui.formErrors = {};
    render();
    ui.toast = { msg: 'Hinzugefügt', undo: { kind: 'intake', id: entry.id } };
    render();
    return;
  }
  if (kind === 'intakeEdit') {
    const entry = state.intake.find((x) => x.id === ui.modal.id);
    const v = D.validateIntake(fd.get('name'), fd.get('kcal'));
    if (!v.input) { ui.modal.errors = v.errors; render(); return; }
    entry.name = v.input.name; entry.kcal = v.input.kcal; entry.updatedAt = Date.now();
    if (entry.composition) { entry.composition.name = v.input.name; }
    S.save(state); ui.modal = null; render();
    return;
  }
  if (kind === 'dishSave') {
    const name = fd.get('name'), kcalT = fd.get('kcal');
    const existing = state.dishes;
    const ownId = ui.modal.id || null;
    const v = D.validateDish(name, kcalT, existing, ownId);
    if (!v.input) { ui.modal.errors = v.errors; render(); return; }
    if (ownId) {
      const d = state.dishes.find((x) => x.id === ownId);
      if (d) { d.name = v.input.name; d.kcal = v.input.kcal; d.updatedAt = Date.now(); }
    } else {
      state.dishes.push({ id: S.uid(), updatedAt: Date.now(), name: v.input.name, kcal: v.input.kcal, origin: 'MANUAL', favorite: true });
    }
    S.save(state); ui.modal = null; render();
    return;
  }
  if (kind === 'drinkTypeSave') {
    const amounts = fd.getAll('amounts').map(Number);
    const v = D.validateDrinkType(fd.get('name'), fd.get('kcal'), amounts, state.drinkTypes, ui.modal.id || null);
    if (!v.input) { ui.modal.errors = { name: v.nameError, kcal: v.kcalError, amounts: v.amountsInvalid }; render(); return; }
    if (ui.modal.id) {
      const t = state.drinkTypes.find((x) => x.id === ui.modal.id);
      t.name = v.input.name; t.kcalPerLiter = v.input.kcalPerLiter; t.amountsMl = v.input.amountsMl; t.favorite = fd.get('favorite') === 'on'; t.updatedAt = Date.now();
    } else {
      state.drinkTypes.push({ id: S.uid(), updatedAt: Date.now(), name: v.input.name, kcalPerLiter: v.input.kcalPerLiter, amountsMl: v.input.amountsMl, favorite: fd.get('favorite') === 'on' });
    }
    S.save(state); ui.modal = null; render();
    return;
  }
  if (kind === 'actAdd') {
    const typeId = fd.get('type');
    const v = D.validateDuration(fd.get('duration'));
    if (v.durationMin == null) { ui.modal.errors = { duration: v.error }; render(); return; }
    const t = state.activityTypes.find((x) => x.id === typeId);
    if (!t || t.met == null) { showToast('Bitte eine Aktivität wählen'); render(); return; }
    state.activities.push({ id: S.uid(), updatedAt: Date.now(), logicalDate: ui.modal.date, timestamp: Date.now(), typeId, durationMin: v.durationMin, source: 'MANUAL' });
    S.save(state); ui.modal.errors = {}; render();
    return;
  }
  if (kind === 'watchSet') {
    const date = ui.modal.date;
    const raw = String(fd.get('watchKcal') || '').trim();
    if (!raw) { setWatchKcal(date, null); ui.modal.errors = {}; showToast('Watch-Wert entfernt'); render(); return; }
    const v = parseWatchKcal(raw);
    if (v == null) { ui.modal.errors = { watch: 'Zahl zwischen 1 und 5000 kcal' }; render(); return; }
    setWatchKcal(date, v); ui.modal.errors = {}; showToast('Watch-Wert gespeichert'); render();
    return;
  }
  if (kind === 'actTypeSave') {
    const v = D.validateActivityType(fd.get('name'), fd.get('met'), state.activityTypes, ui.modal.id || null);
    if (!v.input) { ui.modal.errors = v.errors; render(); return; }
    if (ui.modal.id) {
      const t = state.activityTypes.find((x) => x.id === ui.modal.id);
      t.name = v.input.name; t.met = v.input.met; t.updatedAt = Date.now();
    } else {
      state.activityTypes.push({ id: S.uid(), updatedAt: Date.now(), name: v.input.name, met: v.input.met });
    }
    S.save(state); ui.modal = { type: 'actTypes' }; render();
    return;
  }
  if (kind === 'weightSave') {
    const kg = num(fd.get('kg'));
    const m = ui.modal.id ? state.measurements.find((x) => x.id === ui.modal.id) : null;
    const date = m ? m.logicalDate : String(fd.get('date') || S.today());
    const err = S.validateWeight(isFinite(kg) ? kg : null, date, state, S.today());
    if (err) { ui.modal.errors = { kg: err }; render(); return; }
    S.addWeight(state, date, kg, ui.modal.id || null, S.today());
    S.save(state); ui.modal = null; render();
    return;
  }
  if (kind === 'bcLookup') {
    const code = String(fd.get('code') || '').trim();
    if (!code) return;
    lookupBarcodeFromCode(code);
    return;
  }
  if (kind === 'webSearch') {
    const q = String(fd.get('q') || '').trim();
    if (!q) return;
    ui.ws = { q, stage: 'loading', mcd: [], off: [], bls: [], offErr: '', pick: null };
    render();
    runWebSearch(q);
    return;
  }
  if (kind === 'profile') {
    const height = num(fd.get('height')), birthYear = num(fd.get('birthYear')), sex = fd.get('sex');
    const errors = D.validateProfile(isFinite(height) ? height : null, isFinite(birthYear) ? birthYear : null, sex, state.measurements[0].kg, S.today());
    delete errors.weight;
    if (Object.keys(errors).length) { ui.formErrors = { profile: 'Bitte Eingaben prüfen: ' + Object.values(errors).map(errText).join(', ') }; render(); return; }
    state.profile.heightCm = Math.round(height); state.profile.birthYear = Math.round(birthYear); state.profile.sex = sex;
    S.save(state); ui.formErrors = {}; render(); showToast('Profil gespeichert'); render();
    return;
  }
  if (kind === 'target') {
    const raw = String(fd.get('target') || '').trim();
    if (!raw) { state.settings.targetWeightKg = null; S.save(state); ui.formErrors = {}; render(); showToast('Zielgewicht entfernt'); render(); return; }
    const v = num(raw);
    const range = D.targetWeightRange(state.profile.heightCm);
    if (!isFinite(v)) { ui.formErrors = { target: 'Bitte eine Zahl eingeben.' }; render(); return; }
    if (Math.round(v * 10) / 10 < range.lower) { ui.formErrors = { target: `Untergrenze ist ${one(range.lower)} kg (BMI 18,5).` }; render(); return; }
    state.settings.targetWeightKg = Math.round(v * 10) / 10;
    S.save(state); ui.formErrors = {}; render();
    return;
  }
  if (kind === 'portions') {
    const small = num(fd.get('small')), large = num(fd.get('large'));
    const snap = (x) => Math.round(x * 20) / 20;
    if (!isFinite(small) || !isFinite(large)) { ui.formErrors = { portions: 'Bitte Zahlen eingeben.' }; render(); return; }
    const s = snap(small), l = snap(large);
    if (s < 0.5 || s > 0.95 || l < 1.05 || l > 2.0) { ui.formErrors = { portions: 'klein 0,50–0,95 · groß 1,05–2,00' }; render(); return; }
    state.settings.portionSmall = s; state.settings.portionLarge = l;
    S.save(state); ui.formErrors = {}; render();
    return;
  }
  if (kind === 'ai') {
    state.aiKey = String(fd.get('key') || '').trim();
    // Modellnamen sind bei entrim groß/klein-sensitiv; iOS schreibt „Deepseek"
    const model = String(fd.get('model') || '').trim().replace(/^deepseek-ai\/deepseek-/i, 'deepseek-ai/DeepSeek-');
    if (model) state.settings.aiModel = model;
    state.settings.aiBase = String(fd.get('base') || '').trim();
    S.save(state); render(); showToast('KI-Einstellungen gespeichert'); render();
    return;
  }
}

app.addEventListener('click', handleClick);
app.addEventListener('change', handleChange);
app.addEventListener('input', handleInput);
app.addEventListener('submit', handleSubmit);

// Tageswechsel bemerken (03:00) – beim Zurückkehren neu zeichnen
let lastToday = S.today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const t = S.today();
    if (t !== lastToday) { lastToday = t; if (ui.day) ui.day = t; drinkState = null; }
    render();
  }
});
setInterval(() => {
  const t = S.today();
  if (t !== lastToday) { lastToday = t; ui.day = t; drinkState = null; render(); }
}, 30000);

importWatchFromHash();
render();

window.addEventListener('hashchange', () => { importWatchFromHash(); render(); });
window.__kilo = { ui, state, render, D };

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e)));
}
