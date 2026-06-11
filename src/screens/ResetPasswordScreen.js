import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Alert, Platform, KeyboardAvoidingView, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase, IS_RECOVERY_FLOW, INITIAL_AUTH_CODE } from '../config/supabase';
import { useApp } from '../context/AppContext';
import { getPalette } from '../theme';

const SUPABASE_URL  = 'https://yxlvgeatcgsodsrbakbq.supabase.co';
const SUPABASE_ANON = 'sb_publishable_GWPjU0tqGZBB75zzjBJl6w_O_9fFu5J';

export default function ResetPasswordScreen({ navigation, route }) {
  const { theme } = useApp();
  const c = getPalette(theme);
  const bg2 = c.isDark ? ['#0A0A0A', '#141414'] : ['#FCFBF8', '#F3ECDD'];
  const bg3 = c.isDark ? ['#0A0A0A', '#141414', '#0D1B2A'] : ['#FCFBF8', '#F3ECDD', '#EFEAF2'];
  // Modalità: 'verifying' | 'otp' | 'password' | 'done' | 'expired'
  const [mode, setMode] = useState('verifying');
  const [recoveryEmail, setRecoveryEmail] = useState(route?.params?.email || '');
  const [otpCode, setOtpCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [statusMsg, setStatusMsg]   = useState('');
  const [statusKind, setStatusKind] = useState('');

  const setStatus = (msg, kind = 'info') => { setStatusMsg(msg); setStatusKind(kind); };

  // All'avvio: decidi quale UI mostrare
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // CASO A: l'utente è arrivato qui dopo aver chiesto "Recupera password" dal Login
      // → mostra SUBITO l'input OTP, ignora qualsiasi sessione precedente
      if (route?.params?.email) {
        // Pulisci eventuali sessioni residue per evitare confusione
        try { await supabase.auth.signOut(); } catch (_) {}
        if (cancelled) return;
        setRecoveryEmail(route.params.email);
        setMode('otp');
        setStatus(`Codice inviato a ${route.params.email}. Controlla l'email e digita il codice ricevuto qui sotto.`, 'info');
        console.log('[Reset] Mode=OTP (from Login forgot password)');
        return;
      }

      // CASO B: l'utente è arrivato cliccando il link nell'email
      setStatus('Verifico link di reset...', 'info');

      if (INITIAL_AUTH_CODE) {
        try {
          await supabase.auth.exchangeCodeForSession(INITIAL_AUTH_CODE);
          console.log('[Reset] PKCE exchange OK');
        } catch (e) {
          console.warn('[Reset] PKCE exchange fallito:', e?.message);
        }
      }
      await new Promise(r => setTimeout(r, 400));
      if (cancelled) return;

      const { data: { session } } = await supabase.auth.getSession();
      if (cancelled) return;

      if (session?.user?.email) {
        setRecoveryEmail(session.user.email);
        setMode('password');
        setStatus('', '');
        console.log('[Reset] Sessione OK -> mostra form password');
      } else if (IS_RECOVERY_FLOW) {
        // Link aperto ma session non recuperata → fallback OTP
        setMode('otp');
        setStatus('Link non valido o aperto in browser diverso. Inserisci il codice di 6 cifre che hai ricevuto via email.', 'info');
        console.log('[Reset] Link fallito -> mostra input OTP');
      } else {
        setMode('expired');
        setStatus('', '');
      }

      try {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.history.replaceState(null, '', window.location.pathname);
        }
      } catch (_) {}
    })();
    return () => { cancelled = true; };
  }, []);

  // Verifica il codice OTP (6 cifre dall'email)
  const handleVerifyOtp = async () => {
    setStatus('', '');
    const code = otpCode.trim();
    if (code.length < 6) {
      setStatus('Inserisci il codice completo ricevuto via email.', 'error');
      return;
    }
    if (!recoveryEmail) {
      setStatus('Email non disponibile. Torna al login e clicca di nuovo "Recupera password".', 'error');
      return;
    }
    setLoading(true);
    try {
      setStatus('Verifico codice...', 'info');
      const { data, error } = await supabase.auth.verifyOtp({
        email: recoveryEmail,
        token: code,
        type: 'recovery',
      });
      console.log('[Reset] verifyOtp result:', { user: data?.user?.email, error: error?.message });
      if (error) throw error;
      if (!data?.session) throw new Error('Sessione non creata dopo verifica codice.');
      setMode('password');
      setStatus('', '');
    } catch (e) {
      console.error('[Reset] verifyOtp errore:', e);
      let msg = e?.message || 'Codice non valido.';
      if (/invalid|wrong|expired|otp/i.test(msg)) {
        msg = 'Codice non valido o scaduto. Controlla di averlo digitato correttamente o richiedi un nuovo codice.';
      }
      setStatus(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Aggiorna password (chiamata REST diretta + fallback SDK)
  const updatePasswordViaREST = async (newPassword) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('NO_SESSION');
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: {
        'Content-Type':  'application/json',
        'apikey':        SUPABASE_ANON,
        'Authorization': `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ password: newPassword }),
    });
    const text = await resp.text();
    if (!resp.ok) throw new Error(`HTTP ${resp.status} – ${text}`);
    return text ? JSON.parse(text) : {};
  };

  const handleReset = async () => {
    setStatus('', '');
    if (!password || password.length < 6) {
      setStatus('La password deve essere di almeno 6 caratteri.', 'error');
      return;
    }
    if (password !== confirm) {
      setStatus('Le due password non coincidono.', 'error');
      return;
    }
    setLoading(true);
    try {
      setStatus('Verifico sessione...', 'info');
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('NO_SESSION');

      setStatus(`Aggiorno password per ${session.user.email}...`, 'info');
      try {
        await updatePasswordViaREST(password);
      } catch (restErr) {
        console.warn('[Reset] REST fallito, uso SDK:', restErr.message);
        const { data, error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        if (!data?.user) throw new Error('Risposta SDK vuota');
      }
      try { await supabase.auth.signOut(); } catch (_) {}
      setMode('done');
      setStatus('', '');
    } catch (e) {
      console.error('[Reset] handleReset errore:', e);
      let msg = e?.message || String(e);
      if (msg === 'NO_SESSION' || /session|jwt|expired|auth/i.test(msg)) {
        msg = 'Sessione scaduta. Torna al login e richiedi un nuovo codice.';
      }
      setStatus(`Errore: ${msg}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  // ──────────────────────────────────────────────────────────────────────
  // Render
  // ──────────────────────────────────────────────────────────────────────

  if (mode === 'done') {
    return (
      <LinearGradient colors={bg2} style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.successIcon}>✅</Text>
          <Text style={[styles.successTitle, { color: c.textPrimary }]}>Password aggiornata!</Text>
          <Text style={[styles.successText, { color: c.textSecondary }]}>Ora accedi con la tua nuova password.</Text>
          <TouchableOpacity style={styles.btn} onPress={() => navigation.replace('Login')}>
            <Text style={styles.btnText}>Vai al Login →</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  if (mode === 'expired') {
    return (
      <LinearGradient colors={bg2} style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.successIcon}>⏰</Text>
          <Text style={[styles.successTitle, { color: c.textPrimary }]}>Link non valido</Text>
          <Text style={[styles.successText, { color: c.textSecondary }]}>
            Non vedo un link di reset attivo.{'\n\n'}
            Torna al login e clicca "Recupera password" per ricevere una nuova email.
          </Text>
          <TouchableOpacity style={styles.btn} onPress={() => navigation.replace('Login')}>
            <Text style={styles.btnText}>Torna al Login →</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  const statusStyle =
    statusKind === 'error'   ? styles.statusErr :
    statusKind === 'success' ? styles.statusOk  :
                               styles.statusInfo;

  return (
    <LinearGradient colors={bg3} style={styles.container}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
          <View style={styles.logoWrap}>
            <Text style={styles.logoIcon}>✂</Text>
          </View>
          <Text style={[styles.title, { color: c.textPrimary }]}>Reimposta Password</Text>
          <Text style={[styles.subtitle, { color: c.textSecondary }]}>
            {mode === 'verifying' && 'Verifico il link in corso...'}
            {mode === 'otp'       && 'Inserisci il codice ricevuto via email'}
            {mode === 'password'  && 'Scegli una nuova password sicura'}
          </Text>

          {recoveryEmail ? (
            <View style={styles.emailBadge}>
              <Text style={styles.emailBadgeIcon}>📧</Text>
              <Text style={styles.emailBadgeText}>{recoveryEmail}</Text>
            </View>
          ) : null}

          {statusMsg ? (
            <View style={[styles.statusBanner, statusStyle]}>
              <Text style={styles.statusText}>{statusMsg}</Text>
            </View>
          ) : null}

          {/* MODE: OTP ENTRY */}
          {mode === 'otp' && (
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
              {!recoveryEmail && (
                <>
                  <Text style={styles.label}>LA TUA EMAIL</Text>
                  <View style={[styles.inputWrapper, { backgroundColor: c.surface, borderColor: c.border }]}>
                    <TextInput
                      style={[styles.input, { flex: 1, color: c.textPrimary }]}
                      placeholder="email del tuo account"
                      placeholderTextColor={c.textMuted}
                      value={recoveryEmail}
                      onChangeText={setRecoveryEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </View>
                </>
              )}
              <Text style={[styles.label, { marginTop: recoveryEmail ? 0 : 20 }]}>CODICE A 8 CIFRE</Text>
              <View style={[styles.inputWrapper, { backgroundColor: c.surface, borderColor: c.border }]}>
                <TextInput
                  style={[styles.input, { flex: 1, fontSize: 20, letterSpacing: 5, textAlign: 'center', color: c.textPrimary }]}
                  placeholder="--------"
                  placeholderTextColor={c.textMuted}
                  value={otpCode}
                  onChangeText={(t) => setOtpCode(t.replace(/[^0-9]/g, '').slice(0, 8))}
                  keyboardType="number-pad"
                  maxLength={8}
                  autoFocus
                />
              </View>

              <TouchableOpacity
                style={[styles.btn, loading && { opacity: 0.6 }]}
                onPress={handleVerifyOtp}
                disabled={loading}
              >
                <Text style={styles.btnText}>{loading ? 'Verifica...' : '🔐 Verifica codice'}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.backBtn} onPress={() => navigation.replace('Login')}>
                <Text style={styles.backBtnText}>← Non ho ricevuto il codice / Richiedine uno nuovo</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* MODE: PASSWORD ENTRY */}
          {mode === 'password' && (
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Text style={styles.label}>NUOVA PASSWORD</Text>
              <View style={[styles.inputWrapper, { backgroundColor: c.surface, borderColor: c.border }]}>
                <TextInput
                  style={[styles.input, { flex: 1, color: c.textPrimary }]}
                  placeholder="Minimo 6 caratteri"
                  placeholderTextColor={c.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPass}
                  autoCapitalize="none"
                  autoFocus
                />
                <TouchableOpacity onPress={() => setShowPass(!showPass)}>
                  <Text style={{ fontSize: 18, color: 'rgba(255,255,255,0.4)' }}>{showPass ? '🙈' : '👁'}</Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.label, { marginTop: 20 }]}>CONFERMA PASSWORD</Text>
              <View style={[styles.inputWrapper, { backgroundColor: c.surface, borderColor: c.border }]}>
                <TextInput
                  style={[styles.input, { flex: 1, color: c.textPrimary }]}
                  placeholder="Ripeti la password"
                  placeholderTextColor={c.textMuted}
                  value={confirm}
                  onChangeText={setConfirm}
                  secureTextEntry={!showPass}
                  autoCapitalize="none"
                />
              </View>

              <TouchableOpacity
                style={[styles.btn, loading && { opacity: 0.6 }]}
                onPress={handleReset}
                disabled={loading}
              >
                <Text style={styles.btnText}>{loading ? 'Salvataggio...' : '🔑 Salva nuova password'}</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* MODE: VERIFYING (spinner) */}
          {mode === 'verifying' && (
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Text style={{ color: 'rgba(255,255,255,0.6)', textAlign: 'center', padding: 20 }}>
                Sto verificando il link...
              </Text>
            </View>
          )}

          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.replace('Login')}>
            <Text style={styles.backBtnText}>← Torna al Login</Text>
          </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 28,
    justifyContent: 'center',
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  logoWrap: {
    width: 58, height: 58, borderRadius: 29,
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderWidth: 2, borderColor: '#C9A84C',
    alignItems: 'center', justifyContent: 'center',
    alignSelf: 'center', marginBottom: 12,
  },
  logoIcon: { fontSize: 26, color: '#C9A84C' },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', textAlign: 'center', marginBottom: 4 },
  subtitle: { color: 'rgba(255,255,255,0.5)', fontSize: 13, textAlign: 'center', marginBottom: 14, lineHeight: 18 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 16,
    padding: 18, borderWidth: 1, borderColor: 'rgba(201,168,76,0.2)',
  },
  label: { color: '#C9A84C', fontSize: 11, fontWeight: '700', letterSpacing: 1, marginBottom: 6 },
  inputWrapper: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.2)',
    paddingHorizontal: 12, height: 48,
  },
  input: { color: '#FFFFFF', fontSize: 15 },
  btn: {
    marginTop: 16, backgroundColor: '#C9A84C', borderRadius: 12,
    paddingVertical: 13, alignItems: 'center',
  },
  btnText: { color: '#000000', fontWeight: '800', fontSize: 15 },
  backBtn: { marginTop: 10, alignItems: 'center', paddingVertical: 6 },
  backBtnText: { color: 'rgba(201,168,76,0.7)', fontSize: 12, fontWeight: '600' },
  successIcon: { fontSize: 60, marginBottom: 16 },
  successTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', marginBottom: 10, textAlign: 'center' },
  successText: { color: 'rgba(255,255,255,0.6)', fontSize: 14, textAlign: 'center', marginBottom: 24, lineHeight: 20 },
  emailBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center',
    backgroundColor: 'rgba(201,168,76,0.1)', borderRadius: 20,
    paddingHorizontal: 14, paddingVertical: 6,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.3)',
    marginBottom: 16,
  },
  emailBadgeIcon: { fontSize: 13 },
  emailBadgeText: { color: '#C9A84C', fontSize: 13, fontWeight: '700' },
  statusBanner: {
    padding: 12, borderRadius: 10, marginBottom: 14,
    borderWidth: 1,
  },
  statusInfo: {
    backgroundColor: 'rgba(52,152,219,0.12)',
    borderColor: 'rgba(52,152,219,0.4)',
  },
  statusOk: {
    backgroundColor: 'rgba(46,204,113,0.12)',
    borderColor: 'rgba(46,204,113,0.4)',
  },
  statusErr: {
    backgroundColor: 'rgba(231,76,60,0.15)',
    borderColor: 'rgba(231,76,60,0.5)',
  },
  statusText: { color: '#FFFFFF', fontSize: 13, lineHeight: 18 },
});
