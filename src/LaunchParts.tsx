import { useEffect, useRef, useState } from 'react';
import { euros0, inviteLink, inviteText, locateCity, searchCities, type City, type LaunchStatus, type Role } from './launch';
import { haptic } from './feedback';

const norm = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[-’']/g, ' ')
    .trim();

// Ville ou arrondissement : recherche par nom ou code postal, ou « autour de moi ».
// Un nom tapé en entier (ou un code postal à une seule ville) est retenu sans toucher la liste.
export function CityPicker({ value, onChange, inputId, invalid }: { value: City | null; onChange: (c: City | null) => void; inputId?: string; invalid?: boolean }) {
  const [q, setQ] = useState(value ? value.name : '');
  const [list, setList] = useState<City[]>([]);
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const pick = useRef(onChange);
  pick.current = onChange;

  useEffect(() => {
    if (value && q === value.name) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      searchCities(q, ctrl.signal)
        .then((r) => {
          const n = norm(q);
          const exact = r.find((c) => norm(c.name) === n) ?? (/^\d{5}$/.test(q.trim()) && r.length === 1 ? r[0] : undefined);
          if (exact) {
            setQ(exact.name);
            pick.current(exact);
            setOpen(false);
            return;
          }
          setList(r);
          setOpen(true);
        })
        .catch(() => {});
    }, 200);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [q, value]);

  return (
    <div className="city">
      <div className={'city-field' + (value ? ' ok' : '') + (invalid ? ' invalid' : '')}>
        <span aria-hidden="true">🏘️</span>
        <input
          id={inputId}
          value={q}
          placeholder="Ta ville ou ton code postal"
          autoComplete="address-level2"
          aria-label="Ta ville"
          aria-invalid={invalid || undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setError('');
            if (value) onChange(null);
          }}
          onFocus={() => list.length && setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        />
        {value && (
          <small className="city-ok">
            {value.detail ? `${value.detail} ` : ''}
            <b>✓</b>
          </small>
        )}
        <button
          type="button"
          className="city-locate"
          aria-label="Me localiser"
          disabled={locating}
          onClick={async () => {
            setLocating(true);
            const c = await locateCity();
            setLocating(false);
            if (c) {
              setQ(c.name);
              onChange(c);
              setOpen(false);
              haptic('tap');
            } else setError('Position introuvable : tape le nom de ta ville.');
          }}
        >
          {locating ? '…' : '📍'}
        </button>
      </div>
      {open && list.length > 0 && !value && (
        <ul className="city-list" role="listbox">
          {list.map((c) => (
            <li key={c.code}>
              <button
                type="button"
                role="option"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQ(c.name);
                  onChange(c);
                  setOpen(false);
                }}
              >
                <b>{c.name}</b>
                <small>{c.detail}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <small className="error">{error}</small>}
    </div>
  );
}

export function RolePicker({ value, onChange }: { value: Role | null; onChange: (r: Role) => void }) {
  const options: [Role, string, string][] = [
    ['driver', '🚗', 'Conducteur'],
    ['passenger', '🙋', 'Passager'],
    ['both', '🤝', 'Les deux'],
  ];
  return (
    <div className="role-pick" role="radiogroup" aria-label="Tu es…" id="role-pick">
      {options.map(([r, icon, label]) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          className={value === r ? 'on' : ''}
          onClick={() => {
            onChange(r);
            haptic('tap');
          }}
        >
          <span>{icon}</span>
          {label}
        </button>
      ))}
    </div>
  );
}

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path
      fill="currentColor"
      d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3a.5.5 0 0 0 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.7a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z"
    />
  </svg>
);

// Invitation : la course offerte, la progression (✓ — 2 — 3 — 🎁) et le partage (WhatsApp, SMS, autres).
// compact : une ligne dans le profil, qui se déplie au toucher.
export function InviteCard({ s, compact }: { s: LaunchStatus; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(!compact);
  const link = inviteLink(s.code);
  const text = inviteText(s.zone?.name ?? null);
  const full = `${text} ${link}`;
  const done = Math.min(s.friends, s.goal);
  const copy = () => {
    const ok = () => {
      setCopied(true);
      haptic('success');
      window.setTimeout(() => setCopied(false), 2000);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).then(ok, () => window.prompt('Copie ton lien', link));
    else window.prompt('Copie ton lien', link);
  };
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  const cap = euros0(s.reward_cap);

  if (compact && !open)
    return (
      <button type="button" className="card invite-line" onClick={() => setOpen(true)}>
        <span className="invite-gift sm" aria-hidden="true">
          🎁
        </span>
        <span>
          {s.reward ? (
            <b>Ta course offerte t’attend</b>
          ) : (
            <>
              <b>
                {done}/{s.goal} amis
              </b>{' '}
              · course offerte
            </>
          )}
        </span>
        <span className="invite-line-cta">Partager ›</span>
      </button>
    );

  return (
    <div className={'card invite' + (compact ? ' compact' : '')}>
      <div className="invite-head">
        <span className="invite-gift" aria-hidden="true">
          🎁
        </span>
        <div>
          <strong>{s.reward ? 'Ta course offerte est gagnée 🎉' : `${s.goal} amis inscrits = ta 1ʳᵉ course offerte`}</strong>
          <small>
            {s.reward
              ? `Jusqu’à ${cap}, appliquée toute seule à ta prochaine course payée par carte.`
              : `jusqu’à ${cap}${!s.admitted && s.days > 0 ? ' · chaque ami = ⏩ tu passes devant' : ''}`}
          </small>
        </div>
        {compact && (
          <button type="button" className="link invite-close" onClick={() => setOpen(false)} aria-label="Replier">
            ˄
          </button>
        )}
      </div>
      {!s.reward && (
        <ol className="invite-track" aria-label={`${done} ami${done > 1 ? 's' : ''} inscrit${done > 1 ? 's' : ''} sur ${s.goal}`}>
          {Array.from({ length: s.goal }, (_, i) => (
            <li key={i} className={i < done ? 'on' : ''}>
              {i < done ? '✓' : i + 1}
            </li>
          ))}
          <li className="gift">🎁</li>
        </ol>
      )}
      <div className="share-row">
        <a className="share wa" href={`https://wa.me/?text=${encodeURIComponent(full)}`} target="_blank" rel="noopener">
          <WhatsAppIcon /> WhatsApp
        </a>
        <a className="share" href={`sms:?&body=${encodeURIComponent(full)}`}>
          💬 SMS
        </a>
        {canShare ? (
          <button type="button" className="share" onClick={() => navigator.share({ title: 'CovoitGo', text, url: link }).catch(() => {})}>
            ↗ Partager
          </button>
        ) : (
          <button type="button" className={'share' + (copied ? ' done' : '')} onClick={copy}>
            {copied ? '✓ Copié' : '🔗 Copier'}
          </button>
        )}
      </div>
    </div>
  );
}

export type SearchInfo = { count: number; drivers: number; passengers: number; rank: number | null; admitted: boolean };

// « Ça cherche » : radar au-dessus du quartier, puis trois étapes cochées avec les vrais chiffres.
// L'animation attend la réponse du serveur (ready) ; un toucher la passe dès que tout est prêt.
export function Searching({ zone, info, onDone }: { zone: string; info: SearchInfo | null; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [timeUp, setTimeUp] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timers = [900, 1800, 2600].map((t, i) => window.setTimeout(() => setStep(i + 1), t));
    const end = window.setTimeout(() => setTimeUp(true), 3000);
    return () => {
      timers.forEach(window.clearTimeout);
      window.clearTimeout(end);
    };
  }, []);
  useEffect(() => {
    if (timeUp && info) done.current();
  }, [timeUp, info]);

  const shown = info ? step : Math.min(step, 1);
  const people = info
    ? info.count > 1
      ? `👥 ${info.count} inscrits à ${zone} (🚗 ${info.drivers} · 🙋 ${info.passengers})`
      : `👥 Tu ouvres la voie à ${zone}`
    : '';
  const place = info ? (info.admitted ? `✅ ${zone} est ouvert` : `🎟️ Ta place : n°${info.rank ?? '—'}`) : '';
  const steps: [string, string][] = [
    ['On situe ta ville', `📍 ${zone} trouvé`],
    ['On compte les inscrits du quartier', people],
    ['On te réserve ta place', place],
  ];
  return (
    <div className="searching" role="status" aria-live="polite" onClick={() => info && done.current()}>
      <div className="radar" aria-hidden="true">
        <i className="ring r1" />
        <i className="ring r2" />
        <i className="ring r3" />
        <i className="sweep" />
        {[
          [22, 30, 0.6],
          [70, 24, 1.3],
          [64, 70, 2.0],
          [30, 66, 2.6],
          [48, 16, 3.1],
        ].map(([x, y, d], i) => (
          <i key={i} className="blip" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }} />
        ))}
        <span className="me">📍</span>
      </div>
      <ul className="search-steps">
        {steps.map(([wait, result], i) => (
          <li key={i} className={i < shown ? 'done' : i === shown ? 'now' : ''}>
            <span className="tick">{i < shown ? '✓' : ''}</span>
            {i < shown ? result : wait + (i === shown ? '…' : '')}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Aperçu de l'appli sur la page d'arrivée : les notifications qu'on reçoit, l'une après l'autre,
// empilées comme sur un écran de téléphone. Exemples d'illustration (pas de vraies personnes).
const PREVIEW: [string, string, string][] = [
  ['🚗', 'Karim te propose une place', 'Argenteuil → Beauchamp · 7h40 · 8,25\u00a0€'],
  ['✅', 'Trajet confirmé', 'Karim passe te prendre à 7h42, devant la gare'],
  ['💬', 'Karim', 'J’arrive dans 3\u00a0min, voiture grise 👋'],
  ['🎁', 'Course offerte débloquée', '3 amis inscrits : jusqu’à 15\u00a0€ offerts sur ta prochaine course'],
];

export function NotifPreview() {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') setI((n) => (n + 1) % PREVIEW.length);
    }, 3200);
    return () => window.clearInterval(t);
  }, []);
  const [icon, title, body] = PREVIEW[i];
  return (
    <figure className="notif-preview">
      <figcaption>📲 Sur ton téléphone, ça donne ça</figcaption>
      <div className="notif-stack" aria-hidden="true">
        <span className="notif ghost g2" />
        <span className="notif ghost g1" />
        <div className="notif" key={i}>
          <img className="notif-logo" src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
          <span className="notif-text">
            <span className="notif-app">
              CovoitGo <i>maintenant</i>
            </span>
            <b>
              {icon} {title}
            </b>
            <small>{body}</small>
          </span>
        </div>
      </div>
      <span className="notif-dots" aria-hidden="true">
        {PREVIEW.map((_, n) => (
          <i key={n} className={n === i ? 'on' : ''} />
        ))}
      </span>
    </figure>
  );
}
