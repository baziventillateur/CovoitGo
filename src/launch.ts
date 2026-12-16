import { supabase } from './supabase';

// Lancement quartier par quartier : chiffres publics, état de la personne, inscription dans son quartier,
// lien d'invitation et recherche de ville (API Découpage administratif de l'État).

export type Role = 'driver' | 'passenger' | 'both';
export type Zone = { code: string; name: string; opened: boolean; goal: number; count: number; waiting: number; drivers: number; passengers: number };
export type LaunchStatus = {
  gated: boolean;
  admitted: boolean;
  joined: boolean;
  role: Role | null;
  zone: Zone | null;
  rank: number | null;
  code: string;
  friends: number;
  goal: number;
  days: number;
  reward_cap: number;
  reward: boolean;
  reward_used: boolean;
};
export type LaunchPublic = { gated: boolean; goal: number; reward_cap: number; joined: number; members: number; zones: number; open_zones: string[]; today: number };
export type City = { code: string; name: string; detail: string };

const REF_KEY = 'covoitgo-parrain';
const PENDING_KEY = 'covoitgo-inscription';

const store = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* stockage indisponible */
    }
  },
  del(k: string) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* stockage indisponible */
    }
  },
};

// Lien d'invitation (…/?p=CODE) : gardé dès l'ouverture de la page. Il ne quitte l'adresse qu'une fois
// l'inscription faite : un lien ouvert dans Facebook puis « Ouvrir dans Safari » garde ainsi le parrain.
const urlRef = () => {
  if (typeof window === 'undefined') return null;
  const code = new URLSearchParams(window.location.search).get('p');
  return code && /^[A-Z2-9]{6}$/i.test(code) ? code.toUpperCase() : null;
};
{
  const code = urlRef();
  if (code) store.set(REF_KEY, code);
}
export const referral = () => urlRef() ?? store.get(REF_KEY);
function clearRef() {
  store.del(REF_KEY);
  if (!urlRef()) return;
  const params = new URLSearchParams(window.location.search);
  params.delete('p');
  const rest = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
}

export type Pending = { role: Role; zone: City };
export const savePending = (p: Pending) => store.set(PENDING_KEY, JSON.stringify(p));
export function pending(): Pending | null {
  try {
    const p = JSON.parse(store.get(PENDING_KEY) ?? 'null');
    return p?.role && p?.zone?.code ? p : null;
  } catch {
    return null;
  }
}
// Inscription reprise sur un autre navigateur : la ville et le rôle voyagent aussi avec le compte.
export function pendingFromUser(meta: Record<string, unknown> | undefined): Pending | null {
  const role = meta?.launch_role;
  const code = meta?.zone_code;
  const name = meta?.zone_name;
  if ((role === 'driver' || role === 'passenger' || role === 'both') && typeof code === 'string' && typeof name === 'string')
    return { role, zone: { code, name, detail: '' } };
  return null;
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const launchPublic = () => rpc<LaunchPublic>('launch_public');
export const launchStatus = () => rpc<LaunchStatus | null>('launch_status');
export async function launchJoin(role: Role, zone: City): Promise<LaunchStatus> {
  const s = await rpc<LaunchStatus>('launch_join', { p_role: role, p_zone_code: zone.code, p_zone_name: zone.name, p_referral: referral() });
  clearRef();
  store.del(PENDING_KEY);
  return s;
}

export type ZoneHint = { known: boolean; opened: boolean; count: number; goal: number; gated: boolean };
export const launchZonePublic = (code: string) => rpc<ZoneHint | null>('launch_zone_public', { p_code: code });

// « de Argenteuil » → « d’Argenteuil », « de Le Havre » → « du Havre ».
export const de = (n: string) =>
  /^[aeiouyàâäéèêëîïôöûü]/i.test(n)
    ? `d’${n}`
    : n.startsWith('Le ')
      ? `du ${n.slice(3)}`
      : n.startsWith('Les ')
        ? `des ${n.slice(4)}`
        : `de ${n}`;
export const and = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}`);

// Villes et arrondissements (Paris, Lyon, Marseille), par nom ou code postal.
const GEO = 'https://geo.api.gouv.fr/communes';
const FIELDS = 'fields=nom,code,codesPostaux,codeDepartement&type=commune-actuelle,arrondissement-municipal';
type GeoCommune = { nom: string; code: string; codesPostaux?: string[]; codeDepartement?: string };
const toCity = (c: GeoCommune): City => ({
  code: c.code,
  name: c.nom,
  detail: c.codesPostaux?.length ? c.codesPostaux[0] + (c.codesPostaux.length > 1 ? '…' : '') : c.codeDepartement ?? '',
});

export async function searchCities(q: string, signal?: AbortSignal): Promise<City[]> {
  const text = q.trim();
  if (text.length < 2) return [];
  const by = /^\d{5}$/.test(text) ? `codePostal=${text}` : `nom=${encodeURIComponent(text)}&boost=population`;
  const res = await fetch(`${GEO}?${by}&${FIELDS}&limit=6`, { signal });
  if (!res.ok) return [];
  return ((await res.json()) as GeoCommune[]).map(toCity);
}

export function locateCity(): Promise<City | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        try {
          const res = await fetch(`${GEO}?lat=${p.coords.latitude}&lon=${p.coords.longitude}&${FIELDS}`);
          const list = (await res.json()) as GeoCommune[];
          resolve(list[0] ? toCity(list[0]) : null);
        } catch {
          resolve(null);
        }
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 600_000 },
    );
  });
}

// Lien et message d'invitation.
export const inviteLink = (code: string) => `${window.location.origin}${import.meta.env.BASE_URL.replace(/^\./, '')}?p=${code}`;
export const inviteText = (zone: string | null) =>
  `🚗 Covoit du quotidien${zone ? ` à ${zone}` : ''} : je suis sur CovoitGo. Inscris-toi avec mon lien, plus on est nombreux, plus vite ça ouvre chez nous 👇`;

export const euros0 = (c: number) => (c / 100).toFixed(2).replace('.', ',').replace(',00', '') + ' €';
