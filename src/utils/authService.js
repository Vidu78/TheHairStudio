import { supabase } from '../config/supabase';

// Verifica che la sessione Supabase sia valida; se scaduta prova a rinnovarla.
// Lancia NO_SESSION o SESSION_EXPIRED se non è possibile continuare.
export async function ensureValidToken() {
  const { data: { session }, error } = await supabase.auth.getSession();

  if (error || !session) {
    throw new Error('NO_SESSION');
  }

  const now = Math.floor(Date.now() / 1000);
  if (session.expires_at && now >= session.expires_at - 60) {
    const { error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) throw new Error('SESSION_EXPIRED');
  }
}
