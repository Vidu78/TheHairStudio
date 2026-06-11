// ─── EmailJS — configurazione produzione ─────────────────────────────────────
// SETUP (una tantum, 5 minuti):
// 1. Vai su https://emailjs.com → crea account gratuito (200 email/mese)
// 2. Email Services → Add Service → Outlook → connetti thehairstudio.noci@outlook.it → copia Service ID
// 3. Email Templates → Create Template → incolla il template qui sotto → copia Template ID
// 4. Account → API Keys → copia Public Key
//
// TEMPLATE DA USARE SU EMAILJS (copia nel campo "Content"):
// Subject: ✂️ Prenotazione confermata - The Hair Studio
// Body:
//   Ciao {{client_name}},
//   La tua prenotazione è confermata!
//   📋 Servizio: {{service}}
//   💈 Barbiere: {{barber}}
//   📅 Data: {{date}}
//   🕐 Orario: {{time}}
//   💶 Totale: €{{price}}
//   📍 Via Alessandro Manzoni, 38 – Noci (BA)
//   📞 +39 328 594 4459
//   Ti aspettiamo! — The Hair Studio
// ─────────────────────────────────────────────────────────────────────────────

const EMAILJS_SERVICE_ID        = 'service_thsnoci';    // Outlook thehairstudio.noci@outlook.it
const EMAILJS_TEMPLATE_ID       = 'template_zye1z7s';   // Conferma prenotazione
const EMAILJS_WELCOME_TEMPLATE  = 'template_giquqpi';   // Benvenuto registrazione
const EMAILJS_PUBLIC_KEY        = 'WHveQi3w8PoTFnYkN';

// Wrapper unico: logga sempre status + body in caso di errore (così "Service Error" diventa diagnosticabile)
async function emailjsSend(payload, label) {
  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let body = '';
      try { body = await res.text(); } catch (_) {}
      console.error(`[EmailJS:${label}] HTTP ${res.status} – ${body}`);
    }
    return res.ok;
  } catch (err) {
    console.error(`[EmailJS:${label}] Network error`, err);
    return false;
  }
}

export const sendBookingEmail = async ({ to_email, client_name, barber, service, date, time, price }) => {
  if (!to_email) return false;
  if (!EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID) {
    console.warn('[EmailJS] Chiavi non configurate');
    return false;
  }
  return emailjsSend({
    service_id:      EMAILJS_SERVICE_ID,
    template_id:     EMAILJS_TEMPLATE_ID,
    user_id:         EMAILJS_PUBLIC_KEY,
    template_params: { to_email, client_name, barber, service, date, time, price, order_id: `${date}-${time}` },
  }, 'booking');
};

export const sendWelcomeEmail = async ({ to_email, client_name }) => {
  if (!to_email || !EMAILJS_SERVICE_ID) return false;
  return emailjsSend({
    service_id:      EMAILJS_SERVICE_ID,
    template_id:     EMAILJS_WELCOME_TEMPLATE,
    user_id:         EMAILJS_PUBLIC_KEY,
    template_params: { to_email, client_name, name: client_name },
  }, 'welcome');
};

// Genera un file ICS (RFC 5545) con un VALARM 1h prima dell'appuntamento.
// Compatibile con Google Calendar, Apple Calendar, Outlook — il sistema operativo
// del cliente notifichera' automaticamente all'orario impostato.
export function buildICS({ date, time, service, barber, slots = 1, durationMin }) {
  try {
    const [year, month, day] = date.split('-').map(Number);
    const [hour, min] = time.split(':').map(Number);
    const start = new Date(year, month - 1, day, hour, min);
    const minutesDuration = durationMin || (slots * 30);
    const end = new Date(start.getTime() + minutesDuration * 60 * 1000);
    const fmtLocal = d =>
      `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}00`;
    const fmtUtc = d => {
      const u = new Date(d.getTime());
      return `${u.getUTCFullYear()}${String(u.getUTCMonth()+1).padStart(2,'0')}${String(u.getUTCDate()).padStart(2,'0')}T${String(u.getUTCHours()).padStart(2,'0')}${String(u.getUTCMinutes()).padStart(2,'0')}00Z`;
    };
    const uid = `ths-${date}-${time.replace(':','')}-${Date.now()}@thehairstudio.it`;
    const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//The Hair Studio//Booking//IT',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${fmtUtc(new Date())}`,
      `DTSTART;TZID=Europe/Rome:${fmtLocal(start)}`,
      `DTEND;TZID=Europe/Rome:${fmtLocal(end)}`,
      `SUMMARY:Appuntamento The Hair Studio - ${esc(service)}`,
      `DESCRIPTION:Barbiere: ${esc(barber)}\\nServizio: ${esc(service)}\\nTel: +39 328 594 4459`,
      'LOCATION:Via Alessandro Manzoni 38\\, Noci BA',
      'STATUS:CONFIRMED',
      'BEGIN:VALARM',
      'TRIGGER:-PT1H',
      'ACTION:DISPLAY',
      'DESCRIPTION:Promemoria: hai un appuntamento al The Hair Studio tra 1 ora',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ];
    return lines.join('\r\n');
  } catch {
    return null;
  }
}

// Helper: scarica/apre il file .ics. Su web fa download via Blob;
// fallback su data URL aperto in tab (Android Chrome scarica anche cosi').
export async function downloadICS({ date, time, service, barber, slots = 1, durationMin }) {
  const ics = buildICS({ date, time, service, barber, slots, durationMin });
  if (!ics) return false;
  const filename = `appuntamento-thehairstudio-${date}-${(time || '').replace(':','')}.ics`;
  // Tentativo 1: Blob + a.download
  try {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      console.log('[ICS] Blob download triggered:', filename);
      return true;
    }
  } catch (e) {
    console.warn('[ICS] Blob download fallito, provo data URL:', e?.message);
  }
  // Tentativo 2: data URL
  try {
    if (typeof window !== 'undefined') {
      const dataUrl = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
      window.open(dataUrl, '_blank');
      console.log('[ICS] Data URL opened');
      return true;
    }
  } catch (e) {
    console.error('[ICS] Anche data URL fallito:', e);
  }
  return false;
}

export function buildGoogleCalendarUrl({ date, time, service, barber, slots = 1 }) {
  try {
    const [year, month, day] = date.split('-');
    const [hour, min] = time.split(':');
    const start = new Date(+year, +month - 1, +day, +hour, +min);
    const end   = new Date(start.getTime() + slots * 30 * 60 * 1000);
    const fmt = d =>
      `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}00`;
    const text     = encodeURIComponent(`Appuntamento The Hair Studio — ${service}`);
    const details  = encodeURIComponent(`Barbiere: ${barber}\nServizio: ${service}\nTel: +39 328 594 4459`);
    const location = encodeURIComponent('Via Alessandro Manzoni, 38, Noci BA');
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${fmt(start)}/${fmt(end)}&details=${details}&location=${location}`;
  } catch {
    return 'https://calendar.google.com';
  }
}

export const sendConfirmationEmail = async ({ to_email, client_name, barber, service, date, time, price, slots = 1 }) => {
  if (!to_email || !EMAILJS_SERVICE_ID) return false;
  const calendar_url = buildGoogleCalendarUrl({ date, time, service, barber, slots });
  return emailjsSend({
    service_id:      EMAILJS_SERVICE_ID,
    template_id:     EMAILJS_TEMPLATE_ID,
    user_id:         EMAILJS_PUBLIC_KEY,
    template_params: { to_email, client_name, barber, service, date, time, price, calendar_url, order_id: `${date}-${time}` },
  }, 'confirmation');
};

export const sendCancellationEmail = async ({ to_email, client_name, barber, service, date, time }) => {
  if (!to_email || !EMAILJS_SERVICE_ID) return false;
  return emailjsSend({
    service_id:      EMAILJS_SERVICE_ID,
    template_id:     EMAILJS_TEMPLATE_ID,
    user_id:         EMAILJS_PUBLIC_KEY,
    template_params: {
      to_email, client_name, barber, service, date, time,
      price: 'Annullata',
      cancellation: true,
    },
  }, 'cancellation');
};
