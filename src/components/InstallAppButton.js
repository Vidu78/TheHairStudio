import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import {
  subscribe, canPromptInstall, promptInstall, isInstalled, isIOS,
} from '../utils/pwaInstall';
import IOSInstallGuide from './IOSInstallGuide';

// Pulsante "Scarica app" per la pagina di login (come MareOra).
// - Android/Chrome: apre il prompt nativo di installazione PWA.
// - iOS Safari: niente prompt nativo → mostra le istruzioni "Condividi → Aggiungi a Home".
// - App già installata o piattaforma non-web: non mostra nulla.
export default function InstallAppButton() {
  const [, force] = useState(0);
  const [showIOSHint, setShowIOSHint] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const unsub = subscribe(() => force((n) => n + 1));
    return unsub;
  }, []);

  if (Platform.OS !== 'web') return null;
  if (isInstalled()) return null;

  // Su iOS mostriamo comunque il pulsante (porta alle istruzioni manuali).
  if (!canPromptInstall() && !isIOS()) return null;

  const handlePress = async () => {
    if (isIOS()) { setShowIOSHint(true); return; }
    const ok = await promptInstall();
    if (!ok && isIOS()) setShowIOSHint(true);
  };

  return (
    <View style={styles.wrap}>
      <TouchableOpacity style={styles.btn} onPress={handlePress} activeOpacity={0.85}>
        <Text style={styles.icon}>📲</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Scarica l'app</Text>
          <Text style={styles.sub}>Installala sul telefono · accesso rapido</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </TouchableOpacity>

      <IOSInstallGuide visible={showIOSHint} onClose={() => setShowIOSHint(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 14 },
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: 'rgba(201,168,76,0.10)',
    borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.45)',
  },
  icon: { fontSize: 24 },
  title: { color: '#C9A84C', fontWeight: '800', fontSize: 14 },
  sub: { color: 'rgba(255,255,255,0.5)', fontSize: 11, marginTop: 1 },
  chevron: { color: '#C9A84C', fontSize: 24, fontWeight: '300' },
  iosHint: {
    marginTop: 8, padding: 10, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  iosHintText: { color: 'rgba(255,255,255,0.75)', fontSize: 12, lineHeight: 17 },
  bold: { color: '#C9A84C', fontWeight: '900' },
});
