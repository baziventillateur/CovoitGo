// Envoi des e-mails CovoitGo (lancement, trajet confirmé, trajet terminé), désabonnement,
// et crochet « Send Email » de Supabase Auth pour les codes de connexion (voir auth.ts).
// Appelée par la base avec { notification_id } ; relit toutes les données elle-même.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { handleAuthHook } from './auth.ts';
import { accessMail, acceptedMail, completedMail, type Mail, type Trip, waitlistMail } from './emails.ts';
import { APP_URL, plain } from './mail.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const SELF_URL = `${Deno.env.get('SUPABASE_URL')}/functions/v1/send-email`;
const FROM = 'Samy de CovoitGo <covoitgo@paceapp.fr>';
const REPLY_TO = 'contact@paceapp.fr';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// « jeudi 17 décembre à 7 h 40 »
function when(iso: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day} ${p.month} à ${Number(p.hour)}\u00a0h\u00a0${p.minute}`;
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Envoi via Resend, en HTML et en texte, avec désabonnement en un clic (messageries).
// Le lien du message ouvre l'appli (qui demande confirmation) ; l'en-tête sert au désabonnement en un clic.
async function deliver(to: string, m: Mail, token: string, key: string): Promise<boolean> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({
      from: FROM, to: [to], reply_to: REPLY_TO, subject: m.subject, html: m.html, text: plain(m.html),
      headers: { 'List-Unsubscribe': `<${SELF_URL}?unsubscribe=${token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    }),
  });
  if (!res.ok) console.error('resend', res.status, await res.text());
  return res.ok;
}

// Lancement quartier par quartier : place réservée (rang, jauge, lien d'invitation), puis quartier ouvert.
async function sendLaunch(id: number, kind: string, userId: string, to: string, token: string): Promise<string> {
  const unsub = `${APP_URL}?unsubscribe=${token}`;
  const [{ data: me }, { data: l }] = await Promise.all([
    supabase.from('profiles').select('display_name').eq('id', userId).single(),
    supabase.rpc('launch_for_email', { p_user: userId }),
  ]);
  const d = {
    name: String(me?.display_name ?? '').split(' ')[0],
    zone: l?.zone?.name as string | undefined,
    rank: l?.rank ?? undefined,
    count: l?.zone ? Number(l.zone.count) || 0 : undefined,
    goal: l?.zone ? Number(l.zone.goal) || undefined : undefined,
    code: l?.code ?? '',
    invites: l?.goal ?? 3,
    rewardCap: l?.reward_cap ?? 1500,
  };
  const mail = kind === 'waitlist' ? waitlistMail(d, unsub) : accessMail(d, unsub);
  if (!(await deliver(to, mail, token, `notif-${id}`))) {
    // Échec d'envoi : on libère la notification pour permettre un nouvel essai.
    await supabase.from('notifications').update({ emailed_at: null }).eq('id', id);
    return 'send-failed';
  }
  return 'sent';
}

async function sendForNotification(id: number): Promise<string> {
  // Prise en charge atomique : une notification ne donne lieu qu'à un seul e-mail.
  const { data: n } = await supabase
    .from('notifications')
    .update({ emailed_at: new Date().toISOString() })
    .eq('id', id)
    .is('emailed_at', null)
    .in('kind', ['accepted', 'completed', 'waitlist', 'access'])
    .select('id,user_id,role,kind,match_id')
    .maybeSingle();
  if (!n) return 'ignored';
  const launch = n.kind === 'waitlist' || n.kind === 'access';
  if (!launch && !n.match_id) return 'ignored';

  await supabase.from('email_prefs').upsert({ user_id: n.user_id }, { onConflict: 'user_id', ignoreDuplicates: true });
  const { data: prefs } = await supabase.from('email_prefs').select('enabled,token').eq('user_id', n.user_id).single();
  if (!prefs?.enabled) return 'unsubscribed';

  const { data: user } = await supabase.auth.admin.getUserById(n.user_id);
  const to = user?.user?.email;
  if (!to) return 'no-email';
  if (launch) return sendLaunch(n.id, n.kind, n.user_id, to, prefs.token);

  const { data: m } = await supabase.from('matches').select('trip_id,request_id,driver_id,passenger_id,price_cents,fee_cents').eq('id', n.match_id).single();
  if (!m) return 'no-match';
  const driver = n.role === 'driver';
  const [{ data: trip }, { data: request }, { data: me }, { data: other }, { data: earned }] = await Promise.all([
    supabase.from('trips').select('window_start,cost_share_cents').eq('id', m.trip_id).single(),
    supabase.from('requests').select('origin_label,dest_label,window_start,seats').eq('id', m.request_id).single(),
    supabase.from('profiles').select('display_name,points').eq('id', n.user_id).single(),
    supabase.from('profiles').select('display_name').eq('id', driver ? m.passenger_id : m.driver_id).single(),
    supabase.from('points_ledger').select('delta').eq('user_id', n.user_id).eq('match_id', n.match_id),
  ]);
  if (!trip || !request || !me || !other) return 'incomplete';

  const meet = new Date(trip.window_start) > new Date(request.window_start) ? trip.window_start : request.window_start;
  const who = String(other.display_name ?? '').split(' ')[0] || 'ton covoitureur';
  const rows: [string, string][] = [
    ['Trajet', `${request.origin_label} → ${request.dest_label}`],
    [n.kind === 'accepted' ? 'Rendez-vous' : 'Date', when(meet)],
    [driver ? 'Ton passager' : 'Ton chauffeur', who],
  ];
  if (driver && request.seats > 1) rows.push(['Passagers', `${request.seats} personnes`]);
  // Prix figé à la mise en relation (portion du passager) ; à défaut, prix du trajet complet.
  // Le conducteur voit ce qu'il reçoit, frais de service déduits.
  const price = (m.price_cents ?? trip.cost_share_cents) - (driver ? (m.fee_cents ?? 0) : 0);
  if (price > 0) rows.push([driver ? 'Tu reçois' : 'À payer', (price / 100).toFixed(2).replace('.', ',') + '\u00a0€']);

  const unsub = `${APP_URL}?unsubscribe=${prefs.token}`;
  const t: Trip = {
    driver, who, rows, matchId: n.match_id, points: me.points,
    gained: (earned ?? []).reduce((sum: number, r: { delta: number }) => sum + r.delta, 0),
    first: String(me.display_name ?? '').split(' ')[0],
    route: `${request.origin_label} → ${request.dest_label}`,
    meet: when(meet),
  };
  const mail = n.kind === 'accepted' ? acceptedMail(t, unsub) : completedMail(t, unsub);
  if (!(await deliver(to, mail, prefs.token, `notif-${id}`))) {
    // Échec d'envoi : on libère la notification pour permettre un nouvel essai.
    await supabase.from('notifications').update({ emailed_at: null }).eq('id', id);
    return 'send-failed';
  }
  return 'sent';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  // Crochet Supabase Auth (codes de connexion) : requête signée selon Standard Webhooks.
  if (req.method === 'POST' && req.headers.has('webhook-signature')) return handleAuthHook(req, RESEND_API_KEY);

  const token = new URL(req.url).searchParams.get('unsubscribe');
  if (token !== null) {
    if (!UUID.test(token)) return json({ error: 'Lien invalide' }, 400);
    if (req.method === 'POST') {
      // Désabonnement en un clic (messageries) ou confirmé depuis la page de l'appli.
      await supabase.from('email_prefs').update({ enabled: false }).eq('token', token);
      return json({ ok: true });
    }
    // En GET, on renvoie vers l'appli, qui demande confirmation : les messageries
    // ouvrent parfois les liens toutes seules, un GET ne doit donc rien modifier.
    return Response.redirect(`${APP_URL}?unsubscribe=${token}`, 302);
  }

  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!RESEND_API_KEY) return json({ error: 'RESEND_API_KEY manquante' }, 500);
  let id: unknown;
  try {
    id = (await req.json()).notification_id;
  } catch {
    return json({ error: 'Bad request' }, 400);
  }
  if (!Number.isSafeInteger(id)) return json({ error: 'Bad request' }, 400);
  return json({ result: await sendForNotification(id as number) });
});
