import React from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { ROW_HEIGHT } from '../utils/calendarUtils';

const STATUS_COLOR = {
  confirmed: '#2ecc71',
  pending:   '#f39c12',
  cancelled: '#e74c3c',
};

// Origine della prenotazione (per riconoscimento rapido + statistiche)
const SOURCE_INFO = {
  app:    { icon: '📱', label: 'App' },
  ai:     { icon: '🤖', label: 'AI' },
  manual: { icon: '✍️', label: 'Manuale' },
  walkin: { icon: '🚶', label: 'Senza app' },
};
function getSourceKey(b) {
  if (b && b.source && SOURCE_INFO[b.source]) return b.source;
  // Fallback per prenotazioni create prima del tracciamento sorgente
  if (b && b.clientId) return 'app';
  return 'walkin';
}

// Una prestazione è "eseguita" quando il suo orario di fine è già passato
// (e non è annullata). Serve a ombreggiare le card come su Managely.
export function isBookingCompleted(b) {
  if (!b || b.status === 'cancelled' || !b.date || !b.time) return false;
  const [h, m] = String(b.time).split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return false;
  const start = new Date(b.date + 'T00:00:00');
  start.setHours(h, m, 0, 0);
  const durMin = (b.slots ?? 1) === 0 ? 15 : (b.slots || 1) * 30;
  const end = start.getTime() + durMin * 60000;
  return end <= Date.now();
}

export default function BookingCard({ booking, height, style, theme, showPrice }) {
  const color      = STATUS_COLOR[booking.status] || '#888';
  const isCancelled = booking.status === 'cancelled';
  const completed   = isBookingCompleted(booking);
  const isCompact   = height < ROW_HEIGHT * 1.6; // card da 1 slot: mostra solo nome + ora
  const isLight     = theme && theme.isDark === false;
  const hasPrice    = showPrice && booking.price != null && booking.price !== '';
  const src         = SOURCE_INFO[getSourceKey(booking)];

  // Su web: tratteggio diagonale leggero per le prestazioni eseguite (effetto Managely)
  const hatchStyle = Platform.OS === 'web' ? {
    backgroundImage: isLight
      ? 'repeating-linear-gradient(45deg, rgba(0,0,0,0.08) 0, rgba(0,0,0,0.08) 5px, transparent 5px, transparent 11px)'
      : 'repeating-linear-gradient(45deg, rgba(255,255,255,0.07) 0, rgba(255,255,255,0.07) 5px, transparent 5px, transparent 11px)',
  } : null;

  return (
    <View style={[
      styles.card,
      { borderLeftColor: color, height },
      isLight && { backgroundColor: 'rgba(0,0,0,0.05)' },
      completed && styles.completed,
      completed && (isLight ? { backgroundColor: 'rgba(0,0,0,0.06)' } : { backgroundColor: 'rgba(120,120,120,0.16)' }),
      isCancelled && styles.cancelled,
      style,
    ]}>
      {/* Overlay tratteggio "eseguito" */}
      {completed && !isCancelled && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 5 }, hatchStyle]} />
      )}

      <Text style={[
        styles.clientName,
        isLight && { color: '#1a1a1a' },
        completed && { color: isLight ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.6)' },
      ]} numberOfLines={1}>
        {booking.clientName}
      </Text>

      {!isCompact && (
        <Text style={[styles.service, isLight && { color: 'rgba(0,0,0,0.5)' }]} numberOfLines={1}>
          {booking.service}
        </Text>
      )}

      <View style={styles.footer}>
        <View style={styles.footerLeft}>
          <Text style={styles.srcTag} numberOfLines={1}>
            {src.icon}{!isCompact ? ` ${src.label}` : ''}
          </Text>
          <Text style={[styles.time, isLight && { color: 'rgba(0,0,0,0.45)' }]}>{booking.time}</Text>
        </View>
        {hasPrice && (
          <Text style={[styles.price, { color: isLight ? '#7a6320' : '#C9A84C' }]}>
            {Number(booking.price).toFixed(2)} €
          </Text>
        )}
      </View>

      {/* Indicatore status / spunta "eseguito" */}
      {completed && !isCancelled ? (
        <Text style={styles.doneCheck}>✓</Text>
      ) : (
        <View style={[styles.statusDot, { backgroundColor: color }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderLeftWidth: 3,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 4,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  cancelled: {
    opacity: 0.38,
  },
  completed: {
    opacity: 0.6,
  },
  doneCheck: {
    position: 'absolute',
    top: 2,
    right: 4,
    fontSize: 9,
    fontWeight: '900',
    color: '#2ecc71',
  },
  clientName: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 13,
  },
  service: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 9,
    lineHeight: 12,
    marginTop: 1,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minWidth: 0,
    flexShrink: 1,
  },
  srcTag: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 8,
    fontWeight: '700',
  },
  time: {
    color: 'rgba(255,255,255,0.3)',
    fontSize: 8,
  },
  price: {
    fontSize: 9,
    fontWeight: '900',
  },
  statusDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 5,
    height: 5,
    borderRadius: 3,
  },
});
