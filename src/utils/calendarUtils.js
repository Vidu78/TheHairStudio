// ─── Costanti layout griglia ──────────────────────────────────────────────────
export const ROW_HEIGHT      = 60;   // px per slot da 30 min
export const TIME_COL_WIDTH  = 56;   // colonna etichette orario
export const HEADER_HEIGHT   = 52;   // riga nomi barbieri (fissa sopra la griglia)
export const LUNCH_GAP       = 36;   // separatore visivo pausa pranzo 13:00–15:00

// Tutti i 21 slot da 30 min (identici a BookingScreen e PeriodicBookingScreen)
export const TIMES = [
  '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30',
  '15:00', '15:30', '16:00', '16:30', '17:00',
  '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30',
];

export const MORNING_END_IDX = 9;  // TIMES[0..8] = mattina, TIMES[9..20] = pomeriggio

// Sabato: salone aperto in CONTINUO 08:30–20:30 (nessuna pausa pranzo) → 25 slot
export const SATURDAY_TIMES = [
  '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30',
  '13:00', '13:30', '14:00', '14:30',
  '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30',
];

export function isSaturday(date) {
  return !!date && new Date(date).getDay() === 6;
}
export function isSaturdayStr(dateStr) {
  return !!dateStr && new Date(dateStr + 'T12:00:00').getDay() === 6;
}
// Array orari corretto per il giorno: sabato continuo, altri giorni con pausa
export function getTimesForDate(date) {
  return isSaturday(date) ? SATURDAY_TIMES : TIMES;
}
export function getTimesForDateStr(dateStr) {
  return isSaturdayStr(dateStr) ? SATURDAY_TIMES : TIMES;
}

export const DAYS_IT   = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
export const MONTHS_IT = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];

// ─── Calcoli posizione ────────────────────────────────────────────────────────

// Y assoluta (dentro ScrollView) per un dato indice di slot
export function timeToY(slotIndex) {
  if (slotIndex < MORNING_END_IDX) return slotIndex * ROW_HEIGHT;
  return MORNING_END_IDX * ROW_HEIGHT + LUNCH_GAP + (slotIndex - MORNING_END_IDX) * ROW_HEIGHT;
}

export const TOTAL_GRID_HEIGHT =
  MORNING_END_IDX * ROW_HEIGHT +
  LUNCH_GAP +
  (TIMES.length - MORNING_END_IDX) * ROW_HEIGHT;
// = 540 + 36 + 720 = 1296 px

// ─── Geometria "day-aware" (sabato continuo, niente pausa) ────────────────────
export function timeToYForDate(slotIndex, date) {
  if (isSaturday(date)) return slotIndex * ROW_HEIGHT;
  return timeToY(slotIndex);
}
export function totalGridHeightForDate(date) {
  return isSaturday(date) ? SATURDAY_TIMES.length * ROW_HEIGHT : TOTAL_GRID_HEIGHT;
}
export function timeToYPreciseForDate(timeStr, date) {
  if (!isSaturday(date)) return timeToYPrecise(timeStr);
  const [h, m] = (timeStr || '').split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return 0;
  return (((h * 60 + m) - 510) / 30) * ROW_HEIGHT;
}

export function timeToSlotIndex(timeStr) {
  return TIMES.indexOf(timeStr);
}

export function slotIndexToTime(index) {
  return TIMES[index] ?? null;
}

// ─── Formattazione date ───────────────────────────────────────────────────────

export function formatDateStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Restituisce [Mar, Mer, Gio, Ven, Sab] della settimana ISO contenente `date`
export function getWeekDays(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=Dom, 1=Lun, ..., 6=Sab
  const daysFromMonday = day === 0 ? 6 : day - 1;
  const monday = new Date(d);
  monday.setDate(d.getDate() - daysFromMonday);
  const result = [];
  for (let i = 1; i <= 5; i++) { // Lun+1=Mar … Lun+5=Sab
    const wd = new Date(monday);
    wd.setDate(monday.getDate() + i);
    result.push(wd);
  }
  return result;
}

// ─── Logica prenotazioni ──────────────────────────────────────────────────────

export function getBookingsForBarberDay(bookings, barberName, dateStr) {
  return bookings
    .filter(b => b.barber === barberName && b.date === dateStr)
    .sort((a, b) => a.time.localeCompare(b.time));
}

// Controlla se un barbiere ha il timeslot libero per slotsNeeded slot consecutivi
export function isSlotAvailable(bookings, barberName, dateStr, timeStr, slotsNeeded, excludeId = null) {
  const T = getTimesForDateStr(dateStr); // sabato continuo, altri giorni con pausa
  const sat = T === SATURDAY_TIMES;
  const targetIdx = T.indexOf(timeStr);
  if (targetIdx < 0) return false;

  // Regola pausa pranzo: un servizio da 2 slot non può partire alle 12:30 (sforerebbe
  // la pausa) — NON vale il sabato, che è continuo.
  if (slotsNeeded > 1 && timeStr === '12:30' && !sat) return false;

  // Verifica che gli slot necessari esistano nell'array del giorno
  for (let i = 0; i < slotsNeeded; i++) {
    if (!T[targetIdx + i]) return false;
  }

  // Conflitti con prenotazioni esistenti per questo barbiere+giorno
  const existing = bookings.filter(b =>
    b.barber === barberName &&
    b.date   === dateStr &&
    b.status !== 'cancelled' &&
    b.id     !== excludeId
  );

  for (const b of existing) {
    const bIdx   = T.indexOf(b.time);
    const bSlots = b.slots || 1;
    if (bIdx < 0) continue;
    for (let i = 0; i < slotsNeeded; i++) {
      for (let j = 0; j < bSlots; j++) {
        if (targetIdx + i === bIdx + j) return false;
      }
    }
  }
  return true;
}

// ─── Slot residui da 15 min (es. dopo Taglio+Barba 45 min su 2 slot) ─────────

// Calcola le "code" da 15 min lasciate libere dai servizi multi-slot con durata < slots*30 (es. Taglio+Barba 45min).
// Ritorna un Set di stringhe orario, es: "09:45", "16:15".
export function getResidualTimes(bookings, barberName, dateStr) {
  const residuals = new Set();
  bookings.forEach(b => {
    if (b.barber !== barberName || b.date !== dateStr) return;
    if (b.status === 'cancelled') return;
    const slots = b.slots || 0;
    if (slots < 2) return;
    // Solo i servizi multi-slot con durata 45 min generano residuo da 15 min
    const isFortyFive = /taglio\s*\+\s*barba\b/i.test(b.service || '') && !/shampoo/i.test(b.service || '');
    if (!isFortyFive) return;
    const [h, m] = (b.time || '').split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return;
    const startMin = h * 60 + m;
    const residualMin = startMin + 45;
    const hh = String(Math.floor(residualMin / 60)).padStart(2, '0');
    const mm = String(residualMin % 60).padStart(2, '0');
    residuals.add(`${hh}:${mm}`);
  });
  // Rimuove i residui già occupati da una prenotazione micro
  bookings.forEach(b => {
    if (b.barber !== barberName || b.date !== dateStr) return;
    if (b.status === 'cancelled') return;
    if ((b.slots ?? 1) === 0) residuals.delete(b.time);
  });
  return residuals;
}

// Y precisa per qualunque orario (anche '09:45') usando granularità 15 min.
export function timeToYPrecise(timeStr) {
  const [h, m] = (timeStr || '').split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return 0;
  const totalMin = h * 60 + m;
  for (let i = TIMES.length - 1; i >= 0; i--) {
    const [th, tm] = TIMES[i].split(':').map(Number);
    if (th * 60 + tm <= totalMin) {
      const offsetMin = totalMin - (th * 60 + tm);
      return timeToY(i) + (offsetMin / 30) * ROW_HEIGHT;
    }
  }
  return 0;
}

// ─── Matematica coordinate per il drag (Fase 2) ──────────────────────────────

export function screenXToBarberIndex(x, timeColWidth, colWidth) {
  const relX = x - timeColWidth;
  if (relX < 0) return null;
  const idx = Math.floor(relX / colWidth);
  return (idx >= 0 && idx <= 2) ? idx : null;
}

export function screenYToSlotIndex(y, scrollOffset, aboveGridHeight) {
  const relY = y + scrollOffset - aboveGridHeight;
  if (relY < 0) return null;
  const morningHeight = MORNING_END_IDX * ROW_HEIGHT;
  if (relY < morningHeight) return Math.floor(relY / ROW_HEIGHT);
  if (relY < morningHeight + LUNCH_GAP) return null;
  const afternoonIdx = Math.floor((relY - morningHeight - LUNCH_GAP) / ROW_HEIGHT);
  const maxAfternoon = TIMES.length - MORNING_END_IDX - 1;
  if (afternoonIdx < 0 || afternoonIdx > maxAfternoon) return null;
  return MORNING_END_IDX + afternoonIdx;
}
