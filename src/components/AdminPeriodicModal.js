import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, Platform, Modal,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { SERVICES, BARBERS, PERIODIC_OPTIONS } from '../data/appData';

// ─── Creazione manuale prenotazione periodica (lato barbiere) ──────────────────
// Stesso flusso del lato cliente (PeriodicBookingScreen) ma con in più la scelta
// del cliente. Vincoli identici: 1 sola periodica attiva per cliente, 12 mesi di
// occorrenze. Pensato per la dashboard admin (tab Agenda).
const DAYS_IT = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
const FULL_WEEKDAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const WEEKDAYS = [
  { dow: 2, label: 'Mar' }, { dow: 3, label: 'Mer' },
  { dow: 4, label: 'Gio' }, { dow: 5, label: 'Ven' }, { dow: 6, label: 'Sab' },
];
const TIMES = [
  '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '15:00', '15:30', '16:00', '16:30', '17:00',
  '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30',
];

function generateNextDates(intervalDays, count = 6, weekday = null) {
  const dates = [];
  const now = new Date();
  let current = new Date(now);
  current.setDate(now.getDate() + 3);
  const snap = (d) => {
    let s = 0;
    if (weekday != null) { while (d.getDay() !== weekday && s < 14) { d.setDate(d.getDate() + 1); s++; } }
    else { while (d.getDay() === 0 || d.getDay() === 1) { d.setDate(d.getDate() + 1); if (++s > 7) break; } }
    return d;
  };
  current = snap(current);
  while (dates.length < count) {
    dates.push(new Date(current));
    const next = new Date(current);
    next.setDate(next.getDate() + intervalDays);
    current = snap(next);
  }
  return dates;
}

export default function AdminPeriodicModal({ visible, onClose }) {
  const { clients, barbers, addPeriodicBooking, hasActivePeriodic, fetchClients } = useApp();
  const availableBarbers = barbers && barbers.length > 0 ? barbers : BARBERS;

  const [query, setQuery]                 = useState('');
  const [selectedClient, setSelectedClient] = useState(null);
  const [selectedPeriod, setSelectedPeriod] = useState(null);
  const [selectedService, setSelectedService] = useState(null);
  const [selectedBarber, setSelectedBarber] = useState(null);
  const [selectedWeekday, setSelectedWeekday] = useState(null);
  const [selectedTime, setSelectedTime]   = useState('09:00');
  const [submitting, setSubmitting]       = useState(false);

  useEffect(() => { if (visible) fetchClients?.(); }, [visible]);

  // Reset alla chiusura
  useEffect(() => {
    if (!visible) {
      setQuery(''); setSelectedClient(null); setSelectedPeriod(null);
      setSelectedService(null); setSelectedBarber(null); setSelectedWeekday(null);
      setSelectedTime('09:00'); setSubmitting(false);
    }
  }, [visible]);

  const filteredClients = useMemo(() => {
    const list = clients || [];
    if (!query.trim()) return list.slice(0, 30);
    const q = query.toLowerCase();
    return list.filter(c =>
      (c.name || '').toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q)
    ).slice(0, 30);
  }, [clients, query]);

  const activePeriodic = selectedClient?.id ? hasActivePeriodic(selectedClient.id) : null;

  const previewDates = selectedPeriod
    ? generateNextDates(selectedPeriod.intervalDays, 6, selectedWeekday)
    : [];

  const ready = selectedClient && selectedPeriod && selectedService && selectedBarber && selectedWeekday != null && !activePeriodic;

  const alert = (msg) => { if (Platform.OS === 'web') window.alert(msg); };

  const handleConfirm = async () => {
    if (!ready || submitting) return;
    setSubmitting(true);
    const periodic = {
      clientName: selectedClient.name || 'Cliente',
      clientId:   selectedClient.id || null,
      periodType: selectedPeriod.id,
      periodLabel: selectedPeriod.label,
      frequency: selectedPeriod.id,
      service: selectedService.name,
      barber: selectedBarber.name,
      time: selectedTime,
      weekday: selectedWeekday,
      price: selectedService.price,
      slots: selectedService.slots ?? 1,
    };
    try {
      const res = await addPeriodicBooking(periodic);
      const occ = res?.count || previewDates.length;
      alert(`🔄 Periodica creata per ${selectedClient.name}\n\n${selectedPeriod.label} con ${selectedBarber.name}\nServizio: ${selectedService.name} — €${selectedService.price}\n\nGenerate ${occ} occorrenze per i prossimi 12 mesi.`);
      onClose?.();
    } catch (e) {
      alert(`⚠️ Impossibile creare la periodica\n\n${e?.message || 'errore sconosciuto'}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />

        <View style={s.card}>
          {/* Header */}
          <View style={s.head}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>🔄 Nuova prenotazione periodica</Text>
              <Text style={s.subtitle}>Crea un abbonamento appuntamenti per un cliente</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={s.closeBtn}>
              <Text style={s.closeIcon}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
            {/* 1. Cliente */}
            <Text style={s.sectionTitle}>1. Cliente</Text>
            {selectedClient ? (
              <View style={s.selectedClient}>
                <View style={s.avatar}><Text style={s.avatarText}>{(selectedClient.name?.[0] || '?').toUpperCase()}</Text></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.clientName} numberOfLines={1}>{selectedClient.name}</Text>
                  <Text style={s.clientSub} numberOfLines={1}>{selectedClient.phone || selectedClient.email || '—'}</Text>
                </View>
                <TouchableOpacity onPress={() => setSelectedClient(null)}><Text style={s.changeLink}>Cambia</Text></TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={s.searchBox}>
                  <Text style={s.searchIcon}>🔎</Text>
                  <TextInput
                    style={s.searchInput}
                    placeholder="Cerca cliente per nome, telefono o email…"
                    placeholderTextColor="rgba(255,255,255,0.35)"
                    value={query}
                    onChangeText={setQuery}
                  />
                </View>
                <View style={s.clientList}>
                  {filteredClients.length === 0 && (
                    <Text style={s.emptyHint}>Nessun cliente trovato.</Text>
                  )}
                  {filteredClients.map(c => (
                    <TouchableOpacity key={c.id} style={s.clientRow} onPress={() => { setSelectedClient(c); setQuery(''); }}>
                      <View style={s.avatarSm}><Text style={s.avatarSmText}>{(c.name?.[0] || '?').toUpperCase()}</Text></View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.clientName} numberOfLines={1}>{c.name}</Text>
                        <Text style={s.clientSub} numberOfLines={1}>{c.phone || c.email || '—'}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            {/* Avviso vincolo se il cliente ha già una periodica */}
            {activePeriodic && (
              <View style={s.warn}>
                <Text style={s.warnText}>
                  ⚠️ {selectedClient.name} ha già una periodica attiva ({activePeriodic.periodLabel} · {activePeriodic.service}).
                  Va disattivata prima di crearne un'altra (vincolo annuale, una sola attiva).
                </Text>
              </View>
            )}

            {selectedClient && !activePeriodic && (
              <>
                {/* 2. Frequenza */}
                <Text style={s.sectionTitle}>2. Frequenza</Text>
                <View style={s.rowWrap}>
                  {PERIODIC_OPTIONS.map(opt => (
                    <TouchableOpacity
                      key={opt.id}
                      style={[s.pill, selectedPeriod?.id === opt.id && s.pillActive]}
                      onPress={() => setSelectedPeriod(opt)}
                    >
                      <Text style={[s.pillText, selectedPeriod?.id === opt.id && s.pillTextActive]}>{opt.emoji} {opt.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* 3. Servizio */}
                <Text style={s.sectionTitle}>3. Servizio</Text>
                <View style={s.rowWrap}>
                  {SERVICES.map(srv => (
                    <TouchableOpacity
                      key={srv.id}
                      style={[s.pill, selectedService?.id === srv.id && s.pillActive]}
                      onPress={() => setSelectedService(srv)}
                    >
                      <Text style={[s.pillText, selectedService?.id === srv.id && s.pillTextActive]} numberOfLines={1}>
                        {srv.emoji} {srv.name} · €{srv.price}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* 4. Barbiere */}
                <Text style={s.sectionTitle}>4. Barbiere</Text>
                <View style={s.rowWrap}>
                  {availableBarbers.map(b => {
                    const isSel = selectedBarber?.id === b.id;
                    return (
                      <TouchableOpacity
                        key={b.id}
                        style={[s.pill, isSel && s.pillActive, b.onVacation && { opacity: 0.4 }]}
                        onPress={() => !b.onVacation && setSelectedBarber(b)}
                        disabled={b.onVacation}
                      >
                        <Text style={[s.pillText, isSel && s.pillTextActive]}>{b.onVacation ? '🏖️ ' : ''}{b.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* 5. Giorno */}
                <Text style={s.sectionTitle}>5. Giorno della settimana</Text>
                <View style={s.rowWrap}>
                  {WEEKDAYS.map(w => (
                    <TouchableOpacity
                      key={w.dow}
                      style={[s.pill, selectedWeekday === w.dow && s.pillActive]}
                      onPress={() => setSelectedWeekday(w.dow)}
                    >
                      <Text style={[s.pillText, selectedWeekday === w.dow && s.pillTextActive]}>{w.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* 6. Orario */}
                <Text style={s.sectionTitle}>6. Orario</Text>
                <View style={s.rowWrap}>
                  {TIMES.map(t => (
                    <TouchableOpacity
                      key={t}
                      style={[s.pill, selectedTime === t && s.pillActive]}
                      onPress={() => setSelectedTime(t)}
                    >
                      <Text style={[s.pillText, selectedTime === t && s.pillTextActive]}>{t}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Anteprima */}
                {selectedPeriod && previewDates.length > 0 && (
                  <>
                    <Text style={s.sectionTitle}>📅 Prossime occorrenze</Text>
                    <View style={s.previewCard}>
                      {previewDates.map((d, i) => (
                        <View key={i} style={[s.previewRow, i > 0 && s.previewBorder]}>
                          <Text style={s.previewDate}>{DAYS_IT[d.getDay()]} {d.getDate()}/{d.getMonth() + 1}</Text>
                          <Text style={s.previewTime}>{selectedTime}</Text>
                        </View>
                      ))}
                      <Text style={s.previewNote}>…e così per 12 mesi ({FULL_WEEKDAYS[selectedWeekday] || 'giorno fisso'}).</Text>
                    </View>
                  </>
                )}
              </>
            )}
            <View style={{ height: 12 }} />
          </ScrollView>

          {/* Footer */}
          <View style={s.footer}>
            <TouchableOpacity style={s.cancelBtn} onPress={onClose}>
              <Text style={s.cancelText}>Annulla</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.confirmBtn, !ready && s.confirmDisabled]}
              onPress={handleConfirm}
              disabled={!ready || submitting}
            >
              <Text style={[s.confirmText, !ready && { color: '#666' }]}>
                {submitting ? '⏳ Creazione…' : '🔄 Crea periodica'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center', justifyContent: 'center', padding: 16,
  },
  card: {
    width: '100%', maxWidth: 540,
    backgroundColor: '#141414',
    borderRadius: 18, borderWidth: 1, borderColor: 'rgba(201,168,76,0.4)',
    padding: 18,
    ...(Platform.OS === 'web' ? { boxShadow: '0 20px 60px rgba(0,0,0,0.6)' } : {}),
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  title: { color: '#fff', fontSize: 17, fontWeight: '900' },
  subtitle: { color: 'rgba(255,255,255,0.5)', fontSize: 12, marginTop: 2 },
  closeBtn: { padding: 6, marginLeft: 8 },
  closeIcon: { color: 'rgba(255,255,255,0.6)', fontSize: 18, fontWeight: '700' },

  sectionTitle: { color: '#C9A84C', fontSize: 13, fontWeight: '800', marginTop: 14, marginBottom: 8 },

  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 10,
    paddingHorizontal: 12, height: 42,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  searchIcon: { fontSize: 14 },
  searchInput: { flex: 1, color: '#fff', fontSize: 14, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) },
  clientList: { marginTop: 8, maxHeight: 220 },
  clientRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 9, paddingHorizontal: 6,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  selectedClient: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: 'rgba(201,168,76,0.1)', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.35)',
  },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(201,168,76,0.18)', borderWidth: 1, borderColor: 'rgba(201,168,76,0.4)',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#C9A84C', fontWeight: '900', fontSize: 16 },
  avatarSm: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(201,168,76,0.15)', alignItems: 'center', justifyContent: 'center',
  },
  avatarSmText: { color: '#C9A84C', fontWeight: '900', fontSize: 13 },
  clientName: { color: '#fff', fontSize: 14, fontWeight: '700' },
  clientSub: { color: 'rgba(255,255,255,0.45)', fontSize: 11, marginTop: 1 },
  changeLink: { color: '#C9A84C', fontSize: 12, fontWeight: '700' },
  emptyHint: { color: 'rgba(255,255,255,0.4)', fontSize: 12, paddingVertical: 10 },

  warn: {
    backgroundColor: 'rgba(243,156,18,0.12)', borderRadius: 10, padding: 12, marginTop: 12,
    borderWidth: 1, borderColor: 'rgba(243,156,18,0.35)',
  },
  warnText: { color: 'rgba(255,255,255,0.85)', fontSize: 12, lineHeight: 17 },

  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingVertical: 9, paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 10,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  pillActive: { backgroundColor: 'rgba(201,168,76,0.16)', borderColor: '#C9A84C' },
  pillText: { color: 'rgba(255,255,255,0.7)', fontSize: 13, fontWeight: '600' },
  pillTextActive: { color: '#C9A84C', fontWeight: '800' },

  previewCard: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.2)',
  },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  previewBorder: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)' },
  previewDate: { color: '#fff', fontSize: 13, fontWeight: '600' },
  previewTime: { color: '#C9A84C', fontSize: 13, fontWeight: '700' },
  previewNote: { color: 'rgba(255,255,255,0.4)', fontSize: 11, marginTop: 8, fontStyle: 'italic' },

  footer: { flexDirection: 'row', gap: 10, marginTop: 14 },
  cancelBtn: {
    flex: 1, borderRadius: 12, paddingVertical: 13, alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  cancelText: { color: 'rgba(255,255,255,0.7)', fontWeight: '700', fontSize: 14 },
  confirmBtn: { flex: 2, borderRadius: 12, paddingVertical: 13, alignItems: 'center', backgroundColor: '#C9A84C' },
  confirmDisabled: { backgroundColor: '#333' },
  confirmText: { color: '#000', fontWeight: '900', fontSize: 14 },
});
