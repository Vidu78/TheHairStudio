import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  TextInput, Dimensions, Platform, Linking, Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../context/AppContext';
import CalendarDayStrip from '../components/CalendarDayStrip';
import CalendarGrid from '../components/CalendarGrid';
import AdminPeriodicModal from '../components/AdminPeriodicModal';
import { DAYS_IT, MONTHS_IT, formatDateStr } from '../utils/calendarUtils';
import AdminDashboard from './AdminDashboard';

// ─── Costanti layout ─────────────────────────────────────────────────────────
const SIDEBAR_WIDTH_DESKTOP = 220;
const SIDEBAR_WIDTH_TABLET  = 84;
const PROFILE_WIDTH         = 320;
const MOBILE_BREAKPOINT     = 760;
const TABLET_BREAKPOINT     = 1100;

const TABS = [
  { id: 'agenda',       label: 'Agenda',       icon: '📅' },
  { id: 'clienti',      label: 'Clienti',      icon: '👥' },
  { id: 'statistiche',  label: 'Statistiche',  icon: '📊' },
  { id: 'notifiche',    label: 'Notifiche',    icon: '🔔' },
  { id: 'impostazioni', label: 'Impostazioni', icon: '⚙️' },
];

// Lunedì/Domenica chiusi → forza al primo martedì utile
function getInitialDate() {
  const today = new Date();
  const day = today.getDay();
  if (day === 0) { const d = new Date(today); d.setDate(today.getDate() + 2); return d; }
  if (day === 1) { const d = new Date(today); d.setDate(today.getDate() + 1); return d; }
  return today;
}

function useViewport() {
  const [size, setSize] = useState(() => Dimensions.get('window'));
  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => setSize(window));
    return () => sub?.remove?.();
  }, []);
  return size;
}

// ─── AdminShell ──────────────────────────────────────────────────────────────
export default function AdminShell({ navigation }) {
  const { isAdmin, currentUser, logout, notifications, bookings, fetchClients } = useApp();
  const [tab, setTab]                 = useState('agenda');
  const [profileOpen, setProfileOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { width } = useViewport();

  const isMobile  = width < MOBILE_BREAKPOINT;
  const isTablet  = width >= MOBILE_BREAKPOINT && width < TABLET_BREAKPOINT;
  const isDesktop = width >= TABLET_BREAKPOINT;
  const sidebarW  = isDesktop ? SIDEBAR_WIDTH_DESKTOP : SIDEBAR_WIDTH_TABLET;
  const showSidebar = isMobile ? sidebarOpen : true;

  useEffect(() => {
    if (tab === 'clienti') fetchClients?.();
  }, [tab]);

  // Notifiche count (cancellazioni unread + pending)
  const alertsCount = useMemo(() => {
    const pend = (bookings || []).filter(b => b.status === 'pending').length;
    const cancUnread = (notifications || []).filter(n => n.type === 'cancellation' && !n.read).length;
    return pend + cancUnread;
  }, [bookings, notifications]);

  // Se non admin, redirect (safety net — normalmente AppNavigator già protegge)
  useEffect(() => {
    if (!isAdmin && navigation) {
      try { navigation.replace('Login'); } catch (_) {}
    }
  }, [isAdmin]);

  const renderTab = () => {
    switch (tab) {
      case 'agenda':       return <AgendaPanel />;
      case 'clienti':      return <ClientsPanel />;
      case 'statistiche':  return <AdminDashboard embedded forcedTab="overview" navigation={navigation} />;
      case 'notifiche':    return <AdminDashboard embedded forcedTab="bookings" navigation={navigation} />;
      case 'impostazioni': return <AdminDashboard embedded forcedTab="barbers" navigation={navigation} />;
      default:             return null;
    }
  };

  const tabLabel = TABS.find(t => t.id === tab)?.label || '';

  return (
    <View style={[styles.root, { flexDirection: 'row' }]}>
      {/* SIDEBAR */}
      {showSidebar && (
        <View style={[
          styles.sidebar,
          { width: sidebarW },
          isMobile && styles.sidebarOverlay,
        ]}>
          <View style={styles.brand}>
            <Text allowFontScaling={false} style={styles.brandIcon}>✂️</Text>
            {isDesktop && <Text allowFontScaling={false} numberOfLines={1} style={styles.brandText}>The Hair Studio</Text>}
          </View>

          <View style={styles.navList}>
            {TABS.map(t => {
              const active = tab === t.id;
              const badge = t.id === 'notifiche' && alertsCount > 0 ? alertsCount : null;
              return (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.navItem, active && styles.navItemActive]}
                  onPress={() => { setTab(t.id); if (isMobile) setSidebarOpen(false); }}
                  activeOpacity={0.7}
                >
                  <View style={styles.navIconWrap}>
                    <Text allowFontScaling={false} style={[styles.navIcon, active && styles.navIconActive]}>{t.icon}</Text>
                    {badge && (
                      <View style={styles.navBadge}><Text allowFontScaling={false} style={styles.navBadgeText}>{badge}</Text></View>
                    )}
                  </View>
                  {(isDesktop || isMobile) && (
                    <Text allowFontScaling={false} numberOfLines={1} style={[styles.navLabel, active && styles.navLabelActive]}>{t.label}</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.sidebarFooter}>
            <Text style={styles.verText}>ver. 2.0.0 PWA</Text>
          </View>
        </View>
      )}

      {/* Overlay mobile per chiudere sidebar */}
      {isMobile && sidebarOpen && (
        <TouchableOpacity
          style={styles.mobileBackdrop}
          activeOpacity={1}
          onPress={() => setSidebarOpen(false)}
        />
      )}

      {/* CONTENT */}
      <View style={styles.content}>
        {/* Top bar */}
        <View style={styles.topbar}>
          <View style={styles.topbarLeft}>
            {isMobile && (
              <TouchableOpacity onPress={() => setSidebarOpen(true)} style={styles.iconBtn}>
                <Text allowFontScaling={false} style={styles.iconBtnIcon}>☰</Text>
              </TouchableOpacity>
            )}
            <Text allowFontScaling={false} numberOfLines={1} style={styles.topbarTitle}>{tabLabel.toUpperCase()}</Text>
          </View>
          <View style={styles.topbarRight}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setTab('notifiche')}
            >
              {alertsCount > 0 && (
                <View style={styles.topBadge}><Text allowFontScaling={false} style={styles.topBadgeText}>{alertsCount}</Text></View>
              )}
              <Text allowFontScaling={false} style={styles.iconBtnIcon}>🔔</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn, styles.profileBtn]}
              onPress={() => setProfileOpen(true)}
            >
              <Text allowFontScaling={false} style={styles.profileInitial}>{(currentUser?.name?.[0] || 'A').toUpperCase()}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Body */}
        <View style={styles.body}>{renderTab()}</View>
      </View>

      {/* PROFILE DRAWER */}
      {profileOpen && (
        <ProfileDrawer
          onClose={() => setProfileOpen(false)}
          onLogout={() => {
            setProfileOpen(false);
            if (Platform.OS === 'web') {
              if (window.confirm("Vuoi uscire dall'area admin?")) logout();
            } else {
              Alert.alert('Logout', "Vuoi uscire dall'area admin?", [
                { text: 'Annulla', style: 'cancel' },
                { text: 'Esci', style: 'destructive', onPress: logout },
              ]);
            }
          }}
          currentUser={currentUser}
          bookingsCount={(bookings || []).filter(b => b.status !== 'cancelled').length}
        />
      )}
    </View>
  );
}

// ─── AGENDA PANEL (calendario grande tutto-spazio) ───────────────────────────
function AgendaPanel() {
  const { bookings, barbers, fetchBookings } = useApp();
  const [selectedDate, setSelectedDate] = useState(getInitialDate());
  const [periodicOpen, setPeriodicOpen] = useState(false);
  const selectedDateStr = formatDateStr(selectedDate);

  const dayTotal = bookings.filter(b => b.date === selectedDateStr && b.status !== 'cancelled').length;
  const dayRevenue = bookings
    .filter(b => b.date === selectedDateStr && b.status === 'confirmed')
    .reduce((sum, b) => sum + (b.price || 0), 0);
  const dateLabel = `${DAYS_IT[selectedDate.getDay()]} ${selectedDate.getDate()} ${MONTHS_IT[selectedDate.getMonth()]} ${selectedDate.getFullYear()}`;

  return (
    <View style={agendaStyles.wrap}>
      <View style={agendaStyles.header}>
        <View style={{ flex: 1 }}>
          <Text style={agendaStyles.label}>OGGI</Text>
          <Text style={agendaStyles.date}>{dateLabel}</Text>
        </View>
        <View style={agendaStyles.headerRight}>
          {dayTotal > 0 && (
            <View style={agendaStyles.statPill}>
              <Text style={agendaStyles.statPillText}>
                {dayTotal} app. · €{dayRevenue}
              </Text>
            </View>
          )}
          <TouchableOpacity
            style={agendaStyles.periodicBtn}
            onPress={() => setPeriodicOpen(true)}
            activeOpacity={0.85}
          >
            <Text style={agendaStyles.periodicBtnText}>🔄 Nuova periodica</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={agendaStyles.todayBtn}
            onPress={() => setSelectedDate(getInitialDate())}
            activeOpacity={0.7}
          >
            <Text style={agendaStyles.todayBtnText}>Oggi</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={agendaStyles.refreshBtn}
            onPress={() => fetchBookings?.()}
            activeOpacity={0.7}
          >
            <Text style={agendaStyles.todayBtnText}>↻</Text>
          </TouchableOpacity>
        </View>
      </View>

      <CalendarDayStrip
        selectedDate={selectedDate}
        onDayPress={setSelectedDate}
        bookings={bookings}
      />
      <CalendarGrid
        selectedDate={selectedDate}
        bookings={bookings}
        barbers={barbers}
      />

      <AdminPeriodicModal visible={periodicOpen} onClose={() => setPeriodicOpen(false)} />
    </View>
  );
}

// ─── CLIENTS PANEL ───────────────────────────────────────────────────────────
function ClientsPanel() {
  const { clients, bookings, fetchClients } = useApp();
  const [query, setQuery] = useState('');

  useEffect(() => { fetchClients?.(); }, []);

  const enriched = useMemo(() => {
    const map = {};
    (bookings || []).forEach(b => {
      if (!b.clientId) return;
      map[b.clientId] = (map[b.clientId] || 0) + 1;
    });
    return (clients || []).map(c => ({
      ...c,
      bookingsCount: map[c.id] || 0,
    }));
  }, [clients, bookings]);

  const filtered = useMemo(() => {
    if (!query.trim()) return enriched;
    const q = query.toLowerCase();
    return enriched.filter(c =>
      (c.name || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q)
    );
  }, [enriched, query]);

  const callClient = (phone) => {
    if (!phone) return;
    const cleaned = phone.replace(/[^\d+]/g, '');
    if (Platform.OS === 'web') {
      window.location.href = `tel:${cleaned}`;
    } else {
      Linking.openURL(`tel:${cleaned}`);
    }
  };

  return (
    <View style={clientStyles.wrap}>
      <View style={clientStyles.header}>
        <Text style={clientStyles.title}>Clienti <Text style={clientStyles.count}>({filtered.length})</Text></Text>
      </View>

      <View style={clientStyles.searchRow}>
        <View style={clientStyles.searchBox}>
          <Text style={clientStyles.searchIcon}>🔎</Text>
          <TextInput
            style={clientStyles.searchInput}
            placeholder="Cerca per nome, telefono o email…"
            placeholderTextColor="rgba(255,255,255,0.35)"
            value={query}
            onChangeText={setQuery}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Text style={clientStyles.searchClear}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Tabella */}
      <View style={clientStyles.tableHeader}>
        <Text style={[clientStyles.colHeader, { flex: 2 }]}>NOME</Text>
        <Text style={[clientStyles.colHeader, { flex: 2 }]}>TELEFONO</Text>
        <Text style={[clientStyles.colHeader, { flex: 2 }]}>EMAIL</Text>
        <Text style={[clientStyles.colHeader, { width: 70, textAlign: 'right' }]}>PREN.</Text>
      </View>

      <ScrollView style={clientStyles.list} showsVerticalScrollIndicator={false}>
        {filtered.length === 0 && (
          <View style={clientStyles.emptyWrap}>
            <Text style={clientStyles.emptyIcon}>👥</Text>
            <Text style={clientStyles.emptyText}>
              {query ? `Nessun cliente per "${query}"` : 'Nessun cliente registrato ancora'}
            </Text>
            <Text style={clientStyles.emptyHint}>
              I clienti compaiono qui automaticamente quando si registrano nell'app.
            </Text>
          </View>
        )}
        {filtered.map(c => (
          <View key={c.id} style={clientStyles.row}>
            <View style={[clientStyles.cell, { flex: 2 }]}>
              <View style={clientStyles.avatar}>
                <Text style={clientStyles.avatarText}>{(c.name?.[0] || '?').toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={clientStyles.name} numberOfLines={1}>{c.name}</Text>
                {c.createdAt && (
                  <Text style={clientStyles.sub} numberOfLines={1}>
                    Iscritto: {new Date(c.createdAt).toLocaleDateString('it-IT')}
                  </Text>
                )}
              </View>
            </View>
            <View style={[clientStyles.cell, { flex: 2 }]}>
              {c.phone ? (
                <TouchableOpacity onPress={() => callClient(c.phone)} activeOpacity={0.7}>
                  <Text style={clientStyles.phone}>{c.phone}</Text>
                </TouchableOpacity>
              ) : (
                <Text style={clientStyles.muted}>—</Text>
              )}
            </View>
            <View style={[clientStyles.cell, { flex: 2 }]}>
              <Text style={clientStyles.email} numberOfLines={1}>
                {c.email || '—'}
              </Text>
            </View>
            <View style={[clientStyles.cell, { width: 70, justifyContent: 'flex-end' }]}>
              <View style={clientStyles.bookingBadge}>
                <Text style={clientStyles.bookingBadgeText}>{c.bookingsCount}</Text>
              </View>
            </View>
          </View>
        ))}
        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

// ─── PROFILE DRAWER ──────────────────────────────────────────────────────────
function ProfileDrawer({ onClose, onLogout, currentUser, bookingsCount }) {
  return (
    <>
      <TouchableOpacity style={styles.drawerBackdrop} activeOpacity={1} onPress={onClose} />
      <View style={styles.drawer}>
        <View style={styles.drawerHeader}>
          <Text style={styles.drawerTitle}>IL TUO PROFILO</Text>
          <TouchableOpacity onPress={onClose} style={styles.drawerCloseBtn}>
            <Text style={styles.drawerCloseIcon}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20 }}>
          <View style={styles.profileTop}>
            <View style={styles.profileAvatar}>
              <Text style={styles.profileAvatarText}>
                {(currentUser?.name?.[0] || 'A').toUpperCase()}
              </Text>
            </View>
            <Text style={styles.profileName}>The Hair Studio</Text>
            <Text style={styles.profileEmail}>{currentUser?.email || ''}</Text>
            <Text style={styles.profileAddress}>via Manzoni 38, 70015 Noci (BA)</Text>
            <TouchableOpacity style={styles.exitBtn} onPress={onLogout}>
              <Text style={styles.exitBtnText}>ESCI</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.divider} />

          <ProfileRow label="Prenotazioni attive" value={String(bookingsCount)} />
          <ProfileRow label="Piano abbonamento" value="Legacy" />
          <ProfileRow label="Scadenza abbonamento" value="01 set 2026" />

          <View style={styles.divider} />

          <ProfileRow label="ID Account" value={(currentUser?.id || '').slice(0, 20) + '…'} mono />
          <ProfileRow label="Modalità" value="PWA Web" />
          <ProfileRow label="Versione" value="2.0.0" />
        </ScrollView>
      </View>
    </>
  );
}

function ProfileRow({ label, value, mono }) {
  return (
    <View style={styles.profileRow}>
      <Text style={styles.profileRowLabel}>{label}</Text>
      <Text style={[styles.profileRowValue, mono && { fontFamily: Platform.OS === 'web' ? 'monospace' : 'Courier' }]}>{value}</Text>
    </View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0A0A0A' },

  // SIDEBAR
  sidebar: {
    backgroundColor: '#0F0F0F',
    borderRightWidth: 1,
    borderRightColor: 'rgba(201,168,76,0.12)',
    paddingTop: 28,
    paddingBottom: 16,
    justifyContent: 'space-between',
  },
  sidebarOverlay: {
    position: 'absolute', top: 0, bottom: 0, left: 0,
    zIndex: 50,
    width: 240,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, shadowOffset: { width: 4, height: 0 },
    elevation: 12,
  },
  mobileBackdrop: {
    position: 'absolute', top: 0, bottom: 0, left: 0, right: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    zIndex: 40,
  },
  brand: {
    paddingHorizontal: 18,
    marginBottom: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandIcon: { fontSize: 22 },
  brandText: { color: '#C9A84C', fontWeight: '900', fontSize: 14, letterSpacing: 0.5 },

  navList: { flex: 1, paddingHorizontal: 8 },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  navItemActive: {
    backgroundColor: 'rgba(201,168,76,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.35)',
  },
  navIconWrap: { position: 'relative', width: 26, alignItems: 'center' },
  navIcon: { fontSize: 18, opacity: 0.55 },
  navIconActive: { opacity: 1 },
  navBadge: {
    position: 'absolute', top: -4, right: -8,
    minWidth: 16, height: 16, borderRadius: 8,
    backgroundColor: '#e74c3c',
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 4,
  },
  navBadgeText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  navLabel: { color: 'rgba(255,255,255,0.55)', fontSize: 13, fontWeight: '600' },
  navLabelActive: { color: '#C9A84C', fontWeight: '800' },

  sidebarFooter: {
    paddingHorizontal: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
  },
  verText: { color: 'rgba(255,255,255,0.25)', fontSize: 10 },

  // CONTENT
  content: { flex: 1, minWidth: 0 },
  topbar: {
    height: 56,
    backgroundColor: '#0F0F0F',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topbarLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  topbarTitle: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1.5 },
  topbarRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  iconBtn: {
    width: 38, height: 38, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center', justifyContent: 'center',
    position: 'relative',
  },
  iconBtnIcon: { fontSize: 18 },
  topBadge: {
    position: 'absolute', top: 4, right: 4,
    minWidth: 14, height: 14, borderRadius: 7,
    backgroundColor: '#e74c3c',
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 3, zIndex: 1,
  },
  topBadgeText: { color: '#fff', fontSize: 8, fontWeight: '900' },
  profileBtn: { backgroundColor: '#C9A84C' },
  profileInitial: { color: '#000', fontWeight: '900', fontSize: 14 },

  body: { flex: 1, minHeight: 0 },

  // PROFILE DRAWER
  drawerBackdrop: {
    position: 'absolute', top: 0, bottom: 0, left: 0, right: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
    zIndex: 90,
  },
  drawer: {
    position: 'absolute', top: 0, bottom: 0, right: 0,
    width: PROFILE_WIDTH, maxWidth: '95%',
    backgroundColor: '#FFFFFF',
    zIndex: 100,
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 24, shadowOffset: { width: -6, height: 0 },
    elevation: 16,
  },
  drawerHeader: {
    height: 56,
    paddingHorizontal: 20,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  drawerTitle: { color: '#1a1a1a', fontWeight: '800', fontSize: 13, letterSpacing: 1 },
  drawerCloseBtn: { padding: 6 },
  drawerCloseIcon: { fontSize: 18, color: '#1a1a1a' },

  profileTop: { alignItems: 'center', marginBottom: 18 },
  profileAvatar: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: 'rgba(201,168,76,0.18)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 12,
    borderWidth: 2, borderColor: '#C9A84C',
  },
  profileAvatarText: { color: '#A87C30', fontSize: 30, fontWeight: '900' },
  profileName: { color: '#1a1a1a', fontWeight: '900', fontSize: 18 },
  profileEmail: { color: 'rgba(0,0,0,0.55)', fontSize: 12, marginTop: 4 },
  profileAddress: { color: 'rgba(0,0,0,0.45)', fontSize: 11, marginTop: 4, textAlign: 'center' },
  exitBtn: {
    marginTop: 14,
    backgroundColor: '#C9A84C',
    borderRadius: 10,
    paddingHorizontal: 28, paddingVertical: 10,
  },
  exitBtnText: { color: '#1a1a1a', fontWeight: '900', fontSize: 13, letterSpacing: 1 },

  divider: { height: 1, backgroundColor: 'rgba(0,0,0,0.08)', marginVertical: 14 },
  profileRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 10,
  },
  profileRowLabel: { color: 'rgba(0,0,0,0.55)', fontSize: 12 },
  profileRowValue: { color: '#1a1a1a', fontSize: 13, fontWeight: '700', maxWidth: '60%' },
});

const agendaStyles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#0F0F0F' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18, paddingVertical: 12,
    backgroundColor: '#0A0A0A',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  label: { color: 'rgba(255,255,255,0.4)', fontSize: 11, letterSpacing: 1, fontWeight: '700' },
  date: { color: '#C9A84C', fontWeight: '800', fontSize: 14, marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statPill: {
    backgroundColor: 'rgba(201,168,76,0.12)',
    borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 5,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.28)',
  },
  statPillText: { color: '#C9A84C', fontWeight: '700', fontSize: 12 },
  periodicBtn: {
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 6,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.45)',
  },
  periodicBtnText: { color: '#C9A84C', fontWeight: '800', fontSize: 12 },
  todayBtn: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 6,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  refreshBtn: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 10,
    paddingHorizontal: 10, paddingVertical: 6,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  todayBtnText: { color: 'rgba(255,255,255,0.75)', fontWeight: '800', fontSize: 12 },
});

const clientStyles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#0F0F0F' },
  header: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8 },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  count: { color: '#C9A84C', fontWeight: '700', fontSize: 18 },

  searchRow: { paddingHorizontal: 20, marginBottom: 14 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12, paddingHorizontal: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    height: 44,
    gap: 10,
  },
  searchIcon: { fontSize: 15 },
  searchInput: {
    flex: 1, color: '#fff', fontSize: 14,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  searchClear: { color: 'rgba(255,255,255,0.5)', fontSize: 18, paddingHorizontal: 4 },

  tableHeader: {
    flexDirection: 'row',
    paddingHorizontal: 20, paddingBottom: 8,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)',
    gap: 12,
  },
  colHeader: { color: 'rgba(255,255,255,0.45)', fontSize: 10, fontWeight: '800', letterSpacing: 1 },

  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    paddingHorizontal: 20, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center',
    gap: 12,
  },
  cell: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  avatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.35)',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#C9A84C', fontWeight: '900', fontSize: 14 },
  name: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  sub:  { color: 'rgba(255,255,255,0.35)', fontSize: 10, marginTop: 2 },
  phone: { color: '#C9A84C', fontSize: 13, fontWeight: '600' },
  email: { color: 'rgba(255,255,255,0.7)', fontSize: 12 },
  muted: { color: 'rgba(255,255,255,0.3)', fontSize: 13 },

  bookingBadge: {
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderRadius: 12,
    paddingHorizontal: 10, paddingVertical: 4,
    minWidth: 36, alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.3)',
  },
  bookingBadgeText: { color: '#C9A84C', fontWeight: '900', fontSize: 12 },

  emptyWrap: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 30 },
  emptyIcon: { fontSize: 56, marginBottom: 12, opacity: 0.4 },
  emptyText: { color: 'rgba(255,255,255,0.55)', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  emptyHint: { color: 'rgba(255,255,255,0.3)', fontSize: 12, textAlign: 'center', marginTop: 8 },
});
