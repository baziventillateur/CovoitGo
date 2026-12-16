// Crochet « Send Email » de Supabase Auth : les codes de connexion partent d'ici, via Resend,
// au lieu du SMTP. Le projet sert deux applis : BeeCook (repérée par son adresse de retour)
// et CovoitGo. Les codes restent sobres : pas d'animation, juste le code et une phrase.
import { Webhook } from 'https://esm.sh/standardwebhooks@1.0.0';
import { codeBox, esc, fr, page, para, plain, typo } from './mail.ts';

type Mail = { from: string; to: string; reply_to: string; subject: string; html: string; text: string };
type Brand = 'covoitgo' | 'beecook';

const BEECOOK = {
  site: 'https://baziventillateur.github.io/beecook/',
  from: 'BeeCook <bonjour@beecook.fr>',
  reply: 'contact@beecook.fr',
};

// Ce que dit chaque type d'e-mail, pour les deux applis.
function wording(kind: string, app: string, extra?: string) {
  switch (kind) {
    case 'signup':
      return { title: `Bienvenue sur ${app} !`, line: `Saisis ce code dans ${app} pour créer ton compte.`, subject: (c: string) => `${c} est ton code de connexion ${app}` };
    case 'recovery':
      return { title: 'Retrouve l’accès à ton compte', line: `Saisis ce code dans ${app} pour te reconnecter.`, subject: (c: string) => `${c} est ton code de connexion ${app}` };
    case 'email_change_current':
      return { title: 'Changement d’adresse', line: `Tu as demandé à remplacer l’adresse de ton compte ${app} par ${extra ?? 'une nouvelle adresse'}. Saisis ce code pour confirmer.`, subject: (c: string) => `${c} est ton code de vérification ${app} (changement d’adresse)` };
    case 'email_change_new':
      return { title: 'Confirme ta nouvelle adresse', line: `Saisis ce code dans ${app} pour utiliser cette adresse e-mail.`, subject: (c: string) => `${c} est ton code de vérification ${app} (nouvelle adresse)` };
    case 'reauthentication':
      return { title: 'Confirme que c’est bien toi', line: `Saisis ce code dans ${app} pour confirmer l’opération en cours.`, subject: (c: string) => `${c} est ton code de vérification ${app}` };
    default:
      return { title: 'Ton code de connexion', line: `Saisis ce code dans ${app} pour te connecter.`, subject: (c: string) => `${c} est ton code de connexion ${app}` };
  }
}

const SAFETY = 'Ce code est valable une heure et ne sert qu’une fois. Ne le donne à personne, même à quelqu’un qui dit venir de notre part. Si tu n’as rien demandé, ignore simplement cet e-mail.';

function covoitgoCode(kind: string, code: string, to: string, extra?: string): Mail {
  const w = wording(kind, 'CovoitGo', extra);
  const html = page({
    preheader: `${w.line} Il est valable une heure.`,
    title: w.title,
    body: para(esc(w.line)) + codeBox(code) +
      `<p style="margin:0;font-size:13px;line-height:20px;color:#66787D">${esc(SAFETY)}</p>`,
    signature: false,
    reason: 'Tu reçois cet e-mail parce qu’un code a été demandé pour ton compte CovoitGo.',
  });
  return { from: 'CovoitGo <covoitgo@paceapp.fr>', to, reply_to: 'contact@paceapp.fr', subject: fr(w.subject(code)), html, text: plain(html) };
}

// BeeCook : mêmes principes (relief, logo, pied de page explicite), aux couleurs de BeeCook.
function beecookCode(kind: string, code: string, to: string, extra?: string): Mail {
  const w = wording(kind, 'BeeCook', extra);
  const pad = '&#8199;&#65279;&#847; '.repeat(40);
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no"><title>${esc(w.title)}</title>
<style>a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;font-size:inherit!important;font-weight:inherit!important}</style></head>
<body style="margin:0;padding:0;background:#FFFBEF;font-family:Arial,Helvetica,sans-serif;color:#0A0A0E">
<div style="display:none;mso-hide:all;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(w.line)}${pad}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFFBEF"><tr><td align="center" style="padding:22px 12px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px"><tr><td style="padding:0 6px 12px">
<a href="${BEECOOK.site}" data-t="logo" style="text-decoration:none;color:#0A0A0E"><img src="${BEECOOK.site}logo.png" height="34" alt="" style="display:inline-block;vertical-align:middle;border:0"><span style="display:inline-block;vertical-align:middle;margin-left:9px;font-size:18px;font-weight:700">BeeCook</span></a>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:22px;border:1px solid #EFE6CF;border-bottom:4px solid #E3D3A6;box-shadow:0 12px 30px rgba(120,90,0,0.10)">
<tr><td style="padding:24px 26px 22px">
<h1 style="margin:0 0 12px;font-size:23px;line-height:29px;color:#0A0A0E">${esc(w.title)}</h1>
<p style="margin:0 0 14px;font-size:15px;line-height:23px;color:#34343C">${esc(w.line)}</p>
<div style="text-align:center;margin:6px 0 18px"><div style="display:inline-block;background:#0A0A0E;border-bottom:3px solid #FFD84D;border-radius:14px;padding:14px 22px;font-family:'Courier New',Courier,monospace;font-size:32px;line-height:38px;font-weight:700;letter-spacing:6px;color:#FFD84D">${esc(code)}</div></div>
<p style="margin:0;font-size:13px;line-height:20px;color:#55555F">${esc(SAFETY)}</p>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px"><tr><td style="padding:16px 18px 0;font-size:12px;line-height:18px;color:#55555F;text-align:center">
<b>BeeCook</b>, des plats faits maison près de chez toi<br>
Tu reçois cet e-mail parce qu’un code a été demandé pour ton compte BeeCook.<br>
<a href="${BEECOOK.site}" style="color:#55555F">Ouvrir BeeCook</a> · <a href="mailto:${BEECOOK.reply}" style="color:#55555F">${BEECOOK.reply}</a>
</td></tr></table>
</td></tr></table></body></html>`;
  const out = typo(html);
  return { from: BEECOOK.from, to, reply_to: BEECOOK.reply, subject: fr(w.subject(code)), html: out, text: plain(out) };
}

type Payload = {
  user: { email: string; new_email?: string };
  email_data: { token: string; token_new: string; redirect_to: string; site_url: string; email_action_type: string };
};

export function mailsFor(p: Payload): Mail[] {
  const d = p.email_data;
  // BeeCook passe toujours son adresse de retour ; CovoitGo aussi (à défaut, Supabase met l'adresse du site).
  const brand: Brand = /beecook/i.test(d.redirect_to || d.site_url || '') ? 'beecook' : 'covoitgo';
  const build = (kind: string, code: string, to: string, extra?: string) =>
    brand === 'beecook' ? beecookCode(kind, code, to, extra) : covoitgoCode(kind, code, to, extra);
  const kind = d.email_action_type;
  if (kind === 'email_change') {
    const out: Mail[] = [];
    const newAddr = p.user.new_email || p.user.email;
    if (d.token && d.token_new) {
      // Changement sécurisé : un code pour l'adresse actuelle (token), un pour la nouvelle (token_new).
      out.push(build('email_change_current', d.token, p.user.email, newAddr));
      out.push(build('email_change_new', d.token_new, newAddr));
    } else {
      out.push(build('email_change_new', d.token_new || d.token, newAddr));
    }
    return out;
  }
  if (!d.token) return []; // Simples notifications (mot de passe changé, etc.) : rien à envoyer pour l'instant.
  return [build(kind, d.token, p.user.email)];
}

const hookError = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { http_code: status, message } }), { status, headers: { 'Content-Type': 'application/json' } });

export async function handleAuthHook(req: Request, resendKey: string | undefined): Promise<Response> {
  const secret = Deno.env.get('SEND_EMAIL_HOOK_SECRET');
  if (!secret) return hookError(500, 'SEND_EMAIL_HOOK_SECRET manquant');
  if (!resendKey) return hookError(500, 'RESEND_API_KEY manquante');
  const raw = await req.text();
  let p: Payload;
  try {
    p = new Webhook(secret.replace('v1,whsec_', '')).verify(raw, Object.fromEntries(req.headers)) as Payload;
  } catch {
    return hookError(401, 'Signature invalide');
  }
  const mails = mailsFor(p);
  if (!mails.length) return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  // Un seul appel, même pour deux e-mails (changement d'adresse) : tout part ou rien ne part.
  const batch = mails.map((m) => ({ from: m.from, to: [m.to], reply_to: m.reply_to, subject: m.subject, html: m.html, text: m.text }));
  const res = await fetch(batch.length > 1 ? 'https://api.resend.com/emails/batch' : 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(batch.length > 1 ? batch : batch[0]),
  });
  if (!res.ok) {
    console.error('resend auth', res.status, await res.text());
    return hookError(502, 'Envoi de l’e-mail impossible, réessaie dans un instant.');
  }
  return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
}

