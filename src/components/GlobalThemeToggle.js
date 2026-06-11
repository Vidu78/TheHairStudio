import React from 'react';
import { TouchableOpacity, Text, StyleSheet, Platform } from 'react-native';
import { useApp } from '../context/AppContext';
import { getPalette } from '../theme';

// Pulsante tondo flottante per cambiare tema chiaro/scuro — raggiungibile da
// QUALSIASI schermata dell'app (renderizzato a livello root sopra la navigazione).
export default function GlobalThemeToggle({ hidden }) {
  const { theme, toggleTheme } = useApp();
  const c = getPalette(theme);

  if (hidden) return null;

  return (
    <TouchableOpacity
      onPress={toggleTheme}
      activeOpacity={0.8}
      style={[
        styles.btn,
        {
          backgroundColor: c.bg2,
          borderColor: c.goldBorder,
        },
      ]}
      accessibilityLabel="Cambia tema chiaro/scuro"
    >
      <Text style={styles.icon}>{c.isDark ? '☀️' : '🌙'}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    position: Platform.OS === 'web' ? 'fixed' : 'absolute',
    bottom: 92,
    right: 16,
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    zIndex: 9999,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 6px 18px rgba(0,0,0,0.35)' }
      : { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 10 }),
  },
  icon: { fontSize: 20 },
});
