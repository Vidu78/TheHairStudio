import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator,
  StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../context/AppContext';
import { SERVICES } from '../data/appData';

// ⚠️ Inserisci la tua API key Anthropic (https://console.anthropic.com)
const ANTHROPIC_API_KEY = 'INSERISCI_QUI_LA_TUA_API_KEY';

const TIMES = [
  '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '15:00', '15:30', '16:00', '16:30', '17:00',
  '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30',
];

const DAYS_IT = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const MONTHS_IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

function currentDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateIT(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return `${DAYS_IT[d.getDay()]} ${d.getDate()} ${MONTHS_IT[d.getMonth()]}`;
}

function getNextDates(count = 14) {
  const dates = [];
  const now = new Date();
  for (let i = 1; i <= count + 14; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    if (d.getDay() !== 0 && d.getDay() !== 1) {
      const y = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      dates.push(`${y}-${mo}-${dd}`);
      if (dates.length >= count) break;
    }
  }
  return dates;
}

function computeAvailableSlots(bookings, barberName, dateStr, service) {
  const realBooked = new Set();
  bookings
    .filter(b => b.barber === barberName && b.date === dateStr && b.status !== 'cancelled')
    .forEach(b => {
      const svc = SERVICES.find(s => s.name === b.service);
      const slots = svc ? (svc.slots ?? 1) : (b.slots ?? 1);
      if (slots === 0) return;
      const idx = TIMES.indexOf(b.time);
      if (idx >= 0) {
        for (let i = 0; i < slots; i++) {
          if (TIMES[idx + i]) realBooked.add(TIMES[idx + i]);
        }
      }
    });

  const unavailable = new Set();
  if (service) {
    const newSlots = service.slots ?? 1;
    if (newSlots > 0) {
      TIMES.forEach((t, idx) => {
        for (let i = 1; i < newSlots; i++) {
          if (!TIMES[idx + i]) unavailable.add(t);
        }
      });
      if (newSlots > 1) unavailable.add('12:30');
    }
  }

  return TIMES.filter(t => !realBooked.has(t) && !unavailable.has(t));
}

const AI_TOOLS = [
  {
    name: 'cerca_disponibilita',
    description: 'Cerca gli orari liberi per un barbiere, data e servizio. OBBLIGATORIO usarlo prima di suggerire qualsiasi orario specifico al cliente.',
    input_schema: {
      type: 'object',
      properties: {
        barbiere: {
          type: 'string',
          description: 'Nome barbiere: Angelo, Pietro o Domenico',
        },
        data: {
          type: 'string',
          description: 'Data formato YYYY-MM-DD. Usa solo date nelle prossime date disponibili fornite nel system prompt.',
        },
        servizio_id: {
          type: 'string',
          description: 'ID del servizio: 1=Taglio, 2=Taglio+Barba, 3=Taglio+Shampoo, 4=Taglio+Barba+Shampoo, 5=Barba Classica, 6=Barba Modellata',
        },
      },
      required: ['barbiere', 'data', 'servizio_id'],
    },
  },
  {
    name: 'proponi_prenotazione',
    description: 'Mostra al cliente una scheda di conferma con i dettagli dell\'appuntamento. Usare SOLO dopo aver verificato la disponibilità con cerca_disponibilita e confermato che lo slot è libero.',
    input_schema: {
      type: 'object',
      properties: {
        barbiere: { type: 'string', description: 'Nome esatto del barbiere' },
        servizio_id: { type: 'string', description: 'ID del servizio scelto' },
        data: { type: 'string', description: 'Data formato YYYY-MM-DD' },
        orario: { type: 'string', description: 'Orario nel formato HH:MM (es. 09:30)' },
      },
      required: ['barbiere', 'servizio_id', 'data', 'orario'],
    },
  },
];

function buildSystemPrompt(barbers, userName) {
  const today = new Date();
  const todayStr = currentDateStr();
  const dayName = DAYS_IT[today.getDay()];
  const nextDates = getNextDates(10);
  const available = barbers.filter(b => !b.onVacation);
  const onVacation = barbers.filter(b => b.onVacation);

  return `Sei l'assistente prenotazioni AI de The Hair Studio, barberia a Noci (BA).
Il tuo unico obiettivo è aiutare ${userName || 'il cliente'} a trovare uno slot libero e prenotare un appuntamento.

📅 OGGI: ${todayStr} (${dayName})

✂️ BARBIERI DISPONIBILI:
${available.length ? available.map(b => `- ${b.name} (${b.role}) — ${b.speciality}`).join('\n') : 'Nessun barbiere disponibile al momento.'}
${onVacation.length ? '\n❌ IN FERIE (non prenotabili):\n' + onVacation.map(b => `- ${b.name}`).join('\n') : ''}

💰 SERVIZI (ID | Nome | Durata | Prezzo):
${SERVICES.map(s => `- ${s.id} | ${s.name} ${s.emoji || ''} | ${s.duration} min | €${s.price}`).join('\n')}

🕐 ORARI SALONE:
- Mar–Ven: 08:30–13:00 e 15:00–21:00
- Sabato: 08:30–20:30
- Lunedì e Domenica: CHIUSO

📆 PROSSIME DATE DISPONIBILI:
${nextDates.join(' · ')}

⚙️ ISTRUZIONI OPERATIVE:
1. Usa cerca_disponibilita SEMPRE prima di suggerire un orario specifico
2. Se uno slot è pieno, prova automaticamente un altro barbiere e/o un'altra data (max 3 alternative)
3. Appena trovi uno slot libero confermato, usa proponi_prenotazione
4. Parla SEMPRE in italiano, tono amichevole e professionale
5. Se il cliente non specifica il barbiere, inizia con Angelo
6. Non inventare mai disponibilità: fidarsi solo dell'output di cerca_disponibilita`;
}

const QUICK_REPLIES = [
  '✂️ Taglio',
  '✂️💈 Taglio + Barba',
  '📅 Prima data disponibile',
  '⭐ Voglio Angelo',
];

export default function AIAgentScreen() {
  const { bookings, barbers, currentUser, addBooking } = useApp();

  const welcomeText = `Ciao${currentUser?.name ? ' ' + currentUser.name : ''}! 👋 Sono l'assistente AI de **The Hair Studio**.\n\nConsulto il calendario in tempo reale e trovo il momento giusto per te. Che servizio hai in mente?`;

  const [messages, setMessages] = useState([
    { id: '0', role: 'assistant', content: welcomeText },
  ]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingBooking, setPendingBooking] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(true);

  const scrollRef = useRef(null);
  const apiHistoryRef = useRef([]);
  const bookingsRef = useRef(bookings);
  const barbersRef = useRef(barbers);

  useEffect(() => { bookingsRef.current = bookings; }, [bookings]);
  useEffect(() => { barbersRef.current = barbers; }, [barbers]);

  function scrollToBottom() {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  }

  function pushMessage(role, content) {
    setMessages(prev => [...prev, { id: Date.now().toString() + Math.random(), role, content }]);
    scrollToBottom();
  }

  function executeTool(toolName, toolInput) {
    const bks = bookingsRef.current;
    const brs = barbersRef.current;

    if (toolName === 'cerca_disponibilita') {
      const { barbiere, data, servizio_id } = toolInput;
      const service = SERVICES.find(s => s.id === String(servizio_id));
      if (!service) {
        return JSON.stringify({ errore: 'ID servizio non valido', validi: SERVICES.map(s => `${s.id}=${s.name}`).join(', ') });
      }
      const barber = brs.find(b => b.name.toLowerCase() === (barbiere || '').toLowerCase());
      if (!barber) {
        return JSON.stringify({ errore: 'Barbiere non trovato', disponibili: brs.filter(b => !b.onVacation).map(b => b.name).join(', ') });
      }
      if (barber.onVacation) {
        return JSON.stringify({ errore: `${barber.name} è in ferie, scegli un altro barbiere` });
      }
      const d = new Date(data + 'T00:00:00');
      if (isNaN(d.getTime())) return JSON.stringify({ errore: 'Data non valida, usa formato YYYY-MM-DD' });
      const dow = d.getDay();
      if (dow === 0) return JSON.stringify({ errore: 'Domenica: salone chiuso' });
      if (dow === 1) return JSON.stringify({ errore: 'Lunedì: salone chiuso' });

      const slots = computeAvailableSlots(bks, barber.name, data, service);
      return JSON.stringify({
        barbiere: barber.name,
        data,
        giorno: formatDateIT(data),
        servizio: service.name,
        durata_min: service.duration,
        prezzo_eur: service.price,
        orari_liberi: slots,
        totale_liberi: slots.length,
      });
    }

    if (toolName === 'proponi_prenotazione') {
      const { barbiere, servizio_id, data, orario } = toolInput;
      const service = SERVICES.find(s => s.id === String(servizio_id));
      const barber = brs.find(b => b.name.toLowerCase() === (barbiere || '').toLowerCase());
      if (!service || !barber) {
        return JSON.stringify({ errore: 'Barbiere o servizio non valido' });
      }
      const slots = computeAvailableSlots(bks, barber.name, data, service);
      if (!slots.includes(orario)) {
        return JSON.stringify({ errore: `Orario ${orario} non più disponibile`, orari_liberi: slots });
      }
      setPendingBooking({ barber, service, data, orario });
      scrollToBottom();
      return JSON.stringify({ stato: 'scheda_mostrata', messaggio: 'Scheda di conferma mostrata al cliente' });
    }

    return JSON.stringify({ errore: 'Tool sconosciuto' });
  }

  async function sendMessage(textOverride) {
    const text = (textOverride ?? inputText).trim();
    if (!text || loading) return;

    setInputText('');
    setShowQuickReplies(false);
    pushMessage('user', text);

    const newHistory = [...apiHistoryRef.current, { role: 'user', content: text }];
    apiHistoryRef.current = newHistory;
    setLoading(true);

    try {
      if (!ANTHROPIC_API_KEY || ANTHROPIC_API_KEY.startsWith('INSERISCI')) {
        pushMessage('assistant', '⚠️ API key Anthropic non configurata.\n\nAggiungi la tua API key nella costante ANTHROPIC_API_KEY in src/screens/AIAgentScreen.js per attivare l\'assistente.');
        return;
      }

      let msgs = [...newHistory];
      const systemPrompt = buildSystemPrompt(barbersRef.current, currentUser?.name);
      let continueLoop = true;

      while (continueLoop) {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: 'claude-haiku-4-5-20251001',
            max_tokens: 1024,
            system: systemPrompt,
            messages: msgs,
            tools: AI_TOOLS,
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err?.error?.message || `Errore API (${res.status})`);
        }

        const data = await res.json();
        msgs = [...msgs, { role: 'assistant', content: data.content }];

        const textBlocks = data.content
          .filter(c => c.type === 'text')
          .map(c => c.text)
          .join('\n')
          .trim();
        if (textBlocks) pushMessage('assistant', textBlocks);

        if (data.stop_reason === 'end_turn') {
          continueLoop = false;
        } else if (data.stop_reason === 'tool_use') {
          const toolResults = data.content
            .filter(c => c.type === 'tool_use')
            .map(block => ({
              type: 'tool_result',
              tool_use_id: block.id,
              content: executeTool(block.name, block.input),
            }));
          msgs = [...msgs, { role: 'user', content: toolResults }];
        } else {
          continueLoop = false;
        }
      }

      apiHistoryRef.current = msgs;
    } catch (e) {
      pushMessage('assistant', `❌ ${e.message || 'Errore di rete. Controlla la connessione e riprova.'}`);
    } finally {
      setLoading(false);
    }
  }

  async function confirmBooking() {
    if (!pendingBooking || confirming) return;
    setConfirming(true);
    try {
      const { barber, service, data, orario } = pendingBooking;
      await addBooking({
        clientName: currentUser.name,
        clientId: currentUser.id,
        service: service.name,
        date: data,
        time: orario,
        barber: barber.name,
        price: service.price,
        slots: service.slots,
        isPeriodic: false,
      });
      setPendingBooking(null);
      pushMessage('assistant', `✅ Prenotato con successo!\n\n📅 ${formatDateIT(data)}\n⏰ ${orario}\n💈 ${barber.name} — ${service.name}\n💰 €${service.price}\n\nA presto! Il salone ti aspetta.`);
      apiHistoryRef.current = [];
    } catch (e) {
      pushMessage('assistant', `❌ Prenotazione non riuscita: ${e.message || 'Riprova tra poco.'}`);
    } finally {
      setConfirming(false);
    }
  }

  function cancelPending() {
    setPendingBooking(null);
    pushMessage('assistant', 'Nessun problema! Dimmi se preferisci un\'altra data, orario o barbiere.');
  }

  const apiKeyMissing = !ANTHROPIC_API_KEY || ANTHROPIC_API_KEY.startsWith('INSERISCI');

  return (
    <View style={s.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0A0A0A" />

      <LinearGradient colors={['#1a1208', '#0D0D0D']} style={s.header}>
        <Text style={s.headerTitle}>🤖 Assistente AI</Text>
        <Text style={s.headerSub}>Prenota con l'intelligenza artificiale</Text>
      </LinearGradient>

      {apiKeyMissing && (
        <View style={s.apiWarning}>
          <Text style={s.apiWarningText}>⚠️ API key Anthropic non configurata — l'assistente non è attivo</Text>
        </View>
      )}

      <KeyboardAvoidingView
        style={s.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <ScrollView
          ref={scrollRef}
          style={s.msgList}
          contentContainerStyle={s.msgListContent}
          onContentSizeChange={scrollToBottom}
          keyboardShouldPersistTaps="handled"
        >
          {messages.map(msg => (
            <View
              key={msg.id}
              style={[s.bubble, msg.role === 'user' ? s.bubbleUser : s.bubbleAgent]}
            >
              {msg.role === 'assistant' && (
                <Text style={s.agentLabel}>🤖 Assistente</Text>
              )}
              <Text style={[s.bubbleText, msg.role === 'user' ? s.textUser : s.textAgent]}>
                {msg.content}
              </Text>
            </View>
          ))}

          {showQuickReplies && messages.length === 1 && (
            <View style={s.quickReplies}>
              {QUICK_REPLIES.map(qr => (
                <TouchableOpacity key={qr} style={s.quickChip} onPress={() => sendMessage(qr)}>
                  <Text style={s.quickChipText}>{qr}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {pendingBooking && (
            <View style={s.cardWrap}>
              <LinearGradient colors={['#1c1508', '#111008']} style={s.card}>
                <Text style={s.cardTitle}>📅 Proposta di Prenotazione</Text>
                {[
                  ['Barbiere', pendingBooking.barber.name],
                  ['Servizio', `${pendingBooking.service.emoji || ''} ${pendingBooking.service.name}`],
                  ['Data', formatDateIT(pendingBooking.data)],
                  ['Orario', pendingBooking.orario],
                  ['Durata', `${pendingBooking.service.duration} min`],
                  ['Prezzo', `€${pendingBooking.service.price}`],
                ].map(([label, value]) => (
                  <View key={label} style={s.cardRow}>
                    <Text style={s.cardLabel}>{label}</Text>
                    <Text style={s.cardValue}>{value}</Text>
                  </View>
                ))}
                <View style={s.cardActions}>
                  <TouchableOpacity style={s.btnCancel} onPress={cancelPending}>
                    <Text style={s.btnCancelText}>✕ Annulla</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.btnConfirm, confirming && s.btnDisabled]}
                    onPress={confirmBooking}
                    disabled={confirming}
                  >
                    {confirming
                      ? <ActivityIndicator size="small" color="#0A0A0A" />
                      : <Text style={s.btnConfirmText}>✓ Conferma</Text>
                    }
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </View>
          )}

          {loading && (
            <View style={s.thinking}>
              <ActivityIndicator size="small" color="#C9A84C" />
              <Text style={s.thinkingText}>Consulto il calendario...</Text>
            </View>
          )}
        </ScrollView>

        <View style={s.inputBar}>
          <TextInput
            style={s.input}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Scrivi un messaggio..."
            placeholderTextColor="rgba(255,255,255,0.28)"
            multiline
            maxLength={300}
            editable={!loading}
            onSubmitEditing={() => sendMessage()}
            blurOnSubmit={false}
          />
          <TouchableOpacity
            style={[s.sendBtn, (!inputText.trim() || loading) && s.sendBtnOff]}
            onPress={() => sendMessage()}
            disabled={!inputText.trim() || loading}
          >
            <Text style={s.sendIcon}>➤</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0A0A0A' },
  flex: { flex: 1 },
  header: {
    paddingTop: Platform.OS === 'android' ? 48 : 56,
    paddingBottom: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(201,168,76,0.2)',
  },
  headerTitle: { color: '#C9A84C', fontSize: 20, fontWeight: '800', letterSpacing: 0.5 },
  headerSub: { color: 'rgba(201,168,76,0.55)', fontSize: 12, marginTop: 2 },
  apiWarning: {
    backgroundColor: 'rgba(255,165,0,0.1)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,165,0,0.25)',
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  apiWarningText: { color: 'rgba(255,165,0,0.8)', fontSize: 12, textAlign: 'center' },
  msgList: { flex: 1 },
  msgListContent: { padding: 16, paddingBottom: 12 },
  bubble: {
    maxWidth: '82%',
    marginBottom: 12,
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  bubbleAgent: {
    alignSelf: 'flex-start',
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.15)',
    borderTopLeftRadius: 4,
  },
  bubbleUser: {
    alignSelf: 'flex-end',
    backgroundColor: '#C9A84C',
    borderTopRightRadius: 4,
  },
  agentLabel: {
    color: 'rgba(201,168,76,0.65)',
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 4,
    letterSpacing: 0.4,
  },
  bubbleText: { fontSize: 15, lineHeight: 22 },
  textAgent: { color: '#F0F0F0' },
  textUser: { color: '#0A0A0A', fontWeight: '600' },
  quickReplies: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  quickChip: {
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.35)',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  quickChipText: { color: '#C9A84C', fontSize: 13, fontWeight: '600' },
  cardWrap: { alignSelf: 'flex-start', width: '92%', marginBottom: 14 },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#C9A84C',
    padding: 16,
  },
  cardTitle: { color: '#C9A84C', fontSize: 15, fontWeight: '800', textAlign: 'center', marginBottom: 14 },
  cardRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  cardLabel: { color: 'rgba(255,255,255,0.45)', fontSize: 13 },
  cardValue: { color: '#F0F0F0', fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  cardActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btnCancel: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnCancelText: { color: 'rgba(255,255,255,0.55)', fontSize: 14, fontWeight: '700' },
  btnConfirm: {
    flex: 2,
    backgroundColor: '#C9A84C',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.55 },
  btnConfirmText: { color: '#0A0A0A', fontSize: 14, fontWeight: '800' },
  thinking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  thinkingText: { color: 'rgba(201,168,76,0.65)', fontSize: 13, fontStyle: 'italic' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    padding: 12,
    paddingBottom: Platform.OS === 'android' ? 16 : 12,
    backgroundColor: '#0A0A0A',
    borderTopWidth: 1,
    borderTopColor: 'rgba(201,168,76,0.15)',
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    backgroundColor: '#1A1A1A',
    borderRadius: 22,
    paddingVertical: 11,
    paddingHorizontal: 16,
    color: '#F0F0F0',
    fontSize: 15,
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.2)',
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#C9A84C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnOff: { backgroundColor: 'rgba(201,168,76,0.2)' },
  sendIcon: { color: '#0A0A0A', fontSize: 18, fontWeight: '900' },
});
