import { useCallback, useSyncExternalStore } from 'react';

// Installation de l'appli sur l'écran d'accueil (même règle que PaceApp) :
// déjà installée → rien ; le navigateur sait installer (Android, ordinateur) → bouton direct ;
// iPhone, ou Android sans bouton du navigateur → quelques étapes guidées.

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

// Le navigateur propose l'installation une seule fois, souvent avant l'affichage du premier écran :
// l'évènement est capturé dès le chargement (ce module est importé par main.tsx).
let deferred: InstallPrompt | null = null;
let installed = false;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version += 1;
  listeners.forEach((fn) => fn());
};

export const isStandalone = () => {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
};

if (typeof window !== 'undefined') {
  installed = isStandalone();
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPrompt;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    emit();
  });
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
export const isIOS = /iPad|iPhone|iPod/.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isAndroid = /Android/i.test(ua);
// Sur iPhone, seul Safari sait ajouter une appli à l'écran d'accueil (pas Chrome, ni les navigateurs
// intégrés d'Instagram, Facebook, WhatsApp…).
export const iosNotSafari = isIOS && /CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|Line\/|WhatsApp|GSA\//.test(ua);

export type InstallMode = 'hidden' | 'prompt' | 'guide';
export function installMode(env: { installed: boolean; hasPrompt: boolean; ios: boolean; android: boolean }): InstallMode {
  if (env.installed) return 'hidden';
  if (env.hasPrompt) return 'prompt';
  return env.ios || env.android ? 'guide' : 'hidden';
}

export function useInstall() {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const promptInstall = useCallback(async () => {
    const event = deferred;
    if (!event) return false;
    await event.prompt();
    const { outcome } = await event.userChoice;
    deferred = null;
    if (outcome === 'accepted') installed = true;
    emit();
    return outcome === 'accepted';
  }, []);
  const mode = installMode({ installed, hasPrompt: !!deferred, ios: isIOS, android: isAndroid });
  return { mode, installed, promptInstall };
}
