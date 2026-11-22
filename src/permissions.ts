import { pushEnabled, pushSupported } from './push';

// État des autorisations demandées pendant les premiers pas (et rappelées par la carte de l'Accueil).

export type PermState = 'on' | 'off' | 'blocked' | 'unsupported';

export async function pushState(): Promise<PermState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return (await pushEnabled()) ? 'on' : 'off';
}

export async function locationState(): Promise<PermState> {
  if (!('geolocation' in navigator)) return 'unsupported';
  try {
    const p = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
    if (p?.state === 'granted') return 'on';
    if (p?.state === 'denied') return 'blocked';
  } catch {
    /* Safari ancien : l'état n'est pas lisible, on proposera simplement */
  }
  try {
    if (localStorage.getItem('covoitgo-position') === 'on') return 'on';
  } catch {
    /* stockage indisponible */
  }
  return 'off';
}

// Demande la position une fois : le navigateur affiche sa fenêtre d'autorisation.
export function askLocation(): Promise<PermState> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve('unsupported');
    navigator.geolocation.getCurrentPosition(
      () => {
        try {
          localStorage.setItem('covoitgo-position', 'on');
        } catch {
          /* stockage indisponible */
        }
        resolve('on');
      },
      (e) => resolve(e.code === e.PERMISSION_DENIED ? 'blocked' : 'off'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600_000 },
    );
  });
}
