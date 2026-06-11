import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Platform } from 'react-native';

// Guida visiva all'installazione su iPhone/iPad (Safari non ha prompt nativo).
// Overlay elegante con i 2-3 passaggi illustrati + freccia animata verso il
// tasto Condividi della barra di Safari.
export default function IOSInstallGuide({ visible, onClose }) {
  const bounce = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bounce, { toValue: 1, duration: 650, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(bounce, { toValue: 0, duration: 650, useNativeDriver: Platform.OS !== 'web' }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [visible]);

  if (!visible) return null;

  const translateY = bounce.interpolate({ inputRange: [0, 1], outputRange: [0, 12] });

  return (
    <View style={styles.backdrop}>
      <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />

      <View style={styles.card}>
        <View style={styles.handle} />

        <Text style={styles.title}>Installa The Hair Studio</Text>
        <Text style={styles.subtitle}>Aggiungila alla schermata Home in 3 passaggi</Text>

        {/* Step 1 */}
        <View style={styles.step}>
          <View style={styles.badge}><Text style={styles.badgeText}>1</Text></View>
          <View style={styles.shareIcon}>
            <Text style={styles.shareArrow}>↑</Text>
            <View style={styles.shareBox} />
          </View>
          <Text style={styles.stepText}>
            Tocca il tasto <Text style={styles.bold}>Condividi</Text> nella barra di Safari
          </Text>
        </View>

        {/* Step 2 */}
        <View style={styles.step}>
          <View style={styles.badge}><Text style={styles.badgeText}>2</Text></View>
          <Text style={styles.stepEmoji}>➕</Text>
          <Text style={styles.stepText}>
            Scorri e scegli <Text style={styles.bold}>Aggiungi alla schermata Home</Text>
          </Text>
        </View>

        {/* Step 3 */}
        <View style={styles.step}>
          <View style={styles.badge}><Text style={styles.badgeText}>3</Text></View>
          <Text style={styles.stepEmoji}>✅</Text>
          <Text style={styles.stepText}>
            Conferma <Text style={styles.bold}>Aggiungi</Text> in alto a destra
          </Text>
        </View>

        {/* Freccia animata verso la barra di Safari */}
        <View style={styles.arrowWrap}>
          <Text style={styles.arrowHint}>Il tasto Condividi è qui sotto</Text>
          <Animated.Text style={[styles.arrowDown, { transform: [{ translateY }] }]}>⬇</Animated.Text>
        </View>

        <TouchableOpacity style={styles.okBtn} onPress={onClose} activeOpacity={0.85}>
          <Text style={styles.okText}>Ho capito</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center', justifyContent: 'flex-end',
    zIndex: 10000,
  },
  card: {
    width: '100%', maxWidth: 480,
    backgroundColor: '#141414',
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.4)',
    paddingHorizontal: 22, paddingTop: 12, paddingBottom: 28,
    boxShadow: '0 -8px 40px rgba(0,0,0,0.6)',
  },
  handle: {
    width: 44, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignSelf: 'center', marginBottom: 16,
  },
  title: { color: '#fff', fontSize: 19, fontWeight: '900', textAlign: 'center' },
  subtitle: { color: 'rgba(255,255,255,0.55)', fontSize: 13, textAlign: 'center', marginTop: 4, marginBottom: 18 },

  step: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12, marginBottom: 10,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)',
  },
  badge: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: '#C9A84C', alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { color: '#1a1a1a', fontWeight: '900', fontSize: 13 },
  stepEmoji: { fontSize: 22, width: 26, textAlign: 'center' },
  shareIcon: { width: 26, alignItems: 'center', justifyContent: 'center' },
  shareArrow: { color: '#4aa3ff', fontSize: 16, fontWeight: '900', lineHeight: 14, marginBottom: -2 },
  shareBox: {
    width: 16, height: 11,
    borderWidth: 2, borderColor: '#4aa3ff', borderTopWidth: 0,
    borderBottomLeftRadius: 3, borderBottomRightRadius: 3,
  },
  stepText: { color: 'rgba(255,255,255,0.85)', fontSize: 13, flex: 1, lineHeight: 18 },
  bold: { color: '#C9A84C', fontWeight: '800' },

  arrowWrap: { alignItems: 'center', marginTop: 6, marginBottom: 14 },
  arrowHint: { color: 'rgba(255,255,255,0.5)', fontSize: 12, marginBottom: 2 },
  arrowDown: { color: '#C9A84C', fontSize: 26 },

  okBtn: {
    backgroundColor: '#C9A84C', borderRadius: 12,
    paddingVertical: 13, alignItems: 'center',
  },
  okText: { color: '#1a1a1a', fontWeight: '900', fontSize: 15 },
});
