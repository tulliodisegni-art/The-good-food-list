// Cherche l'adresse mail publique de chaque resto sur son propre site (accueil + pages contact / mentions légales).
// Entrée : .github/mails/cibles.json  { essai, maxMin, cibles: [{ k, nom, sites: [url] }] }
// Sortie : out/mails.json (une ligne par cible) + out/journal.txt
import fs from 'node:fs';

const CFG = JSON.parse(fs.readFileSync('.github/mails/cibles.json', 'utf8'));
const MAX_MS = (CFG.maxMin || 150) * 60e3;
const T0 = Date.now();
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
fs.mkdirSync('out', { recursive: true });
const log = (s) => fs.appendFileSync('out/journal.txt', s + '\n');

const BAD_DOM = /(^|\.)(example\.(com|org|fr)|domain\.(com|fr)|email\.com|mail\.com|sentry\.io|wixpress\.com|sentry-next\.wixpress\.com|godaddy\.com|yourdomain\.com|mysite\.com|test\.com|squarespace\.com|wordpress\.(com|org)|w3\.org|schema\.org|ingest\.sentry\.io|latofonts\.com|typekit\.net|google\.com|apple\.com|facebook\.com|instagram\.com|sentry\.wixpress\.com|parastorage\.com|joinoko\.com|centralapp\.com|framer\.com|alchimiedatasolutions\.com|venue\.com|hrvprod\.com|1chr\.fr|udevweb\.co|pascalevenot\.fr|criteo\.com|adform\.net|automattic\.com|wulture\.com|digitalmoove\.com|coverpr\.co|spread-the-word\.com|comama\.com|kamukera\.com|hodayaagency\.com|domaine\.com|exemple\.fr|shopify\.com|cloudflare\.com|thefork\.com|lafourchette\.com|zenchef\.com|sevenrooms\.com|resy\.com|opentable\.com|tock\.com|ubereats\.com|deliveroo\.(fr|com)|tripadvisor\.(fr|com)|toasttab\.com|squareup\.com|mailchimp\.com|hubspot\.com|gstatic\.com|website\.com|company\.com|site\.com|adresse\.fr|votresite\.(fr|com)|monsite\.(fr|com))$/i;
const BAD_LOCAL = /^(no-?reply|donotreply|do-not-reply|privacy|dpo|rgpd|gdpr|legal|juridique|jobs?|recrutement|recrute|careers?|hr|rh|candidature|candidatures|compta|comptabilite|accounting|invoices?|factur\w*|billing|webmaster|postmaster|abuse|unsubscribe|desabonnement|support-?tech|wix|sentry|user|name|nom|prenom|votre\.?nom|your\.?name|john\.?doe|jane|email|mail|test|exemple|example)$/i;
const GOOD_LOCAL = /^(contact|contacts|info|infos|information|hello|hi|bonjour|hola|shalom|ciao|reservations?|resa|booking|bookings|book|events?|evenements?|evenementiel|privati[sz]ation|private|privatevents|marketing|communication|com|press|presse|pr|media|office|restaurant|team|equipe|manager|direction|partenariats?|partnerships?|collab|collabs?|social)$/i;
const FREE = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|orange|wanadoo|free|sfr|laposte|aol|msn|walla|012|bezeqint|netvision)\./i;
const LINK_RX = /contact|mention|legal|l%C3%A9gal|impressum|about|a-propos|apropos|qui-sommes|notre-histoire|info|reserv|r%C3%A9serv|privati|event|evenement|%C3%A9v%C3%A9nement|press|presse|cgv|cgu|faq|nous-trouver|acces|acc%C3%A8s|location|find-us|visit|%D7%A6%D7%95%D7%A8|kontakt/i;
const TEXT_RX = /contact|mentions|légal|legal|impressum|about|à propos|a propos|qui sommes|infos|informations|réserv|reserv|privatis|private|événement|evenement|events?|presse|press|faq|nous trouver|accès|acces|find us|visit|צור קשר|אודות|kontakt/i;

function baseDom(h) {
  h = h.toLowerCase().replace(/^www\./, '');
  const p = h.split('.');
  if (p.length > 2 && /^(co|com|org|net|gov|ac)$/.test(p[p.length - 2])) return p.slice(-3).join('.');
  return p.slice(-2).join('.');
}
function decodeCf(hex) {
  try {
    const k = parseInt(hex.slice(0, 2), 16); let s = '';
    for (let i = 2; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ k);
    return s;
  } catch { return ''; }
}
function decodeEntities(s) {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&commat;|&#64;/gi, '@').replace(/&period;/gi, '.').replace(/&amp;/g, '&').replace(/%40/g, '@');
}
function emailsIn(html) {
  const out = []; // {e, mailto}
  for (const m of html.matchAll(/data-cfemail="([0-9a-f]+)"/gi)) out.push({ e: decodeCf(m[1]), mailto: true });
  for (const m of html.matchAll(/email-protection#([0-9a-f]+)/gi)) out.push({ e: decodeCf(m[1]), mailto: true });
  const t = decodeEntities(html);
  for (const m of t.matchAll(/mailto:([^"'?<>\s]+)/gi)) { try { out.push({ e: decodeURIComponent(m[1]), mailto: true }); } catch { out.push({ e: m[1], mailto: true }); } }
  const t2 = t.replace(/\s*[\[\(\{]\s*(at|arobase|@)\s*[\]\)\}]\s*/gi, '@').replace(/\s*[\[\(\{]\s*(dot|point)\s*[\]\)\}]\s*/gi, '.');
  for (const m of t2.matchAll(/[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,12}/g)) out.push({ e: m[0], mailto: false });
  return out;
}
function clean(e) {
  e = String(e || '').trim().replace(/^[.\-_]+|[.\-_]+$/g, '').toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,12}$/.test(e)) return null;
  const [loc, dom] = e.split('@');
  if (/\.(png|jpe?g|gif|webp|svg|css|js|mp4|avif|ico|woff2?)$/i.test(dom)) return null;
  if (/@\d+x\./.test(e) || /^\d+x$/.test(loc)) return null;
  if (BAD_DOM.test(dom) || BAD_LOCAL.test(loc)) return null;
  if (loc.length > 40 || /^[0-9a-f]{16,}$/.test(loc)) return null;
  return e;
}
function score(e, siteBase, mailto, onHome) {
  const [loc, dom] = e.split('@');
  let s = 0;
  if (baseDom(dom) === siteBase) s += 5; else if (FREE.test(dom)) s += 2; else s -= 1;
  if (GOOD_LOCAL.test(loc.replace(/[0-9]+$/, ''))) s += 3;
  if (/reserv|resa|booking|event|privat|contact|info|hello|bonjour/.test(loc)) s += 1;
  if (mailto) s += 2;
  if (onHome) s += 1;
  return s;
}
async function get(url, ms = 15000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'fr-FR,fr;q=0.9,en;q=0.8,he;q=0.7', accept: 'text/html,*/*' }, redirect: 'follow', signal: ac.signal });
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || !/html|text/i.test(ct)) return { ok: false, status: r.status, url: r.url };
    const txt = (await r.text()).slice(0, 3e6);
    return { ok: true, html: txt, url: r.url };
  } catch (e) { return { ok: false, err: String(e.name || e) }; } finally { clearTimeout(t); }
}
function links(html, base) {
  const out = new Map();
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
    const href = m[1]; const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    let u; try { u = new URL(decodeEntities(href), base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    if (baseDom(u.hostname) !== baseDom(new URL(base).hostname)) continue;
    if (/\.(pdf|jpe?g|png|gif|webp|svg|mp4|zip|docx?)$/i.test(u.pathname)) continue;
    if (LINK_RX.test(u.pathname) || TEXT_RX.test(text)) { u.hash = ''; out.set(u.href, (out.get(u.href) || 0) + 1); }
  }
  return [...out.keys()].slice(0, 7);
}
let browser = null;
async function render(url) {
  try {
    if (!browser) { const { chromium } = await import('playwright'); browser = await chromium.launch(); }
    const ctx = await browser.newContext({ userAgent: UA, locale: 'fr-FR' });
    const p = await ctx.newPage();
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await p.waitForTimeout(3500);
    const html = await p.content(); const final = p.url();
    await ctx.close();
    return { ok: true, html, url: final };
  } catch (e) { return { ok: false, err: String(e.message || e).slice(0, 80) }; }
}

async function one(c) {
  const found = new Map(); const pages = []; let err = '';
  const add = (list, siteBase, onHome, page) => {
    for (const { e, mailto } of list) {
      const x = clean(e); if (!x) continue;
      const s = score(x, siteBase, mailto, onHome);
      const prev = found.get(x);
      if (!prev || prev.s < s) found.set(x, { e: x, s, src: page });
    }
  };
  for (const site of (c.sites || []).slice(0, 2)) {
    let home = await get(site);
    if (!home.ok && /^http:/.test(site)) home = await get(site.replace(/^http:/, 'https:'));
    if (!home.ok) { err += `accueil ${home.status || home.err} `; home = await render(site); if (!home.ok) continue; }
    const siteBase = baseDom(new URL(home.url).hostname);
    pages.push(home.url);
    add(emailsIn(home.html), siteBase, true, home.url);
    let subs = links(home.html, home.url);
    const textLen = home.html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').length;
    let rendered = false;
    if (!found.size && (textLen < 800 || !subs.length)) {
      const r = await render(home.url); rendered = true;
      if (r.ok) { add(emailsIn(r.html), siteBase, true, r.url + ' (rendu)'); subs = [...new Set([...subs, ...links(r.html, r.url)])].slice(0, 7); }
    }
    for (const u of subs) {
      if (Date.now() - T0 > MAX_MS) break;
      const r = rendered ? await render(u) : await get(u);
      pages.push(u);
      if (r.ok) add(emailsIn(r.html), siteBase, false, u);
    }
    if (!found.size && !rendered) {
      const cand = subs.find((u) => /contact|צור/i.test(u));
      if (cand) { const r = await render(cand); if (r.ok) add(emailsIn(r.html), siteBase, false, cand + ' (rendu)'); }
    }
    if (!found.size) {
      // pages habituelles, même si elles ne sont pas en lien sur l'accueil
      for (const path of ['contact', 'contact-us', 'contactez-nous', 'nous-contacter', 'mentions-legales', 'legal', 'infos-pratiques', 'informations', 'about', 'privatisation', 'en/contact', 'fr/contact']) {
        if (found.size || Date.now() - T0 > MAX_MS) break;
        const u = new URL('/' + path, home.url).href;
        if (pages.includes(u)) continue;
        const r = await get(u, 10000); pages.push(u);
        if (r.ok) add(emailsIn(r.html), siteBase, false, u);
      }
    }
    if ([...found.values()].some((x) => x.s >= 7)) break;
  }
  const emails = [...found.values()].sort((a, b) => b.s - a.s).slice(0, 6);
  return { k: c.k, nom: c.nom, sites: c.sites, best: emails[0] && emails[0].s >= 3 ? emails[0].e : null, emails, pages: pages.length, err: err.trim() || undefined };
}

const res = [];
const queue = [...CFG.cibles];
let done = 0;
async function worker() {
  while (queue.length) {
    if (Date.now() - T0 > MAX_MS) { log('temps écoulé'); return; }
    const c = queue.shift();
    let r;
    try { r = await one(c); } catch (e) { r = { k: c.k, nom: c.nom, sites: c.sites, best: null, emails: [], err: String(e).slice(0, 100) }; }
    res.push(r); done++;
    log(`${done}/${CFG.cibles.length} ${c.k} -> ${r.best || '-'} (${r.emails.length})`);
    if (done % 25 === 0) fs.writeFileSync('out/mails.json', JSON.stringify(res, null, 0));
  }
}
await Promise.all(Array.from({ length: CFG.conc || 8 }, worker));
if (browser) await browser.close();
fs.writeFileSync('out/mails.json', JSON.stringify(res, null, 0));
const ok = res.filter((r) => r.best).length;
log(`FIN ${res.length} cibles, ${ok} avec mail, ${Math.round((Date.now() - T0) / 60e3)} min`);
process.exit(0);
