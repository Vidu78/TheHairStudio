// ─── Gestione installazione PWA (singleton) ───────────────────────────────────
// Cattura l'evento `beforeinstallprompt` al caricamento del modulo — quindi anche
// se scatta PRIMA che un componente venga montato — e lo espone a chi serve.
// Usato dal pulsante "Scarica app" della LoginScreen e dal banner.

let deferredPrompt = null;
let installed = false;
const listeners = new Set();

function emit() { listeners.forEach((fn) => { try { fn(); } catch (_) {} }); }

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    emit();
  });
}

export function isStandalone() {
  if (typeof window === 'undefined') return false;
  return window.navigator.standalone === true
      || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}

export function isInstalled() {
  return installed || isStandalone();
}

export function isIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = (navigator.userAgent || '').toLowerCase();
  return /iphone|ipad|ipod/.test(ua);
}

export function canPromptInstall() {
  return !!deferredPrompt;
}

// Mostra il prompt nativo (Android/Chrome). Ritorna true se l'utente ha accettato.
export async function promptInstall() {
  if (!deferredPrompt) return false;
  try {
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    deferredPrompt = null;
    emit();
    return choice?.outcome === 'accepted';
  } catch (_) {
    return false;
  }
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
