import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { ago } from './format';
import { de, euros0 } from './launch';

type Zone = { code: string; name: string; goal: number; count: number; waiting: number; drivers: number; passengers: number; opened: boolean; opened_at: string | null };
type Person = { user_id: string; name: string; email: string; role: string; joined_at: string; zone: string | null; zone_name: string | null; friends: number; rank: number | null };
type Data = {
  settings: { gated: boolean; referral_goal: number; referral_days: number; reward_cap_cents: number; zone_goal: number };
  kpi: Record<string, number>;
  zones: Zone[];
  waiting: Person[];
};

const ROLE: Record<string, string> = { driver: '🚗', passenger: '🙋', both: '🤝' };

function Kpi({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: 'good' | 'warn' }) {
  return (
    <div className={`kpi ${tone ?? ''}`}>
      <small>{label}</small>
      <strong>{value}</strong>
      {hint && <em>{hint}</em>}
    </div>
  );
}

type Ask = { title: string; body: string; label: string; danger?: boolean; run: () => void };

const pctOf = (z: Zone) => Math.min(100, Math.round((z.count / Math.max(1, z.goal)) * 100));
// Équilibre conducteurs / passagers : l'info qui décide si un quartier tiendra ses promesses.
function balance(z: Zone) {
  if (!z.drivers) return { text: '⚖️ aucun 🚗', ok: false };
  const r = z.passengers / z.drivers;
  return { text: `⚖️ 1 🚗 pour ${r.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} 🙋`, ok: r <= 3 && r >= 0.3 };
}

// Admin › Lancement : accès par quartier, quartiers et leur progression, file d'attente, parrainage.
export function AdminLaunch({ onFiche }: { onFiche: (id: string) => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [form, setForm] = useState<Data['settings'] | null>(null);
  const [allZones, setAllZones] = useState(false);
  const [showOpen, setShowOpen] = useState(false);
  const [allPeople, setAllPeople] = useState(false);
  const [filter, setFilter] = useState<Zone | null>(null);
  const [goalEdit, setGoalEdit] = useState<{ code: string; value: string } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    supabase.rpc('admin_launch').then(({ data, error: e }) => {
      if (e) return setError(e.message);
      setD(data as Data);
      setForm((f) => f ?? (data as Data).settings);
    });
  }, []);
  useEffect(load, [load]);

  async function act(fn: string, args: Record<string, unknown>, message: string) {
    setBusy(true);
    const { data, error: e } = await supabase.rpc(fn, args);
    setBusy(false);
    if (e) return setError(e.message);
    setSaved(typeof data === 'number' ? message.replace('{n}', String(data)) : message);
    window.setTimeout(() => setSaved(''), 3000);
    load();
  }

  if (error)
    return (
      <small className="error">
        {error}{' '}
        <button className="link" onClick={() => { setError(''); load(); }}>
          Réessayer
        </button>
      </small>
    );
  if (!d || !form) return <p className="muted center">Chargement…</p>;
  const k = d.kpi;
  const closed = d.zones.filter((z) => !z.opened).sort((a, b) => pctOf(b) - pctOf(a) || b.waiting - a.waiting);
  const openedZones = d.zones.filter((z) => z.opened);
  const ready = closed.filter((z) => z.count >= z.goal).length;
  const zones = allZones ? closed : closed.slice(0, 5);
  const queue = filter ? d.waiting.filter((p) => p.zone === filter.code) : d.waiting;
  const people = allPeople ? queue : queue.slice(0, 5);
  const valid = form.zone_goal >= 5 && form.referral_goal >= 1 && form.reward_cap_cents >= 0 && form.referral_days >= 0;

  const zoneItem = (z: Zone) => {
    const pct = pctOf(z);
    const b = balance(z);
    const reached = z.count >= z.goal;
    return (
      <li key={z.code} className={(z.opened ? 'open ' : '') + (reached && !z.opened ? 'ready' : '')}>
        <div className="zone-top">
          <button className="link zone-name" onClick={() => setFilter(filter?.code === z.code ? null : z)} aria-pressed={filter?.code === z.code}>
            {z.name} <small>({z.code.slice(0, 2)})</small>
          </button>
          <small>
            🚗 {z.drivers} · 🙋 {z.passengers} · <span className={b.ok ? 'bal ok' : 'bal warn'}>{b.text}</span>
          </small>
          {z.opened ? (
            <span className="zone-badge">Ouvert {z.opened_at ? ago(z.opened_at) : ''}</span>
          ) : (
            <button
              className={reached ? 'primary small' : 'ghost small'}
              disabled={busy}
              onClick={() =>
                setAsk({
                  title: `Ouvrir ${z.name} ?`,
                  body: `Les ${z.waiting} personne(s) en attente entrent tout de suite (e-mail et notification « C’est ouvert ! »), et les prochains inscrits ${de(z.name)} entreront directement.${reached ? '' : ` Attention : seulement ${z.count} inscrits sur ${z.goal}.`}`,
                  label: 'Ouvrir',
                  run: () => act('admin_launch_open', { p_zone: z.code, p_count: null }, `${z.name} ouvert : {n} personne(s) entrée(s)`),
                })
              }
            >
              Ouvrir
            </button>
          )}
        </div>
        <div className="zone-bar" aria-label={`${z.count} inscrits sur ${z.goal}`}>
          <i style={{ width: `${Math.max(3, pct)}%` }} />
        </div>
        <small className="zone-foot">
          {z.count} inscrit(s) sur{' '}
          {goalEdit?.code === z.code ? (
            <span className="goal-edit">
              <input
                type="number"
                inputMode="numeric"
                min={5}
                max={5000}
                value={goalEdit.value}
                autoFocus
                onChange={(e) => setGoalEdit({ code: z.code, value: e.target.value })}
                aria-label={`Seuil pour ouvrir ${z.name}`}
              />
              <button
                className="link"
                disabled={busy || Number(goalEdit.value) < 5}
                onClick={() => {
                  setGoalEdit(null);
                  act('admin_launch_zone_goal', { p_code: z.code, p_goal: Number(goalEdit.value) }, `Seuil ${de(z.name)} : ${goalEdit.value}`);
                }}
              >
                ✓
              </button>
            </span>
          ) : (
            <button className="link" title="Changer le seuil de ce quartier" onClick={() => setGoalEdit({ code: z.code, value: String(z.goal) })}>
              {z.goal} ✏️
            </button>
          )}{' '}
          · {z.waiting} en attente
          {!z.opened && z.waiting > 0 && (
            <>
              {' · '}
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  setAsk({
                    title: `Faire entrer 10 personnes ${de(z.name)} ?`,
                    body: `Les 10 premiers de la file ${de(z.name)} entrent tout de suite (e-mail et notification). Le quartier reste fermé aux suivants.`,
                    label: 'Faire entrer',
                    run: () => act('admin_launch_open', { p_zone: z.code, p_count: 10 }, '{n} personne(s) entrée(s)'),
                  })
                }
              >
                Faire entrer les 10 premiers
              </button>
            </>
          )}
          {z.opened && (
            <>
              {' · '}
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  setAsk({
                    title: `Refermer ${z.name} aux nouveaux ?`,
                    body: 'Les inscrits déjà entrés gardent leur accès. Les prochains inscrits de ce quartier attendront dans la file.',
                    label: 'Refermer',
                    run: () => act('admin_launch_close', { p_zone: z.code }, `${z.name} refermé aux nouveaux`),
                  })
                }
              >
                Refermer aux nouveaux
              </button>
            </>
          )}
        </small>
      </li>
    );
  };

  return (
    <>
      {saved && <p className="saved-msg">✓ {saved}</p>}
      <div className={`launch-switch ${d.settings.gated ? 'on' : ''}`}>
        <div>
          <strong>{d.settings.gated ? '🏘️ Accès par quartier activé' : '🌍 Ouvert à tous'}</strong>
          <small>
            {d.settings.gated
              ? 'Les nouveaux s’inscrivent dans leur quartier et entrent quand tu l’ouvres.'
              : 'Les nouveaux entrent directement après inscription.'}
          </small>
        </div>
        <button
          className="ghost small"
          disabled={busy}
          onClick={() =>
            d.settings.gated
              ? setAsk({
                  title: 'Ouvrir CovoitGo à tous ?',
                  body: `Les ${k.waiting} personne(s) en attente entrent tout de suite (e-mail et notification), et les nouveaux inscrits entreront directement. Impossible d’annuler pour ceux qui sont entrés.`,
                  label: 'Ouvrir à tous',
                  danger: true,
                  run: () => act('admin_launch_settings', { p: { gated: false } }, 'Ouvert à tous : la file est entrée'),
                })
              : act('admin_launch_settings', { p: { gated: true } }, 'Accès par quartier activé')
          }
        >
          {d.settings.gated ? 'Ouvrir à tous' : 'Activer'}
        </button>
      </div>

      <div className="kpis three">
        <Kpi label="En attente" value={k.waiting} hint={`+${k.today} aujourd’hui`} tone={k.waiting ? 'warn' : undefined} />
        <Kpi label="Prêts à ouvrir" value={ready} hint="seuil atteint" tone={ready ? 'good' : undefined} />
        <Kpi label="Entrés" value={k.admitted} hint="au lancement" tone="good" />
        <Kpi label="Quartiers" value={k.zones} hint={`${k.zones_open} ouvert(s)`} />
        <Kpi label="Par un proche" value={k.referred} hint="inscrits" />
        <Kpi label="Courses offertes" value={k.rewards} hint={`${k.rewards_used} utilisée(s)`} />
      </div>

      <h3 className="section">Quartiers à ouvrir</h3>
      {closed.length === 0 && <small className="money-note">Aucun quartier en attente.</small>}
      <ul className="zone-list">{zones.map(zoneItem)}</ul>
      {closed.length > 5 && (
        <button className="ghost small" onClick={() => setAllZones(!allZones)}>
          {allZones ? 'Réduire' : `Tout voir (${closed.length})`}
        </button>
      )}
      {openedZones.length > 0 && (
        <>
          <button className="ghost small fold" aria-expanded={showOpen} onClick={() => setShowOpen(!showOpen)}>
            ✅ Ouverts ({openedZones.length}) {showOpen ? '˄' : '˅'}
          </button>
          {showOpen && <ul className="zone-list">{openedZones.map(zoneItem)}</ul>}
        </>
      )}

      <h3 className="section">
        File d’attente
        {filter && (
          <button className="chip filter-chip" onClick={() => setFilter(null)}>
            {filter.name} ✕
          </button>
        )}
      </h3>
      {queue.length === 0 && <small className="money-note">Personne en attente.</small>}
      <ul className="money-list">
        {people.map((p) => (
          <li key={p.user_id}>
            <div>
              <strong>
                <button className="link name-link" onClick={() => onFiche(p.user_id)}>
                  {p.name}
                </button>{' '}
                {ROLE[p.role] ?? ''}
              </strong>
              <small>{p.email}</small>
              <small>
                {p.zone_name ?? '—'} · n° {p.rank ?? '—'} · inscrit {ago(p.joined_at)}
                {p.friends ? ` · ${p.friends} proche(s) invité(s)` : ''}
              </small>
            </div>
            <span className="admin-side">
              <button className="chip" disabled={busy} onClick={() => act('admin_launch_admit', { p_user: p.user_id }, `${p.name} est entré`)}>
                Faire entrer
              </button>
            </span>
          </li>
        ))}
      </ul>
      {queue.length > 5 && (
        <button className="ghost small" onClick={() => setAllPeople(!allPeople)}>
          {allPeople ? 'Réduire' : `Tout voir (${queue.length}${!filter && k.waiting > queue.length ? ` sur ${k.waiting}` : ''})`}
        </button>
      )}

      <h3 className="section">Réglages du lancement</h3>
      <div className="admin-form">
        <label>
          Inscrits visés pour ouvrir un quartier
          <input type="number" inputMode="numeric" min={5} max={5000} value={form.zone_goal} onChange={(e) => setForm({ ...form, zone_goal: Number(e.target.value) })} />
        </label>
        <label>
          Amis à inviter pour la course offerte
          <input type="number" inputMode="numeric" min={1} max={20} value={form.referral_goal} onChange={(e) => setForm({ ...form, referral_goal: Number(e.target.value) })} />
        </label>
        <label>
          Course offerte : plafond (€)
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step={0.5}
            value={form.reward_cap_cents / 100}
            onChange={(e) => setForm({ ...form, reward_cap_cents: Math.round(Number(e.target.value) * 100) })}
          />
        </label>
        <label>
          Jours gagnés dans la file par ami
          <input type="number" inputMode="numeric" min={0} max={60} value={form.referral_days} onChange={(e) => setForm({ ...form, referral_days: Number(e.target.value) })} />
        </label>
      </div>
      <small className="money-note">
        {form.referral_goal} amis = 1 course offerte jusqu’à {euros0(form.reward_cap_cents)} · chaque ami fait gagner {form.referral_days} jours. Le seuil de chaque
        quartier se change en touchant son chiffre ✏️.
      </small>
      <button
        className="primary big"
        disabled={busy || !valid}
        onClick={() =>
          act(
            'admin_launch_settings',
            { p: { zone_goal: form.zone_goal, referral_goal: form.referral_goal, reward_cap_cents: form.reward_cap_cents, referral_days: form.referral_days } },
            'Réglages enregistrés',
          )
        }
      >
        Enregistrer les réglages
      </button>

      {ask && (
        <div className="sheet-backdrop middle" onClick={() => setAsk(null)}>
          <div className="dialog" role="alertdialog" aria-label={ask.title} onClick={(e) => e.stopPropagation()}>
            <strong>{ask.title}</strong>
            <p>{ask.body}</p>
            <div className="row2">
              <button className="ghost" onClick={() => setAsk(null)}>
                Annuler
              </button>
              <button
                className={ask.danger ? 'danger' : 'primary'}
                disabled={busy}
                onClick={() => {
                  const a = ask;
                  setAsk(null);
                  a.run();
                }}
              >
                {ask.label}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
