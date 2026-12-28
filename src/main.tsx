import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './install';
import App from './App';
import { CrashGuard, reportError, resetApp } from './Crash';
import { setRegistration } from './pwa';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import './index.css';

// L'appli a démarré : l'écran d'ouverture (index.html) ne proposera pas de la recharger.
window.__cgBooted = true;

const once = (key: string) => {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, '1');
  } catch {
    /* stockage indisponible : on tente quand même une fois */
  }
  return true;
};

// Un morceau de l'appli (la carte, par exemple) introuvable après une mise à jour : on recharge une fois.
window.addEventListener('vite:preloadError', (e) => {
  if (!once('covoitgo-recharge')) return reportError('chunk', (e as Event & { payload?: unknown }).payload);
  e.preventDefault();
  window.location.reload();
});

// Feuille de style absente (copie abîmée) : l'appli serait affichée sans mise en forme. On la recharge proprement une fois.
if (!getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()) {
  reportError('css', new Error('feuille de style non chargée'));
  if (once('covoitgo-css')) resetApp();
}
window.addEventListener('error', (e) => e.error && reportError('error', e.error));
window.addEventListener('unhandledrejection', (e) => reportError('promise', e.reason));

// Une appli installée reste souvent ouverte en arrière-plan sans jamais être rechargée : on vérifie
// les mises à jour à chaque retour dans l'appli (au plus toutes les 5 min) et toutes les heures.
// Une nouvelle version s'installe puis recharge la page d'elle-même.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    setRegistration(reg);
    let last = Date.now();
    const check = () => {
      if (!navigator.onLine || Date.now() - last < 5 * 60_000) return;
      last = Date.now();
      reg.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
    setInterval(() => {
      last = 0;
      check();
    }, 60 * 60_000);
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CrashGuard>
      <App />
    </CrashGuard>
  </React.StrictMode>,
);
