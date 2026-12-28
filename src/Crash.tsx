import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { supabase } from './supabase';
import { SUPPORT_URL } from './Assistance';

// Filet de sécurité de l'appli : une erreur ne laisse plus jamais une page blanche.
// Les erreurs sont notées côté serveur (table client_errors) pour pouvoir les corriger.

declare global {
  interface Window {
    __cgBooted?: boolean;
    __cgReset?: () => void;
  }
}

// Coupures réseau : rien à corriger dans l'appli, on ne les note pas.
const NOISE = /AbortError|Failed to fetch|Load failed|NetworkError|network error|ResizeObserver/i;
const seen = new Set<string>();
let sent = 0;

export function reportError(kind: string, err: unknown, extra?: string) {
  const e = err instanceof Error ? err : new Error(String(err));
  const message = `${e.name !== 'Error' ? `${e.name}: ` : ''}${e.message}`.trim();
  if (!message || !navigator.onLine || NOISE.test(message) || seen.has(message) || ++sent > 10) return;
  seen.add(message);
  supabase
    .rpc('log_client_error', {
      p: {
        kind,
        message,
        stack: [e.stack, extra].filter(Boolean).join('\n---\n'),
        url: window.location.href,
        version: __VERSION__.number,
        ua: navigator.userAgent,
      },
    })
    .then(() => {});
}

// Recharge propre : vide la copie gardée par le téléphone (service worker et caches), puis recharge.
export function resetApp() {
  if (window.__cgReset) window.__cgReset();
  else window.location.reload();
}

function ReloadButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="primary"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        resetApp();
      }}
    >
      {busy ? 'Rechargement…' : '↻ Recharger l’appli'}
    </button>
  );
}

// Écran de chargement : au bout de 12 s, propose de recharger plutôt que d'attendre indéfiniment.
export function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 12_000);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className="muted center pad loading-screen" aria-live="polite">
      <p>{slow ? (navigator.onLine ? 'Ça prend plus de temps que prévu…' : 'Pas de connexion. Vérifie ton réseau.') : 'Chargement…'}</p>
      {slow && <ReloadButton />}
    </div>
  );
}

export class CrashGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError('render', error, info.componentStack ?? undefined);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="crash" role="alert">
        <span className="crash-icon" aria-hidden="true">
          🚧
        </span>
        <h1>Petit souci d’affichage</h1>
        <p>L’appli a rencontré une erreur. Recharge-la : tes trajets et ton compte ne sont pas touchés.</p>
        <ReloadButton />
        <a className="link" href={SUPPORT_URL}>
          Toujours bloqué ? Contacter le support
        </a>
      </div>
    );
  }
}
