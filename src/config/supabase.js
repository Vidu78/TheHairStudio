import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const SUPABASE_URL     = 'https://yxlvgeatcgsodsrbakbq.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_GWPjU0tqGZBB75zzjBJl6w_O_9fFu5J';

// IMPORTANTE: catturato a livello modulo PRIMA che Supabase legga e svuoti hash/query.
// Cosi' anche dopo che detectSessionInUrl ha consumato i tokens, sappiamo che e' un flusso recovery.
// Riconosce ENTRAMBI i formati: implicit (#access_token + #type=recovery) e PKCE (?code + ?type=recovery).
const _initialUrl = (typeof window !== 'undefined' && Platform.OS === 'web') ? window.location.href : '';
const _initialHash = (typeof window !== 'undefined' && Platform.OS === 'web') ? (window.location.hash || '') : '';
const _initialSearch = (typeof window !== 'undefined' && Platform.OS === 'web') ? (window.location.search || '') : '';

export const INITIAL_URL = _initialUrl;
export const INITIAL_HASH = _initialHash;
export const INITIAL_SEARCH = _initialSearch;

export const IS_RECOVERY_FLOW = (() => {
  if (Platform.OS !== 'web') return false;
  try {
    return _initialHash.includes('type=recovery')
        || _initialSearch.includes('type=recovery')
        || (_initialSearch.includes('code=') && _initialSearch.includes('recovery'))
        || _initialHash.includes('access_token'); // implicit token presente = flusso auth
  } catch (_) { return false; }
})();

// PKCE code estratto dalla query string (se presente)
export const INITIAL_AUTH_CODE = (() => {
  if (Platform.OS !== 'web') return null;
  try {
    const m = _initialSearch.match(/[?&]code=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch (_) { return null; }
})();

// SecureStore su native (persistente tra riavvii), localStorage su web
const storage = Platform.OS === 'web'
  ? {
      getItem:    (key)        => Promise.resolve(localStorage.getItem(key)),
      setItem:    (key, value) => { localStorage.setItem(key, value); return Promise.resolve(); },
      removeItem: (key)        => { localStorage.removeItem(key);     return Promise.resolve(); },
    }
  : {
      // SecureStore accetta solo chiavi alfanumeriche + underscore
      getItem:    (key) => SecureStore.getItemAsync(key.replace(/[^a-zA-Z0-9_]/g, '_')),
      setItem:    (key, value) => SecureStore.setItemAsync(key.replace(/[^a-zA-Z0-9_]/g, '_'), value),
      removeItem: (key) => SecureStore.deleteItemAsync(key.replace(/[^a-zA-Z0-9_]/g, '_')),
    };

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage,
    autoRefreshToken:   true,
    persistSession:     true,
    detectSessionInUrl: Platform.OS === 'web',
    // PKCE flow: usa ?code= in query string invece di #access_token nell'hash
    // Cruciale per password recovery via Outlook/Gmail (Safe Links spesso strippa l'hash)
    flowType: 'pkce',
  },
});
