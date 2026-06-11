import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet,
  Platform, KeyboardAvoidingView, ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../context/AppContext';
import { getPalette } from '../theme';
import { parseBookingText, displayBarberName } from '../utils/bookingNLU';
import {
  mergeState, nextStep, advanceSearch, isAffirmative, isAlternative, formatDayWithDate,
  isDateQuestion, isAvailabilityQuestion, answerDateQuestion, answerAvailabilityQuestion,
} from '../utils/bookingAssistant';

const QUICK = [
  'Taglio domani mattina',
  'Taglio e barba sabato con Arcangelo',
  'Prima disponibilità',
];

let msgId = 0;
const mkMsg = (role, text) => ({ id: `m${++msgId}`, role, text });

export default function AIBookingScreen({ navigation }) {
  const { currentUser, bookings, barbers, addBooking, fetchBookings, theme, toggleTheme } = useApp();
  const c = getPalette(theme);
  const heroColors = c.isDark ? ['#0A0A0A', '#1A1209'] : ['#FBFAF7', '#F1E9D8'];

  const greeting = `Ciao${currentUser?.name ? ` ${currentUser.name.split(' ')[0]}` : ''}! Sono l'assistente di The Hair Studio. Dimmi di cosa hai bisogno — per esempio: «Taglio e barba sabato pomeriggio con Angelo». Puoi anche premere 🎙️ e parlare.`;

  const [messages, setMessages] = useState([mkMsg('assistant', greeting)]);
  const [convo, setConvo]       = useState({});
  const [phase, setPhase]       = useState('start');
  const [proposal, setProposal] = useState(null);
  const [input, setInput]       = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy]         = useState(false);
  const [showQuick, setShowQuick] = useState(true);

  const scrollRef = useRef(null);
  const recognitionRef = useRef(null);
  const convoRef = useRef(convo);
  const phaseRef = useRef(phase);
  const proposalRef = useRef(proposal);
  useEffect(() => { convoRef.current = convo; }, [convo]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { proposalRef.current = proposal; }, [proposal]);

  const pushAssistant = (text) => setMessages(prev => [...prev, mkMsg('assistant', text)]);
  const pushUser      = (text) => setMessages(prev => [...prev, mkMsg('user', text)]);

  useEffect(() => {
    scrollRef.current?.scrollToEnd?.({ animated: true });
  }, [messages]);

  const ctx = { bookings, barbers, now: new Date() };

  const confirmBooking = useCallback(async (prop) => {
    setBusy(true);
    try {
      const booking = {
        clientName: convoRef.current.name || currentUser?.name || 'Ospite',
        clientId:   currentUser?.id || null,
        service:    prop.service.name,
        date:       prop.dateStr,
        time:       prop.time,
        barber:     prop.barberName,
        price:      prop.price,
        slots:      prop.slots ?? 1,
        source:     'ai', // prenotazione fatta tramite assistente AI
      };
      await Promise.race([
        addBooking(booking),
        new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 12000)),
      ]);
      fetchBookings?.(); // assicura che compaia subito tra "Le mie prenotazioni"
      const day = formatDayWithDate(prop.date, new Date());
      pushAssistant(`✓ Prenotazione inviata!\n${prop.service.name} con ${displayBarberName(prop.barberName)}, ${day} alle ${prop.time} · €${prop.price}.\nÈ in attesa di conferma del barbiere: la trovi subito in "Le mie prenotazioni". Riceverai l'email quando viene accettata. ✂️`);
      setPhase('confirmed');
      setProposal(null);
    } catch (e) {
      const msg = e?.message === 'timeout'
        ? 'La conferma sta impiegando troppo. Controlla la connessione e riprova.'
        : (e?.message || 'Non sono riuscito a completare la prenotazione.');
      pushAssistant(`⚠️ ${msg}`);
    } finally {
      setBusy(false);
    }
  }, [addBooking, currentUser]);

  const handleSend = useCallback((rawText) => {
    const text = (rawText ?? input).trim();
    if (!text || busy) return;
    setInput('');
    setShowQuick(false);
    pushUser(text);

    const parsed = parseBookingText(text, new Date());
    const hasNewConstraint = !!(parsed.service || parsed.barber || parsed.date || parsed.period || parsed.time);
    const curPhase = phaseRef.current;
    const curProposal = proposalRef.current;

    // ── In fase di proposta: interpretare conferma / rifiuto / modifica ──
    if (curPhase === 'propose' && curProposal) {
      // Regola 3 — rispondere alle domande PRIMA di insistere sulla conferma
      if (isDateQuestion(text) && !isAffirmative(text)) {
        pushAssistant(answerDateQuestion(curProposal, new Date()));
        return;
      }
      if (parsed.time && isAvailabilityQuestion(text)) {
        const { reply, newProposal } = answerAvailabilityQuestion(parsed.time, curProposal, ctx);
        pushAssistant(reply);
        if (newProposal) setProposal(newProposal);
        return;
      }
      if (isAffirmative(text) && !hasNewConstraint) {
        confirmBooking(curProposal);
        return;
      }
      if (isAlternative(text) && !hasNewConstraint) {
        const advanced = advanceSearch(convoRef.current, curProposal);
        const step = nextStep(advanced, ctx);
        setConvo(advanced);
        applyStep(step);
        return;
      }
      if (hasNewConstraint) {
        let merged = mergeState(convoRef.current, parsed);
        if (/altro barbiere|altri barbieri|chiunque|indifferente/i.test(text)) merged = { ...merged, barber: null, barberName: null };
        const step = nextStep(merged, ctx);
        setConvo(merged);
        applyStep(step);
        return;
      }
      // risposta ambigua → ribadisci la proposta puntando alla conferma
      pushAssistant(`Fammi sapere: confermo ${curProposal.service.name} con ${displayBarberName(curProposal.barberName)} ${formatDayLabel(curProposal.date, new Date())} alle ${curProposal.time}? Rispondi "sì" per prenotare, oppure dimmi cosa cambiare.`);
      return;
    }

    // ── Raccolta / dead-end ──
    let merged = mergeState(convoRef.current, parsed);
    if (/altro barbiere|altri barbieri|chiunque|indifferente/i.test(text)) merged = { ...merged, barber: null, barberName: null };
    const step = nextStep(merged, ctx);
    setConvo(merged);
    applyStep(step);
  }, [input, busy, bookings, barbers, confirmBooking]);

  const applyStep = (step) => {
    setPhase(step.phase);
    setProposal(step.proposal);
    pushAssistant(step.reply);
  };

  // ── Voce (Web Speech API) ───────────────────────────────────────────────
  const toggleListening = () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      pushAssistant('🎙️ La dettatura vocale è disponibile sulla versione web/app installata.');
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      pushAssistant('🎙️ Il tuo browser non supporta la dettatura vocale. Scrivi pure la richiesta.');
      return;
    }
    if (listening) { try { recognitionRef.current?.stop(); } catch (_) {} return; }

    const rec = new SR();
    rec.lang = 'it-IT';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const txt = e?.results?.[0]?.[0]?.transcript || '';
      if (txt) { setInput(txt); setTimeout(() => handleSend(txt), 50); }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try { rec.start(); } catch (_) { setListening(false); }
  };

  useEffect(() => () => { try { recognitionRef.current?.stop(); } catch (_) {} }, []);

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: c.bg1 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header */}
      <LinearGradient colors={heroColors} style={styles.header}>
        <TouchableOpacity onPress={() => navigation.navigate('Home')} style={styles.backBtn}>
          <Text style={styles.backIcon}>‹</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: c.textPrimary }]}>Assistente AI</Text>
          <Text style={styles.headerSub}>Prenota parlando o scrivendo</Text>
        </View>
        <TouchableOpacity onPress={toggleTheme} style={[styles.themeBtn, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={styles.themeBtnIcon}>{c.isDark ? '☀️' : '🌙'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => navigation.navigate('Booking')} style={[styles.manualBtn, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[styles.manualText, { color: c.textSecondary }]}>Manuale</Text>
        </TouchableOpacity>
      </LinearGradient>

      {/* Messaggi */}
      <ScrollView
        ref={scrollRef}
        style={styles.messages}
        contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd?.({ animated: true })}
      >
        {messages.map((m) => (
          <View key={m.id} style={[styles.bubbleRow, m.role === 'user' ? styles.rowRight : styles.rowLeft]}>
            {m.role === 'assistant' && <Text style={styles.botAvatar}>✂️</Text>}
            <View style={[styles.bubble, m.role === 'user' ? styles.bubbleUser : [styles.bubbleBot, { backgroundColor: c.surface, borderColor: c.goldBorder }]]}>
              <Text style={[styles.bubbleText, { color: c.textPrimary }, m.role === 'user' && styles.bubbleTextUser]}>{m.text}</Text>
            </View>
          </View>
        ))}

        {phase === 'propose' && proposal && !busy && (
          <View style={styles.confirmRow}>
            <TouchableOpacity style={styles.confirmBtn} onPress={() => confirmBooking(proposal)}>
              <Text style={styles.confirmTxt}>✓ Conferma · €{proposal.price}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.altBtn} onPress={() => handleSend('un altro orario')}>
              <Text style={styles.altTxt}>Altra opzione</Text>
            </TouchableOpacity>
          </View>
        )}

        {phase === 'confirmed' && (
          <View style={styles.confirmRow}>
            <TouchableOpacity style={styles.confirmBtn} onPress={() => navigation.navigate('Profile')}>
              <Text style={styles.confirmTxt}>Le mie prenotazioni</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.altBtn} onPress={() => {
              setConvo({}); setPhase('start'); setProposal(null); setShowQuick(true);
              pushAssistant('Vuoi prenotare un altro appuntamento? Dimmi pure.');
            }}>
              <Text style={styles.altTxt}>Nuova</Text>
            </TouchableOpacity>
          </View>
        )}

        {busy && (
          <View style={[styles.bubbleRow, styles.rowLeft]}>
            <Text style={styles.botAvatar}>✂️</Text>
            <View style={[styles.bubble, styles.bubbleBot]}>
              <ActivityIndicator color="#C9A84C" size="small" />
            </View>
          </View>
        )}
      </ScrollView>

      {/* Quick chips */}
      {showQuick && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickWrap} contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}>
          {QUICK.map((q) => (
            <TouchableOpacity key={q} style={styles.quickChip} onPress={() => handleSend(q)}>
              <Text style={styles.quickTxt}>{q}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Input bar */}
      <View style={[styles.inputBar, { backgroundColor: c.bg0, borderTopColor: c.border }]}>
        <TouchableOpacity
          style={[styles.micBtn, listening && styles.micBtnActive]}
          onPress={toggleListening}
        >
          <Text style={styles.micIcon}>{listening ? '⏺' : '🎙️'}</Text>
        </TouchableOpacity>
        <TextInput
          style={[styles.input, { backgroundColor: c.surface, color: c.textPrimary, borderColor: c.border }]}
          placeholder={listening ? 'Sto ascoltando…' : 'Scrivi la tua richiesta…'}
          placeholderTextColor={c.textMuted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => handleSend()}
          returnKeyType="send"
          editable={!busy}
        />
        <TouchableOpacity style={styles.sendBtn} onPress={() => handleSend()} disabled={busy}>
          <Text style={styles.sendIcon}>➤</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F0F0F' },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingTop: 50, paddingBottom: 16, paddingHorizontal: 14,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  backIcon: { color: '#C9A84C', fontSize: 30, fontWeight: '300', marginTop: -4 },
  headerTitle: { color: '#FFFFFF', fontWeight: '900', fontSize: 18 },
  headerSub: { color: 'rgba(201,168,76,0.8)', fontSize: 11, marginTop: 1 },
  manualBtn: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  manualText: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700' },
  themeBtn: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1,
  },
  themeBtnIcon: { fontSize: 16 },

  messages: { flex: 1 },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 12, gap: 6 },
  rowLeft: { justifyContent: 'flex-start' },
  rowRight: { justifyContent: 'flex-end' },
  botAvatar: { fontSize: 18, marginBottom: 2 },
  bubble: { maxWidth: '80%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleBot: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.18)',
    borderBottomLeftRadius: 4,
  },
  bubbleUser: {
    backgroundColor: '#C9A84C',
    borderBottomRightRadius: 4,
  },
  bubbleText: { color: 'rgba(255,255,255,0.92)', fontSize: 14, lineHeight: 20 },
  bubbleTextUser: { color: '#1a1a1a', fontWeight: '600' },

  confirmRow: { flexDirection: 'row', gap: 10, marginLeft: 24, marginBottom: 14 },
  confirmBtn: {
    backgroundColor: '#C9A84C', borderRadius: 12,
    paddingHorizontal: 18, paddingVertical: 12,
  },
  confirmTxt: { color: '#1a1a1a', fontWeight: '900', fontSize: 14 },
  altBtn: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  altTxt: { color: 'rgba(255,255,255,0.8)', fontWeight: '700', fontSize: 14 },

  quickWrap: { maxHeight: 48, marginBottom: 6 },
  quickChip: {
    backgroundColor: 'rgba(201,168,76,0.12)', borderRadius: 18,
    paddingHorizontal: 14, paddingVertical: 9,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.3)',
  },
  quickTxt: { color: '#C9A84C', fontSize: 13, fontWeight: '600' },

  inputBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, paddingVertical: 10,
    backgroundColor: '#0A0A0A',
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)',
  },
  micBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(201,168,76,0.14)',
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.35)',
    alignItems: 'center', justifyContent: 'center',
  },
  micBtnActive: { backgroundColor: '#e74c3c', borderColor: '#e74c3c' },
  micIcon: { fontSize: 18 },
  input: {
    flex: 1, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 16, color: '#fff', fontSize: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#C9A84C',
    alignItems: 'center', justifyContent: 'center',
  },
  sendIcon: { color: '#1a1a1a', fontSize: 18, fontWeight: '900' },
});
