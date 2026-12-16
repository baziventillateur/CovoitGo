import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from './supabase';
import { and, euros0, launchPublic, launchZonePublic, referral, savePending, type City, type LaunchPublic, type Role, type ZoneHint } from './launch';
import { CityPicker, NotifPreview, RolePicker } from './LaunchParts';
import { useInstall } from './install';
import { InstallGuide } from './InstallGuide';
import { SUPPORT_URL } from './Assistance';

const fmtN = (n: number) => n.toLocaleString('fr-FR');
type Field = 'name' | 'email' | 'city' | 'role' | null;

// Page d'arrivée : CovoitGo fonctionne déjà, quartier par quartier. Prénom, e-mail, ville, rôle,
// puis un code reçu par e-mail : le compte est créé et la place réservée dans le quartier.
export function Launch({ onLogin }: { onLogin: () => void }) {
  const [stats, setStats] = useState<LaunchPublic | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState<City | null>(null);
  const [hint, setHint] = useState<ZoneHint | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [bad, setBad] = useState<Field>(null);
  const [wait, setWait] = useState(0);
  const [resent, setResent] = useState(false);
  const [how, setHow] = useState(false);
  const [guide, setGuide] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const { mode: installMode } = useInstall();
  const invited = !!referral();

  useEffect(() => {
    launchPublic()
      .then(setStats)
      .catch(() => {});
  }, []);

  // Ville choisie : où en est ce quartier (vrais chiffres).
  useEffect(() => {
    setHint(null);
    if (!city) return;
    let live = true;
    launchZonePublic(city.code)
      .then((h) => live && setHint(h))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [city]);

  // Délai avant de pouvoir redemander un code.
  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  function fail(field: Field, message: string) {
    setBad(field);
    setError(message);
    const target =
      field === 'role' ? (document.querySelector('#role-pick button') as HTMLElement | null) : field ? document.getElementById(`lf-${field}`) : null;
    target?.focus();
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    setError('');
    setBad(null);
    if (name.trim().length < 2) return fail('name', 'Indique ton prénom.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return fail('email', 'Indique une adresse e-mail valide.');
    if (!city) return fail('city', 'Choisis ta ville dans la liste.');
    if (!role) return fail('role', 'Dis-nous si tu es conducteur, passager ou les deux.');
    setBusy(true);
    savePending({ role, zone: city });
    const { error: err } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: true,
        // L'adresse de retour sert aussi à reconnaître l'appli dans l'e-mail du code (projet partagé avec BeeCook).
        emailRedirectTo: window.location.origin + window.location.pathname,
        // Voyage avec le compte : l'inscription se termine même si le code est ouvert dans un autre navigateur.
        data: { display_name: name.trim(), referral: referral(), zone_code: city.code, zone_name: city.name, launch_role: role },
      },
    });
    setBusy(false);
    if (err) return setError(err.message.toLowerCase().includes('rate') ? 'Trop d’essais : réessaie dans une minute.' : 'Envoi impossible pour le moment. Réessaie.');
    setWait(30);
    if (step === 'code') {
      setResent(true);
      window.setTimeout(() => setResent(false), 3000);
    } else {
      setStep('code');
      window.scrollTo({ top: 0 });
    }
  }

  async function verify(e?: FormEvent, value = code) {
    e?.preventDefault();
    if (busy || value.length < 6) return;
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.verifyOtp({ email: email.trim(), token: value.trim(), type: 'email' });
    setBusy(false);
    if (err) {
      setError('Code incorrect ou expiré. Vérifie le dernier e-mail reçu.');
      setCode('');
      codeRef.current?.focus();
    }
    // Connecté : l'appli prend le relais (recherche animée, puis ta place dans la file).
  }

  const big = stats && stats.members >= 20;
  const open = stats?.open_zones ?? [];
  const zoneLine = hint && city
    ? hint.opened || !hint.gated
      ? `✅ ${city.name} est déjà ouvert : tu entres tout de suite`
      : hint.count >= 5
        ? `👥 ${fmtN(hint.count)} inscrits à ${city.name}${hint.goal > hint.count ? ` · il en manque ${fmtN(hint.goal - hint.count)}` : ''}`
        : `🚀 Sois parmi les premiers à ${city.name}`
    : null;

  const top = (
    <div className="launch-top">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
      <span>
        CovoitGo <i>by PaceApp</i>
      </span>
      <button className="link" onClick={onLogin}>
        Se connecter
      </button>
    </div>
  );

  if (step === 'code')
    return (
      <div className="launch">
        <div className="launch-glow" aria-hidden="true" />
        {top}
        <form className="card launch-form code-step" onSubmit={verify}>
          <span className="code-mail" aria-hidden="true">
            📧
          </span>
          <strong className="launch-form-title">Vérifie ta boîte mail</strong>
          <p className="launch-code-sub">
            Code envoyé à <b>{email.trim()}</b>. Il arrive en quelques secondes (regarde aussi les indésirables).
          </p>
          <input
            ref={codeRef}
            className="code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="Code reçu"
            maxLength={8}
            value={code}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '');
              // Code collé ou proposé par le clavier : on valide sans attendre.
              const pasted = v.length - code.length > 1;
              setCode(v);
              if (pasted && v.length >= 6) verify(undefined, v);
            }}
            aria-label="Code reçu par e-mail"
            aria-invalid={!!error || undefined}
            autoFocus
          />
          {error && (
            <small className="error" role="alert">
              {error}
            </small>
          )}
          <button className="primary big" disabled={busy || code.length < 6}>
            {busy ? 'Vérification…' : 'Valider et réserver ma place'}
          </button>
          <div className="launch-code-links">
            <button type="button" className="link" disabled={busy || wait > 0} onClick={() => send()}>
              {resent ? '✓ Code renvoyé' : wait > 0 ? `Renvoyer le code (${wait} s)` : 'Renvoyer le code'}
            </button>
            <button
              type="button"
              className="link"
              onClick={() => {
                setStep('form');
                setCode('');
                setError('');
              }}
            >
              ✏️ Changer d’e-mail
            </button>
          </div>
        </form>
      </div>
    );

  return (
    <div className="launch">
      <div className="launch-glow" aria-hidden="true" />
      {top}

      <section className="launch-hero">
        <span className="live-badge">
          <i />
          {open.length
            ? `Ça roule déjà à ${and(open.slice(0, 2))}${open.length > 2 ? ` +${open.length - 2}` : ''}`
            : 'En service · ouverture quartier par quartier'}
        </span>
        <h1>Le covoiturage du quotidien, entre voisins.</h1>
        <p>Ceux qui font ta route, à ton heure, frais partagés. On ouvre quartier par quartier : réserve ta place 👇</p>
        <NotifPreview />
        {big && (
          <div className="launch-stats">
            <span>
              <b>{fmtN(stats.members)}</b> inscrits
            </span>
            {stats.zones > 1 && (
              <span>
                <b>{fmtN(stats.zones)}</b> quartiers
              </span>
            )}
            {stats.today > 0 && (
              <span className="today">
                <i /> +{fmtN(stats.today)} aujourd’hui
              </span>
            )}
          </div>
        )}
      </section>

      <form className="card launch-form" onSubmit={send} noValidate>
        {invited && <span className="invite-chip">🎟️ Invité par un proche · ton inscription compte pour vous deux</span>}
        <strong className="launch-form-title">Réserve ta place</strong>
        <input
          id="lf-name"
          placeholder="Prénom"
          autoComplete="given-name"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          aria-label="Prénom"
          aria-invalid={bad === 'name' || undefined}
        />
        <input
          id="lf-email"
          placeholder="E-mail"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-label="E-mail"
          aria-invalid={bad === 'email' || undefined}
        />
        <CityPicker value={city} onChange={setCity} inputId="lf-city" invalid={bad === 'city'} />
        {zoneLine && <small className="zone-hint">{zoneLine}</small>}
        <RolePicker value={role} onChange={setRole} />
        {error && (
          <small className="error" role="alert">
            {error}
          </small>
        )}
        <button className="primary big" disabled={busy}>
          {busy ? 'Un instant…' : 'Rejoindre mon quartier'}
        </button>
        <small className="launch-legal">Gratuit · un code par e-mail, sans mot de passe</small>
      </form>

      <div className="how-line">
        <span>🏘️ Inscris-toi</span>
        <i aria-hidden="true">→</i>
        <span>🚀 Ton quartier ouvre</span>
        <i aria-hidden="true">→</i>
        <span>🤝 On te présente ton covoit</span>
        <button type="button" className="info-dot" aria-label="Comment ça marche ?" aria-expanded={how} onClick={() => setHow(!how)}>
          i
        </button>
      </div>
      {how && (
        <ul className="how-more">
          <li>🏘️ Ton quartier ouvre dès qu’il y a assez de conducteurs et de passagers sur les mêmes routes.</li>
          <li>🤝 On te met en relation avec ceux qui font ton trajet, à ton heure.</li>
          <li>🎁 {stats?.goal ?? 3} proches inscrits avec ton lien : ta première course est offerte, jusqu’à {euros0(stats?.reward_cap ?? 1500)} (payée par carte).</li>
        </ul>
      )}

      <ul className="perks">
        {[
          ['💶', 'Frais : 0,35\u00a0€ + 5\u00a0%', 'le conducteur touche tout le prix'],
          ['🕐', 'Horaires souples', 'une plage, pas une heure fixe'],
          ['🔁', 'Aller-retour', 'publié une fois pour la semaine'],
          ['💳', 'Carte ou espèces', 'comme tu préfères'],
        ].map(([icon, title, sub]) => (
          <li key={title}>
            <span aria-hidden="true">{icon}</span>
            <b>{title}</b>
            <small>{sub}</small>
          </li>
        ))}
      </ul>

      {installMode !== 'hidden' && (
        <button className="install-cta" onClick={() => setGuide(true)}>
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
          <span>
            <b>Installer l’appli sur ton téléphone</b>
            <small>Plein écran, notifications, ouverture en un geste</small>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      )}
      <p className="launch-foot">
        <a className="link quiet" href={SUPPORT_URL} target="_blank" rel="noopener">
          Support
        </a>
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
