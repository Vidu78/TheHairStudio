import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  Dimensions, StatusBar, Image, Alert, Platform, Linking, Modal, TextInput,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../context/AppContext';
import { getPalette } from '../theme';
import { SERVICES, SALON_INFO, BARBERS, SPONSORS } from '../data/appData';

const HOME_HERO = require('../../assets/images/home-hero.jpg');

const { width } = Dimensions.get('window');

const DEV_WHATSAPP = '393494490632';

export default function HomeScreen({ navigation }) {
  const { currentUser, logout, theme, submitAppRating, announcements, fetchAnnouncements, addToWaitingQueue, features, salonInfo } = useApp();
  const salon = salonInfo || SALON_INFO;
  const c = getPalette(theme);
  const heroColors = c.isDark ? ['#0A0A0A', '#1A1209'] : ['#FBFAF7', '#F1E9D8'];

  const [devOpen, setDevOpen] = useState(false);

  // ─── Bacheca avvisi (annunci pubblicati dal barbiere) ───
  useEffect(() => { fetchAnnouncements?.(); }, []);
  const [seenAnn, setSeenAnn] = useState(() => {
    if (Platform.OS !== 'web') return [];
    try { return JSON.parse(localStorage.getItem('ths_seen_announcements') || '[]'); } catch (_) { return []; }
  });
  const hasUnseen = useMemo(
    () => (announcements || []).some(a => !seenAnn.includes(a.id)),
    [announcements, seenAnn]
  );
  // Dopo aver mostrato gli avvisi, li segna come "visti" (così sparisce il pallino NUOVO)
  useEffect(() => {
    if ((announcements || []).length === 0) return;
    const ids = announcements.map(a => a.id);
    const t = setTimeout(() => {
      setSeenAnn(ids);
      if (Platform.OS === 'web') { try { localStorage.setItem('ths_seen_announcements', JSON.stringify(ids)); } catch (_) {} }
    }, 2500);
    return () => clearTimeout(t);
  }, [announcements]);

  const fmtAnnDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    if (sameDay) return `oggi ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    return d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short' });
  };
  const [appRating, setAppRating] = useState(() => {
    if (Platform.OS !== 'web') return 0;
    try { return parseInt(localStorage.getItem('ths_app_rating') || '0', 10) || 0; } catch (_) { return 0; }
  });
  const rateApp = (n) => {
    setAppRating(n);
    if (Platform.OS === 'web') { try { localStorage.setItem('ths_app_rating', String(n)); } catch (_) {} }
    submitAppRating?.(n); // salva su Supabase per le statistiche admin
  };
  const openDevWhatsApp = () => {
    const msg = encodeURIComponent("Ciao! Ho visto l'app di The Hair Studio e vorrei sviluppare un'app su misura per la mia attività. Possiamo parlarne?");
    const url = `https://wa.me/${DEV_WHATSAPP}?text=${msg}`;
    Linking.openURL(url).catch(() =>
      Linking.openURL(`https://web.whatsapp.com/send?phone=${DEV_WHATSAPP}&text=${msg}`)
    );
  };

  const handleLogout = () => {
    if (Platform.OS === 'web') {
      if (window.confirm('Vuoi uscire dall\'account?')) {
        logout();
        navigation.replace('Login');
      }
    } else {
      Alert.alert('Logout', 'Vuoi uscire dall\'account?', [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Esci', style: 'destructive', onPress: () => { logout(); navigation.replace('Login'); } },
      ]);
    }
  };
  // ─── Lista d'attesa (il cliente si mette in coda) ───
  const [waitOpen, setWaitOpen] = useState(false);
  const [waitBarber, setWaitBarber] = useState('');
  const [waitNote, setWaitNote] = useState('');
  const [waitBusy, setWaitBusy] = useState(false);
  const submitWait = async () => {
    setWaitBusy(true);
    try {
      await addToWaitingQueue?.({ barber: waitBarber, note: waitNote });
      setWaitOpen(false); setWaitBarber(''); setWaitNote('');
      const ok = 'Sei in lista d\'attesa! 💈 Ti avviseremo appena si libera un posto.';
      if (Platform.OS === 'web') window.alert(ok); else Alert.alert('Fatto', ok);
    } catch (e) {
      const msg = e?.message || 'Errore, riprova.';
      if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Errore', msg);
    }
    setWaitBusy(false);
  };

  const now = new Date();
  const greeting = now.getHours() < 12 ? 'Buongiorno' : now.getHours() < 18 ? 'Buon pomeriggio' : 'Buonasera';

  return (
    <View style={[styles.container, { backgroundColor: c.bg1 }]}>
      <StatusBar barStyle={c.isDark ? 'light-content' : 'dark-content'} />
      <ScrollView showsVerticalScrollIndicator={false}>

        {/* Hero Header */}
        <LinearGradient colors={heroColors} style={styles.hero}>
          <View style={styles.heroContent}>
            <View style={styles.greetingRow}>
              <View>
                <Text style={[styles.greeting, { color: c.textSecondary }]}>{greeting},</Text>
                <Text style={[styles.userName, { color: c.textPrimary }]}>{currentUser?.name || 'Ospite'}</Text>
              </View>
              <View style={styles.greetingActions}>
                <View style={styles.ratingBadge}>
                  <Text style={styles.starIcon}>★</Text>
                  <Text style={styles.ratingText}> {SALON_INFO.rating}</Text>
                </View>
                <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
                  <Text style={styles.logoutIcon}>🚪</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Foto attività */}
            <View style={styles.homePhotoCard}>
              <Image source={HOME_HERO} style={styles.homePhoto} resizeMode="cover" />
              <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.9)']}
                style={styles.homePhotoOverlay}
              >
                <Text style={styles.homePhotoLabel}>✦ NOCI • PUGLIA ✦</Text>
                <Text style={styles.homePhotoTitle}>{(salon.name || 'THE HAIR STUDIO').toUpperCase()}</Text>
                <Text style={styles.homePhotoAddr}>{salon.address}</Text>
              </LinearGradient>
            </View>

            {/* Quick Stats */}
            <View style={[styles.quickStats, { backgroundColor: c.surface, borderColor: c.border }]}>
              <View style={styles.statItem}>
                <Text style={styles.statEmoji}>🕐</Text>
                <Text style={[styles.statLabel, { color: c.textMuted }]}>Aperto oggi</Text>
                <Text style={[styles.statValue, { color: c.gold }]}>8:30 - 21:00</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: c.border }]} />
              <View style={styles.statItem}>
                <Text style={styles.statEmoji}>📞</Text>
                <Text style={[styles.statLabel, { color: c.textMuted }]}>Telefono</Text>
                <Text style={[styles.statValue, { color: c.gold }]}>{(salon.phone || '').replace('+39 ', '')}</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: c.border }]} />
              <View style={styles.statItem}>
                <Text style={styles.statEmoji}>📍</Text>
                <Text style={[styles.statLabel, { color: c.textMuted }]}>Dove siamo</Text>
                <Text style={[styles.statValue, { color: c.gold }]} numberOfLines={1}>{salon.city || 'Noci (BA)'}</Text>
              </View>
            </View>
          </View>
        </LinearGradient>

        {/* Bacheca Avvisi — annunci del barbiere (Notifiche → PER TUTTI) */}
        {features?.avvisi !== false && (announcements || []).length > 0 && (
          <View style={styles.section}>
            <View style={styles.annTitleRow}>
              <Text style={[styles.sectionTitle, { color: c.textPrimary, marginBottom: 0 }]}>📢 Avvisi</Text>
              {hasUnseen && (
                <View style={styles.annNewPill}><Text style={styles.annNewPillTxt}>NUOVO</Text></View>
              )}
            </View>
            <View style={{ gap: 10, marginTop: 12 }}>
              {(announcements || []).slice(0, 5).map(a => {
                const unseen = !seenAnn.includes(a.id);
                return (
                  <View
                    key={a.id}
                    style={[
                      styles.annCard,
                      { backgroundColor: c.surface, borderColor: unseen ? c.goldBorder : c.border },
                    ]}
                  >
                    <View style={styles.annCardHead}>
                      {unseen && <View style={styles.annDot} />}
                      <Text style={[styles.annCardTitle, { color: c.textPrimary }]} numberOfLines={2}>
                        {a.title || 'Avviso'}
                      </Text>
                      <Text style={[styles.annCardDate, { color: c.textMuted }]}>{fmtAnnDate(a.createdAt)}</Text>
                    </View>
                    {!!a.body && (
                      <Text style={[styles.annCardBody, { color: c.textSecondary }]}>{a.body}</Text>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* Book CTA — due opzioni: Assistente AI · Manuale */}
        <View style={styles.ctaSection}>
          {/* 1 · Assistente AI */}
          {features?.ai !== false && (
          <TouchableOpacity
            onPress={() => navigation.navigate('Assistant')}
            style={styles.bookButton}
          >
            <LinearGradient
              colors={['#C9A84C', '#A87C30']}
              style={styles.bookGradient}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            >
              <Text style={styles.bookBtnEmoji}>✨</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.bookButtonText}>Assistente AI</Text>
                <Text style={styles.bookButtonSub}>Parla o scrivi, pensa a tutto lui 🎙️</Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </LinearGradient>
          </TouchableOpacity>
          )}

          {/* 2 · Prenota manualmente */}
          <TouchableOpacity
            onPress={() => navigation.navigate('Booking')}
            style={[styles.manualButton, { backgroundColor: c.surface, borderColor: c.goldBorder }]}
            activeOpacity={0.85}
          >
            <Text style={styles.manualBtnEmoji}>📅</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.manualBtnText, { color: c.textPrimary }]}>Prenota Manualmente</Text>
              <Text style={[styles.manualBtnSub, { color: c.textSecondary }]}>Passo per passo: barbiere, servizio, data e ora</Text>
            </View>
            <Text style={[styles.chevron, { color: c.gold }]}>›</Text>
          </TouchableOpacity>

          {features?.periodiche !== false && (
          <TouchableOpacity
            onPress={() => navigation.navigate('PeriodicBooking')}
            style={styles.periodicButton}
          >
            <LinearGradient
              colors={['rgba(201,168,76,0.15)', 'rgba(201,168,76,0.08)']}
              style={styles.periodicGradient}
            >
              <Text style={styles.periodicEmoji}>🔄</Text>
              <View>
                <Text style={styles.periodicText}>Prenotazione Periodica</Text>
                <Text style={styles.periodicSub}>Settimanale / Mensile</Text>
              </View>
            </LinearGradient>
          </TouchableOpacity>
          )}

          {/* Lista d'attesa */}
          {features?.coda !== false && (
          <TouchableOpacity
            onPress={() => setWaitOpen(true)}
            style={[styles.manualButton, { backgroundColor: c.surface, borderColor: c.goldBorder }]}
            activeOpacity={0.85}
          >
            <Text style={styles.manualBtnEmoji}>⏳</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.manualBtnText, { color: c.textPrimary }]}>Mettiti in lista d'attesa</Text>
              <Text style={[styles.manualBtnSub, { color: c.textSecondary }]}>Niente posti liberi? Ti avvisiamo appena se ne libera uno</Text>
            </View>
            <Text style={[styles.chevron, { color: c.gold }]}>›</Text>
          </TouchableOpacity>
          )}
        </View>

        {/* Modale lista d'attesa */}
        <Modal visible={waitOpen} transparent animationType="fade" onRequestClose={() => setWaitOpen(false)}>
          <View style={styles.waitBackdrop}>
            <View style={[styles.waitCard, { backgroundColor: c.bg2, borderColor: c.goldBorder }]}>
              <Text style={[styles.waitTitle, { color: c.textPrimary }]}>⏳ Lista d'attesa</Text>
              <Text style={[styles.waitSub, { color: c.textSecondary }]}>
                Ti mettiamo in coda: quando si libera un posto, il barbiere ti avvisa.
              </Text>

              <Text style={[styles.waitLabel, { color: c.textMuted }]}>Preferenza barbiere (facoltativa)</Text>
              <View style={styles.waitChips}>
                {['', ...BARBERS.map(b => b.name)].map(n => {
                  const on = waitBarber === n;
                  return (
                    <TouchableOpacity key={n || 'any'} onPress={() => setWaitBarber(n)}
                      style={[styles.waitChip, { borderColor: c.border }, on && { backgroundColor: c.goldSoft, borderColor: c.gold }]}>
                      <Text style={[{ color: c.textSecondary, fontWeight: '700', fontSize: 13 }, on && { color: c.gold }]}>{n || 'Qualsiasi'}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TextInput
                style={[styles.waitInput, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
                placeholder="Nota (es. taglio, oggi pomeriggio…)"
                placeholderTextColor={c.textMuted}
                value={waitNote} onChangeText={setWaitNote}
              />

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                <TouchableOpacity style={[styles.waitBtn, { backgroundColor: c.surface, flex: 1 }]} onPress={() => setWaitOpen(false)}>
                  <Text style={{ color: c.textSecondary, fontWeight: '800' }}>Annulla</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.waitBtn, { backgroundColor: c.gold, flex: 2 }]} disabled={waitBusy} onPress={submitWait}>
                  <Text style={{ color: '#1a1a1a', fontWeight: '900' }}>{waitBusy ? 'Invio…' : 'Mettimi in lista'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* Orari */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>Orari di Apertura</Text>
          <View style={[styles.hoursCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            {[
              { day: 'Lunedì',          hours: 'Chiuso' },
              { day: 'Martedì - Venerdì', hours: '8:30 - 13:00 | 15:00 - 21:00' },
              { day: 'Sabato',           hours: '8:30 - 20:30' },
              { day: 'Domenica',         hours: 'Chiuso' },
            ].map((item, i) => (
              <View key={i} style={[styles.hourRow, i > 0 && styles.hourRowBorder, i > 0 && { borderTopColor: c.border }]}>
                <Text style={[styles.hourDay, { color: c.textPrimary }]}>{item.day}</Text>
                <Text style={[styles.hourTime, { color: c.gold }, item.hours === 'Chiuso' && styles.hourClosed]}>
                  {item.hours}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Sponsor / Partner */}
        {SPONSORS && SPONSORS.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>I Nostri Sponsor</Text>
            <Text style={[styles.sponsorIntro, { color: c.textMuted }]}>Attività amiche che ci sostengono — supportale anche tu</Text>
            {SPONSORS.map(s => (
              <TouchableOpacity
                key={s.id}
                style={styles.sponsorCard}
                activeOpacity={0.8}
                onPress={() => Linking.openURL(s.url).catch(() => {})}
              >
                <LinearGradient
                  colors={['rgba(201,168,76,0.12)', 'rgba(201,168,76,0.04)']}
                  style={styles.sponsorGradient}
                >
                  <View style={styles.sponsorIconWrap}>
                    <Text style={styles.sponsorEmoji}>{s.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sponsorName} numberOfLines={1}>{s.name}</Text>
                    <Text style={styles.sponsorTagline} numberOfLines={1}>{s.tagline}</Text>
                    <View style={styles.sponsorMetaRow}>
                      <Text style={styles.sponsorMetaIcon}>📍</Text>
                      <Text style={styles.sponsorMeta} numberOfLines={1}>{s.address}</Text>
                    </View>
                    {s.phone ? (
                      <View style={styles.sponsorMetaRow}>
                        <Text style={styles.sponsorMetaIcon}>📞</Text>
                        <Text style={styles.sponsorMeta} numberOfLines={1}>{s.phone}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.sponsorArrow}>›</Text>
                </LinearGradient>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Sviluppatore App — bullet compatto a comparsa */}
        <View style={styles.section}>
          <TouchableOpacity
            style={[styles.devHeader, { backgroundColor: c.surface, borderColor: c.border }]}
            onPress={() => setDevOpen(o => !o)}
            activeOpacity={0.8}
          >
            <Text style={styles.devHeaderIcon}>💻</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.devHeaderText, { color: c.textPrimary }]}>Sviluppatore App</Text>
              {appRating > 0 && !devOpen && (
                <Text style={[styles.devHeaderSub, { color: c.gold }]}>La tua valutazione: {appRating}/5 ★</Text>
              )}
            </View>
            <Text style={[styles.devChevron, { color: c.gold }]}>{devOpen ? '▾' : '▸'}</Text>
          </TouchableOpacity>

          {devOpen && (
            <View style={[styles.devBody, { backgroundColor: c.surface, borderColor: c.goldBorder }]}>
              <Text style={[styles.devText, { color: c.textSecondary }]}>
                Hai un'attività e vorresti un'app come questa? Si può fare, senza impegno.
              </Text>

              <View style={styles.devRow}>
                <Text style={[styles.devRateLabel, { color: c.textMuted }]}>Valuta l'app:</Text>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map(n => (
                    <TouchableOpacity key={n} onPress={() => rateApp(n)} activeOpacity={0.7} style={styles.starBtn}>
                      <Text style={[styles.star, { color: n <= appRating ? '#C9A84C' : c.textMuted }]}>
                        {n <= appRating ? '★' : '☆'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <TouchableOpacity style={styles.devWhatsBtn} onPress={openDevWhatsApp} activeOpacity={0.85}>
                <LinearGradient
                  colors={['#25D366', '#1DA851']}
                  style={styles.devWhatsGrad}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                >
                  <Text style={styles.devWhatsEmoji}>💬</Text>
                  <Text style={styles.devWhatsText}>Richiedi un'app su WhatsApp</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={{ height: 20 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F0F0F' },
  hero: { paddingBottom: 20 },
  heroContent: { paddingTop: 50, paddingHorizontal: 20 },
  greetingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  greeting: { fontSize: 14, color: 'rgba(255,255,255,0.6)' },
  userName: { fontSize: 24, fontWeight: '800', color: '#FFFFFF' },
  greetingActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ratingBadge: {
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row',
    alignItems: 'center', borderWidth: 1, borderColor: 'rgba(201,168,76,0.3)',
  },
  starIcon: { color: '#C9A84C', fontSize: 13 },
  ratingText: { color: '#C9A84C', fontWeight: '800', fontSize: 13 },
  logoutBtn: {
    width: 40, height: 40, borderRadius: 10,
    backgroundColor: 'rgba(231,76,60,0.12)',
    borderWidth: 1, borderColor: 'rgba(231,76,60,0.35)',
    alignItems: 'center', justifyContent: 'center',
  },
  logoutIcon: { fontSize: 20 },

  homePhotoCard: {
    borderRadius: 16, overflow: 'hidden', marginBottom: 16,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.25)',
    height: 190, backgroundColor: 'rgba(0,0,0,0.2)',
  },
  homePhoto: { width: '100%', height: '100%' },
  homePhotoOverlay: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    paddingTop: 44, paddingBottom: 16, paddingHorizontal: 16, alignItems: 'center',
  },
  homePhotoLabel: { color: '#C9A84C', fontSize: 10, letterSpacing: 3, marginBottom: 6, fontWeight: '700' },
  homePhotoTitle: { color: '#FFFFFF', fontWeight: '900', fontSize: 18, letterSpacing: 3, textAlign: 'center' },
  homePhotoAddr: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 4 },

  quickStats: {
    flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14, padding: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  statItem: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.1)', marginHorizontal: 10 },
  statEmoji: { fontSize: 20, marginBottom: 4 },
  statLabel: { fontSize: 10, color: 'rgba(255,255,255,0.4)', marginBottom: 2 },
  statValue: { fontSize: 11, color: '#C9A84C', fontWeight: '700' },

  ctaSection: { padding: 20, gap: 12 },
  bookButton: { borderRadius: 16, overflow: 'hidden', elevation: 8 },
  bookGradient: { flexDirection: 'row', alignItems: 'center', padding: 18, gap: 14 },
  bookBtnEmoji: { fontSize: 28 },
  bookButtonText: { fontSize: 18, fontWeight: '800', color: '#000000' },
  bookButtonSub: { fontSize: 12, color: 'rgba(0,0,0,0.6)' },
  chevron: { color: '#000000', fontSize: 28, marginLeft: 'auto', fontWeight: '300' },

  manualButton: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    borderRadius: 16, padding: 16,
    borderWidth: 1,
  },
  manualBtnEmoji: { fontSize: 26 },
  manualBtnText: { fontSize: 16, fontWeight: '800' },
  manualBtnSub: { fontSize: 12, marginTop: 2 },

  periodicButton: { borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(201,168,76,0.3)' },
  periodicGradient: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 14 },
  periodicEmoji: { fontSize: 26 },
  periodicText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  periodicSub: { fontSize: 12, color: 'rgba(255,255,255,0.5)' },

  section: { paddingHorizontal: 20, marginBottom: 24 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF', marginBottom: 14, letterSpacing: 0.5 },

  annTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  annNewPill: {
    backgroundColor: '#e74c3c', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2,
  },
  annNewPillTxt: { color: '#fff', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  annCard: { borderRadius: 14, borderWidth: 1, padding: 14 },
  annCardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  annDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#C9A84C' },
  annCardTitle: { flex: 1, fontSize: 15, fontWeight: '800' },
  annCardDate: { fontSize: 11, fontWeight: '600' },
  annCardBody: { fontSize: 13, lineHeight: 19, marginTop: 6 },

  waitBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 22 },
  waitCard: { width: '100%', maxWidth: 420, borderRadius: 18, borderWidth: 1, padding: 20 },
  waitTitle: { fontSize: 18, fontWeight: '900' },
  waitSub: { fontSize: 12.5, lineHeight: 18, marginTop: 6 },
  waitLabel: { fontSize: 11, fontWeight: '700', marginTop: 16, marginBottom: 8, letterSpacing: 0.5 },
  waitChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  waitChip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  waitInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, height: 46, fontSize: 14, marginTop: 14,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) },
  waitBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },

  barbersRow: { flexDirection: 'row', gap: 8 },
  barberCard: { flex: 1, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(201,168,76,0.2)' },
  barberPhoto: { width: '100%', height: 170 },
  barberNameOverlay: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    paddingTop: 30, paddingBottom: 10, alignItems: 'center',
  },
  barberName: { color: '#FFFFFF', fontWeight: '900', fontSize: 12, textAlign: 'center', paddingHorizontal: 4 },
  barberRole: { color: '#C9A84C', fontSize: 9, fontWeight: '600', marginTop: 2 },

  categoryScroll: { marginBottom: 14 },
  categoryChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20,
    paddingHorizontal: 14, paddingVertical: 8, marginRight: 10,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  categoryChipActive: { backgroundColor: 'rgba(201,168,76,0.2)', borderColor: '#C9A84C' },
  catEmoji: { fontSize: 14 },
  catLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 13 },
  catLabelActive: { color: '#C9A84C', fontWeight: '700' },

  servicesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  serviceCard: {
    width: (width - 52) / 2,
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 16,
    padding: 16, borderWidth: 1, borderColor: 'rgba(201,168,76,0.15)',
  },
  serviceIconWrap: {
    width: 44, height: 44, borderRadius: 12,
    backgroundColor: 'rgba(201,168,76,0.1)',
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
  },
  serviceEmoji: { fontSize: 18 },
  serviceEmojiLg: { fontSize: 24 },
  serviceName: { color: '#FFFFFF', fontWeight: '700', fontSize: 14, marginBottom: 8 },
  serviceDetails: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  clockEmoji: { fontSize: 11, color: 'rgba(255,255,255,0.5)' },
  serviceTime: { color: 'rgba(255,255,255,0.5)', fontSize: 11 },
  servicePrice: { color: '#C9A84C', fontWeight: '800', fontSize: 16 },

  hoursCard: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 16,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.15)', overflow: 'hidden',
  },
  sponsorIntro: {
    color: 'rgba(255,255,255,0.45)', fontSize: 12, marginBottom: 12, marginTop: -8,
  },
  sponsorCard: {
    borderRadius: 16, overflow: 'hidden', marginBottom: 10,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.25)',
  },
  sponsorGradient: {
    flexDirection: 'row', alignItems: 'center',
    padding: 14, gap: 12,
  },
  sponsorIconWrap: {
    width: 56, height: 56, borderRadius: 14,
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  sponsorEmoji: { fontSize: 28 },
  sponsorName: { color: '#FFFFFF', fontWeight: '800', fontSize: 15, marginBottom: 2 },
  sponsorTagline: { color: '#C9A84C', fontSize: 11, fontWeight: '600', marginBottom: 6 },
  sponsorMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 },
  sponsorMetaIcon: { fontSize: 10 },
  sponsorMeta: { color: 'rgba(255,255,255,0.55)', fontSize: 11 },
  sponsorArrow: { color: '#C9A84C', fontSize: 28, fontWeight: '300' },
  devHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14,
    borderWidth: 1,
  },
  devHeaderIcon: { fontSize: 18 },
  devHeaderText: { fontSize: 14, fontWeight: '700' },
  devHeaderSub: { fontSize: 11, fontWeight: '700', marginTop: 1 },
  devChevron: { fontSize: 16, fontWeight: '900' },
  devBody: {
    borderRadius: 12, padding: 14, marginTop: 8, borderWidth: 1,
  },
  devText: { fontSize: 12.5, lineHeight: 18 },
  devRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, flexWrap: 'wrap' },
  devRateLabel: { fontSize: 12, fontWeight: '600' },
  starsRow: { flexDirection: 'row', gap: 4 },
  starBtn: { padding: 1 },
  star: { fontSize: 24, lineHeight: 28 },
  devWhatsBtn: { borderRadius: 12, overflow: 'hidden', marginTop: 14 },
  devWhatsGrad: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 11,
  },
  devWhatsEmoji: { fontSize: 18 },
  devWhatsText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },

  hourRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 16 },
  hourRowBorder: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  hourDay: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
  hourTime: { color: '#C9A84C', fontSize: 13 },
  hourClosed: { color: 'rgba(255,255,255,0.3)' },
});
