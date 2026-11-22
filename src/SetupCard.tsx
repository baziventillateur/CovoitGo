import { useEffect, useState } from 'react';
import { enablePush } from './push';
import { askLocation, locationState, pushState, type PermState } from './permissions';
import { useInstall } from './install';
import { InstallGuide } from './InstallGuide';
import type { Notify } from './api';

const LATER_KEY = 'covoitgo-config-plus-tard';

// Accueil : ce qui manque encore sur ce téléphone (installation, notifications, position).
// « Plus tard » la masque une semaine ; elle disparaît d'elle-même quand tout est fait.
export function SetupCard({ notify }: { notify: Notify }) {
  const { mode, promptInstall } = useInstall();
  const [push, setPush] = useState<PermState | null>(null);
  const [gps, setGps] = useState<PermState | null>(null);
  const [guide, setGuide] = useState(false);
  const [hidden, setHidden] = useState(() => {
    try {
      return Date.now() - Number(localStorage.getItem(LATER_KEY) ?? 0) < 7 * 86400_000;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (hidden) return;
    pushState().then(setPush).catch(() => {});
    locationState().then(setGps).catch(() => {});
  }, [hidden]);

  const rows = [
    mode !== 'hidden' && {
      key: 'install',
      icon: '📲',
      label: 'Installer l’appli',
      action: 'Installer',
      run: async () => {
        if (mode === 'prompt') {
          if (await promptInstall()) notify('Appli installée : ouvre-la depuis ton écran d’accueil');
        } else setGuide(true);
      },
    },
    push === 'off' && {
      key: 'push',
      icon: '🔔',
      label: 'Notifications',
      action: 'Activer',
      run: async () => {
        try {
          await enablePush();
          setPush('on');
          notify('Notifications activées');
        } catch (e) {
          notify((e as Error).message, 'err');
          pushState().then(setPush).catch(() => {});
        }
      },
    },
    gps === 'off' && {
      key: 'gps',
      icon: '📍',
      label: 'Position',
      action: 'Autoriser',
      run: async () => {
        const r = await askLocation();
        setGps(r);
        if (r === 'on') notify('Position autorisée');
      },
    },
  ].filter(Boolean) as { key: string; icon: string; label: string; action: string; run: () => Promise<void> }[];

  if (hidden || push === null || gps === null || !rows.length) return null;

  return (
    <>
      <div className="card setup">
        <div className="setup-head">
          <strong>Termine ta configuration</strong>
          <button
            className="link"
            onClick={() => {
              try {
                localStorage.setItem(LATER_KEY, String(Date.now()));
              } catch {
                /* stockage indisponible */
              }
              setHidden(true);
            }}
          >
            Plus tard
          </button>
        </div>
        {rows.map((r) => (
          <div className="setup-row" key={r.key}>
            <span className="setup-icon">{r.icon}</span>
            <span className="setup-label">{r.label}</span>
            <button className="primary small" onClick={r.run}>
              {r.action}
            </button>
          </div>
        ))}
      </div>
      {guide && (
        <div className="sheet-backdrop" onClick={() => setGuide(false)}>
          <div className="sheet install-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h2>Installer CovoitGo</h2>
              <button className="ghost small" onClick={() => setGuide(false)}>
                Fermer
              </button>
            </div>
            <InstallGuide />
          </div>
        </div>
      )}
    </>
  );
}
