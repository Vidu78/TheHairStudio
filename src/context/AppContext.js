import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { supabase } from '../config/supabase';
import { ADMIN_CREDENTIALS, BARBERS, SALON_INFO, SERVICES } from '../data/appData';
import { sendBookingEmail, sendCancellationEmail, sendWelcomeEmail } from '../utils/emailService';

const AppContext = createContext();

// Insert prenotazione con fallback: se la colonna `source` non esiste ancora
// sul DB (migrazione non eseguita), riprova senza `source` così la prenotazione
// va comunque a buon fine. Quando la colonna viene aggiunta, il valore si salva.
async function insertBookingWithFallback(row) {
  const attempt = (payload) => Promise.race([
    supabase.from('bookings').insert(payload).select().single(),
    new Promise((_, r) => setTimeout(() => r(new Error('sb_timeout')), 8000)),
  ]);
  let res = await attempt(row);
  const msg = (res?.error?.message || '').toLowerCase();
  if (res?.error && msg.includes('source') && Object.prototype.hasOwnProperty.call(row, 'source')) {
    const { source, ...rest } = row;
    res = await attempt(rest);
  }
  return res;
}

// Pulisce eventuale cache ths_session_cache residua da versioni precedenti.
// Ora la session è gestita ESCLUSIVAMENTE da Supabase (localStorage 'sb-*').
try { localStorage.removeItem('ths_session_cache'); } catch (_) {}
try { localStorage.removeItem('ths_cred_cache');    } catch (_) {}

export const AppProvider = ({ children }) => {
  // Stato iniziale sempre "non loggato": l'auth state verrà ricostruito da
  // onAuthStateChange leggendo la session reale di Supabase al boot.
  const [isLoggedIn, setIsLoggedIn]   = useState(false);
  const [isAdmin, setIsAdmin]         = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [bookings, setBookings]       = useState([]);
  const [periodicBookings, setPeriodicBookings] = useState([]);
  const [users, setUsers]             = useState([]);
  const [clients, setClients]         = useState([]);
  const [barbers, setBarbers]         = useState(
    BARBERS.map(b => ({ ...b, onVacation: false, photoOverride: null }))
  );
  // Ferie barbieri lette da settings (key: barber_vacations) → { [id]: { from, to } }
  const [barberVacations, setBarberVacations] = useState({});
  const [notifications, setNotifications] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  // Funzioni attivabili dal pannello barbiere (tab Impostazioni → App Cliente).
  // Default tutte accese: se la tabella `settings` non esiste, nulla cambia.
  const [features, setFeatures]       = useState({ ai: true, periodiche: true, coda: true, avvisi: true });
  const [salonInfo, setSalonInfo]     = useState(SALON_INFO);
  const [loading, setLoading]         = useState(true);
  const [pageViews, setPageViews]     = useState(0);
  const [adminTheme, setAdminTheme]   = useState(() => {
    try { return localStorage.getItem('ths_admin_theme') === 'light' ? 'light' : 'dark'; }
    catch (_) { return 'dark'; }
  });
  const channelRef = useRef(null);

  const toggleAdminTheme = () => {
    setAdminTheme(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('ths_admin_theme', next); } catch (_) {}
      return next;
    });
  };

  // ─── INIT: ripristina sessione + ascolta cambi auth ───────────────────────
  useEffect(() => {
    let mounted = true;

    // Timeout di sicurezza: dopo 6s forza loading=false
    const safetyTimer = setTimeout(() => {
      if (mounted) setLoading(false);
    }, 6000);

    // Supabase v2 emette INITIAL_SESSION all'avvio (con o senza sessione attiva).
    // Single source of truth: la session di Supabase + validazione server-side via getUser.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!mounted) return;

        if (session?.user) {
          await applySession(session);
        } else {
          // Nessuna session: logout completo (vale per SIGNED_OUT, INITIAL_SESSION senza session, ecc.)
          setIsLoggedIn(false);
          setIsAdmin(false);
          setCurrentUser(null);
        }

        if (event === 'INITIAL_SESSION' && mounted) {
          clearTimeout(safetyTimer);
          setLoading(false);
        }
      }
    );

    fetchBarbers();
    fetchBookings();
    fetchAnnouncements();
    fetchAppSettings();

    // Realtime subscription (fallisce silenziosamente se la tabella non esiste)
    try {
      channelRef.current = supabase
        .channel('bookings-rt')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, fetchBookings)
        .subscribe();
    } catch (_) {}

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, []);

  // Ricostruisce currentUser da una sessione Supabase
  const applySession = async (session) => {
    const email = session.user.email?.toLowerCase() ?? '';

    if (email === ADMIN_CREDENTIALS.email.toLowerCase()) {
      setIsAdmin(true);
      setIsLoggedIn(true);
      setCurrentUser({ id: session.user.id, name: 'Admin', email, role: 'admin' });
      return { id: session.user.id, name: 'Admin', email, role: 'admin' };
    }

    let profile = null;
    try {
      const profileResult = await Promise.race([
        supabase.from('profiles').select('*').eq('user_id', session.user.id).single(),
        new Promise((_, r) => setTimeout(() => r(new Error('profile_timeout')), 3000)),
      ]);
      profile = profileResult?.data;
    } catch (_) {}

    const user = {
      id:        session.user.id,
      client_id: session.user.id,
      name:      profile?.name  ?? email,
      email,
      phone:     profile?.phone ?? '',
      role:      'user',
    };
    setIsAdmin(false);
    setIsLoggedIn(true);
    setCurrentUser(user);
    return user;
  };

  // ─── DATA ─────────────────────────────────────────────────────────────────
  const fetchBarbers = async () => {
    try {
      const { data, error } = await supabase.from('barbers').select('*').order('id');
      if (!error && data && data.length > 0) {
        setBarbers(data.map(b => ({
          id:          String(b.id),
          name:        b.name,
          surname:     b.surname    || '',
          role:        b.role       || 'Barbiere',
          avatar:      b.avatar     || '✂️',
          speciality:  b.speciality || '',
          onVacation:  b.on_vacation || false,
          vacationFrom: b.vacation_from || null,
          vacationTo:  b.vacation_to || null,
          photoOverride: b.photo_url || null,
        })));
      }
    } catch (_) {}
  };

  // Disponibilità SENZA dati personali: ritorna solo gli slot occupati di un giorno
  // (barbiere, ora, durata) per il calcolo degli orari liberi. Usa la RPC `busy_slots`
  // (SECURITY DEFINER, niente nome/telefono/email); se non esiste, ripiega leggendo
  // solo le colonne non sensibili.
  const fetchBusySlots = async (dateStr) => {
    if (!dateStr) return [];
    try {
      const { data, error } = await supabase.rpc('busy_slots', { p_date: dateStr });
      if (!error && Array.isArray(data)) {
        return data.map(r => ({ barber: r.barber, time: r.time, durationMin: r.duration_min }));
      }
    } catch (_) { /* la RPC potrebbe non esistere ancora: ripiego sotto */ }
    const { data } = await supabase
      .from('bookings')
      .select('barber, time, slots, duration_min, status')
      .eq('date', dateStr)
      .neq('status', 'cancelled');
    return (data || []).map(r => ({ barber: r.barber, time: r.time, durationMin: r.duration_min ?? ((r.slots || 1) * 30) }));
  };

  const fetchBookings = async () => {
    try {
      const { data, error } = await supabase
        .from('bookings')
        .select('*')
        .order('date', { ascending: true })
        .order('time', { ascending: true });
      if (!error && data) {
        // `own` = le prenotazioni leggibili dal mio utente (le mie + admin tutte).
        const all = data.map(mapBooking);

        // In più, gli slot occupati di TUTTI in forma ANONIMA (senza nome/telefono/email)
        // via RPC `busy_slots_range`: servono al calcolo disponibilità (assistente AI,
        // periodica…) anche quando la RLS nasconde i dati personali altrui.
        let anon = [];
        try {
          const today = new Date(); today.setHours(0, 0, 0, 0);
          const fromStr = today.toISOString().slice(0, 10);
          const to = new Date(today); to.setDate(to.getDate() + 75);
          const { data: busy } = await supabase.rpc('busy_slots_range', {
            p_from: fromStr, p_to: to.toISOString().slice(0, 10),
          });
          if (Array.isArray(busy)) {
            const seen = new Set(all.map(b => `${b.barber}|${b.date}|${b.time}`));
            anon = busy
              .filter(r => !seen.has(`${r.barber}|${r.date}|${r.time}`))
              .map(r => ({
                id: `busy-${r.barber}-${r.date}-${r.time}`,
                clientId: null, clientName: null, service: '',
                barber: r.barber, date: r.date, time: r.time,
                slots: Math.max(1, Math.ceil((r.duration_min || 30) / 30)),
                duration: r.duration_min ?? null,
                status: 'confirmed', isPeriodic: false, anonymous: true,
              }));
          }
        } catch (_) { /* RPC non ancora creata: resta solo `all` (come prima) */ }

        setBookings([...all, ...anon]);

        // periodicBookings = una riga sintetica per ogni "serie" attiva
        // (raggruppata per cliente + frequenza + barbiere + servizio + orario).
        // Una serie è "attiva" se ha almeno un'occorrenza futura non cancellata.
        const todayStr = new Date().toISOString().slice(0, 10);
        const seriesMap = new Map();
        all.forEach(b => {
          if (!b.isPeriodic) return;
          if (b.status === 'cancelled') return;
          if (b.date < todayStr) return;
          const key = `${b.clientId || b.clientName}__${b.frequency}__${b.barber}__${b.service}__${b.time}`;
          if (!seriesMap.has(key)) {
            const periodLabel = b.frequency === 'weekly'   ? 'Ogni Settimana'
                              : b.frequency === 'biweekly' ? 'Ogni 15 Giorni'
                              : b.frequency === 'monthly'  ? 'Ogni Mese'
                              : 'Periodica';
            seriesMap.set(key, {
              id:           `series-${key}`,
              clientId:     b.clientId,
              clientName:   b.clientName,
              service:      b.service,
              barber:       b.barber,
              time:         b.time,
              price:        b.price,
              slots:        b.slots,
              frequency:    b.frequency,
              periodType:   b.frequency,
              periodLabel,
              weekday:      new Date(b.date + 'T12:00:00').getDay(), // giorno fisso della serie
              isPeriodic:   true,
              active:       true,
              nextDates:    [],
              occurrenceIds: [],
            });
          }
          const series = seriesMap.get(key);
          series.nextDates.push(b.date);
          series.occurrenceIds.push(b.id);
        });
        setPeriodicBookings(Array.from(seriesMap.values()));
      }
    } catch (_) {}
  };

  // Annunci/avvisi pubblicati dal barbiere (Notifiche → PER TUTTI). Difensivo:
  // se la tabella non esiste ancora, resta una lista vuota senza errori.
  const fetchAnnouncements = async () => {
    try {
      const { data, error } = await Promise.race([
        supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(20),
        new Promise((_, r) => setTimeout(() => r(new Error('ann_timeout')), 6000)),
      ]);
      if (!error && Array.isArray(data)) {
        setAnnouncements(data.map(a => ({
          id: String(a.id), title: a.title || '', body: a.body || '', createdAt: a.created_at || null,
        })));
      }
    } catch (_) {}
  };

  // Legge le feature on/off impostate dal barbiere (tabella settings). Difensivo.
  const fetchAppSettings = async () => {
    try {
      const { data, error } = await Promise.race([
        supabase.from('settings').select('key, value'),
        new Promise((_, r) => setTimeout(() => r(new Error('settings_timeout')), 6000)),
      ]);
      if (!error && Array.isArray(data)) {
        const m = {};
        data.forEach(r => { m[r.key] = r.value; });
        setFeatures({
          ai:         m.feature_ai         !== false,
          periodiche: m.feature_periodiche !== false,
          coda:       m.feature_coda       !== false,
          avvisi:     m.feature_avvisi     !== false,
        });
        if (m.salon_info && typeof m.salon_info === 'object') {
          setSalonInfo({ ...SALON_INFO, ...m.salon_info });
        }
        // Prezzi listino personalizzati dal barbiere: applicati ai SERVICES condivisi
        // (solo il prezzo; durata/slot/nome restano fissi per non toccare calendario/AI).
        if (m.services_prices_v2 && typeof m.services_prices_v2 === 'object') {
          SERVICES.forEach(s => { if (m.services_prices_v2[s.id] != null) s.price = m.services_prices_v2[s.id]; });
        }
        // Ferie barbieri: scarta quelle già terminate (rientro automatico)
        if (m.barber_vacations && typeof m.barber_vacations === 'object') {
          const today = new Date().toISOString().slice(0, 10);
          const clean = {};
          Object.keys(m.barber_vacations).forEach(k => {
            const v = m.barber_vacations[k];
            if (v && (!v.to || v.to >= today)) clean[k] = v;
          });
          setBarberVacations(clean);
        } else {
          setBarberVacations({});
        }
      }
    } catch (_) {}
  };

  const mapBooking = (b) => ({
    id:          String(b.id),
    clientName:  b.client_name,
    clientId:    b.client_id,
    clientRef:   b.client_ref || null,
    clientPhone: b.client_phone || '',
    clientEmail: b.client_email || '',
    service:     b.service,
    date:        b.date,
    time:        b.time,
    barber:      b.barber,
    price:       b.price,
    slots:       b.slots ?? 1,
    status:      b.status,
    isPeriodic:  b.is_periodic,
    frequency:   b.periodic_frequency,
    source:      b.source || null,
  });

  // ─── AUTH ─────────────────────────────────────────────────────────────────
  const loginAdmin = async (email, password) => {
    const emailLow = email.trim().toLowerCase();
    if (emailLow !== ADMIN_CREDENTIALS.email.toLowerCase()) return false;
    try {
      const result = await Promise.race([
        supabase.auth.signInWithPassword({ email: emailLow, password: password.trim() }),
        new Promise((_, r) => setTimeout(() => r(new Error('sb_timeout')), 8000)),
      ]);
      const { data, error } = result;
      if (error || !data?.user) return false;
      // Applica la session IMMEDIATAMENTE: non aspettare onAuthStateChange,
      // così quando ritorniamo true lo state isAdmin/isLoggedIn è già aggiornato.
      if (data.session) {
        try { await applySession(data.session); } catch (_) {}
      }
      return true;
    } catch (_) {
      return false;
    }
  };

  const loginUser = async (email, password) => {
    const emailLow = email.trim().toLowerCase();
    try {
      const result = await Promise.race([
        supabase.auth.signInWithPassword({ email: emailLow, password: password.trim() }),
        new Promise((_, r) => setTimeout(() => r(new Error('sb_timeout')), 8000)),
      ]);
      const { data, error } = result;
      if (error) {
        const msg = error.message?.toLowerCase() ?? '';
        if (msg.includes('email not confirmed') || msg.includes('email_not_confirmed')) return 'unconfirmed';
        return false;
      }
      if (data?.user) {
        // Applica la session SUBITO: garantisce che currentUser/isLoggedIn
        // siano popolati prima del navigate() del LoginScreen.
        if (data.session) {
          try { await applySession(data.session); } catch (_) {}
        }
        return true;
      }
      return false;
    } catch (_) {
      return false; // timeout o rete
    }
  };

  // Ritorna true se ok, 'confirm' se serve conferma email, false se errore
  const registerUser = async (name, email, phone, password) => {
    const emailLow = email.trim().toLowerCase();
    const passTrim = password.trim();
    // Pulisce qualsiasi session residua prima del signUp (evita conflitti con account cancellati lato Dashboard)
    try { await supabase.auth.signOut(); } catch (_) {}
    try {
      const result = await Promise.race([
        supabase.auth.signUp({ email: emailLow, password: passTrim }),
        new Promise((_, r) => setTimeout(() => r(new Error('sb_timeout')), 8000)),
      ]);
      const { data, error } = result;
      if (error) return false;

      // Salva profilo
      if (data?.user?.id) {
        try {
          await supabase.from('profiles').insert({
            user_id: data.user.id,
            name:    name.trim(),
            email:   emailLow,
            phone:   phone.trim(),
            role:    'user',
          });
        } catch (_) {}
      }

      // Invia email di benvenuto (fire-and-forget)
      sendWelcomeEmail({ to_email: emailLow, client_name: name.trim() });

      // Garantisce una sessione attiva facendo signIn esplicito subito dopo il signUp.
      // Se Confirm Email è OFF su Supabase questo funziona; altrimenti ritorna error "email not confirmed".
      try {
        const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
          email: emailLow, password: passTrim,
        });
        if (!loginError && loginData?.session?.user?.id) {
          const user = { id: loginData.session.user.id, name: name.trim(), email: emailLow, phone: phone.trim(), role: 'user' };
          setIsAdmin(false);
          setIsLoggedIn(true);
          setCurrentUser(user);
          return true;
        }
      } catch (_) {}

      // Fallback: se signUp aveva già restituito una session valida la usiamo
      if (data?.session?.user?.id) {
        const user = { id: data.session.user.id, name: name.trim(), email: emailLow, phone: phone.trim(), role: 'user' };
        setIsAdmin(false);
        setIsLoggedIn(true);
        setCurrentUser(user);
        return true;
      }

      // Email da confermare → non loggiamo, segnaliamo al caller
      return 'confirm';
    } catch (_) {
      return false;
    }
  };

  const logout = async () => {
    try { await supabase.auth.signOut(); } catch (_) {}
    setIsLoggedIn(false);
    setIsAdmin(false);
    setCurrentUser(null);
    setBookings([]);
    setPeriodicBookings([]);
    setNotifications([]);
    setUsers([]);
  };

  // ─── BOOKINGS ─────────────────────────────────────────────────────────────
  const addBooking = async (booking) => {
    console.log('[addBooking] start', booking);
    // Legge la session con timeout di sicurezza: se getSession si blocca,
    // sblocchiamo dopo 3s e proviamo comunque (il JWT eventualmente sara' verificato dall'INSERT)
    let sess = null;
    try {
      const sessResult = await Promise.race([
        supabase.auth.getSession(),
        new Promise((_, r) => setTimeout(() => r(new Error('getSession_timeout')), 3000)),
      ]);
      sess = sessResult?.data;
    } catch (err) {
      console.warn('[addBooking] getSession fallito/timeout:', err?.message);
    }
    const authUserId = sess?.session?.user?.id ?? null;
    console.log('[addBooking] authUserId =', authUserId);
    if (!authUserId) {
      throw new Error('Devi effettuare l\'accesso prima di prenotare.');
    }

    // Regola ferie: nessuna prenotazione su un barbiere in ferie in quella data.
    const _bv = barbers.find(x => x.name === booking.barber);
    const _vac = _bv && barberVacations[String(_bv.id)];
    if (_vac && (!_vac.from || booking.date >= _vac.from) && (!_vac.to || booking.date <= _vac.to)) {
      throw new Error(`${booking.barber} è in ferie in questa data. Scegli un'altra data o un altro barbiere.`);
    }

    // Regola business: ogni cliente puo' avere UNA SOLA prenotazione attiva per giorno.
    // L'admin (isAdmin) e' esentato per poter prenotare a nome di clienti diversi.
    if (!isAdmin) {
      // Controllo LIVE sul DB: lo stato in memoria puo' essere vecchio (piu' schede aperte,
      // refresh mancato, sessione ripresa) e lasciava passare una seconda prenotazione.
      let sameDayActive = null;
      try {
        const { data: ex } = await supabase
          .from('bookings')
          .select('time, service, status')
          .eq('client_id', authUserId)
          .eq('date', booking.date)
          .neq('status', 'cancelled')
          .limit(1);
        sameDayActive = ex?.[0] || null;
      } catch (_) {
        // Se la query fallisce, ripieghiamo sullo stato locale
        sameDayActive = bookings.find(b =>
          b.clientId === authUserId && b.date === booking.date && b.status !== 'cancelled'
        ) || null;
      }
      if (sameDayActive) {
        throw new Error(`Hai già una prenotazione attiva per il ${booking.date} alle ${sameDayActive.time} (${sameDayActive.service}). Annullala prima di prenotarne un'altra per lo stesso giorno.`);
      }
      // Regola business: se hai una prenotazione PERIODICA attiva (vincolo annuale),
      // non puoi prenotare altri servizi finché non la disattivi.
      const activeSeries = periodicBookings.find(p => p.clientId === authUserId && p.active !== false);
      if (activeSeries) {
        throw new Error(`Hai una prenotazione periodica attiva (${activeSeries.periodLabel} — ${activeSeries.service} con ${activeSeries.barber}). La periodica ha durata annuale: per prenotare altri servizi devi prima disattivarla dal tuo Profilo.`);
      }
    }

    console.log('[addBooking] INSERT start');
    const result = await insertBookingWithFallback({
      client_name: booking.clientName,
      client_id:   authUserId,
      service:     booking.service,
      date:        booking.date,
      time:        booking.time,
      barber:      booking.barber,
      price:       booking.price,
      slots:       booking.slots ?? 1,
      status:      'confirmed', // niente conferma del barbiere: confermata subito
      is_periodic: false,
      source:      booking.source || 'app', // 'app' (prenotazione cliente) o 'ai' (assistente)
    });
    console.log('[addBooking] INSERT result:', { data: result?.data, error: result?.error });
    const { data, error } = result;
    if (error) {
      // Sessione orfana: il JWT punta a un auth.users.id cancellato manualmente.
      // Forziamo signOut così l'utente può rifare login con uno stato pulito.
      const msg = (error.message || '').toLowerCase();
      if (msg.includes('foreign key') || msg.includes('bookings_client_id_fkey') || msg.includes('jwt')) {
        try { await supabase.auth.signOut(); } catch (_) {}
        setIsLoggedIn(false);
        setIsAdmin(false);
        setCurrentUser(null);
        throw new Error('La tua sessione non è più valida. Effettua di nuovo l\'accesso.');
      }
      // Indice unico "una prenotazione al giorno" o "slot occupato" sul DB (rete di sicurezza anti race-condition)
      if (error.code === '23505' || msg.includes('duplicate key') || msg.includes('one_per_client_day')) {
        if (msg.includes('idx_unique_active_booking_slot')) {
          throw new Error(`Spiacenti, lo slot delle ${booking.time} con ${booking.barber} è stato appena occupato da un altro cliente. Scegli un altro orario.`);
        }
        throw new Error(`Hai già una prenotazione attiva per il ${booking.date}. Annullala prima di prenotarne un'altra per lo stesso giorno.`);
      }
      throw error;
    }
    const nb = mapBooking(data);
    setBookings(prev => [nb, ...prev]);
    // Prenotazione confermata subito → email di conferma immediata al cliente
    const toEmail = currentUser?.email || booking.clientEmail;
    if (toEmail) {
      sendBookingEmail({
        to_email:    toEmail,
        client_name: booking.clientName,
        barber:      booking.barber,
        service:     booking.service,
        date:        booking.date,
        time:        booking.time,
        price:       booking.price,
      });
    }
    return nb;
  };

  // Helpers periodica ─────────────────────────────────────────────────────
  // Verifica se l'utente corrente ha almeno una occorrenza periodica futura attiva.
  // Ritorna la serie attiva (o null se non ne ha).
  const hasActivePeriodic = (clientId) => {
    if (!clientId) return null;
    return periodicBookings.find(p => p.clientId === clientId && p.active !== false) || null;
  };

  // Genera tutte le date di una serie periodica per `durationDays` giorni a partire da `startFrom`.
  // Salta lunedì (chiuso) e domenica (chiuso). Per "monthly" usa mese+1 ricorsivo,
  // per weekly/biweekly aggiunge intervalDays.
  // `weekday` opzionale (2=Mar … 6=Sab): se indicato, ogni occorrenza cade su quel
  // giorno della settimana. Altrimenti salta solo lunedì/domenica (chiuso).
  const generatePeriodicDates = (startFromDate, frequency, durationDays = 365, weekday = null) => {
    const intervalMap = { weekly: 7, biweekly: 14, monthly: 30 };
    const result = [];
    const limit = new Date(startFromDate);
    limit.setDate(limit.getDate() + durationDays);

    // Allinea una data: al giorno scelto (Mar-Sab) se fornito, altrimenti al primo
    // giorno di apertura (no lun/dom).
    const snap = (d) => {
      let safety = 0;
      if (weekday != null) {
        while (d.getDay() !== weekday && safety < 14) { d.setDate(d.getDate() + 1); safety++; }
      } else {
        while (d.getDay() === 0 || d.getDay() === 1) { d.setDate(d.getDate() + 1); if (++safety > 7) break; }
      }
      return d;
    };

    let current = snap(new Date(startFromDate));

    while (current <= limit) {
      result.push(new Date(current));
      const next = new Date(current);
      if (frequency === 'monthly') {
        next.setMonth(next.getMonth() + 1);
      } else {
        next.setDate(next.getDate() + (intervalMap[frequency] || 7));
      }
      current = snap(next);
    }
    return result;
  };

  const addPeriodicBooking = async (periodicBooking) => {
    const clientId   = periodicBooking.clientId || currentUser?.id || null;
    const clientName = periodicBooking.clientName || currentUser?.name || 'Ospite';
    const frequency  = periodicBooking.frequency || periodicBooking.periodType;
    const startDate  = periodicBooking.startDate ? new Date(periodicBooking.startDate) : new Date();
    // Inizio: almeno 3 giorni nel futuro per dare margine al cliente
    if (!periodicBooking.startDate) startDate.setDate(startDate.getDate() + 3);

    // 1 anno di occorrenze (su un giorno fisso della settimana se indicato)
    const weekday = (periodicBooking.weekday != null) ? Number(periodicBooking.weekday) : null;
    const dates = generatePeriodicDates(startDate, frequency, 365, weekday);
    if (dates.length === 0) {
      throw new Error('Impossibile generare le date della prenotazione periodica.');
    }

    // Data in formato locale YYYY-MM-DD (NO toISOString: la sera sposterebbe al giorno prima)
    const localDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    // Prepara le righe da inserire
    const rows = dates.map(d => ({
      client_name:        clientName,
      client_id:          clientId,
      service:            periodicBooking.service,
      date:               localDateStr(d),
      time:               periodicBooking.time,
      barber:             periodicBooking.barber,
      price:              periodicBooking.price,
      slots:              periodicBooking.slots || 1,
      status:             'confirmed',
      is_periodic:        true,
      periodic_frequency: frequency,
    }));

    // INSERT batch — se Supabase fallisce, salviamo comunque la "serie" sintetica in locale
    try {
      const result = await Promise.race([
        supabase.from('bookings').insert(rows).select(),
        new Promise((_, r) => setTimeout(() => r(new Error('sb_timeout')), 10000)),
      ]);
      const { data, error } = result;
      if (!error && data) {
        const mapped = data.map(mapBooking);
        setBookings(prev => [...mapped, ...prev]);
        // Refetch per ricostruire periodicBookings dalla nuova lista
        fetchBookings();
        return { active: true, count: mapped.length };
      }
      if (error) throw error;
    } catch (e) {
      console.warn('[addPeriodicBooking] errore insert batch:', e?.message);
      throw e;
    }
    return null;
  };

  // Cancella TUTTE le occorrenze future di una serie periodica per il cliente.
  // `seriesKey` può essere o la riga `series` ritornata da periodicBookings,
  // oppure { clientId, frequency, barber, service, time }.
  const cancelPeriodicSeries = async (series) => {
    const clientId  = series.clientId;
    const frequency = series.frequency;
    const barber    = series.barber;
    const service   = series.service;
    const time      = series.time;
    if (!clientId || !frequency) return false;

    const todayStr = new Date().toISOString().slice(0, 10);

    try {
      // Cancella sul DB tutte le occorrenze future di questa serie
      const { error } = await supabase
        .from('bookings')
        .update({ status: 'cancelled' })
        .eq('client_id', clientId)
        .eq('is_periodic', true)
        .eq('periodic_frequency', frequency)
        .eq('barber', barber)
        .eq('service', service)
        .eq('time', time)
        .gte('date', todayStr);
      if (error) throw error;
    } catch (e) {
      console.warn('[cancelPeriodicSeries] errore update DB:', e?.message);
    }

    // Aggiorna lo state locale
    setBookings(prev => prev.map(b => {
      if (!b.isPeriodic) return b;
      if (b.clientId !== clientId) return b;
      if (b.frequency !== frequency) return b;
      if (b.barber !== barber || b.service !== service || b.time !== time) return b;
      if (b.date < todayStr) return b;
      return { ...b, status: 'cancelled' };
    }));
    // Ricostruisce periodicBookings
    fetchBookings();
    return true;
  };

  const updateBookingStatus = async (bookingId, status) => {
    // .select() ritorna le righe modificate: 0 righe = RLS ha silenziosamente rifiutato l'update
    const { data, error } = await supabase.from('bookings').update({ status }).eq('id', bookingId).select();
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Permessi insufficienti: questa prenotazione non e\' modificabile dal tuo utente.');
    }
    setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, status } : b));
  };

  const cancelBooking = async (bookingId) => {
    const cancelled = bookings.find(b => b.id === bookingId);
    const { data, error } = await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', bookingId).select();
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Permessi insufficienti: questa prenotazione non e\' annullabile dal tuo utente.');
    }
    setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, status: 'cancelled' } : b));
    if (cancelled) {
      setNotifications(prev => [{
        id:         Date.now().toString(),
        type:       'cancellation',
        bookingId,
        clientName: cancelled.clientName,
        service:    cancelled.service,
        date:       cancelled.date,
        time:       cancelled.time,
        barber:     cancelled.barber,
        price:      cancelled.price,
        timestamp:  new Date().toISOString(),
        read:       false,
      }, ...prev]);

      // Se è l'admin a cancellare, recupera l'email del cliente dal profilo
      let clientEmail = currentUser?.email || '';
      if (isAdmin && cancelled.clientId) {
        try {
          const { data } = await supabase
            .from('profiles')
            .select('email')
            .eq('user_id', cancelled.clientId)
            .single();
          if (data?.email) clientEmail = data.email;
        } catch (_) {}
      }

      sendCancellationEmail({
        to_email:    clientEmail,
        client_name: cancelled.clientName,
        barber:      cancelled.barber,
        service:     cancelled.service,
        date:        cancelled.date,
        time:        cancelled.time,
      });
    }
  };

  const markNotificationRead = (notifId) => {
    setNotifications(prev => prev.map(n => n.id === notifId ? { ...n, read: true } : n));
  };

  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  const updateBooking = async (bookingId, updates) => {
    const up = {};
    if (updates.date)   up.date   = updates.date;
    if (updates.time)   up.time   = updates.time;
    if (updates.barber) up.barber = updates.barber;
    if (updates.status) up.status = updates.status;
    const { data, error } = await supabase.from('bookings').update(up).eq('id', bookingId).select();
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Permessi insufficienti: questa prenotazione non e\' modificabile dal tuo utente.');
    }
    setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, ...updates } : b));
  };

  // ─── BARBIERI ─────────────────────────────────────────────────────────────
  const setBarberVacation = async (barberId, onVacation) => {
    try { await supabase.from('barbers').update({ on_vacation: onVacation }).eq('id', barberId); } catch (_) {}
    setBarbers(prev => prev.map(b => b.id === barberId ? { ...b, onVacation } : b));
  };

  const updateBarberPhoto = async (barberId, photoUri) => {
    try { await supabase.from('barbers').update({ photo_url: photoUri }).eq('id', barberId); } catch (_) {}
    setBarbers(prev => prev.map(b => b.id === barberId ? { ...b, photoOverride: photoUri } : b));
  };

  const addNotification = (userId, message) => {
    const notif = { id: Date.now().toString(), userId, message, timestamp: new Date().toISOString(), read: false };
    setNotifications(prev => [notif, ...prev]);
    return notif;
  };

  const incrementPageViews = () => setPageViews(prev => prev + 1);

  // ─── RUBRICA CLIENTI (solo admin) ─────────────────────────────────────────
  // Unisce i clienti-app (tabella profiles) + i clienti walk-in/telefonici
  // (tabella clients, inseriti a mano dal barbiere). Dedup per telefono/email.
  const fetchClients = async () => {
    try {
      const [profRes, cliRes] = await Promise.all([
        Promise.race([
          supabase.from('profiles').select('user_id, name, email, phone, created_at').order('name', { ascending: true }),
          new Promise((_, r) => setTimeout(() => r(new Error('clients_timeout')), 6000)),
        ]).catch(() => ({ data: [] })),
        Promise.race([
          supabase.from('clients').select('id, name, email, phone, source, created_at').order('name', { ascending: true }),
          new Promise((_, r) => setTimeout(() => r(new Error('clients_timeout')), 6000)),
        ]).catch(() => ({ data: [] })),
      ]);

      const appClients = (Array.isArray(profRes?.data) ? profRes.data : []).map(c => ({
        id:        c.user_id,
        name:      c.name || (c.email || '').split('@')[0] || 'Senza nome',
        email:     c.email || '',
        phone:     c.phone || '',
        source:    'app',
        createdAt: c.created_at || null,
      }));

      const walkinClients = (Array.isArray(cliRes?.data) ? cliRes.data : []).map(c => ({
        id:        c.id,
        name:      c.name || 'Senza nome',
        email:     c.email || '',
        phone:     c.phone || '',
        source:    c.source || 'walkin',
        createdAt: c.created_at || null,
      }));

      // Dedup: un walk-in che coincide (telefono o email) con un cliente-app viene scartato
      const norm = (s) => (s || '').replace(/[^\d]/g, '');
      const appKeys = new Set();
      appClients.forEach(c => {
        if (c.phone) appKeys.add('p' + norm(c.phone));
        if (c.email) appKeys.add('e' + c.email.toLowerCase());
      });
      const walkinDedup = walkinClients.filter(c => {
        if (c.phone && appKeys.has('p' + norm(c.phone))) return false;
        if (c.email && appKeys.has('e' + c.email.toLowerCase())) return false;
        return true;
      });

      const merged = [...appClients, ...walkinDedup].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'it')
      );
      setClients(merged);
    } catch (e) {
      // silenzioso: la tab clienti mostrerà fallback
    }
  };

  // Crea un cliente walk-in/telefonico nella rubrica. Ritorna { id, name, phone, email }.
  // Se esiste già un walk-in con lo stesso telefono, lo riusa invece di duplicarlo.
  const addClient = async ({ name, phone = '', email = '', source = 'walkin' }) => {
    const cleanName = (name || '').trim();
    if (!cleanName) throw new Error('Il nome del cliente è obbligatorio.');
    const norm = (s) => (s || '').replace(/[^\d]/g, '');

    // Riusa un cliente esistente con stesso telefono (evita duplicati in rubrica)
    if (phone) {
      const existing = (clients || []).find(c => c.phone && norm(c.phone) === norm(phone));
      if (existing && existing.source !== 'app') return existing;
    }

    try {
      const { data, error } = await Promise.race([
        supabase.from('clients').insert({
          name:   cleanName,
          phone:  (phone || '').trim(),
          email:  (email || '').trim().toLowerCase(),
          source,
        }).select().single(),
        new Promise((_, r) => setTimeout(() => r(new Error('sb_timeout')), 6000)),
      ]);
      if (error) throw error;
      const nc = {
        id: data.id, name: data.name, phone: data.phone || '',
        email: data.email || '', source: data.source || 'walkin',
        createdAt: data.created_at || null,
      };
      setClients(prev => [nc, ...prev].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it')));
      return nc;
    } catch (e) {
      // Fallback locale: anche se l'insert fallisce, restituiamo un cliente effimero
      return { id: `local-${Date.now()}`, name: cleanName, phone, email, source };
    }
  };

  // L'ADMIN prenota per conto di un cliente (telefonata / walk-in).
  // client_id resta NULL (non è l'admin!): il cliente è identificato da nome+telefono
  // e collegato alla rubrica tramite client_ref. Stato 'confirmed' (l'ha preso il barbiere).
  const addBookingAdmin = async (booking) => {
    // Se non è collegato a un cliente di rubrica esistente, lo crea (popola la rubrica)
    let clientRef = booking.clientRef || null;
    if (!clientRef && booking.clientName) {
      try {
        const c = await addClient({
          name:  booking.clientName,
          phone: booking.clientPhone || '',
          email: booking.clientEmail || '',
          source: 'walkin',
        });
        if (c?.id && !String(c.id).startsWith('local-')) clientRef = c.id;
      } catch (_) {}
    }

    const result = await insertBookingWithFallback({
      client_name:  booking.clientName,
      client_id:    null,
      client_ref:   clientRef,
      client_phone: booking.clientPhone || '',
      client_email: booking.clientEmail || '',
      service:      booking.service,
      date:         booking.date,
      time:         booking.time,
      barber:       booking.barber,
      price:        booking.price,
      slots:        booking.slots ?? 1,
      status:       'confirmed',
      is_periodic:  false,
      // 'manual' = barbiere prenota per un cliente registrato in app;
      // 'walkin' = cliente senza app (telefono / passaggio in negozio)
      source:       booking.source || 'walkin',
    });
    const { data, error } = result;
    if (error) throw error;
    const nb = mapBooking(data);
    setBookings(prev => [nb, ...prev]);
    // Email di conferma se il cliente ha lasciato un indirizzo
    if (booking.clientEmail) {
      sendBookingEmail({
        to_email:    booking.clientEmail,
        client_name: booking.clientName,
        barber:      booking.barber,
        service:     booking.service,
        date:        booking.date,
        time:        booking.time,
        price:       booking.price,
      });
    }
    return nb;
  };

  // ─── LISTA D'ATTESA (il cliente si mette in coda) ─────────────────────────
  // Inserisce il cliente corrente nella tabella waiting_queue. Il barbiere la vede
  // nel pannello (Agenda → Coda) e lo avvisa quando si libera un posto.
  const addToWaitingQueue = async ({ service = '', barber = '', note = '' } = {}) => {
    const { data: { session } } = await supabase.auth.getSession();
    const uid = session?.user?.id || null;
    if (!uid) throw new Error('Devi effettuare l\'accesso per metterti in lista d\'attesa.');
    const { error } = await supabase.from('waiting_queue').insert({
      client_id: uid,
      name:    currentUser?.name || 'Cliente',
      phone:   currentUser?.phone || '',
      service, barber, note,
      status:  'waiting',
    });
    if (error) throw error;
    return true;
  };

  // ─── GRADIMENTO APP (rating 1–5) ──────────────────────────────────────────
  // Salva/aggiorna il voto dell'utente corrente (upsert su user_id).
  const submitAppRating = async (rating) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const uid = session?.user?.id;
      if (!uid) return false;
      await supabase.from('app_ratings').upsert(
        { user_id: uid, rating, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      );
      return true;
    } catch (_) { return false; }
  };

  // Aggregato per le statistiche admin: { count, avg, dist: {1..5} }
  const fetchAppRatingStats = async () => {
    try {
      const { data, error } = await Promise.race([
        supabase.from('app_ratings').select('rating'),
        new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 6000)),
      ]);
      if (error || !Array.isArray(data)) return { count: 0, avg: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
      const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      let sum = 0;
      data.forEach(r => { if (r.rating >= 1 && r.rating <= 5) { dist[r.rating]++; sum += r.rating; } });
      const count = data.length;
      return { count, avg: count ? +(sum / count).toFixed(1) : 0, dist };
    } catch (_) {
      return { count: 0, avg: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
    }
  };

  // Barbieri con lo stato ferie applicato dalle impostazioni (periodo from/to)
  const today = new Date().toISOString().slice(0, 10);
  const barbersWithVacation = barbers.map(b => {
    const v = barberVacations[String(b.id)];
    const active = v && (!v.to || v.to >= today);
    return active
      ? { ...b, onVacation: true, vacationFrom: v.from || null, vacationTo: v.to || null }
      : { ...b, onVacation: b.onVacation || false, vacationFrom: null, vacationTo: null };
  });

  return (
    <AppContext.Provider value={{
      isLoggedIn, isAdmin, currentUser, loading,
      bookings, periodicBookings, users, clients, barbers: barbersWithVacation, notifications, pageViews,
      loginAdmin, loginUser, registerUser, logout,
      addBooking, addPeriodicBooking, addBookingAdmin, addClient,
      hasActivePeriodic, cancelPeriodicSeries,
      updateBookingStatus, cancelBooking, updateBooking,
      setBarberVacation, updateBarberPhoto,
      addNotification, markNotificationRead, markAllNotificationsRead,
      incrementPageViews, fetchBookings, fetchBusySlots, fetchClients,
      announcements, fetchAnnouncements,
      features, fetchAppSettings, salonInfo,
      adminTheme, toggleAdminTheme,
      // Alias globali: il tema vale per TUTTA l'app (non solo admin)
      theme: adminTheme, toggleTheme: toggleAdminTheme,
      submitAppRating, fetchAppRatingStats,
      addToWaitingQueue,
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
};
