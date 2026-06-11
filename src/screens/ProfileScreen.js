import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, Linking, Platform, Modal, TextInput,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../context/AppContext';
import { getPalette } from '../theme';
import { SALON_INFO } from '../data/appData';
import { supabase } from '../config/supabase';
import { buildGoogleCalendarUrl, downloadICS } from '../utils/emailService';
import { SERVICES } from '../data/appData';

function StarRating({ bookingId, rating, onRate }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3, marginTop: 8 }}>
      <Text style={{ color: 'rgba(255,255,255,0.3)', fontSize: 10, marginRight: 2, alignSelf: 'center' }}>
        Il tuo voto:
      </Text>
      {[1, 2, 3, 4, 5].map(star => (
        <TouchableOpacity key={star} onPress={() => onRate(bookingId, star)} activeOpacity={0.7}>
          <Text style={{ fontSize: 18 }}>{star <= rating ? '⭐' : '☆'}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function ProfileScreen({ navigation }) {
  const { currentUser, logout, bookings, periodicBookings, cancelBooking, cancelPeriodicSeries, fetchBookings, theme } = useApp();
  const c = getPalette(theme);
  const heroColors = c.isDark ? ['#0A0A0A', '#141414'] : ['#FBFAF7', '#F1E9D8'];
  const [showInfo, setShowInfo]         = useState(false);
  const [ratings, setRatings]           = useState({});
  const [phoneInput, setPhoneInput]     = useState('');
  const [isEditingPhone, setIsEditing]  = useState(false);
  const [phoneSaving, setPhoneSaving]   = useState(false);
  const [bookingTab, setBookingTab]     = useState('active'); // 'active' | 'history'

  useEffect(() => { fetchBookings(); }, []);

  useEffect(() => {
    setPhoneInput(currentUser?.phone || '');
  }, [currentUser]);

  const handleSavePhone = async () => {
    if (!currentUser?.id) return;
    setPhoneSaving(true);
    try {
      await Promise.race([
        supabase.from('profiles').update({ phone: phoneInput.trim() }).eq('id', currentUser.id),
        new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 5000)),
      ]);
      setIsEditing(false);
    } catch (_) {
      Alert.alert('Errore', 'Impossibile salvare il numero. Riprova.');
    } finally {
      setPhoneSaving(false);
    }
  };

  // Carica ratings esistenti dalle prenotazioni confermate
  useEffect(() => {
    const confirmed = bookings.filter(b => b.status === 'confirmed' && b.rating);
    if (confirmed.length > 0) {
      const map = {};
      confirmed.forEach(b => { map[b.id] = b.rating; });
      setRatings(map);
    }
  }, [bookings]);

  const handleRate = async (bookingId, star) => {
    setRatings(prev => ({ ...prev, [bookingId]: star }));
    try {
      await Promise.race([
        supabase.from('bookings').update({ rating: star }).eq('id', bookingId),
        new Promise((_, r) => setTimeout(() => r(new Error('sb_timeout')), 5000)),
      ]);
    } catch (_) {}
  };

  // Ore mancanti all'appuntamento (negativo = già passato)
  const hoursUntil = (b) => {
    if (!b?.date) return Infinity;
    const dt = new Date(`${b.date}T${(b.time || '00:00')}:00`);
    return (dt.getTime() - Date.now()) / 3600000;
  };
  // È davvero "tua" (creata dal tuo account) solo se combacia il client_id.
  // Le prenotazioni agganciate solo per NOME (walk-in creati dal salone, clienti
  // importati) NON sono annullabili dall'utente: lo impedisce anche la RLS.
  const isOwned = (b) => !!(currentUser?.id && b.clientId && b.clientId === currentUser.id);
  // Annullabile solo se è tua e fino a 2 ore prima dell'orario
  const canCancel = (b) => b.status !== 'cancelled' && isOwned(b) && hoursUntil(b) >= 2;

  const doCancel = async (id) => {
    try {
      await cancelBooking(id);
    } catch (e) {
      const msg = (e?.message || '').includes('Permessi')
        ? 'Questa prenotazione è stata registrata dal salone: per annullarla chiama direttamente il salone.'
        : ('Non è stato possibile annullare: ' + (e?.message || 'riprova'));
      if (Platform.OS === 'web') window.alert('⚠️ ' + msg);
      else Alert.alert('Annullamento non riuscito', msg);
    }
  };

  const handleCancelBooking = (b) => {
    if (!isOwned(b)) {
      const msg = 'Questa prenotazione è stata registrata dal salone, quindi non puoi annullarla dall\'app. Chiama il salone per modificarla.';
      if (Platform.OS === 'web') window.alert('🏪 Gestita dal salone\n\n' + msg);
      else Alert.alert('Gestita dal salone', msg);
      return;
    }
    if (!canCancel(b)) {
      const msg = 'Le prenotazioni si possono annullare fino a 2 ore prima dell\'orario.\nPer un\'urgenza chiama direttamente il salone.';
      if (Platform.OS === 'web') window.alert('⏰ Troppo tardi\n\n' + msg);
      else Alert.alert('Troppo tardi', msg);
      return;
    }
    if (Platform.OS === 'web') {
      if (window.confirm('Vuoi annullare questa prenotazione?')) {
        doCancel(b.id);
      }
    } else {
      Alert.alert('Annulla prenotazione', 'Sei sicuro di voler annullare?', [
        { text: 'No', style: 'cancel' },
        { text: 'Sì, annulla', style: 'destructive', onPress: () => doCancel(b.id) },
      ]);
    }
  };

  // Prenotazioni "singole" (NON occorrenze di una periodica)
  const myBookings = bookings.filter(b => {
    const mine =
      (currentUser?.id && b.clientId === currentUser.id) ||
      (b.clientName && currentUser?.name && b.clientName === currentUser.name);
    return mine && !b.isPeriodic;
  });
  // Timestamp inizio/fine appuntamento (per ordine temporale e per capire se è scaduto)
  const bkStart = (b) => new Date(`${b.date}T${(b.time || '00:00')}:00`).getTime();
  const bkEnd = (b) => {
    const svc = SERVICES.find(s => s.name === b.service);
    const dur = svc?.duration ?? ((b.slots || 1) * 30);
    return bkStart(b) + dur * 60000;
  };
  const isExpired = (b) => bkEnd(b) < Date.now();
  // ATTIVE = future/in corso e non annullate → la più vicina in alto
  const activeBookings = myBookings
    .filter(b => b.status !== 'cancelled' && !isExpired(b))
    .sort((a, b) => bkStart(a) - bkStart(b));
  // STORICO = scadute o annullate → la più recente in alto
  const historyBookings = myBookings
    .filter(b => b.status === 'cancelled' || isExpired(b))
    .sort((a, b) => bkStart(b) - bkStart(a));
  const shownBookings = bookingTab === 'active' ? activeBookings : historyBookings;

  const myPeriodicBookings = periodicBookings.filter(b =>
    (currentUser?.id && b.clientId === currentUser.id) ||
    (b.clientName && currentUser?.name && b.clientName === currentUser.name)
  );

  const handleCancelPeriodic = (series) => {
    const msg = `Vuoi disattivare l'abbonamento ${series.periodLabel} (${series.service} con ${series.barber})?\n\nVerranno annullate tutte le occorrenze future.\nPotrai tornare a fare prenotazioni singole.`;
    const doCancel = async () => {
      try {
        await cancelPeriodicSeries(series);
        if (Platform.OS === 'web') window.alert('✅ Abbonamento disattivato.');
      } catch (e) {
        if (Platform.OS === 'web') window.alert('Errore: ' + (e?.message || 'riprova'));
      }
    };
    if (Platform.OS === 'web') {
      if (window.confirm(msg)) doCancel();
    } else {
      Alert.alert('Disattiva abbonamento', msg, [
        { text: 'No', style: 'cancel' },
        { text: 'Sì, disattiva', style: 'destructive', onPress: doCancel },
      ]);
    }
  };

  const handleLogout = async () => {
    const doLogout = async () => {
      try { await logout(); } catch (_) {}      // context cleanup
      if (Platform.OS !== 'web') navigation.replace('Login');
    };
    if (Platform.OS === 'web') {
      if (window.confirm("Vuoi uscire dall'app?")) await doLogout();
      return;
    }
    Alert.alert('Logout', 'Vuoi uscire dall\'app?', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Esci', style: 'destructive', onPress: doLogout },
    ]);
  };

  const openPhone = () => Linking.openURL(`tel:${SALON_INFO.phone}`);

  const openMaps = () => {
    const address = encodeURIComponent(`${SALON_INFO.address}, ${SALON_INFO.city}`);
    const url = Platform.OS === 'ios'
      ? `maps://maps.apple.com/?q=${address}`
      : `https://maps.google.com/?q=${address}`;
    Linking.openURL(url).catch(() =>
      Linking.openURL(`https://maps.google.com/?q=${address}`)
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: c.bg1 }]}>
      <LinearGradient colors={heroColors} style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarIcon}>👤</Text>
        </View>
        <Text style={[styles.userName, { color: c.textPrimary }]}>{currentUser?.name || 'Ospite'}</Text>
        <Text style={[styles.userEmail, { color: c.textSecondary }]}>{currentUser?.email || currentUser?.phone || ''}</Text>

        {/* Stats personali */}
        <View style={[styles.personalStats, { backgroundColor: c.surface, borderColor: c.goldBorder }]}>
          <View style={styles.pStatItem}>
            <Text style={[styles.pStatValue, { color: c.gold }]}>{myBookings.length || 0}</Text>
            <Text style={[styles.pStatLabel, { color: c.textMuted }]}>Prenotazioni</Text>
          </View>
          <View style={[styles.pStatDivider, { backgroundColor: c.border }]} />
          <View style={styles.pStatItem}>
            <Text style={[styles.pStatValue, { color: c.gold }]}>{myPeriodicBookings.length}</Text>
            <Text style={[styles.pStatLabel, { color: c.textMuted }]}>Abbonamenti</Text>
          </View>
          <View style={[styles.pStatDivider, { backgroundColor: c.border }]} />
          <View style={styles.pStatItem}>
            <Text style={[styles.pStatValue, { color: c.gold }]}>⭐ {SALON_INFO.rating}</Text>
            <Text style={[styles.pStatLabel, { color: c.textMuted }]}>Rating salon</Text>
          </View>
        </View>
      </LinearGradient>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>

        {/* Le mie prenotazioni */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>Le Mie Prenotazioni</Text>

          {/* Selettore: Attive / Storico */}
          <View style={[styles.bookingTabs, { backgroundColor: c.surface, borderColor: c.border }]}>
            <TouchableOpacity
              style={[styles.bookingTab, bookingTab === 'active' && [styles.bookingTabOn, { backgroundColor: c.gold }]]}
              onPress={() => setBookingTab('active')}
            >
              <Text style={[styles.bookingTabText, { color: bookingTab === 'active' ? '#221a08' : c.textSecondary }]}>
                In corso ({activeBookings.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.bookingTab, bookingTab === 'history' && [styles.bookingTabOn, { backgroundColor: c.gold }]]}
              onPress={() => setBookingTab('history')}
            >
              <Text style={[styles.bookingTabText, { color: bookingTab === 'history' ? '#221a08' : c.textSecondary }]}>
                Storico ({historyBookings.length})
              </Text>
            </TouchableOpacity>
          </View>

          {shownBookings.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>{bookingTab === 'active' ? '📅' : '🗂️'}</Text>
              <Text style={styles.emptyText}>
                {bookingTab === 'active' ? 'Nessuna prenotazione in corso' : 'Nessuna prenotazione passata'}
              </Text>
              {bookingTab === 'active' && (
                <TouchableOpacity
                  style={styles.emptyBtn}
                  onPress={() => navigation.navigate('Booking')}
                >
                  <Text style={styles.emptyBtnText}>Prenota ora →</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            shownBookings.map(b => (
              <View key={b.id} style={[styles.bookingCard, { backgroundColor: c.surface, borderColor: c.border }, b.status === 'cancelled' && styles.bookingCardCancelled]}>
                <View style={styles.bookingLeft}>
                  <Text style={[styles.bookingService, { color: c.textPrimary }]}>{b.service}</Text>
                  <Text style={[styles.bookingDate, { color: c.textSecondary }]}>{b.date} • {b.time}</Text>
                  <Text style={styles.bookingBarber}>{b.barber}</Text>
                  {b.status === 'pending' && (
                    <Text style={styles.pendingNote}>
                      ⏳ In attesa di conferma del barbiere. Quando viene accettata ricevi
                      l'email e potrai aggiungerla al calendario.
                    </Text>
                  )}
                  {b.status === 'confirmed' && (
                    <StarRating
                      bookingId={b.id}
                      rating={ratings[b.id] || 0}
                      onRate={handleRate}
                    />
                  )}
                  {b.status === 'confirmed' && (
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      <TouchableOpacity
                        style={styles.icsBtn}
                        onPress={() => {
                          const svc = SERVICES.find(s => s.name === b.service);
                          downloadICS({
                            date: b.date,
                            time: b.time,
                            service: b.service,
                            barber: b.barber,
                            slots: b.slots || 1,
                            durationMin: svc?.duration,
                          });
                        }}
                      >
                        <Text style={styles.icsBtnText}>🔔 Promemoria 1h prima</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.calendarBtn}
                        onPress={() => {
                          const url = buildGoogleCalendarUrl({ date: b.date, time: b.time, service: b.service, barber: b.barber, slots: b.slots || 1 });
                          Linking.openURL(url);
                        }}
                      >
                        <Text style={styles.calendarBtnText}>📅 Google Calendar</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
                <View style={styles.bookingRight}>
                  <Text style={styles.bookingPrice}>€{b.price}</Text>
                  <View style={[styles.statusBadge,
                    b.status === 'confirmed' && styles.statusConfirmed,
                    b.status === 'pending' && styles.statusPending,
                    b.status === 'cancelled' && styles.statusCancelled]}>
                    <Text style={[styles.statusText,
                      b.status === 'confirmed' && { color: '#2ecc71' },
                      b.status === 'pending' && { color: '#f39c12' }]}>
                      {b.status === 'confirmed' ? 'Confermata' : b.status === 'cancelled' ? 'Annullata' : 'In attesa'}
                    </Text>
                  </View>
                  {b.status !== 'cancelled' && hoursUntil(b) > 0 && (
                    !isOwned(b) ? (
                      <Text style={styles.cancelLockNote}>🏪 Gestita dal salone</Text>
                    ) : canCancel(b) ? (
                      <TouchableOpacity
                        style={styles.cancelBtn}
                        onPress={() => handleCancelBooking(b)}
                      >
                        <Text style={styles.cancelBtnText}>Annulla</Text>
                      </TouchableOpacity>
                    ) : (
                      <Text style={styles.cancelLockNote}>🔒 Annullabile fino a 2h prima</Text>
                    )
                  )}
                </View>
              </View>
            ))
          )}
        </View>

        {/* Abbonamenti attivi */}
        {myPeriodicBookings.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>🔄 Abbonamenti Attivi</Text>
            {myPeriodicBookings.map(pb => {
              const count = pb.nextDates?.length || 0;
              const next = pb.nextDates?.[0];
              return (
                <View key={pb.id} style={styles.periodicCard}>
                  <LinearGradient colors={['rgba(201,168,76,0.1)', 'rgba(201,168,76,0.04)']} style={styles.periodicGrad}>
                    <View style={styles.periodicTop}>
                      <Text style={styles.periodicPeriod}>{pb.periodLabel}</Text>
                      <View style={styles.activeBadge}><Text style={styles.activeBadgeText}>ATTIVO 1 ANNO</Text></View>
                    </View>
                    <Text style={[styles.periodicDetail, { color: c.textSecondary }]}>✂ {pb.service} • con {pb.barber}</Text>
                    <Text style={[styles.periodicTime, { color: c.textMuted }]}>
                      {pb.weekday != null ? `📅 ${['Domenica','Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato'][pb.weekday]} • ` : ''}🕐 {pb.time} fisso
                    </Text>
                    {count > 0 && (
                      <Text style={styles.periodicMeta}>
                        📅 {count} appuntamenti rimanenti{next ? ` • prossimo: ${next}` : ''}
                      </Text>
                    )}
                    <TouchableOpacity
                      style={styles.disableBtn}
                      onPress={() => handleCancelPeriodic(pb)}
                    >
                      <Text style={styles.disableBtnText}>🛑 Disattiva abbonamento</Text>
                    </TouchableOpacity>
                  </LinearGradient>
                </View>
              );
            })}
          </View>
        )}

        {/* Info salone */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>Il Salone</Text>
          <View style={[styles.salonCard, { backgroundColor: c.surface, borderColor: c.goldBorder }]}>
            <View style={styles.salonLogoRow}>
              <View style={styles.salonLogoMini}>
                <Text style={styles.salonLogoIcon}>✂</Text>
              </View>
              <View>
                <Text style={[styles.salonName, { color: c.textPrimary }]}>{SALON_INFO.name}</Text>
                <Text style={[styles.salonRating, { color: c.textMuted }]}>⭐⭐⭐⭐⭐ {SALON_INFO.rating} ({SALON_INFO.reviewCount} recensioni)</Text>
              </View>
            </View>

            <TouchableOpacity style={styles.infoRow} onPress={openPhone}>
              <Text style={styles.infoIcon}>📞</Text>
              <Text style={[styles.infoText, { color: c.textSecondary }]}>{SALON_INFO.phone}</Text>
              <Text style={[styles.infoArrow, { color: c.textMuted }]}>›</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.infoRow, { borderTopWidth: 1, borderTopColor: c.border }]}
              onPress={openMaps}
            >
              <Text style={styles.infoIcon}>📍</Text>
              <Text style={[styles.infoText, { color: c.gold }]}>{SALON_INFO.address}, {SALON_INFO.city}</Text>
              <Text style={[styles.infoArrow, { color: c.textMuted }]}>›</Text>
            </TouchableOpacity>

            <View style={[styles.infoRow, { borderTopWidth: 1, borderTopColor: c.border }]}>
              <Text style={styles.infoIcon}>📸</Text>
              <Text style={[styles.infoText, { color: c.textSecondary }]}>{SALON_INFO.instagram}</Text>
            </View>
          </View>
        </View>

        {/* Numero di telefono per SMS reminder */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>📱 Promemoria SMS</Text>
          <View style={[styles.phoneCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.phoneLabel, { color: c.textSecondary }]}>Il tuo numero per i promemoria appuntamento:</Text>
            {isEditingPhone ? (
              <View style={styles.phoneEditRow}>
                <TextInput
                  style={[styles.phoneInput, { color: c.textPrimary, borderColor: c.border }]}
                  value={phoneInput}
                  onChangeText={setPhoneInput}
                  placeholder="+39 333 123 4567"
                  placeholderTextColor={c.textMuted}
                  keyboardType="phone-pad"
                  autoFocus
                />
                <TouchableOpacity
                  style={styles.phoneSaveBtn}
                  onPress={handleSavePhone}
                  disabled={phoneSaving}
                >
                  <Text style={styles.phoneSaveBtnText}>{phoneSaving ? '...' : 'Salva'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.phoneCancelBtn}
                  onPress={() => { setIsEditing(false); setPhoneInput(currentUser?.phone || ''); }}
                >
                  <Text style={styles.phoneCancelBtnText}>✕</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.phoneDisplayRow} onPress={() => setIsEditing(true)}>
                <Text style={[styles.phoneValue, { color: c.textPrimary }]}>
                  {phoneInput || 'Nessun numero impostato'}
                </Text>
                <Text style={styles.phoneEditHint}>✏️ Modifica</Text>
              </TouchableOpacity>
            )}
            <Text style={[styles.phoneNote, { color: c.textMuted }]}>Riceverai un SMS di promemoria il giorno prima dell'appuntamento.</Text>
          </View>
        </View>

        {/* Info App */}
        <TouchableOpacity style={[styles.infoAppBtn, { backgroundColor: c.surface, borderColor: c.border }]} onPress={() => setShowInfo(true)}>
          <Text style={{ fontSize: 20 }}>ℹ️</Text>
          <Text style={[styles.infoAppText, { color: c.textPrimary }]}>Informazioni App</Text>
          <Text style={{ color: c.textMuted, fontSize: 20, marginLeft: 'auto' }}>›</Text>
        </TouchableOpacity>

        {/* Logout */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutText}>🚪 Esci dall'App</Text>
        </TouchableOpacity>

        <View style={{ height: 30 }} />
      </ScrollView>

      {/* Modale Info App */}
      <Modal visible={showInfo} transparent animationType="slide" onRequestClose={() => setShowInfo(false)}>
        <View style={styles.infoOverlay}>
          <View style={styles.infoModal}>
            <LinearGradient colors={['#1A1A1A', '#111']} style={styles.infoModalGrad}>
              <View style={styles.infoModalHeader}>
                <View style={styles.infoModalIcon}>
                  <Text style={{ fontSize: 32 }}>✂</Text>
                </View>
                <Text style={styles.infoModalTitle}>The Hair Studio</Text>
                <Text style={styles.infoModalVersion}>Versione 1.0.0</Text>
              </View>

              <View style={styles.infoSection}>
                <Text style={styles.infoSectionTitle}>Il Salone</Text>
                <Text style={styles.infoSectionText}>
                  The Hair Studio è il salone di fiducia di Noci (BA), nel cuore della Puglia.
                  Specializzati in taglio, barba e styling, i nostri maestri barbieri garantiscono
                  un'esperienza unica di cura e professionalità.
                </Text>
              </View>

              <View style={styles.infoSection}>
                <Text style={styles.infoSectionTitle}>Contatti</Text>
                <View style={styles.infoRow2}>
                  <Text style={{ fontSize: 14 }}>📍</Text>
                  <Text style={styles.infoRowText}>Via Alessandro Manzoni, 38 — Noci (BA)</Text>
                </View>
                <View style={styles.infoRow2}>
                  <Text style={{ fontSize: 14 }}>📞</Text>
                  <Text style={styles.infoRowText}>+39 328 594 4459</Text>
                </View>
                <View style={styles.infoRow2}>
                  <Text style={{ fontSize: 14 }}>📧</Text>
                  <Text style={styles.infoRowText}>thehairstudio.noci@outlook.it</Text>
                </View>
                <View style={styles.infoRow2}>
                  <Text style={{ fontSize: 14 }}>📸</Text>
                  <Text style={styles.infoRowText}>@thehairstudio_noci</Text>
                </View>
              </View>

              <View style={styles.infoSection}>
                <Text style={styles.infoSectionTitle}>Orari</Text>
                <Text style={styles.infoSectionText}>Mar – Ven: 8:30–13:00 / 15:00–21:00</Text>
                <Text style={styles.infoSectionText}>Sabato: 8:30–20:30</Text>
                <Text style={[styles.infoSectionText, { color: 'rgba(255,255,255,0.35)' }]}>Lunedì e Domenica: Chiuso</Text>
              </View>

              <Text style={styles.infoCopyright}>© 2025 The Hair Studio — Noci, Puglia</Text>

              <TouchableOpacity style={styles.infoCloseBtn} onPress={() => setShowInfo(false)}>
                <Text style={styles.infoCloseBtnText}>Chiudi</Text>
              </TouchableOpacity>
            </LinearGradient>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F0F0F' },
  header: { paddingTop: 60, paddingBottom: 24, alignItems: 'center', paddingHorizontal: 20 },
  avatar: {
    width: 90, height: 90, borderRadius: 45,
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderWidth: 3, borderColor: '#C9A84C',
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  avatarIcon: { fontSize: 44 },
  userName: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  userEmail: { color: 'rgba(255,255,255,0.5)', fontSize: 13, marginTop: 4 },
  logoutHeaderBtn: {
    marginTop: 14, paddingHorizontal: 20, paddingVertical: 8,
    borderRadius: 20, borderWidth: 1, borderColor: 'rgba(231,76,60,0.4)',
    backgroundColor: 'rgba(231,76,60,0.1)',
  },
  logoutHeaderText: { color: '#e74c3c', fontWeight: '700', fontSize: 13 },
  personalStats: {
    flexDirection: 'row', marginTop: 20,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14, padding: 14, width: '100%',
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.15)',
  },
  pStatItem: { flex: 1, alignItems: 'center' },
  pStatDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.1)' },
  pStatValue: { color: '#C9A84C', fontWeight: '900', fontSize: 18 },
  pStatLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 10, marginTop: 2 },

  content: { flex: 1 },
  section: { paddingHorizontal: 20, marginTop: 24 },
  sectionTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginBottom: 14 },

  bookingTabs: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 4, marginBottom: 14, gap: 4 },
  bookingTab: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  bookingTabOn: {},
  bookingTabText: { fontSize: 13, fontWeight: '800' },

  emptyState: { alignItems: 'center', paddingVertical: 30 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyText: { color: 'rgba(255,255,255,0.5)', fontSize: 15 },
  emptyBtn: {
    marginTop: 16, backgroundColor: 'rgba(201,168,76,0.15)',
    borderRadius: 12, paddingHorizontal: 20, paddingVertical: 10,
    borderWidth: 1, borderColor: '#C9A84C',
  },
  emptyBtnText: { color: '#C9A84C', fontWeight: '700' },

  bookingCard: {
    flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 12, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  bookingCardCancelled: { opacity: 0.45 },
  bookingLeft: { flex: 1 },
  bookingService: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  bookingDate: { color: 'rgba(255,255,255,0.5)', fontSize: 12, marginTop: 4 },
  bookingBarber: { color: '#C9A84C', fontSize: 11, marginTop: 2 },
  bookingRight: { alignItems: 'flex-end', gap: 6 },
  bookingPrice: { color: '#C9A84C', fontWeight: '900', fontSize: 16 },
  statusBadge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  statusConfirmed: { backgroundColor: 'rgba(46,204,113,0.15)' },
  statusPending: { backgroundColor: 'rgba(243,156,18,0.18)' },
  statusCancelled: { backgroundColor: 'rgba(231,76,60,0.15)' },
  statusText: { fontSize: 11, fontWeight: '800', color: 'rgba(255,255,255,0.6)' },
  pendingNote: { color: '#f39c12', fontSize: 11, lineHeight: 15, marginTop: 6, fontWeight: '600' },
  cancelBtn: {
    borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4,
    borderWidth: 1, borderColor: 'rgba(231,76,60,0.4)',
    backgroundColor: 'rgba(231,76,60,0.08)',
  },
  cancelBtnText: { color: '#e74c3c', fontSize: 11, fontWeight: '700' },
  cancelLockNote: { color: 'rgba(255,255,255,0.35)', fontSize: 10, fontWeight: '600', textAlign: 'right', maxWidth: 110, marginTop: 4 },

  periodicCard: { borderRadius: 14, overflow: 'hidden', marginBottom: 10, borderWidth: 1, borderColor: 'rgba(201,168,76,0.25)' },
  periodicGrad: { padding: 16 },
  periodicTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  periodicPeriod: { color: '#C9A84C', fontWeight: '800', fontSize: 15 },
  activeBadge: {
    backgroundColor: 'rgba(46,204,113,0.2)', borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: 'rgba(46,204,113,0.4)',
  },
  activeBadgeText: { color: '#2ecc71', fontWeight: '800', fontSize: 10 },
  periodicDetail: { color: 'rgba(255,255,255,0.7)', fontSize: 13 },
  periodicTime: { color: 'rgba(255,255,255,0.4)', fontSize: 12, marginTop: 4 },
  periodicMeta: { color: 'rgba(46,204,113,0.8)', fontSize: 11, marginTop: 8, fontWeight: '600' },
  disableBtn: {
    marginTop: 12, paddingVertical: 9, paddingHorizontal: 12,
    borderRadius: 10, alignSelf: 'flex-start',
    backgroundColor: 'rgba(231,76,60,0.12)',
    borderWidth: 1, borderColor: 'rgba(231,76,60,0.4)',
  },
  disableBtnText: { color: '#e74c3c', fontWeight: '800', fontSize: 12 },

  salonCard: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 16,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.15)', overflow: 'hidden',
  },
  salonLogoRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  salonLogoMini: {
    width: 50, height: 50, borderRadius: 25,
    backgroundColor: 'rgba(201,168,76,0.15)', borderWidth: 1.5, borderColor: '#C9A84C',
    alignItems: 'center', justifyContent: 'center',
  },
  salonLogoIcon: { fontSize: 24, color: '#C9A84C' },
  salonName: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  salonRating: { color: '#C9A84C', fontSize: 11, marginTop: 2 },
  infoRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, paddingTop: 12, paddingBottom: 12,
  },
  infoIcon: { fontSize: 20 },
  infoText: { color: 'rgba(255,255,255,0.7)', fontSize: 14, flex: 1 },
  infoArrow: { color: '#C9A84C', fontSize: 20 },

  phoneCard: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14,
    padding: 16, borderWidth: 1, borderColor: 'rgba(201,168,76,0.15)',
  },
  phoneLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 12, marginBottom: 10 },
  phoneDisplayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  phoneValue: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  phoneEditHint: { color: '#C9A84C', fontSize: 12 },
  phoneEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  phoneInput: {
    flex: 1, color: '#FFFFFF', fontSize: 15,
    backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 8,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.3)',
  },
  phoneSaveBtn: {
    backgroundColor: '#C9A84C', borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 8,
  },
  phoneSaveBtnText: { color: '#0A0A0A', fontWeight: '800', fontSize: 13 },
  phoneCancelBtn: {
    backgroundColor: 'rgba(231,76,60,0.15)', borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 8,
    borderWidth: 1, borderColor: 'rgba(231,76,60,0.3)',
  },
  phoneCancelBtnText: { color: '#e74c3c', fontWeight: '700' },
  phoneNote: { color: 'rgba(255,255,255,0.3)', fontSize: 11, marginTop: 10, lineHeight: 16 },

  infoAppBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    margin: 20, marginBottom: 0,
    backgroundColor: 'rgba(201,168,76,0.06)', borderRadius: 14,
    padding: 16,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.2)',
  },
  infoAppText: { color: '#C9A84C', fontWeight: '700', fontSize: 15 },

  logoutBtn: {
    margin: 20, marginTop: 12,
    backgroundColor: 'rgba(231,76,60,0.1)', borderRadius: 14,
    padding: 16, alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(231,76,60,0.3)',
  },
  logoutText: { color: '#e74c3c', fontWeight: '700', fontSize: 15 },

  infoOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'flex-end',
  },
  infoModal: {
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    overflow: 'hidden',
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.25)',
  },
  infoModalGrad: { padding: 28 },
  infoModalHeader: { alignItems: 'center', marginBottom: 24 },
  infoModalIcon: {
    width: 70, height: 70, borderRadius: 35,
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderWidth: 2, borderColor: '#C9A84C',
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  infoModalTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: 2 },
  infoModalVersion: { color: 'rgba(255,255,255,0.35)', fontSize: 12, marginTop: 4 },

  infoSection: { marginBottom: 20 },
  infoSectionTitle: { color: '#C9A84C', fontWeight: '800', fontSize: 13, letterSpacing: 1, marginBottom: 8 },
  infoSectionText: { color: 'rgba(255,255,255,0.6)', fontSize: 13, lineHeight: 20 },
  infoRow2: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  infoRowText: { color: 'rgba(255,255,255,0.65)', fontSize: 13 },

  infoCopyright: {
    color: 'rgba(255,255,255,0.2)', fontSize: 11, textAlign: 'center', marginBottom: 20,
  },
  calendarBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(66,133,244,0.12)', borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 6,
    borderWidth: 1, borderColor: 'rgba(66,133,244,0.35)',
  },
  calendarBtnText: { color: '#4285F4', fontSize: 12, fontWeight: '700' },
  icsBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(46,204,113,0.12)', borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 6,
    borderWidth: 1, borderColor: 'rgba(46,204,113,0.4)',
  },
  icsBtnText: { color: '#2ecc71', fontSize: 12, fontWeight: '700' },

  infoCloseBtn: {
    backgroundColor: 'rgba(201,168,76,0.15)', borderRadius: 14, padding: 14,
    alignItems: 'center', borderWidth: 1, borderColor: 'rgba(201,168,76,0.3)',
  },
  infoCloseBtnText: { color: '#C9A84C', fontWeight: '700', fontSize: 15 },
});
