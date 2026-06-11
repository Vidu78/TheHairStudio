import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Platform, Linking,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../context/AppContext';
import { getPalette } from '../theme';
import {
  subscribe, canPromptInstall, promptInstall, isInstalled, isIOS, isStandalone,
} from '../utils/pwaInstall';

// URL pubblico dell'app (da aprire in Safari su iPhone per installarla).
const APP_URL = 'https://the-hair-studio.vercel.app';

function isAndroid() {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

// ─── Tab "Scarica app" ────────────────────────────────────────────────────────
// Spiega come installare The Hair Studio sul telefono come una vera app:
// • iPhone/iPad (Safari): istruzioni Condividi → Aggiungi a schermata Home.
// • Android/Chrome: pulsante che apre il prompt nativo di installazione.
// In più mostra il link dell'app, copiabile/apribile, da usare su iPhone.
export default function DownloadAppScreen() {
  const { theme } = useApp();
  const c = getPalette(theme);
  const heroColors = c.isDark ? ['#0A0A0A', '#141414'] : ['#FBFAF7', '#F1E9D8'];

  const [, force] = useState(0);
  const [note, setNote] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const unsub = subscribe(() => force((n) => n + 1));
    return unsub;
  }, []);

  const installed = Platform.OS === 'web' && isInstalled();
  const ios = isIOS();
  const android = isAndroid();
  const canPrompt = canPromptInstall();

  const handleInstall = async () => {
    const ok = await promptInstall();
    if (ok) setNote('Installazione avviata: a breve trovi l’icona nella schermata Home.');
    else setNote('Apri il menu del browser (⋮) e scegli «Installa app» / «Aggiungi a schermata Home».');
  };

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(APP_URL);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      }
    } catch (_) {}
    Linking.openURL(APP_URL).catch(() => {});
  };

  const handleOpen = () => { Linking.openURL(APP_URL).catch(() => {}); };

  const s = makeStyles(c);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg0 }}>
      <LinearGradient colors={heroColors} style={s.hero}>
        <Text style={s.heroIcon}>📲</Text>
        <Text style={s.heroTitle}>Scarica l’app</Text>
        <Text style={s.heroSub}>
          Aggiungi The Hair Studio alla schermata Home: si apre a tutto schermo come un’app,
          più veloce e senza la barra del browser.
        </Text>
      </LinearGradient>

      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        {installed ? (
          <View style={s.okCard}>
            <Text style={s.okIcon}>✅</Text>
            <Text style={s.okTitle}>App già installata</Text>
            <Text style={s.okSub}>La stai usando in modalità app. Buoni tagli! 💈</Text>
          </View>
        ) : (
          <>
            {/* iPhone / iPad — Safari non ha prompt nativo: istruzioni manuali */}
            <View style={[s.card, ios && s.cardActive]}>
              <View style={s.cardHead}>
                <Text style={s.platEmoji}>🍏</Text>
                <Text style={s.cardTitle}>iPhone / iPad (Safari)</Text>
              </View>

              {[
                ['1', 'Apri questa pagina con Safari, poi tocca il tasto Condividi  ⬆️  nella barra in basso.'],
                ['2', 'Scorri le opzioni e tocca «Aggiungi alla schermata Home»  ➕.'],
                ['3', 'Conferma con «Aggiungi» in alto a destra: l’icona compare sulla Home.'],
              ].map(([n, txt]) => (
                <View key={n} style={s.step}>
                  <View style={s.badge}><Text style={s.badgeTxt}>{n}</Text></View>
                  <Text style={s.stepTxt}>{txt}</Text>
                </View>
              ))}

              <Text style={s.hint}>
                Funziona solo da <Text style={s.bold}>Safari</Text> (non da Chrome su iPhone).
              </Text>
            </View>

            {/* Android / desktop Chrome — prompt nativo */}
            <View style={[s.card, android && s.cardActive]}>
              <View style={s.cardHead}>
                <Text style={s.platEmoji}>🤖</Text>
                <Text style={s.cardTitle}>Android (Chrome)</Text>
              </View>

              {Platform.OS === 'web' && (canPrompt || android) ? (
                <TouchableOpacity style={s.installBtn} onPress={handleInstall} activeOpacity={0.85}>
                  <Text style={s.installBtnTxt}>⬇️  Installa app</Text>
                </TouchableOpacity>
              ) : null}

              <Text style={s.hint}>
                Se non compare la finestra di installazione, apri il menu <Text style={s.bold}>⋮</Text> del
                browser e scegli <Text style={s.bold}>«Installa app»</Text> o <Text style={s.bold}>«Aggiungi a schermata Home»</Text>.
              </Text>
            </View>

            {note ? (
              <View style={s.noteBox}><Text style={s.noteTxt}>{note}</Text></View>
            ) : null}
          </>
        )}

        {/* Link dell'app — da copiare e aprire in Safari sull'iPhone */}
        <View style={s.linkCard}>
          <Text style={s.linkLabel}>Link dell’app</Text>
          <Text style={s.linkUrl} numberOfLines={1}>{APP_URL}</Text>
          <View style={s.linkBtns}>
            <TouchableOpacity style={[s.linkBtn, s.linkBtnGhost]} onPress={handleCopy} activeOpacity={0.85}>
              <Text style={s.linkBtnGhostTxt}>{copied ? '✓ Copiato' : '📋 Copia link'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.linkBtn, s.linkBtnGold]} onPress={handleOpen} activeOpacity={0.85}>
              <Text style={s.linkBtnGoldTxt}>↗ Apri</Text>
            </TouchableOpacity>
          </View>
          <Text style={s.linkHint}>
            Su iPhone: copia il link, incollalo in <Text style={s.bold}>Safari</Text> e segui i 3 passaggi qui sopra.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function makeStyles(c) {
  return StyleSheet.create({
    hero: {
      paddingTop: 64, paddingBottom: 28, paddingHorizontal: 22,
      alignItems: 'center',
      borderBottomWidth: 1, borderBottomColor: c.goldBorder,
    },
    heroIcon: { fontSize: 44, marginBottom: 6 },
    heroTitle: { color: c.gold, fontSize: 26, fontWeight: '900', letterSpacing: 0.3 },
    heroSub: { color: c.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 8, lineHeight: 19, maxWidth: 360 },

    content: { padding: 18, paddingBottom: 40, gap: 14 },

    card: {
      backgroundColor: c.cardBg,
      borderRadius: 16, padding: 16,
      borderWidth: 1, borderColor: c.border,
    },
    cardActive: { borderColor: c.goldBorder, backgroundColor: c.goldSoft },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
    platEmoji: { fontSize: 22 },
    cardTitle: { color: c.textPrimary, fontSize: 16, fontWeight: '800' },

    step: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 },
    badge: {
      width: 24, height: 24, borderRadius: 12, marginTop: 1,
      backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center',
    },
    badgeTxt: { color: c.isDark ? '#1a1a1a' : '#fff', fontWeight: '900', fontSize: 12 },
    stepTxt: { color: c.textSecondary, fontSize: 13.5, flex: 1, lineHeight: 19 },

    hint: { color: c.textMuted, fontSize: 11.5, lineHeight: 16, marginTop: 4 },
    bold: { color: c.gold, fontWeight: '800' },

    installBtn: {
      backgroundColor: c.gold, borderRadius: 12,
      paddingVertical: 13, alignItems: 'center', marginBottom: 10,
    },
    installBtnTxt: { color: c.isDark ? '#1a1a1a' : '#fff', fontWeight: '900', fontSize: 15 },

    noteBox: {
      backgroundColor: c.surface, borderRadius: 12, padding: 12,
      borderWidth: 1, borderColor: c.border,
    },
    noteTxt: { color: c.textSecondary, fontSize: 13, lineHeight: 18 },

    okCard: {
      backgroundColor: c.goldSoft, borderRadius: 16, padding: 20, alignItems: 'center',
      borderWidth: 1, borderColor: c.goldBorder,
    },
    okIcon: { fontSize: 34, marginBottom: 6 },
    okTitle: { color: c.gold, fontSize: 17, fontWeight: '900' },
    okSub: { color: c.textSecondary, fontSize: 13, marginTop: 4, textAlign: 'center' },

    linkCard: {
      backgroundColor: c.bg2, borderRadius: 16, padding: 16,
      borderWidth: 1, borderColor: c.border,
    },
    linkLabel: { color: c.textMuted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
    linkUrl: { color: c.gold, fontSize: 15, fontWeight: '700', marginTop: 4, marginBottom: 12 },
    linkBtns: { flexDirection: 'row', gap: 10 },
    linkBtn: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
    linkBtnGhost: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.goldBorder },
    linkBtnGhostTxt: { color: c.gold, fontWeight: '800', fontSize: 14 },
    linkBtnGold: { backgroundColor: c.gold },
    linkBtnGoldTxt: { color: c.isDark ? '#1a1a1a' : '#fff', fontWeight: '900', fontSize: 14 },
    linkHint: { color: c.textMuted, fontSize: 11.5, lineHeight: 16, marginTop: 12 },
  });
}
