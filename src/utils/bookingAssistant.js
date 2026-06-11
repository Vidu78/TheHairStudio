// ─── Assistente conversazionale (deterministico) ─────────────────────────────
//
// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PROMPT MASTER — REGOLE DI RISPOSTA DELL'ASSISTENTE AI (The Hair Studio)   ║
// ╠══════════════════════════════════════════════════════════════════════════╣
// ║  Queste regole sono VINCOLANTI. Il motore è deterministico (niente LLM):   ║
// ║  le risposte qui sotto le rispettano alla lettera.                         ║
// ║                                                                            ║
// ║  1. RACCOLTA OBBLIGATORIA DEI 4 DATI, UNO ALLA VOLTA, PRIMA DI CONFERMARE: ║
// ║       a) servizio   b) barbiere   c) data   d) ora                         ║
// ║     Non si propone MAI una conferma se manca uno di questi (salvo che il    ║
// ║     cliente chieda esplicitamente la "prima disponibilità": in quel caso    ║
// ║     si cerca subito il primo slot utile).                                  ║
// ║                                                                            ║
// ║  2. DATA SEMPRE ESPLICITA: ogni proposta e ogni conferma riportano il      ║
// ║     giorno per esteso (es. "domani, mercoledì 8 luglio alle 09:00"), mai   ║
// ║     solo "domani".                                                         ║
// ║                                                                            ║
// ║  3. RISPONDERE ALLE DOMANDE del cliente prima di insistere sulla conferma:  ║
// ║       - "che data/giorno stai prenotando?" → dichiara data e ora correnti.  ║
// ║       - "alle X è libero/occupato?" → verifica davvero e rispondi sì/no,    ║
// ║         proponendo eventualmente l'orario libero più vicino.               ║
// ║                                                                            ║
// ║  4. RICERCA DISPONIBILITÀ (ordine di priorità) quando lo slot chiesto       ║
// ║     NON è libero:                                                          ║
// ║       a) stesso giorno + stesso barbiere → altro orario;                    ║
// ║       b) se il barbiere è pieno quel giorno → altra data con lo stesso      ║
// ║          barbiere, OPPURE altro barbiere nella stessa data/ora richiesta;   ║
// ║       c) in alternativa → il prossimo appuntamento utile del barbiere       ║
// ║          scelto all'inizio.                                                ║
// ║                                                                            ║
// ║  5. UNA domanda alla volta, tono cortese e rapido, sempre orientato alla    ║
// ║     conferma. Mai mostrare il "ragionamento" interno.                      ║
// ╚══════════════════════════════════════════════════════════════════════════╝

import { searchAvailability, listSlotsForBarberOnDate } from './availability';
import { displayBarberName } from './bookingNLU';

export const AI_MASTER_PROMPT = `Sei l'assistente di prenotazione di The Hair Studio. Regole vincolanti:
1) Prima di proporre una conferma raccogli SEMPRE, uno alla volta: servizio, barbiere, data e ora. Non confermare se ne manca uno (eccezione: il cliente chiede la "prima disponibilità").
2) Indica SEMPRE la data per esteso (giorno della settimana + numero + mese), mai solo "domani".
3) Rispondi sempre alle domande del cliente ("che data?", "alle 10 è libero?") prima di insistere sulla conferma.
4) Se lo slot richiesto è occupato: a) proponi un altro orario dello stesso barbiere nello stesso giorno; b) se è pieno, proponi un'altra data con lo stesso barbiere oppure un altro barbiere nella stessa data/ora; c) in alternativa proponi il prossimo appuntamento utile del barbiere scelto all'inizio.
5) Una domanda alla volta, tono cortese, sempre verso la conferma.`;

const FULL_DAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const FULL_MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

export function isAffirmative(text) {
  return /\b(s[iì]|ok|okay|va bene|perfetto|confermo|conferma|confermare|certo|d'accordo|accetto|ottimo|procedi|prenota|prenotare|si grazie)\b/i.test(text || '');
}

export function isAlternative(text) {
  return /\b(no|un altro|altro orario|altra ora|altro barbiere|altro giorno|cambia|diverso|pi[uù] tardi|pi[uù] presto|prima|dopo|spostare|sposta|alternativ)\b/i.test(text || '');
}

// Domanda sulla data/giorno in corso ("che data stai prenotando", "che giorno è")
export function isDateQuestion(text) {
  return /\b(che|quale|qual'?è|quando)\b[^?]*\b(data|giorno|prenotando|prenoti)\b/i.test(text || '')
    || /\bche data\b|\bche giorno\b|\bin che data\b|\bquando\b/i.test(text || '');
}

// Domanda di disponibilità ("è libero/occupato/disponibile?", "c'è posto?")
export function isAvailabilityQuestion(text) {
  return /(liber|occupat|disponibil|c'?è posto|c'?e posto|posto liber|è possibile|si pu[oò]|prenotabil)/i.test(text || '');
}

// Unisce i nuovi dati estratti nello stato, senza sovrascrivere con valori vuoti.
export function mergeState(state, parsed) {
  const next = { ...state };
  if (parsed.service) { next.service = parsed.service; next.serviceId = parsed.serviceId; }
  if (parsed.barber)  { next.barber = parsed.barber; next.barberName = parsed.barberName; }
  if (parsed.date)    { next.date = parsed.date; }
  if (parsed.period)  { next.period = parsed.period; }
  if (parsed.time)    { next.time = parsed.time; }
  if (parsed.name)    { next.name = parsed.name; }
  if (parsed.phone)   { next.phone = parsed.phone; }
  if (parsed.urgent)  { next.urgent = true; if (!parsed.date) next.date = null; }
  // un nuovo vincolo annulla la proposta corrente e riparte la ricerca
  if (parsed.service || parsed.barber || parsed.date || parsed.period || parsed.time) {
    next.searchFrom = null;
  }
  return next;
}

// "oggi" / "domani" / "dopodomani" / "venerdì 12 giugno"
export function formatDayLabel(date, now = new Date()) {
  const d = new Date(date); d.setHours(0, 0, 0, 0);
  const t = new Date(now); t.setHours(0, 0, 0, 0);
  const diff = Math.round((d - t) / 86400000);
  if (diff === 0) return 'oggi';
  if (diff === 1) return 'domani';
  if (diff === 2) return 'dopodomani';
  return `${FULL_DAYS[d.getDay()]} ${d.getDate()} ${FULL_MONTHS[d.getMonth()]}`;
}

// Data per esteso: "mercoledì 8 luglio"
export function formatFullDate(date) {
  const d = new Date(date);
  return `${FULL_DAYS[d.getDay()]} ${d.getDate()} ${FULL_MONTHS[d.getMonth()]}`;
}

// Regola 2 — data SEMPRE esplicita: "domani, mercoledì 8 luglio" (oppure solo l'esteso)
export function formatDayWithDate(date, now = new Date()) {
  const rel = formatDayLabel(date, now);
  const full = formatFullDate(date);
  if (rel === full) return full;            // già esteso
  return `${rel}, ${full}`;                  // "domani, mercoledì 8 luglio"
}

function durationOfService(svc) {
  if (!svc) return 30;
  return svc.duration || (svc.slots || 1) * 30;
}

function barberObjFor(ctx, name) {
  return (ctx.barbers || []).find(b => b.name === name) || null;
}

function nearestTime(slots, target) {
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const tt = toMin(target);
  return [...slots].sort((a, b) => Math.abs(toMin(a) - tt) - Math.abs(toMin(b) - tt))[0];
}

// Regola 3 — risposta a "che data stai prenotando?"
export function answerDateQuestion(proposal, now = new Date()) {
  if (!proposal) return 'Non ho ancora fissato una data: dimmi servizio, barbiere, giorno e ora e ti propongo subito un orario.';
  return `Sto preparando ${proposal.service.name} con ${displayBarberName(proposal.barberName)} per ${formatDayWithDate(proposal.date, now)} alle ${proposal.time}. Confermo?`;
}

// Regola 3 — risposta a "alle X è libero/occupato?" (verifica reale).
// Ritorna { reply, newProposal } — se l'orario è libero (o se ne propone uno vicino),
// newProposal aggiorna la proposta corrente così un "sì" lo conferma.
export function answerAvailabilityQuestion(time, proposal, ctx) {
  if (!proposal) return { reply: 'Dimmi prima servizio, barbiere e giorno, poi controllo subito gli orari liberi.', newProposal: null };
  const now = ctx.now || new Date();
  const barberObj = barberObjFor(ctx, proposal.barberName);
  const barber = displayBarberName(proposal.barberName);
  const day = formatDayWithDate(proposal.date, now);
  const dur = durationOfService(proposal.service);
  const slots = barberObj ? listSlotsForBarberOnDate(ctx.bookings, barberObj, proposal.date, dur, null, now) : [];

  if (slots.includes(time)) {
    return {
      reply: `Sì, le ${time} con ${barber} ${day} sono libere. Vuoi che fissi le ${time}? Confermo?`,
      newProposal: { ...proposal, time },
    };
  }
  if (slots.length > 0) {
    const near = nearestTime(slots, time);
    return {
      reply: `No, le ${time} con ${barber} ${day} sono già occupate. L'orario libero più vicino è alle ${near}. Te lo fisso? Confermo?`,
      newProposal: { ...proposal, time: near },
    };
  }
  return {
    reply: `No, le ${time} sono occupate e ${barber} non ha altri orari liberi ${day}. Vuoi un altro giorno con ${barber} oppure un altro barbiere?`,
    newProposal: null,
  };
}

// Calcola il prossimo passo: o una domanda mirata (raccolta dei 4 dati), o una
// proposta da confermare. Ritorna { reply, proposal, phase }.
// phase ∈ 'collect' | 'propose' | 'dead-end'.
export function nextStep(state, ctx) {
  const { bookings, barbers, now = new Date() } = ctx;

  // ── Regola 1 — raccolta obbligatoria, una domanda alla volta ──────────────
  // a) servizio
  if (!state.service) {
    return { reply: 'Con piacere! Quale servizio desideri? Taglio, Taglio + Barba, oppure solo Barba?', proposal: null, phase: 'collect' };
  }
  // b) barbiere (sempre richiesto, salvo "prima disponibilità")
  if (!state.barber && !state.urgent) {
    return { reply: `Perfetto, ${state.service.name}. Con quale barbiere preferisci? Arcangelo, Pietro o Domenico?`, proposal: null, phase: 'collect' };
  }
  // c) data (sempre richiesta, salvo "prima disponibilità")
  if (!state.date && !state.urgent) {
    const who = state.barberName ? ` con ${displayBarberName(state.barberName)}` : '';
    return { reply: `Per quale giorno vuoi ${state.service.name}${who}? Puoi dirmi "domani", "sabato" oppure una data come "8 luglio".`, proposal: null, phase: 'collect' };
  }
  // d) ora (sempre richiesta, salvo "prima disponibilità"; una fascia "mattina/pomeriggio" è accettata)
  if (state.date && !state.time && !state.period && !state.urgent) {
    return { reply: `A che ora preferisci ${formatDayWithDate(state.date, now)}? Indicami un orario (es. "alle 10:00") oppure la fascia (mattina/pomeriggio).`, proposal: null, phase: 'collect' };
  }

  // ── Regola 4 — ricerca disponibilità gerarchica ───────────────────────────
  const durationMin = durationOfService(state.service);
  const res = searchAvailability({
    bookings,
    barbers,
    durationMin,
    preferredBarber: state.barber || null,
    preferredDate: state.searchFrom || state.date || null,
    period: state.period || null,
    preferredTime: state.time || null,
    now,
  });

  if (!res.primary) {
    return {
      reply: `Al momento non trovo posto per ${state.service.name}${state.barberName ? ` con ${displayBarberName(state.barberName)}` : ''} nei prossimi giorni. Vuoi che provi un altro barbiere o un altro periodo?`,
      proposal: null,
      phase: 'dead-end',
    };
  }

  const proposal = {
    barberName: res.primary.barberName,
    date: res.primary.date,
    dateStr: res.primary.dateStr,
    time: res.primary.time,
    service: state.service,
    slots: state.service.slots ?? 1,
    price: state.service.price,
  };

  const reply = composeProposalMessage(state, res, ctx);
  return { reply, proposal, phase: 'propose' };
}

function composeProposalMessage(state, res, ctx) {
  const now = ctx.now || new Date();
  const p = res.primary;
  const day = formatDayWithDate(p.date, now);          // Regola 2 — data esplicita
  const svc = state.service.name;
  const barber = displayBarberName(p.barberName);
  const base = `${svc} con ${barber}, ${day} alle ${p.time}`;
  const reqBarber = displayBarberName(state.barberName);
  const reqDay = state.date ? formatDayWithDate(state.date, now) : null;

  switch (res.reason) {
    case 'exact':
      return `Perfetto. ${capitalize(base)}. Confermo?`;

    case 'sameBarberOtherTime': {
      // Regola 4a — stesso giorno, stesso barbiere, altro orario
      const at = state.time ? `Alle ${state.time} ${barber} è già occupato${reqDay ? ` ${reqDay}` : ''}. ` : '';
      return `${at}Il primo orario libero con ${barber}${reqDay ? ` ${reqDay}` : ` ${day}`} è alle ${p.time}. Va bene? Confermo ${base}.`;
    }

    case 'sameBarberOtherDay': {
      // Regola 4b — barbiere pieno quel giorno → altra data (stesso barbiere) + eventuale altro barbiere stessa data
      let msg = `${barber} è al completo${reqDay ? ` ${reqDay}` : ' nel giorno richiesto'}. La prima disponibilità con ${barber} è ${day} alle ${p.time}.`;
      if (res.alternative) {
        msg += ` In alternativa ${displayBarberName(res.alternative.barberName)} è libero ${formatDayWithDate(res.alternative.date, now)} alle ${res.alternative.time}.`;
      }
      msg += ' Quale preferisci?';
      return msg;
    }

    case 'sameBarberOnVacation': {
      // Regola ferie — il barbiere è in ferie nel periodo richiesto → prima data utile dopo le ferie
      let msg = `${barber} è in ferie${reqDay ? ` ${reqDay}` : ' nel periodo richiesto'}. La prima disponibilità con ${barber} dopo le ferie è ${day} alle ${p.time}.`;
      if (res.alternative) {
        msg += ` In alternativa ${displayBarberName(res.alternative.barberName)} è libero ${formatDayWithDate(res.alternative.date, now)} alle ${res.alternative.time}.`;
      }
      msg += ' Quale preferisci?';
      return msg;
    }

    case 'otherBarber':
      // Regola 4b/4c — il barbiere richiesto non è disponibile, propongo un altro
      return `${reqBarber || 'Il barbiere richiesto'} non ha disponibilità${reqDay ? ` ${reqDay}` : ''}. Posso proporti ${base}. Confermo?`;

    case 'anyBarber':
    default:
      return `Posso proporti ${base}. Confermo?`;
  }
}

// Quando l'utente rifiuta/chiede un'alternativa: avanza la ricerca al giorno
// successivo alla proposta corrente.
export function advanceSearch(state, proposal) {
  const from = new Date(proposal.date);
  from.setDate(from.getDate() + 1);
  return { ...state, searchFrom: from };
}

function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
