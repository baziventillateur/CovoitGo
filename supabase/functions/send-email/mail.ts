// Gabarit commun des e-mails CovoitGo, sur le modèle de Malino :
// logo au-dessus d'une carte blanche en relief, bannière animée, bouton en relief,
// signature, puis un pied de page qui dit pourquoi on écrit (anti-spam).
// Chaque e-mail part aussi en texte brut, tiré du même HTML.

export const APP_URL = 'https://covoitgo.paceapp.fr/';
export const MAIL_ASSETS = `${APP_URL}mail/`;
export const CONTACT = 'contact@paceapp.fr';

const C = {
  bg: '#EAF4F1', card: '#FFFFFF', edge: '#D3E5E0', edgeDeep: '#BCD6CF',
  ink: '#16262C', text: '#37494F', muted: '#66787D',
  teal: '#0F766E', tealDeep: '#0A4F4A', tint: '#F2F8F6', yellow: '#F5B301', yellowTint: '#FFF6DA',
};

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// Noms de villes : « d’Argenteuil », « du Pecq », « des Mureaux » ; « au Pecq », « aux Mureaux ».
export const de = (n: string) =>
  /^[aeiouyhàâäéèêëîïôöûü]/i.test(n) ? `d’${n}` : n.startsWith('Le ') ? `du ${n.slice(3)}`
    : n.startsWith('Les ') ? `des ${n.slice(4)}` : `de ${n}`;
export const a = (n: string) =>
  n.startsWith('Le ') ? `au ${n.slice(3)}` : n.startsWith('Les ') ? `aux ${n.slice(4)}` : `à ${n}`;

// Typographie française : espace fine insécable avant « ! ? ; : » et dans les guillemets.
export const fr = (t: string) =>
  t.replace(/ ([!?;:»])/g, '\u202F$1').replace(/« /g, '«\u202F').replace(/(\d) €/g, '$1\u00a0€').replace(/n° /g, 'n°\u00a0');

export const euros = (c: number) => (c / 100).toFixed(2).replace('.', ',').replace(',00', '') + '\u00a0€';

// ---- Briques -------------------------------------------------------------------------------

export const para = (html: string) =>
  `<p style="margin:0 0 14px;font-size:15px;line-height:23px;color:${C.text}">${html}</p>`;

export function details(rows: [string, string][]) {
  if (!rows.length) return '';
  const tr = rows
    .map(([k, v], i) =>
      `<tr><td data-t="k" style="padding:9px 0;${i ? `border-top:1px solid ${C.edge};` : ''}font-size:13px;color:${C.muted};width:40%;vertical-align:top">${esc(k)}</td>` +
      `<td style="padding:9px 0;${i ? `border-top:1px solid ${C.edge};` : ''}font-size:14px;color:${C.ink};font-weight:700;vertical-align:top">${esc(v)}</td></tr>`)
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.tint};border-radius:14px;margin:4px 0 16px"><tr><td style="padding:6px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${tr}</table></td></tr></table>`;
}

export function steps(items: string[]) {
  const tr = items
    .map((t, i) =>
      `<tr><td data-t="n" width="38" style="padding:0 0 12px;vertical-align:top"><div style="width:28px;height:28px;line-height:28px;border-radius:14px;background:${C.teal};border-bottom:2px solid ${C.tealDeep};color:#FFFFFF;font-size:14px;font-weight:700;text-align:center">${i + 1}</div></td>` +
      `<td style="padding:4px 0 12px;font-size:15px;line-height:21px;color:${C.ink}">${t}</td></tr>`)
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 8px">${tr}</table>`;
}

export const callout = (html: string) =>
  `<div style="background:${C.yellowTint};border-left:4px solid ${C.yellow};border-radius:10px;padding:12px 14px;margin:4px 0 16px;font-size:14px;line-height:21px;color:${C.ink}">${html}</div>`;

// Jauge du quartier : inscrits / objectif d'ouverture.
export function gauge(count: number, goal: number, place: string) {
  const pct = Math.max(4, Math.min(100, Math.round((count / Math.max(goal, 1)) * 100)));
  const left = Math.max(goal - count, 0);
  const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
  const head = left ? `Encore ${plural(left, 'inscrit')} avant l’ouverture${place ? ` ${place}` : ''}` : `Objectif atteint${place ? ` ${place}` : ''} : ouverture imminente`;
  return `<div style="margin:2px 0 18px">
<div style="font-size:14px;font-weight:700;color:${C.ink};margin:0 0 7px">${head}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.edge};border-radius:8px"><tr>
<td width="${pct}%" style="background:${C.yellow};border-radius:8px;height:12px;font-size:0;line-height:0">&nbsp;</td>${pct < 100 ? '<td style="font-size:0;line-height:0">&nbsp;</td>' : ''}</tr></table>
<div style="font-size:13px;color:${C.muted};margin:6px 0 0">${plural(count, 'inscrit')} sur ${goal}</div></div>`;
}

// Code de connexion : grand, lisible, facile à recopier.
export const codeBox = (code: string, accent = C.teal) =>
  `<div style="text-align:center;margin:6px 0 18px"><div style="display:inline-block;background:${C.tint};border:1px solid ${C.edge};border-bottom:3px solid ${C.edgeDeep};border-radius:14px;padding:14px 22px;font-family:'Courier New',Courier,monospace;font-size:32px;line-height:38px;font-weight:700;letter-spacing:6px;color:${accent}">${esc(code)}</div></div>`;

// ---- Page complète ---------------------------------------------------------------------------

export type Page = {
  preheader: string;
  title: string;
  body: string;
  hero?: { file: string; alt: string };
  cta?: { label: string; href: string };
  after?: string;
  signature?: boolean;
  reason: string;
  unsub?: string;
};

// Bourrage invisible après l'aperçu : la messagerie n'affiche pas le début du corps à la suite.
const PAD = '&#8199;&#65279;&#847; '.repeat(40);

export function page(o: Page): string {
  return typo(build(o));
}

// Applique fr() au texte seulement, jamais aux balises ni aux styles.
export const typo = (html: string) => html.replace(/>([^<]+)</g, (_m, t: string) => `>${fr(t)}<`);

function build(o: Page): string {
  const hero = o.hero
    ? `<tr><td style="padding:0;line-height:0;background:#17252D;border-radius:20px 20px 0 0"><img src="${MAIL_ASSETS}${o.hero.file}" width="520" height="195" alt="${esc(o.hero.alt)}" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:20px 20px 0 0;color:#FFFFFF;font-size:14px;line-height:20px;font-family:Arial,Helvetica,sans-serif"></td></tr>`
    : '';
  const cta = o.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:8px auto 6px"><tr><td style="background:${C.teal};border-radius:14px;border-bottom:3px solid ${C.tealDeep}">
<a href="${esc(o.cta.href)}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none">${esc(o.cta.label)}</a></td></tr></table>`
    : '';
  const sign = o.signature === false ? '' :
    `<p style="margin:18px 0 0;font-size:14px;line-height:21px;color:${C.text}">Une question ? Réponds simplement à ce message.<br><b style="color:${C.ink}">Samy</b>, de CovoitGo</p>`;
  const unsub = o.unsub
    ? `<br><a href="${esc(o.unsub)}" style="color:${C.muted};text-decoration:underline">Ne plus recevoir ces e-mails</a>`
    : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no"><title>${esc(o.title)}</title>
<style>a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;font-size:inherit!important;font-weight:inherit!important}u+#body a{color:inherit;text-decoration:none}</style></head>
<body id="body" style="margin:0;padding:0;background:${C.bg};font-family:Arial,Helvetica,sans-serif;color:${C.ink}">
<div style="display:none;mso-hide:all;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(o.preheader)}${PAD}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:22px 12px 28px">
<!--[if mso]><table role="presentation" width="520" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px"><tr><td style="padding:0 6px 12px">
<a href="${APP_URL}" data-t="logo" style="text-decoration:none;color:${C.ink}"><img src="${APP_URL}icon-192.png" width="34" height="34" alt="" style="display:inline-block;vertical-align:middle;border:0;border-radius:9px"><span style="display:inline-block;vertical-align:middle;margin-left:9px;font-size:18px;font-weight:700;color:${C.ink}">CovoitGo</span></a>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${C.card};border-radius:22px;border:1px solid ${C.edge};border-bottom:4px solid ${C.edgeDeep};box-shadow:0 12px 30px rgba(15,118,110,0.12)">
${hero}
<tr><td style="padding:24px 26px 22px">
<h1 style="margin:0 0 12px;font-size:23px;line-height:29px;color:${C.ink}">${esc(o.title)}</h1>
${o.body}
${cta}
${o.after ?? ''}
${sign}
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px"><tr><td style="padding:16px 18px 0;font-size:12px;line-height:18px;color:${C.muted};text-align:center">
<b>CovoitGo</b>, le covoiturage du quotidien, entre voisins<br>
${esc(o.reason)}<br>
<a href="${APP_URL}" style="color:${C.muted}">covoitgo.paceapp.fr</a> · <a href="mailto:${CONTACT}" style="color:${C.muted}">${CONTACT}</a> · un service\u00a0PaceApp${unsub}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}

// Version texte du même message (les filtres anti-spam aiment les deux versions).
export function plain(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/i, '')
    .replace(/<div style="display:none[\s\S]*?<\/div>/i, '')
    .replace(/<a [^>]*data-t="logo"[^>]*>([\s\S]*?)<\/a>/i, (_m, t: string) => t.replace(/<[^>]+>/g, '').trim())
    .replace(/<img[^>]*>/gi, '')
    .replace(/<td data-t="n"[^>]*><div[^>]*>(\d+)<\/div><\/td>/gi, '$1. ')
    .replace(/<td data-t="k"[^>]*>([\s\S]*?)<\/td>/gi, '$1 : ')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const l = label.replace(/<[^>]+>/g, '').trim();
      const h = href.replace(/&amp;/g, '&');
      if (!l) return '';
      if (h.startsWith('mailto:') || h === l || h.replace(/^https?:\/\//, '').replace(/\/$/, '') === l) return l;
      return `${l} : ${h}`;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|tr|li)>/gi, '\n')
    .replace(/<\/td>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/[\u2007\uFEFF\u034F]/g, '')
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
