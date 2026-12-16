// Contenu des e-mails CovoitGo (hors codes de connexion, voir auth.ts).
// Fonctions pures : elles ne lisent rien, ce qui permet de les prévisualiser telles quelles.
import { a, APP_URL, callout, de, details, esc, euros, fr, gauge, page, para, steps } from './mail.ts';

export type Mail = { subject: string; html: string };

export type Launch = {
  name: string; zone?: string; rank?: number; count?: number; goal?: number;
  code?: string; invites: number; rewardCap: number;
};

const LAUNCH_REASON = 'Tu reçois cet e-mail parce que tu t’es inscrit sur CovoitGo.';
const TRIP_REASON = 'Tu reçois cet e-mail parce que tu as un compte CovoitGo et qu’un de tes trajets a évolué.';

export function waitlistMail(d: Launch, unsub: string): Mail {
  const z = d.zone ? esc(d.zone) : '';
  const invite = d.code
    ? callout(`🎁 <b>Invite ${d.invites} proches</b> avec ton lien : ton premier trajet est offert (jusqu’à ${euros(d.rewardCap)}) et chaque inscrit te fait passer devant.<br><span style="color:#66787D;word-break:break-all">${esc(`${APP_URL}?p=${encodeURIComponent(d.code)}`)}</span>`)
    : '';
  return {
    subject: fr(d.zone ? `Ta place est réservée ${a(d.zone)}` : 'Ta place est réservée'),
    html: page({
      preheader: 'CovoitGo ouvre quartier par quartier : on t’écrit dès que le tien ouvre.',
      hero: { file: 'route.gif', alt: 'Une voiture CovoitGo roule vers ton point de rendez-vous' },
      title: `C’est noté${d.name ? `, ${d.name}` : ''} !`,
      body:
        para(`CovoitGo fonctionne déjà, quartier par quartier. Ta place est réservée${z ? ` <b>${a(z)}</b>` : ''} : on t’écrit dès que ${z ? 'ton quartier' : 'le tien'} ouvre.`) +
        (d.goal ? gauge(d.count ?? 0, d.goal, z ? de(z) : '') : '') +
        details(d.rank ? [['Ta place', `n° ${d.rank} dans la file`]] : []) +
        invite,
      cta: d.code ? { label: 'Inviter mes proches', href: APP_URL } : { label: 'Voir ma place', href: APP_URL },
      reason: LAUNCH_REASON,
      unsub,
    }),
  };
}

export function accessMail(d: Launch, unsub: string): Mail {
  return {
    subject: fr(d.zone ? `C’est ouvert ${a(d.zone)} !` : 'Ton accès CovoitGo est prêt'),
    html: page({
      preheader: 'Ton accès est prêt : publie ton premier trajet ou trouve une voiture sur ta route.',
      hero: { file: 'fete.gif', alt: 'Ton quartier est ouvert' },
      title: `Bienvenue sur CovoitGo${d.name ? `, ${d.name}` : ''} !`,
      body:
        para(`${d.zone ? `C’est ouvert <b>${a(esc(d.zone))}</b>` : 'Ton quartier est ouvert'} : ton accès est prêt. Trois gestes pour bien démarrer :`) +
        steps([
          '<b>Installe l’appli</b> : ouvre CovoitGo puis « Ajouter à l’écran d’accueil ».',
          '<b>Active les notifications</b> pour ne rater aucune demande.',
          '<b>Publie ton trajet</b> ou trouve une voiture sur ta route.',
        ]),
      cta: { label: 'Ouvrir CovoitGo', href: APP_URL },
      reason: LAUNCH_REASON,
      unsub,
    }),
  };
}

export type Trip = {
  driver: boolean; first: string; who: string; route: string; meet: string; matchId: string;
  rows: [string, string][]; gained: number; points: number;
};

export function acceptedMail(t: Trip, unsub: string): Mail {
  const who = esc(t.who);
  return {
    subject: fr(`Trajet confirmé avec ${t.who}`),
    html: page({
      preheader: `${t.route}, ${t.meet}`,
      hero: { file: 'route.gif', alt: 'Une voiture CovoitGo roule vers le point de rendez-vous' },
      title: `C’est confirmé${t.first ? `, ${t.first}` : ''} !`,
      body:
        para(t.driver ? `<b>${who}</b> voyage avec toi. Voici le récapitulatif.` : `<b>${who}</b> t’emmène. Voici le récapitulatif.`) +
        details(t.rows) +
        callout(t.driver
          ? `📞 Le téléphone de ${who} est dans l’appli jusqu’à la fin du trajet.`
          : `📞 Le téléphone de ${who} et son véhicule sont dans l’appli jusqu’à la fin du trajet.`),
      cta: { label: 'Voir mon trajet', href: `${APP_URL}?chat=${encodeURIComponent(t.matchId)}` },
      reason: TRIP_REASON,
      unsub,
    }),
  };
}

export function completedMail(t: Trip, unsub: string): Mail {
  const rows: [string, string][] = [...t.rows];
  rows.push(t.gained > 0 ? ['Points gagnés', `+${t.gained} (total : ${t.points})`] : ['Tes points', String(t.points)]);
  return {
    subject: fr(t.first ? `Trajet terminé : merci ${t.first} !` : 'Trajet terminé : merci !'),
    html: page({
      preheader: `Récapitulatif de ton trajet avec ${t.who}`,
      hero: { file: 'fete.gif', alt: 'Trajet terminé' },
      title: 'Trajet terminé, bravo !',
      body:
        para(`Merci d’avoir covoituré avec <b>${esc(t.who)}</b>. Voici le récapitulatif.`) +
        details(rows) +
        callout(`⭐ Ton avis sur ${esc(t.who)} aide toute la communauté : il prend dix secondes.`),
      cta: { label: 'Donner mon avis', href: APP_URL },
      reason: TRIP_REASON,
      unsub,
    }),
  };
}
