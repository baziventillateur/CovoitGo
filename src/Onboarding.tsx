import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { api, type Mode } from './api';
import { supabase } from './supabase';
import { enablePush } from './push';
import { askLocation, locationState, pushState, type PermState } from './permissions';
import { isIOS, useInstall } from './install';
import { InstallGuide } from './InstallGuide';
import { haptic } from './feedback';

type Step = 'welcome' | 'mode' | 'install' | 'push' | 'gps' | 'car' | 'done';
const ALL: Step[] = ['welcome', 'mode', 'install', 'push', 'gps', 'car', 'done'];

type Props = {
  name: string;
  initialStep: string | null;
  initialMode: Mode | null;
  onFinish: (mode: Mode, publish: boolean) => void;
};

const item = (i: number) => ({ '--i': i }) as CSSProperties;

// Premiers pas : bienvenue, conducteur ou passager, installation de l'appli, notifications, position,
// voiture (conducteur), puis récapitulatif. L'étape atteinte est gardée côté serveur : après
// l'installation, le parcours reprend dans l'appli installée.
export function Onboarding({ name, initialStep, initialMode, onFinish }: Props) {
  const { mode: installMode, installed } = useInstall();
  const [mode, setMode] = useState<Mode | null>(initialMode);
  const [push, setPush] = useState<PermState | null>(null);
  const [gps, setGps] = useState<PermState | null>(null);
  const [emails, setEmails] = useState(true);
  const [hasCar, setHasCar] = useState<boolean | null>(null);
  const [car, setCar] = useState({ model: '', color: '', plate: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const firstName = name.split(' ')[0];
  // Étape d'installation : proposée dès que le navigateur le permet, et gardée une fois proposée
  // (même si l'appli vient d'être installée pendant le parcours).
  const [offerInstall, setOfferInstall] = useState(installMode !== 'hidden');
  useEffect(() => {
    if (installMode !== 'hidden') setOfferInstall(true);
  }, [installMode]);
  // Déjà réglé sur ce téléphone avant d'arriver à l'étape : elle n'est pas reproposée.
  const [skip, setSkip] = useState<{ push?: boolean; gps?: boolean }>({});
  const stepRef = useRef<string | null>(initialStep);

  useEffect(() => {
    pushState()
      .then((s) => {
        setPush(s);
        if (s === 'on' && stepRef.current !== 'push') setSkip((k) => ({ ...k, push: true }));
      })
      .catch(() => setPush('unsupported'));
    locationState()
      .then((s) => {
        setGps(s);
        if (s === 'on' && stepRef.current !== 'gps') setSkip((k) => ({ ...k, gps: true }));
      })
      .catch(() => setGps('unsupported'));
    supabase.auth.getUser().then(({ data }) => {
      const uid = data.user?.id;
      if (!uid) return;
      supabase.from('vehicles').select('model').eq('user_id', uid).maybeSingle().then(({ data: v }) => setHasCar(!!v));
      supabase.from('email_prefs').select('enabled').eq('user_id', uid).maybeSingle().then(({ data: e }) => setEmails(e?.enabled ?? true));
    });
  }, []);

  const steps = useMemo<Step[]>(
    () =>
      ALL.filter((s) => {
        if (s === 'install') return offerInstall;
        if (s === 'push') return !skip.push;
        if (s === 'gps') return !skip.gps;
        if (s === 'car') return mode === 'driver' && hasCar === false;
        return true;
      }),
    [offerInstall, skip, mode, hasCar],
  );
  const [step, setStep] = useState<Step>(() => {
    const s = ALL.includes(initialStep as Step) ? (initialStep as Step) : 'welcome';
    // Revenu dans l'appli installée : l'étape d'installation est passée.
    return s === 'install' && installed ? 'push' : s === 'done' ? 'welcome' : s;
  });
  const [dir, setDir] = useState<'right' | 'left'>('right');
  stepRef.current = step;
  const pos = Math.max(0, steps.indexOf(step));

  function go(next: Step) {
    setDir(steps.indexOf(next) >= pos ? 'right' : 'left');
    setStep(next);
    setError('');
    haptic('tap');
    api.onboardingSave(next, mode).catch(() => {});
  }
  const next = () => go(steps[Math.min(steps.length - 1, pos + 1)]);
  const back = () => go(steps[Math.max(0, pos - 1)]);

  async function finish(publish: boolean) {
    if (!mode) return go('mode');
    setBusy(true);
    await api.onboardingSave('done', mode, true).catch(() => {});
    setBusy(false);
    onFinish(mode, publish);
  }

  async function turnOnPush() {
    setBusy(true);
    try {
      await enablePush();
      setPush('on');
      haptic('success');
    } catch (e) {
      setPush(typeof Notification !== 'undefined' && Notification.permission === 'denied' ? 'blocked' : 'off');
      setError((e as Error).message);
    }
    setBusy(false);
  }

  async function turnOnGps() {
    setBusy(true);
    const r = await askLocation();
    setGps(r);
    if (r === 'on') haptic('success');
    setBusy(false);
  }

  async function saveCar() {
    if (car.model.trim().length < 2 || car.plate.trim().length < 4) return setError('Indique au moins le modèle et la plaque.');
    setBusy(true);
    try {
      await api.setVehicle(car.model.trim(), car.color.trim(), car.plate.trim().toUpperCase());
      setHasCar(true);
      next();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const driver = mode === 'driver';
  const optional = step !== 'welcome' && step !== 'mode' && step !== 'done';

  return (
    <div className={`onb mode-${mode ?? 'driver'}`} role="dialog" aria-modal="true" aria-label="Premiers pas sur CovoitGo">
      <div className="onb-glow" aria-hidden="true" />
      <div className="onb-top">
        <button className="onb-back" onClick={back} aria-label="Étape précédente" style={{ visibility: pos > 0 && step !== 'done' ? 'visible' : 'hidden' }}>
          ←
        </button>
        <div className="onb-progress" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={pos + 1} aria-label={`Étape ${pos + 1} sur ${steps.length}`}>
          {steps.map((s, i) => (
            <i key={s} className={i <= pos ? 'on' : ''} />
          ))}
        </div>
        <button className="onb-skip" onClick={() => go('done')} style={{ visibility: optional ? 'visible' : 'hidden' }}>
          Passer
        </button>
      </div>

      <div key={step} className={`onb-step enter-${dir}`}>
        {step === 'welcome' && (
          <>
            <img className="onb-logo onb-item" style={item(0)} src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
            <h1 className="onb-title onb-item" style={item(1)}>
              Bienvenue{firstName ? `, ${firstName}` : ''} !
            </h1>
            <p className="onb-sub onb-item" style={item(2)}>
              Le covoiturage du quotidien : tes trajets habituels, partagés avec des gens qui font la même route.
            </p>
            <ol className="onb-how">
              {[
                ['🗺️', 'Tu indiques ton trajet', 'une fois, ou chaque semaine à l’aller et au retour'],
                ['🤝', 'On te présente les bonnes personnes', 'celles qui sont sur ta route, à la bonne heure'],
                ['💬', 'Vous vous écrivez et vous partez', 'les frais sont partagés, par carte ou en espèces'],
              ].map(([icon, title, sub], i) => (
                <li key={title} className="onb-item" style={item(3 + i)}>
                  <span className="onb-how-icon">{icon}</span>
                  <span>
                    <b>{title}</b>
                    <small>{sub}</small>
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}

        {step === 'mode' && (
          <>
            <h2 className="onb-title onb-item" style={item(0)}>
              Tu es plutôt…
            </h2>
            <p className="onb-sub onb-item" style={item(1)}>
              Tu pourras changer à tout moment, en haut de l’appli.
            </p>
            <div className="onb-picks">
              {(
                [
                  ['driver', '🚗', 'Conducteur', 'J’ai une voiture et des places libres'],
                  ['passenger', '🙋', 'Passager', 'Je cherche quelqu’un sur ma route'],
                ] as const
              ).map(([m, icon, title, sub], i) => (
                <button
                  key={m}
                  className={`onb-pick onb-item mode-${m}${mode === m ? ' on' : ''}`}
                  style={item(2 + i)}
                  aria-pressed={mode === m}
                  onClick={() => {
                    setMode(m);
                    haptic('tap');
                    api.onboardingSave('mode', m).catch(() => {});
                  }}
                >
                  <span className="onb-pick-icon">{icon}</span>
                  <b>{title}</b>
                  <small>{sub}</small>
                  {mode === m && <span className="onb-pick-check">✓</span>}
                </button>
              ))}
            </div>
          </>
        )}

        {step === 'install' && (
          <>
            <div className="onb-home onb-item" style={item(0)} aria-hidden="true">
              <i />
              <i />
              <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
              <i />
              <span>CovoitGo</span>
            </div>
            <h2 className="onb-title onb-item" style={item(1)}>
              Installe l’appli
            </h2>
            <p className="onb-sub onb-item" style={item(2)}>
              Elle s’ouvre en plein écran depuis ton écran d’accueil, comme une vraie appli
              {isIOS ? ', et c’est indispensable sur iPhone pour recevoir les notifications.' : ', et te prévient même fermée.'}
            </p>
            <div className="onb-item" style={item(3)}>
              <InstallGuide />
            </div>
          </>
        )}

        {step === 'push' && (
          <>
            <div className="onb-notif onb-item" style={item(0)} aria-hidden="true">
              <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
              <span>
                <small>CovoitGo · maintenant</small>
                <b>{driver ? 'Sarah demande une place demain à 7:30' : 'Karim te propose une place demain à 7:30'}</b>
              </span>
            </div>
            <h2 className="onb-title onb-item" style={item(1)}>
              Ne rate aucune {driver ? 'demande' : 'proposition'}
            </h2>
            <p className="onb-sub onb-item" style={item(2)}>
              Une demande, une réponse, {driver ? 'ton passager qui écrit' : 'ton chauffeur qui arrive'} : tu es prévenu tout de suite, même l’appli fermée.
            </p>
            <div className="onb-actions onb-item" style={item(3)} aria-live="polite">
              {push === 'on' ? (
                <p className="onb-ok">✓ Notifications activées sur ce téléphone</p>
              ) : push === 'blocked' ? (
                <p className="onb-warn">Notifications bloquées par le navigateur : autorise-les dans ses réglages (site covoitgo.paceapp.fr).</p>
              ) : push === 'unsupported' ? (
                <p className="onb-warn">
                  {isIOS ? 'Sur iPhone, les notifications marchent une fois l’appli installée depuis Safari.' : 'Ce navigateur ne gère pas les notifications.'}
                  {isIOS && steps.includes('install') && (
                    <>
                      {' '}
                      <button className="link" onClick={() => go('install')}>
                        Voir comment installer
                      </button>
                    </>
                  )}
                </p>
              ) : (
                <button className="primary big" disabled={busy} onClick={turnOnPush}>
                  🔔 Activer les notifications
                </button>
              )}
              {error && <small className="error">{error}</small>}
              <button className={'onb-mail chip' + (emails ? ' on' : '')} onClick={() => {
                const v = !emails;
                setEmails(v);
                api.setEmailEnabled(v).catch(() => setEmails(!v));
              }}>
                📧 Et par e-mail, le trajet confirmé et son récap : {emails ? 'oui' : 'non'}
              </button>
            </div>
          </>
        )}

        {step === 'gps' && (
          <>
            <div className="onb-map onb-item" style={item(0)} aria-hidden="true">
              <i className="road" />
              <i className="road two" />
              <span className="me">Toi</span>
            </div>
            <h2 className="onb-title onb-item" style={item(1)}>
              Ta position, seulement quand ça sert
            </h2>
            <p className="onb-sub onb-item" style={item(2)}>
              {driver
                ? 'Pour remplir ton point de départ en un geste et, pendant un trajet, prévenir ton passager quand tu approches.'
                : 'Pour remplir ton point de départ en un geste et voir ton chauffeur approcher pendant le trajet.'}{' '}
              Elle n’apparaît jamais sur ton profil.
            </p>
            <div className="onb-actions onb-item" style={item(3)} aria-live="polite">
              {gps === 'on' ? (
                <p className="onb-ok">✓ Position autorisée</p>
              ) : gps === 'blocked' ? (
                <p className="onb-warn">Position refusée : tu pourras l’autoriser plus tard dans les réglages du téléphone.</p>
              ) : gps === 'unsupported' ? (
                <p className="onb-warn">Ce téléphone ne donne pas sa position au navigateur.</p>
              ) : (
                <button className="primary big" disabled={busy} onClick={turnOnGps}>
                  📍 Autoriser la position
                </button>
              )}
            </div>
          </>
        )}

        {step === 'car' && (
          <>
            <div className="onb-car onb-item" style={item(0)} aria-hidden="true">
              🚘
            </div>
            <h2 className="onb-title onb-item" style={item(1)}>
              Ta voiture
            </h2>
            <p className="onb-sub onb-item" style={item(2)}>
              Pour que ton passager te repère du premier coup d’œil. Visible seulement une fois le trajet confirmé.
            </p>
            <form
              className="onb-form onb-item"
              style={item(3)}
              onSubmit={(e) => {
                e.preventDefault();
                saveCar();
              }}
            >
              <input placeholder="Modèle (ex. Clio 5)" maxLength={40} value={car.model} onChange={(e) => setCar({ ...car, model: e.target.value })} />
              <div className="row2">
                <input placeholder="Couleur" maxLength={20} value={car.color} onChange={(e) => setCar({ ...car, color: e.target.value })} />
                <input placeholder="Plaque" maxLength={12} value={car.plate} onChange={(e) => setCar({ ...car, plate: e.target.value.toUpperCase() })} />
              </div>
              {error && <small className="error">{error}</small>}
              <button className="primary big" disabled={busy}>
                Enregistrer ma voiture
              </button>
            </form>
          </>
        )}

        {step === 'done' && (
          <>
            <div className="onb-stamp onb-item" style={item(0)} aria-hidden="true">
              ✓
            </div>
            <h2 className="onb-title onb-item" style={item(1)}>
              C’est prêt{firstName ? `, ${firstName}` : ''} !
            </h2>
            <ul className="onb-recap">
              {[
                [true, mode === 'passenger' ? '🙋 Passager' : '🚗 Conducteur', () => go('mode')],
                [installed, installed ? 'Appli installée' : 'Appli pas encore installée', steps.includes('install') ? () => go('install') : null],
                [push === 'on', push === 'on' ? 'Notifications activées' : 'Notifications pas activées', push === 'on' ? null : () => go('push')],
                [gps === 'on', gps === 'on' ? 'Position autorisée' : 'Position pas autorisée', gps === 'on' ? null : () => go('gps')],
                ...(driver ? [[hasCar === true, hasCar ? 'Voiture enregistrée' : 'Voiture à compléter', hasCar ? null : () => go('car')] as const] : []),
              ].map(([ok, label, fix], i) => (
                <li key={String(label)} className={'onb-item' + (ok ? ' ok' : '')} style={item(2 + i)}>
                  <span className="onb-recap-dot">{ok ? '✓' : '·'}</span>
                  <span>{label as string}</span>
                  {!ok && typeof fix === 'function' && (
                    <button className="link" onClick={fix as () => void}>
                      Faire
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="onb-foot">
        {step === 'welcome' && (
          <button className="primary big" onClick={next}>
            C’est parti
          </button>
        )}
        {step === 'mode' && (
          <button className="primary big" disabled={!mode} onClick={next}>
            Continuer
          </button>
        )}
        {(step === 'install' || step === 'push' || step === 'gps') && (
          <button
            className={
              (step === 'push' && push === 'on') || (step === 'gps' && gps === 'on') || (step === 'install' && installed)
                ? 'primary big'
                : 'ghost big'
            }
            onClick={next}
          >
            {(step === 'push' && push === 'on') || (step === 'gps' && gps === 'on') || (step === 'install' && installed) ? 'Continuer' : 'Plus tard'}
          </button>
        )}
        {step === 'car' && (
          <button className="ghost big" onClick={next}>
            Plus tard
          </button>
        )}
        {step === 'done' && (
          <>
            <button className="primary big" disabled={busy} onClick={() => finish(true)}>
              {driver ? '＋ Proposer mon premier trajet' : '＋ Chercher mon premier trajet'}
            </button>
            <button className="link" disabled={busy} onClick={() => finish(false)}>
              Découvrir l’appli
            </button>
          </>
        )}
      </div>
    </div>
  );
}
