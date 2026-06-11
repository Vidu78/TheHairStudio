// ─── Motore disponibilità deterministico ──────────────────────────────────────
// Calcola gli slot realmente liberi e implementa la ricerca gerarchica richiesta
// dal brief: prima il barbiere preferito, poi un altro giorno dello stesso
// barbiere, infine il primo slot utile di un altro barbiere.
//
// NB: il calcolo è 100% deterministico (niente LLM): la disponibilità non si
// improvvisa. L'AI lavora solo a monte, per capire la richiesta.

import { formatDateStr } from './calendarUtils';
import { SERVICES } from '../data/appData';

// Slot ogni 15 minuti, identico al wizard "Prenota"
const SLOT_MIN = 15;
const toHMAv = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
// Blocchi di lavoro [inizio,fine] in minuti: sabato continuo, feriali con pausa pranzo
function blocksForAv(date, barberName) {
  const open = barberOpenMin(barberName);
  return date.getDay() === 6
    ? [[open, 20 * 60 + 30]]
    : [[open, 13 * 60], [15 * 60, 21 * 60]];
}
// Durata reale (min) di una prenotazione esistente: valore salvato → servizio → slots×30
function existingDur(b) {
  const d = Number(b.duration ?? b.duration_min);
  if (Number.isFinite(d) && d > 0) return d;
  const svc = SERVICES.find(s => s.name === b.service);
  return svc ? svc.duration : (b.slots ?? 1) * 30;
}

// Giorni chiusi: 0=Domenica, 1=Lunedì
export function isClosedDay(date) {
  const d = date.getDay();
  return d === 0 || d === 1;
}

// Orario di apertura per barbiere: Angelo dalle 08:00, Pietro/Domenico dalle 09:00
const toMinAv = (hm) => { const [h, m] = (hm || '00:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
function barberOpenMin(name) { return name === 'Angelo' ? 8 * 60 : 9 * 60; }

// Il barbiere è in ferie in QUESTA data? Considera il periodo (vacationFrom/vacationTo).
// Se onVacation è true ma senza periodo (legacy) → considerato sempre assente.
export function isBarberOnVacationOn(barber, date) {
  if (!barber) return false;
  const f = barber.vacationFrom, t = barber.vacationTo;
  if (!f && !t) return !!barber.onVacation;
  const ds = formatDateStr(date);
  if (f && ds < f) return false;
  if (t && ds > t) return false;
  return true;
}

// Sposta `date` al primo giorno di apertura ≥ date
export function nextOpenDay(date) {
  const d = new Date(date);
  let safety = 0;
  while (isClosedDay(d) && safety < 8) { d.setDate(d.getDate() + 1); safety++; }
  return d;
}

// Fascia oraria di uno slot: 'morning' | 'afternoon' | 'evening' (basata sull'ora, day-agnostic)
function timePeriod(time) {
  const [h] = (time || '').split(':').map(Number);
  if (isNaN(h)) return null;
  if (h < 13) return 'morning';
  if (h < 18) return 'afternoon';
  return 'evening';
}

// Tutti gli slot liberi di un barbiere in un dato giorno per un servizio di durata
// `durationMin`. STESSE REGOLE DEL WIZARD "Prenota": slot ogni 15 min, apertura per
// barbiere (Angelo 08:00 / altri 09:00), pausa pranzo feriali, sabato continuo,
// niente orari passati se è oggi, e check di sovrapposizione per durata.
export function listSlotsForBarberOnDate(bookings, barber, date, durationMin, period = null, now = new Date()) {
  if (!barber) return [];
  if (isBarberOnVacationOn(barber, date)) return []; // in ferie in questa data → nessuno slot
  if (isClosedDay(date)) return [];

  const dateStr = formatDateStr(date);
  const isToday = dateStr === formatDateStr(now);
  const nowPlusMin = now.getHours() * 60 + now.getMinutes() + 15; // margine 15'
  const dur = Math.max(SLOT_MIN, Number(durationMin) || 30);

  // Intervalli [inizio, fine] occupati dal barbiere quel giorno
  const busy = bookings
    .filter(b => b.barber === barber.name && b.date === dateStr && b.status !== 'cancelled')
    .map(b => { const s = toMinAv(b.time); return [s, s + existingDur(b)]; });

  const out = [];
  for (const [bs, be] of blocksForAv(date, barber.name)) {
    for (let t = bs; t + dur <= be; t += SLOT_MIN) {
      const hm = toHMAv(t);
      if (period && timePeriod(hm) !== period) continue;
      if (isToday && t < nowPlusMin) continue;          // slot già passato
      const conflict = busy.some(([s, e]) => t < e && (t + dur) > s);
      if (!conflict) out.push(hm);
    }
  }
  return out;
}

// Primo slot utile di UN barbiere, scorrendo i giorni a partire da `fromDate`.
// Ritorna { barberName, date, dateStr, time } oppure null.
export function firstAvailableForBarber(bookings, barber, fromDate, durationMin, period = null, maxDays = 30, now = new Date()) {
  if (!barber) return null;
  // niente guardia onVacation qui: i giorni di ferie vengono saltati per-data (slot vuoti),
  // così si trova il primo giorno utile DOPO le ferie.
  const cursor = nextOpenDay(new Date(fromDate));
  for (let i = 0; i < maxDays; i++) {
    if (!isClosedDay(cursor)) {
      const slots = listSlotsForBarberOnDate(bookings, barber, cursor, durationMin, period, now);
      if (slots.length > 0) {
        return { barberName: barber.name, date: new Date(cursor), dateStr: formatDateStr(cursor), time: slots[0] };
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  // Retry senza vincolo di fascia oraria (meglio proporre qualcosa che nulla)
  if (period) return firstAvailableForBarber(bookings, barber, fromDate, durationMin, null, maxDays, now);
  return null;
}

// Primo slot utile tra TUTTI i barbieri (esclude eventualmente `exceptName`).
export function earliestAcrossBarbers(bookings, barbers, fromDate, durationMin, period = null, maxDays = 30, exceptName = null, now = new Date()) {
  let best = null;
  (barbers || []).forEach((b) => {
    if (exceptName && b.name === exceptName) return;
    const cand = firstAvailableForBarber(bookings, b, fromDate, durationMin, period, maxDays, now);
    if (!cand) return;
    if (!best) { best = cand; return; }
    // confronto cronologico: data poi ora
    if (cand.dateStr < best.dateStr || (cand.dateStr === best.dateStr && cand.time < best.time)) best = cand;
  });
  return best;
}

// ─── Ricerca gerarchica completa ──────────────────────────────────────────────
// Input: preferenze estratte dalla richiesta. Output: una proposta principale +
// (al massimo) un'alternativa, con la "ragione" per costruire un messaggio chiaro.
//
// reason:
//  'exact'              → barbiere+giorno+ora richiesti disponibili
//  'sameBarberOtherTime'→ stesso barbiere e giorno, altro orario
//  'sameBarberOtherDay' → stesso barbiere, altro giorno
//  'otherBarber'        → altro barbiere (preferito non disponibile)
//  'anyBarber'          → nessuna preferenza di barbiere, primo slot in assoluto
export function searchAvailability({
  bookings, barbers, durationMin = 30,
  preferredBarber = null, preferredDate = null, period = null, preferredTime = null,
  now = new Date(),
}) {
  const startDate = preferredDate ? new Date(preferredDate) : nextOpenDay(new Date(now));

  // ── Caso A: barbiere preferito indicato ──────────────────────────────────
  if (preferredBarber) {
    if (preferredDate) {
      const slots = listSlotsForBarberOnDate(bookings, preferredBarber, preferredDate, durationMin, period, now);
      if (slots.length > 0) {
        if (preferredTime && slots.includes(preferredTime)) {
          return { primary: { barberName: preferredBarber.name, date: new Date(preferredDate), dateStr: formatDateStr(preferredDate), time: preferredTime }, reason: 'exact', alternative: null };
        }
        // stesso barbiere e giorno, orario più vicino possibile a quello chiesto
        const chosen = preferredTime ? nearestTime(slots, preferredTime) : slots[0];
        const reason = preferredTime ? 'sameBarberOtherTime' : 'exact';
        return { primary: { barberName: preferredBarber.name, date: new Date(preferredDate), dateStr: formatDateStr(preferredDate), time: chosen }, reason, alternative: null };
      }
      // barbiere preferito non disponibile quel giorno (pieno o IN FERIE) → fallback gerarchico
      const onVac = isBarberOnVacationOn(preferredBarber, preferredDate);
      const sameBarberOtherDay = firstAvailableForBarber(bookings, preferredBarber, addDays(preferredDate, 1), durationMin, period, 60, now);
      const otherBarberSameDay = earliestAcrossBarbers(bookings, barbers, preferredDate, durationMin, period, 1, preferredBarber.name, now);
      if (sameBarberOtherDay) {
        return { primary: { ...sameBarberOtherDay }, reason: onVac ? 'sameBarberOnVacation' : 'sameBarberOtherDay', alternative: otherBarberSameDay ? { ...otherBarberSameDay, reason: 'otherBarber' } : null };
      }
      if (otherBarberSameDay) {
        return { primary: { ...otherBarberSameDay }, reason: 'otherBarber', alternative: null };
      }
      return { primary: null, reason: 'none', alternative: null };
    }
    // nessuna data specifica: primo slot utile del barbiere preferito
    const cand = firstAvailableForBarber(bookings, preferredBarber, startDate, durationMin, period, 30, now);
    if (cand) return { primary: cand, reason: 'exact', alternative: null };
    const other = earliestAcrossBarbers(bookings, barbers, startDate, durationMin, period, 30, preferredBarber.name, now);
    return other ? { primary: other, reason: 'otherBarber', alternative: null } : { primary: null, reason: 'none', alternative: null };
  }

  // ── Caso B: nessun barbiere preferito ────────────────────────────────────
  if (preferredDate) {
    const onDate = earliestAcrossBarbers(bookings, barbers, preferredDate, durationMin, period, 1, null, now);
    if (onDate) {
      if (preferredTime) {
        // prova a centrare l'orario richiesto su un qualsiasi barbiere
        for (const b of barbers) {
          const slots = listSlotsForBarberOnDate(bookings, b, preferredDate, durationMin, period, now);
          if (slots.includes(preferredTime)) {
            return { primary: { barberName: b.name, date: new Date(preferredDate), dateStr: formatDateStr(preferredDate), time: preferredTime }, reason: 'exact', alternative: null };
          }
        }
      }
      return { primary: onDate, reason: 'anyBarber', alternative: null };
    }
    const nextDays = earliestAcrossBarbers(bookings, barbers, addDays(preferredDate, 1), durationMin, period, 30, null, now);
    return nextDays ? { primary: nextDays, reason: 'sameBarberOtherDay', alternative: null } : { primary: null, reason: 'none', alternative: null };
  }

  const earliest = earliestAcrossBarbers(bookings, barbers, startDate, durationMin, period, 30, null, now);
  return earliest ? { primary: earliest, reason: 'anyBarber', alternative: null } : { primary: null, reason: 'none', alternative: null };
}

function nearestTime(slots, target) {
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const tt = toMin(target);
  return [...slots].sort((a, b) => Math.abs(toMin(a) - tt) - Math.abs(toMin(b) - tt))[0];
}

function addDays(date, n) {
  const d = new Date(date); d.setDate(d.getDate() + n); return d;
}
