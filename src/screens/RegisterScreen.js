import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, Alert, ScrollView,
  Dimensions, StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../context/AppContext';
import { getPalette } from '../theme';

const { width } = Dimensions.get('window');

export default function RegisterScreen({ navigation }) {
  const { registerUser, theme } = useApp();
  const c = getPalette(theme);
  const bgColors = c.isDark ? ['#0A0A0A', '#1A1209', '#0A0A0A'] : ['#FCFBF8', '#F3ECDD', '#FCFBF8'];
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [loading, setLoading] = useState(false);

  const showAlert = (title, msg) => {
    if (Platform.OS === 'web') window.alert(`${title}\n\n${msg}`);
    else Alert.alert(title, msg);
  };

  const handleRegister = async () => {
    if (!name.trim()) { showAlert('Attenzione', 'Inserisci il nome completo'); return; }
    if (!email.trim() || !email.includes('@')) { showAlert('Attenzione', 'Inserisci un indirizzo email valido'); return; }
    if (!phone.trim()) { showAlert('Attenzione', 'Inserisci il numero di telefono'); return; }
    if (password.length < 6) { showAlert('Attenzione', 'La password deve essere di almeno 6 caratteri'); return; }
    if (password !== confirmPassword) { showAlert('Attenzione', 'Le password non coincidono'); return; }

    setLoading(true);
    const result = await registerUser(name.trim(), email.trim().toLowerCase(), phone.trim(), password);
    setLoading(false);

    if (result === true) {
      navigation.replace('Welcome', { userName: name.trim() });
    } else if (result === 'confirm') {
      if (Platform.OS === 'web') {
        window.alert(`📧 Controlla la tua email!\n\nAbbiamo inviato un link di conferma a ${email.trim()}.\n\nClicca il link per attivare il tuo account, poi accedi.`);
        navigation.replace('Login');
      } else {
        Alert.alert(
          '📧 Controlla la tua email!',
          `Abbiamo inviato un link di conferma a ${email.trim()}.\n\nClicca il link per attivare il tuo account, poi accedi.`,
          [{ text: 'OK', onPress: () => navigation.replace('Login') }]
        );
      }
    } else {
      showAlert('Errore', 'Email già registrata oppure servizio non disponibile. Prova ad accedere.');
    }
  };

  return (
    <LinearGradient colors={bgColors} style={styles.container}>
      <StatusBar barStyle={c.isDark ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >

          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
              <Text style={styles.backIcon}>‹</Text>
            </TouchableOpacity>
            <View style={styles.logoMini}>
              <Text style={styles.logoIcon}>✂</Text>
            </View>
            <Text style={[styles.title, { color: c.textPrimary }]}>REGISTRATI</Text>
            <Text style={styles.subtitle}>Crea il tuo account</Text>
          </View>

          {/* Form */}
          <View style={[styles.formContainer, { backgroundColor: c.surface, borderColor: c.goldBorder }]}>
            <Text style={[styles.formTitle, { color: c.textPrimary }]}>Nuovo Account</Text>
            <Text style={[styles.formSubtitle, { color: c.textSecondary }]}>Inserisci i tuoi dati per iniziare</Text>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>NOME COMPLETO</Text>
              <View style={[styles.inputWrapper, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Text style={styles.inputIcon}>👤</Text>
                <TextInput
                  style={[styles.input, { color: c.textPrimary }]}
                  placeholder="Es. Giovanni Rossi"
                  placeholderTextColor={c.textMuted}
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>EMAIL</Text>
              <View style={[styles.inputWrapper, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Text style={styles.inputIcon}>📧</Text>
                <TextInput
                  style={[styles.input, { color: c.textPrimary }]}
                  placeholder="Es. giovanni@email.com"
                  placeholderTextColor={c.textMuted}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>TELEFONO</Text>
              <View style={[styles.inputWrapper, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Text style={styles.inputIcon}>📱</Text>
                <TextInput
                  style={[styles.input, { color: c.textPrimary }]}
                  placeholder="+39 000 000 0000"
                  placeholderTextColor={c.textMuted}
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>PASSWORD</Text>
              <View style={[styles.inputWrapper, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Text style={styles.inputIcon}>🔒</Text>
                <TextInput
                  style={[styles.input, { flex: 1, color: c.textPrimary }]}
                  placeholder="Min. 6 caratteri"
                  placeholderTextColor={c.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPass}
                  autoCapitalize="none"
                />
                <TouchableOpacity onPress={() => setShowPass(!showPass)}>
                  <Text style={styles.showPass}>{showPass ? '🙈' : '👁️'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>CONFERMA PASSWORD</Text>
              <View style={[styles.inputWrapper, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Text style={styles.inputIcon}>🔐</Text>
                <TextInput
                  style={[styles.input, { flex: 1, color: c.textPrimary }]}
                  placeholder="Ripeti la password"
                  placeholderTextColor={c.textMuted}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry={!showConfirmPass}
                  autoCapitalize="none"
                />
                <TouchableOpacity onPress={() => setShowConfirmPass(!showConfirmPass)}>
                  <Text style={styles.showPass}>{showConfirmPass ? '🙈' : '👁️'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.registerButton, loading && styles.registerButtonDisabled]}
              onPress={handleRegister}
              disabled={loading}
            >
              <LinearGradient
                colors={['#C9A84C', '#A87C30']}
                style={styles.registerGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                <Text style={styles.registerButtonText}>
                  {loading ? '⏳ Registrazione...' : '✅ Registrati'}
                </Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.loginLink}
              onPress={() => navigation.replace('Login')}
            >
              <Text style={[styles.loginLinkText, { color: c.textSecondary }]}>
                Hai gia' un account?{' '}
                <Text style={styles.loginLinkBold}>Accedi</Text>
              </Text>
            </TouchableOpacity>
          </View>

          {/* Footer info */}
          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: c.textMuted }]}>📍 Via Alessandro Manzoni, 38 • Noci (BA)</Text>
          </View>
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
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
  },
  header: { alignItems: 'center', marginBottom: 14, position: 'relative' },
  backBtn: {
    position: 'absolute', left: 0, top: 0,
    width: 36, height: 36, alignItems: 'center', justifyContent: 'center',
  },
  backIcon: { color: '#C9A84C', fontSize: 28 },
  logoMini: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderWidth: 2, borderColor: '#C9A84C',
    alignItems: 'center', justifyContent: 'center', marginBottom: 6,
  },
  logoIcon: { fontSize: 22, color: '#C9A84C' },
  title: { fontSize: 18, fontWeight: '900', color: '#FFFFFF', letterSpacing: 4 },
  subtitle: { fontSize: 11, color: '#C9A84C', letterSpacing: 3, marginTop: 2 },
  formContainer: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.2)',
  },
  formTitle: { fontSize: 16, fontWeight: '800', color: '#FFFFFF', marginBottom: 2 },
  formSubtitle: { fontSize: 11, color: 'rgba(255,255,255,0.5)', marginBottom: 12 },
  inputGroup: { marginBottom: 8 },
  label: { fontSize: 10, color: '#C9A84C', fontWeight: '600', marginBottom: 4, letterSpacing: 1 },
  inputWrapper: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.2)',
    paddingHorizontal: 12, height: 44,
  },
  inputIcon: { fontSize: 16, marginRight: 8 },
  input: { flex: 1, color: '#FFFFFF', fontSize: 15 },
  showPass: { fontSize: 18, paddingLeft: 6 },
  registerButton: { marginTop: 6, borderRadius: 12, overflow: 'hidden' },
  registerButtonDisabled: { opacity: 0.6 },
  registerGradient: { paddingVertical: 13, alignItems: 'center' },
  registerButtonText: { color: '#000000', fontSize: 15, fontWeight: '800', letterSpacing: 1 },
  loginLink: { marginTop: 10, alignItems: 'center' },
  loginLinkText: { color: 'rgba(255,255,255,0.5)', fontSize: 13 },
  loginLinkBold: { color: '#C9A84C', fontWeight: '700' },
  footer: { alignItems: 'center', marginTop: 14 },
  footerText: { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
});
