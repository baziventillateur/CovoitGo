import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { and, de, euros0, launchJoin, launchPublic, launchStatus, pending, pendingFromUser, type City, type LaunchStatus, type Role } from './launch';
import { CityPicker, InviteCard, RolePicker, Searching, type SearchInfo } from './LaunchParts';
import { enablePush } from './push';
import { pushState, type PermState } from './permissions';
import { useInstall } from './install';
import { InstallGuide } from './InstallGuide';
import { haptic } from './feedback';

// Écran d'attente : ce qu'il manque pour ouvrir le quartier, ta place dans la file, l'invitation des
// proches (course offerte) et de quoi être prévenu dès l'ouverture.
export function Waiting({ name, initial, onAdmitted }: { name: string; initial: LaunchStatus; onAdmitted: (s: LaunchStatus) => void }) {
  const local = useRef(initial.joined ? null : pending());
  const [s, setS] = useState<LaunchStatus>(initial);
  // Inscription commencée sur la page d'arrivée : le radar démarre tout de suite, sans formulaire.
  const [searching, setSearching] = useState<string | null>(local.current ? local.current.zone.name : null);
  const [resolving, setResolving] = useState(!initial.joined && !local.current);
  const [ready, setReady] = useState(false);
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState(false);
  const [city, setCity] = useState<City | null>(null);
  const [role, setRole] = useState<Role | null>(initial.role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [push, setPush] = useState<PermState | null>(null);
  const [guide, setGuide] = useState(false);
  const [why, setWhy] = useState(false);
  const [openZones, setOpenZones] = useState<string[]>([]);
  const { mode: installMode, promptInstall } = useInstall();
  const tried = useRef(false);
  const first = name.split(' ')[0];

  const join = useCallback(async (r: Role, c: City) => {
    setBusy(true);
    setError('');
    setReady(false);
    setSearching(c.name);
    try {
      const next = await launchJoin(r, c);
      setS(next);
      setEditing(false);
      setReady(true);
    } catch (e) {
      setSearching(null);
      setError((e as Error).message);
    }
    setBusy(false);
  }, []);

  useEffect(() => {
    if (tried.current || initial.joined) return;
    tried.current = true;
    (async () => {
      let p = local.current;
      if (!p) {
        const { data } = await supabase.auth.getSession();
        p = pendingFromUser(data.session?.user.user_metadata);
      }
      setResolving(false);
      if (p) join(p.role, p.zone);
    })();
  }, [initial.joined, join]);

  useEffect(() => {
    pushState().then(setPush).catch(() => {});
    launchPublic()
      .then((p) => setOpenZones(p.open_zones))
      .catch(() => {});
  }, []);

  // Le quartier ouvre pendant que la personne regarde : on le voit tout de suite.
  useEffect(() => {
    const check = () =>
      launchStatus()
        .then((next) => {
          if (!next) return;
          setS(next);
          if (next.admitted) {
            setOpened(true);
            haptic('success');
          }
        })
        .catch(() => {});
    const t = window.setInterval(check, 60_000);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const top = (
    <div className="launch-top">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
      <span>
        CovoitGo <i>by PaceApp</i>
      </span>
    </div>
  );
  const signOut = (
    <button className="link quiet" onClick={() => supabase.auth.signOut()}>
      Se déconnecter
    </button>
  );

  if (resolving) return <div className="launch">{top}</div>;

  if (searching !== null) {
    const info: SearchInfo | null =
      ready && s.zone ? { count: s.zone.count, drivers: s.zone.drivers, passengers: s.zone.passengers, rank: s.rank, admitted: s.admitted } : null;
    return (
      <div className="launch">
        {top}
        <Searching
          zone={searching}
          info={info}
          onDone={() => {
            setSearching(null);
            haptic('success');
            if (s.admitted) setOpened(true);
          }}
        />
      </div>
    );
  }

  if (opened || (s.admitted && s.joined)) {
    const gift = s.reward && !s.reward_used;
    return (
      <div className="launch">
        {top}
        <div className="opened">
          <div className="confetti" aria-hidden="true">
            {Array.from({ length: 16 }, (_, i) => (
              <i key={i} style={{ left: `${4 + ((i * 61) % 92)}%`, animationDelay: `${(i % 5) * 0.06}s`, ['--r' as string]: `${(i * 47) % 360}deg` }} />
            ))}
          </div>
          <div className="opened-stamp" aria-hidden="true">
            🎉
          </div>
          <h1>C’est ouvert{s.zone ? ` à ${s.zone.name}` : ''} !</h1>
          <p>Ton accès est prêt{first ? `, ${first}` : ''}. Deux réglages et tu publies ou trouves ton premier trajet.</p>
          {gift && <span className="opened-gift">🎁 Ta 1ʳᵉ course est offerte (jusqu’à {euros0(s.reward_cap)})</span>}
          <button className="primary big" onClick={() => onAdmitted(s)}>
            Entrer dans CovoitGo
          </button>
        </div>
      </div>
    );
  }

  if (!s.joined || editing) {
    return (
      <div className="launch">
        {top}
        <form
          className="card launch-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!city) {
              setError('Choisis ta ville dans la liste.');
              return document.getElementById('w-city')?.focus();
            }
            if (!role) {
              setError('Dis-nous si tu es conducteur, passager ou les deux.');
              return (document.querySelector('#role-pick button') as HTMLElement | null)?.focus();
            }
            join(role, city);
          }}
        >
          <strong className="launch-form-title">{editing ? 'Changer de quartier' : `Bienvenue${first ? `, ${first}` : ''} 👋`}</strong>
          <p className="launch-code-sub">Où habites-tu ? On te réserve ta place dans ton quartier.</p>
          <CityPicker value={city} onChange={setCity} inputId="w-city" invalid={!!error && !city} />
          <RolePicker value={role} onChange={setRole} />
          {error && (
            <small className="error" role="alert">
              {error}
            </small>
          )}
          <button className="primary big" disabled={busy}>
            {busy ? 'Un instant…' : 'Réserver ma place'}
          </button>
          {editing && (
            <button type="button" className="link" onClick={() => setEditing(false)}>
              Annuler
            </button>
          )}
        </form>
        <p className="launch-foot">{signOut}</p>
      </div>
    );
  }

  const z = s.zone;
  const pct = z ? Math.min(100, Math.round((z.count / Math.max(1, z.goal)) * 100)) : 0;
  const missing = z ? Math.max(0, z.goal - z.count) : 0;
  const zoneName = z?.name ?? 'ton quartier';

  return (
    <div className="launch">
      {top}
      <section className="wait-hero">
        <div className="wait-roads" aria-hidden="true">
          <i />
          <i />
        </div>
        <small className="wait-kicker">✅ Ta place est réservée{first ? `, ${first}` : ''}</small>
        {missing > 0 ? (
          <>
            <small className="wait-pre">Encore</small>
            <div className="wait-big">
              <b>{missing}</b>
            </div>
            <p className="wait-zone">
              inscrit{missing > 1 ? 's' : ''} et {zoneName} ouvre 🚀
            </p>
          </>
        ) : (
          <>
            <div className="wait-big">
              <b>🎯</b>
            </div>
            <p className="wait-zone">Objectif atteint : on ouvre {zoneName}, tu es prévenu dès que c’est fait 🔔</p>
          </>
        )}
        {z && (
          <div className="wait-progress">
            <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={z.goal} aria-valuenow={z.count}>
              <i style={{ width: `${Math.max(4, pct)}%` }} />
            </div>
            <div className="wait-progress-text">
              <span>
                <b>{z.count}</b> / {z.goal} inscrits
              </span>
              <span>
                🚗 {z.drivers} · 🙋 {z.passengers}
              </span>
            </div>
          </div>
        )}
        <div className="wait-rank-pill">
          🎟️ Ta place : <b>n°{s.rank ?? '—'}</b>
          <button type="button" className="info-dot" aria-label="Comment marche la file ?" aria-expanded={why} onClick={() => setWhy(!why)}>
            i
          </button>
        </div>
        {why && (
          <p className="wait-why">
            Si on ouvre {de(zoneName)} par vagues, les premiers de la file entrent d’abord. Chaque ami inscrit avec ton lien te fait passer devant.
          </p>
        )}
      </section>

      <p className="wait-explain">
        🟢 {openZones.length ? `CovoitGo roule déjà à ${and(openZones.slice(0, 2))}${openZones.length > 2 ? ` (+${openZones.length - 2})` : ''}.` : 'CovoitGo est en service.'}{' '}
        On te prévient à l’ouverture 🔔
      </p>

      <InviteCard s={s} />

      {(push === 'off' || installMode !== 'hidden') && (
        <div className="card setup plain">
          <div className="setup-head">
            <strong>Sois prévenu dès l’ouverture</strong>
          </div>
          {push === 'off' && (
            <div className="setup-row">
              <span className="setup-icon">🔔</span>
              <span className="setup-label">Notifications</span>
              <button
                className="ghost small"
                onClick={() =>
                  enablePush()
                    .then(() => setPush('on'))
                    .catch(() => pushState().then(setPush))
                }
              >
                Activer
              </button>
            </div>
          )}
          {installMode !== 'hidden' && (
            <div className="setup-row">
              <span className="setup-icon">📲</span>
              <span className="setup-label">
                Installer l’appli
                {installMode === 'guide' && <small>Puis reconnecte-toi avec ton e-mail 📧</small>}
              </span>
              <button className="ghost small" onClick={() => (installMode === 'prompt' ? promptInstall() : setGuide(true))}>
                Installer
              </button>
            </div>
          )}
        </div>
      )}

      <p className="launch-foot">
        <button className="link quiet" onClick={() => setEditing(true)}>
          Changer de quartier
        </button>
        {' · '}
        {signOut}
      </p>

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
    </div>
  );
}
