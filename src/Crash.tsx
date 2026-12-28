import { Component, type ErrorInfo, type ReactNode } from 'react';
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

let sent = 0;
export function reportError(kind: string, err: unknown, extra?: string) {
  if (sent++ > 10) return; // une boucle d'erreurs ne doit pas inonder la base
  const e = err instanceof Error ? err : new Error(String(err));
  supabase
    .rpc('log_client_error', {
      p: {
        kind,
        message: e.message,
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
        <button className="primary big" onClick={resetApp}>
          ↻ Recharger l’appli
        </button>
        <a className="link" href={SUPPORT_URL}>
          Toujours bloqué ? Contacter le support
        </a>
      </div>
    );
  }
}
