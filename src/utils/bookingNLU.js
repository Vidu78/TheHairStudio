// ─── Parser linguaggio naturale (italiano) ────────────────────────────────────
// Estrae da una frase libera (o da una trascrizione vocale) i dati di una
// prenotazione: servizio, barbiere, data, fascia oraria, orario, nome, telefono.
// Deterministico, istantaneo, offline. Dominio ristretto (barber shop) → robusto.

import { SERVICES, BARBERS } from '../data/appData';

const WEEKDAYS = {
  domenica: 0, lunedi: 1, 'lunedì': 1, martedi: 2, 'martedì': 2,
  mercoledi: 3, 'mercoledì': 3, giovedi: 4, 'giovedì': 4,
  venerdi: 5, 'venerdì': 5, sabato: 6,
};

const MONTHS = {
  gennaio: 0, febbraio: 1, marzo: 2, aprile: 3, maggio: 4, giugno: 5,
  luglio: 6, agosto: 7, settembre: 8, ottobre: 9, novembre: 10, dicembre: 11,
};

function norm(s) {
  return (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// ─── Servizio ──────────────────────────────────────────────────────────────
function matchService(t) {
  const has = (w) => t.includes(w);
  const taglio   = has('taglio') || has('capelli') || has('tagli');
  const barba    = has('barba');
  const shampoo  = has('shampoo') || has('lavaggio');
  const modellat = has('modellat') || has('modella');

  // dal più specifico al più generico (catalogo 7 servizi)
  if (taglio && shampoo && barba && modellat) return SERVICES.find(s => s.id === '7'); // taglio + shampoo + barba modellata
  if (taglio && barba && shampoo)             return SERVICES.find(s => s.id === '6'); // taglio + barba + shampoo
  if (taglio && shampoo)                      return SERVICES.find(s => s.id === '5'); // taglio + shampoo
  if (taglio && barba)                        return SERVICES.find(s => s.id === '4'); // taglio capelli + barba
  if (barba && modellat)                      return SERVICES.find(s => s.id === '3'); // barba modellata
  if (barba)                                  return SERVICES.find(s => s.id === '2'); // barba classica
  if (taglio)                                 return SERVICES.find(s => s.id === '1'); // taglio
  return null;
}

// ─── Barbiere ────────────────────────────────────────────────────────────────
// Nome interno DB (canonico) → nome di battesimo mostrato + alias riconosciuti
// dal parser. Il canonico resta 'Angelo' per non rompere prenotazioni/calendario.
export const BARBER_DISPLAY = {
  Angelo:   'Arcangelo',
  Pietro:   'Pietro',
  Domenico: 'Domenico',
};

const BARBER_ALIASES = {
  Angelo:   ['arcangelo', 'angelo', 'maestro'],
  Pietro:   ['pietro', 'pitro', 'piero'],
  Domenico: ['domenico', 'il cacciatore', 'cacciatore'],
};

// Restituisce il nome di battesimo da mostrare al cliente (fallback: nome stesso)
export function displayBarberName(canonicalName) {
  return BARBER_DISPLAY[canonicalName] || canonicalName || '';
}

function aliasesFor(canonicalName) {
  return BARBER_ALIASES[canonicalName] || [canonicalName.toLowerCase()];
}

function matchBarber(t) {
  for (const b of BARBERS) {
    for (const alias of aliasesFor(b.name)) {
      if (new RegExp(`\\b${alias}\\b`).test(t)) return b;
    }
  }
  return null;
}

// ─── Fascia oraria ─────────────────────────────────────────────────────────
function matchPeriod(t) {
  if (/mattin|stamattina|mattino/.test(t)) return 'morning';
  if (/pomeriggio|primo pomeriggio/.test(t)) return 'afternoon';
  if (/sera|serale|stasera/.test(t)) return 'evening';
  return null;
}

// ─── Orario esplicito ──────────────────────────────────────────────────────
function matchTime(t) {
  // "alle 16:30", "16:30", "ore 16", "alle 16", "16 e 30", "16 e mezza"
  let m = t.match(/\b(\d{1,2})[:.](\d{2})\b/);
  if (m) return `${pad(m[1])}:${m[2]}`;
  m = t.match(/\b(\d{1,2})\s*e\s*(mezza|trenta|30)\b/);
  if (m) return `${pad(m[1])}:30`;
  m = t.match(/(?:alle|ore|le)\s*(\d{1,2})\b/);
  if (m) return `${pad(m[1])}:00`;
  return null;
}

// ─── Data ──────────────────────────────────────────────────────────────────
function matchDate(t, now = new Date()) {
  const today = new Date(now); today.setHours(0, 0, 0, 0);

  if (/dopodomani/.test(t)) return addDays(today, 2);
  if (/\bdomani\b/.test(t)) return addDays(today, 1);
  if (/\boggi\b|stamattina|stasera|oggi pomeriggio/.test(t)) return today;

  // "il 12 giugno", "12 giugno"
  let m = t.match(/\b(\d{1,2})\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b/);
  if (m) {
    const day = parseInt(m[1], 10);
    const month = MONTHS[m[2]];
    const d = new Date(today.getFullYear(), month, day);
    if (d < today) d.setFullYear(d.getFullYear() + 1);
    return d;
  }

  // "12/06", "12-06", "12/06/2026"
  m = t.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
  if (m) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10) - 1;
    let year = m[3] ? parseInt(m[3], 10) : today.getFullYear();
    if (year < 100) year += 2000;
    const d = new Date(year, month, day);
    if (!m[3] && d < today) d.setFullYear(d.getFullYear() + 1);
    return d;
  }

  // giorno della settimana
  const wantNext = /prossim/.test(t);
  for (const [word, dow] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`\\b${word}\\b`).test(t)) {
      let d = nextWeekday(today, dow);
      if (wantNext && sameWeek(today, d)) d = addDays(d, 7);
      return d;
    }
  }
  return null;
}

// ─── Nome cliente ──────────────────────────────────────────────────────────
function matchName(rawText) {
  const t = rawText;
  let m = t.match(/(?:mi chiamo|sono|a nome(?: di)?|per|nome)\s+([A-ZÀ-Ù][a-zà-ù]+(?:\s+[A-ZÀ-Ù][a-zà-ù]+)?)/);
  if (m) {
    const name = m[1].trim();
    const low = name.toLowerCase();
    // scarta se in realtà è un barbiere o un suo alias ("per Arcangelo", "dal Maestro")
    const allAliases = Object.values(BARBER_ALIASES).flat();
    if (!allAliases.some(a => low.includes(a))) return name;
  }
  return null;
}

// ─── Telefono ──────────────────────────────────────────────────────────────
function matchPhone(t) {
  const m = t.match(/(\+?\d[\d\s]{7,}\d)/);
  if (!m) return null;
  const digits = m[1].replace(/\s/g, '');
  return digits.length >= 8 ? digits : null;
}

// ─── Urgenza ──────────────────────────────────────────────────────────────
function matchUrgency(t) {
  return /prima possibile|appena (?:puoi|potete|possibile)|quando puoi|al piu presto|al più presto|urgente|\bsubito\b|prima disponibilit/.test(t);
}

// ─── API principale ──────────────────────────────────────────────────────────
export function parseBookingText(rawText, now = new Date()) {
  const t = norm(rawText);
  const service = matchService(t);
  const barber  = matchBarber(t);
  const date    = matchDate(t, now);
  const period  = matchPeriod(t);
  const time    = matchTime(t);
  const name    = matchName(rawText);
  const phone   = matchPhone(t);
  const urgent  = matchUrgency(t);

  return {
    service: service || null,
    serviceId: service?.id || null,
    barber: barber || null,
    barberName: barber?.name || null,
    date: date || null,
    period: period || null,
    time: time || null,
    name: name || null,
    phone: phone || null,
    urgent,
  };
}

// ─── utils ──────────────────────────────────────────────────────────────────
function pad(n) { return String(n).padStart(2, '0'); }
function addDays(date, n) { const d = new Date(date); d.setDate(d.getDate() + n); return d; }
function nextWeekday(from, dow) {
  const d = new Date(from);
  let safety = 0;
  while (d.getDay() !== dow && safety < 8) { d.setDate(d.getDate() + 1); safety++; }
  return d;
}
function sameWeek(a, b) {
  const diff = Math.round((b - a) / 86400000);
  return diff < 7;
}
