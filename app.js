"use strict";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// ---------- Stockage local (sur le téléphone) ----------
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem("gfl." + key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  },
  set(key, value) {
    const v = JSON.stringify(value);
    try { localStorage.setItem("gfl." + key, v); } catch {
      // Mémoire pleine : la copie de la liste commune (1,3 Mo, retéléchargée toute seule) laisse sa place au carnet.
      try { localStorage.removeItem("gfl.baseCache"); localStorage.setItem("gfl." + key, v); }
      catch { if (GSYNC.includes(key)) setTimeout(() => toast("Mémoire du téléphone pleine : ta dernière modification n'est pas enregistrée"), 700); }
    }
    if (window.Account && GSYNC.includes(key)) window.Account.push("ls/" + key, value);
  },
};
// Ce qui suit le compte (sauvegardé en ligne, retrouvé sur un autre téléphone) : adresses ajoutées, notes et coches, préférences.
const GSYNC = ["custom", "customDel", "edits", "name", "group", "univ", "gfCity", "gfHide", "pick", "colls", "handles"];
// Adresse retirée de « custom » : on garde son id, pour qu'une synchro ne la fasse pas revenir.
function forgetCustom(ids) {
  const del = new Set(store.get("customDel", []));
  ids.forEach((id) => del.add(id));
  store.set("customDel", [...del].slice(-500));
  gfNoterSuppr("customDel", ids, 1);
}
/* « customDel » et « collsDel » se réunissent d'un téléphone à l'autre : sans date, un « Restaurer » était annulé à la
   synchro suivante. « …At » garde le dernier geste par id : date positive = supprimé, négative = restauré. */
function gfNoterSuppr(cle, ids, sens) {
  if (!ids.length) return;
  const at = { ...store.get(cle + "At", {}) };
  for (const id of ids) at[id] = sens * Math.max(Date.now(), Math.abs(at[id] || 0) + 1);
  store.set(cle + "At", Object.fromEntries(Object.entries(at).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1])).slice(-500)));
}
/* ---------- Fusion entre deux téléphones, champ par champ ----------
   Chaque fiche garde « ft » : la date de chaque champ réellement changé. Avant, la fiche entière la plus récente gagnait :
   un téléphone resté hors ligne effaçait la note et le commentaire écrits sur l'autre.
   ft._ = date de tous les champs non datés (l'ancienne date globale), ft._m = date de la fiche à la dernière fusion.
   Une fiche sans « ft » (avant cette version) vaut sa date globale (« updatedAt » ou « at ») : rien à convertir. */
const gfTexte = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
const gfSansValeur = (v) => v === undefined || v === null || v === "";
const GESTES = ["want", "rating", "comment", "toOrder"];
const gfDernierFt = (p) => Math.max(0, ...Object.entries(p.ft || {}).filter(([k]) => k !== "_").map(([, v]) => +v || 0));
// Date les champs « champs » qui diffèrent de « prev » (et « next » prend la date). Rien de changé : la date reste celle d'avant.
function gfDater(prev, next, champs, cle, forcer = []) {
  const change = champs.filter((k) => !["id", "ft", "at", "updatedAt", "createdAt", "lat", "lng"].includes(k)
    && (forcer.includes(k) || (!(gfSansValeur(prev[k]) && gfSansValeur(next[k])) && gfTexte(prev[k]) !== gfTexte(next[k]))));
  if (!change.length) return false;
  const now = Date.now(), d = prev[cle] || (cle === "updatedAt" && prev.createdAt) || 0, ft = { ...(prev.ft || {}) };
  // Première date par champ, ou fiche modifiée depuis par une version d'avant : les autres champs gardent sa date.
  if (!prev.ft || d > gfDernierFt(prev)) ft._ = d;
  // Jamais plus ancienne que la date déjà connue du champ : un téléphone dont l'horloge retarde (ou un autre qui avance)
  // ne doit pas voir sa dernière modification annulée à la synchro.
  for (const k of change) ft[k] = Math.max(now, (+(ft[k] ?? ft._) || 0) + 1);
  // « _m » : jusqu'où cette version a écrit la fiche (une date plus récente vient d'une version d'avant).
  const fin = Math.max(now, d + 1, ...change.map((k) => ft[k]));
  ft._m = fin;
  next.ft = ft; next[cle] = fin;
  return true;
}
/* « a » = l'autre version, « b » = celle de ce téléphone (elle gagne à date égale).
   cle = « updatedAt » (adresses ajoutées) ou « at » (coches et notes sur la liste, fiches « creuses » : un champ présent
   et vide y est un retrait voulu). Adresses ajoutées : un champ vide ne remplace un champ rempli que s'il a été
   réellement vidé (daté) après. */
function gfMergeFiche(a, b, cle) {
  if (gfTexte(a) === gfTexte(b)) return b;
  const creux = cle === "at";
  const date = (p) => p[cle] || (!creux && p.createdAt) || 0;
  const dA = date(a), dB = date(b);
  // Fiche à « ft » dont la date dépasse tout ce que cette version a écrit : un téléphone resté sur la version d'avant
  // l'a modifiée. On ne sait pas quels champs : voir « vieux » plus bas.
  const vieux = (p, d) => !!p.ft && d > gfDernierFt(p);
  const vA = vieux(a, dA), vB = vieux(b, dB);
  const socleDe = (p, d) => (!p.ft ? d : +p.ft._ || 0);
  const bA = socleDe(a, dA), bB = socleDe(b, dB), socle = Math.min(bA, bB), ft = {}, out = {};
  let brouillonDe = null;
  const HORS = ["id", "ft", "createdAt", "_", "_m", cle, ...(creux ? [] : ["lat", "lng"])];
  const cles = new Set([a, b, a.ft || {}, b.ft || {}].flatMap((o) => Object.keys(o)).filter((k) => !HORS.includes(k)));
  const vide = creux ? (v) => v === undefined : (v) => gfSansValeur(v) || v === 0 || v === false || (Array.isArray(v) && !v.length);
  for (const k of cles) {
    let fa = a.ft && a.ft[k], fb = b.ft && b.ft[k], ea = fa ?? bA, eb = fb ?? bB;
    // Version d'avant : son champ différent prend la date de la fiche, sauf si l'autre côté a changé ce champ après la
    // dernière écriture que les deux connaissent (sa valeur à elle peut alors n'être qu'une vieille copie).
    if (gfTexte(a[k]) !== gfTexte(b[k])) {
      // Face à une fiche sans « ft » (autre version d'avant), la plus récente des deux gagne, comme avant.
      const ga = vA && a[k] !== undefined && (eb <= gfDernierFt(a) || (!b.ft && dB < dA));
      const gb = vB && b[k] !== undefined && (ea <= gfDernierFt(b) || (!a.ft && dA < dB));
      // Daté aussi quand il est vide : un cœur, une note ou un avis retiré sur l'ancienne version reste retiré.
      if (ga) ea = fa = dA;
      if (gb) eb = fb = dB;
    }
    let prendB = eb > ea || (eb === ea && dB >= dA);
    const va = vide(a[k]), vb = vide(b[k]);
    if (va !== vb) {
      // Cœur, note, avis, pense-bête écrits vides dans une fiche d'avant (sans « ft ») : ce sont des retraits faits à la
      // main, à la date de la fiche. Pas « testé » : l'ancien formulaire l'écrivait à « non » même sans retrait.
      const p = va ? a : b;
      const dateVide = (va ? fa : fb) ?? (!p.ft && GESTES.includes(k) && p[k] !== undefined ? (va ? dA : dB) : undefined), plein = va ? eb : ea;
      const videGagne = dateVide !== undefined && (dateVide > plein || (dateVide === plein && (va ? dA > dB : dB > dA)));
      prendB = videGagne ? vb : va;
    }
    const v = prendB ? b[k] : a[k], d = prendB ? eb : ea;
    if (v !== undefined) out[k] = v;
    if (d !== socle) ft[k] = d;
    if (k === "commentDraft") brouillonDe = prendB ? b : a;
  }
  // Mes photos : celles des deux téléphones se réunissent (avant, la dernière liste effaçait l'autre), sauf les retirées.
  const parties = new Set([...(a.photosOtees || []), ...(b.photosOtees || [])]);
  if (parties.size) out.photosOtees = [...parties].slice(-60);
  if (a.myPhotos || b.myPhotos) {
    const p = dB >= dA ? [a, b] : [b, a];
    out.myPhotos = [...new Set(p.flatMap((x) => x.myPhotos || []))].filter((x) => !parties.has(x));
  }
  // Brouillon plus vieux que l'avis validé (ou supprimé) sur l'autre téléphone, et tapé sans le connaître : on le retire,
  // avec la date de l'avis, sinon « Enregistrer » remettait le vieux texte par-dessus.
  if (out.commentDraft != null && (ft.comment ?? socle) > (ft.commentDraft ?? socle) && (brouillonDe.comment || "") !== (out.comment || "")) {
    out.commentDraft = null;
    ft.commentDraft = ft.comment ?? socle;
  }
  // La position va avec l'adresse : jamais les coordonnées d'une ancienne adresse sur la nouvelle.
  if (!creux) { const s = [b, a].find((p) => p.lat != null && (p.address || "") === (out.address || "")); if (s) { out.lat = s.lat; out.lng = s.lng; } }
  if (b.id !== undefined) out.id = b.id;
  const crees = [a.createdAt, b.createdAt].filter(Boolean);
  if (crees.length) out.createdAt = Math.min(...crees);
  let fin = Math.max(dA, dB);
  // Changement venu d'une version d'avant : la fiche fusionnée doit être strictement plus récente que la sienne, sinon
  // ce téléphone garde à égalité son vieux « ft » et son changement suivant ne se voit plus.
  if ((vA && dA === fin) || (vB && dB === fin)) fin++;
  if (fin) out[cle] = fin;
  // Deux fiches d'avant, et la plus récente dit déjà tout : on la garde telle quelle.
  const corps = (p) => gfTexte({ ...p, ft: undefined, createdAt: undefined, [cle]: undefined });
  const recente = dB >= dA ? b : a;
  if (!a.ft && !b.ft && corps(recente) === corps(out)) return recente;
  out.ft = { _: socle, ...ft, _m: fin };
  return out;
}
// Fusionne deux versions de la liste « custom » (ce téléphone et le compte) adresse par adresse :
// une adresse ajoutée d'un côté n'efface jamais celle ajoutée de l'autre.
function mergeCustom(local, remote, deleted) {
  const out = new Map();
  for (const p of [...(remote || []), ...(local || [])]) {
    if (!p || !p.id || deleted.has(p.id)) continue;
    const q = out.get(p.id);
    out.set(p.id, q ? gfMergeFiche(q, p, "updatedAt") : p);
  }
  return [...out.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// Cœurs, notes, avis sur les adresses de la liste (« edits ») : fusion fiche par fiche entre le téléphone et le compte.
// Même règle champ par champ : un cœur mis sur un téléphone ne remet pas l'ancienne note par-dessus la nouvelle.
function mergeEdits(local, remote) {
  const out = { ...(remote || {}) };
  for (const [id, l] of Object.entries(local || {})) {
    const r = out[id];
    out[id] = !r || typeof r !== "object" || !l || typeof l !== "object" ? l : gfMergeFiche(r, l, "at");
  }
  return out;
}

// ---------- Outils ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Gardé en mémoire : la recherche relit les mêmes textes à chaque lettre tapée.
const NORMS = new Map();
const norm = (s) => {
  s = String(s ?? ""); let r = NORMS.get(s);
  if (r === undefined) { r = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); if (NORMS.size > 20000) NORMS.clear(); NORMS.set(s, r); }
  return r;
};
// Nom collé, sans espaces ni apostrophes : « La Pérouse » retrouve « Lapérouse ».
const gfColle = (s) => norm(s).replace(/[^a-z0-9]+/g, "");
// Toujours un nombre (une donnée piégée ne peut pas glisser de HTML ici).
const arrNum = (n) => { n = Math.round(Number(n)); return n >= 1 && n <= 20 ? n : 0; };
const arrLabel = (n) => (arrNum(n) === 1 ? "1er" : `${arrNum(n)}e`);
const arrHtml = (n) => (arrNum(n) === 1 ? "1<sup>er</sup>" : `${arrNum(n)}<sup>e</sup>`);
const street = (a) => String(a || "").replace(/,?\s*750\d\d\s*Paris\s*$/i, "");
const enc = (s) => encodeURIComponent(gfSansDemi(s));
// Adresses venues d'ailleurs (publiées pour tous, adresses des amis) : n'importe qui peut en écrire.
// On ne garde que des liens web, des nombres là où il faut des nombres et du texte simple, pour qu'une
// fiche piégée ne puisse ni lancer de code au toucher d'un lien, ni glisser du HTML dans la liste.
const URL_KEYS = ["menu", "booking", "website", "source", "photo", "closedSrc", "gmaps"];
const NUM_KEYS = { arr: [1, 20, true], price: [1, 4, true], gRating: [0, 5, false], lat: [-90, 90, false], lng: [-180, 180, false], rating: [0, 5, true] };
// Champs qui ne sont jamais que du texte : un nombre à la place (« cat »: 5, envoyé à la main par un autre compte)
// faisait planter tous les tris, et plus aucune adresse ne s'affichait.
const TEXT_KEYS = new Set(["id", "name", "cat", "cuisine", "address", "city", "country", "zone", "chain", "summary", "note",
  "comment", "commentDraft", "commentAvant", "instagram", "toOrder", "list", "mark", "prec", "hours", "resa", "menuSrc", "priceSrc",
  "photoSrc", "ohSrc", "ohAt", "addedAt", "author"]);
const NOMBRE_KEYS = new Set(["createdAt", "updatedAt", "at"]);
function cleanPlace(p) {
  if (!p || typeof p !== "object") return null;
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    if (URL_KEYS.includes(k)) { if (typeof v === "string" && /^https?:\/\/[^\s"'<>]+$/i.test(v.trim())) out[k] = v.trim(); continue; }
    if (k in NUM_KEYS) {
      const [lo, hi, int] = NUM_KEYS[k], n = Number(v);
      if (v !== null && v !== "" && Number.isFinite(n) && n >= lo && n <= hi) out[k] = int ? Math.round(n) : n;
      continue;
    }
    if (k === "phone") { if (typeof v === "string") { const t = v.replace(/[^\d+ ().-]/g, "").slice(0, 30); if (t) out[k] = t; } continue; }
    if (k === "oh") { if (Array.isArray(v) && v.length === 7) out[k] = v.map((x) => String(x ?? "").replace(/[^\d:,-]/g, "").slice(0, 60)); continue; }
    // « À compléter » : le texte partagé sans lien et la fiche déjà lue par l'IA, plus longs que les autres champs.
    if (k === "texteRecu" || k === "lu") { if (typeof v === "string") out[k] = gfCoupe(v, 40000); continue; }
    if (TEXT_KEYS.has(k)) { if (typeof v === "string") out[k] = gfCoupe(v, 2000); continue; }
    if (NOMBRE_KEYS.has(k)) { if (Number.isFinite(v)) out[k] = v; continue; }
    if (typeof v === "boolean") out[k] = v;
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "string") out[k] = gfCoupe(v, 2000);
  }
  return out.id && out.name && out.name.trim() ? out : null;
}
window.gfCleanPlace = cleanPlace;
// Un même lien partagé deux fois ne diffère souvent que par son suivi (?igsh=, utm_…) : on le compare sans.
function gfCleLien(u) {
  try {
    const x = new URL(String(u || "").trim());
    if (!/^https?:$/.test(x.protocol)) return "";
    for (const k of [...x.searchParams.keys()]) if (/^(igsh|igshid|cnvx|utm_\w+|fbclid|gclid|si|mibextid|_r|_t|is_from_webapp|sender_device|share_id)$/i.test(k)) x.searchParams.delete(k);
    return x.hostname.replace(/^(www|m)\./, "") + x.pathname.replace(/\/+$/, "") + x.search;
  } catch { return ""; }
}
// Dernier filet : un lien qui n'est ni web, ni téléphone, ni e-mail ne s'ouvre jamais (ex. « javascript: »).
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest("a[href]");
  if (a && !/^(https?|tel|mailto|sms|maps|comgooglemaps|waze|citymapper|uber|instagram):$/i.test(a.protocol)) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
const uid = () => "u-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const CAT_GROUPS = [
  ["bar", ["bar", "rooftop", "boire", "soirée", "festif", "cocktail"]],
  ["fr", ["français", "corse", "brasserie", "fondue", "resto"]],
  ["it", ["italien", "pizza"]],
  ["jp", ["japonais", "ramen", "sushi"]],
  ["asia", ["chinois", "coréen", "thaïlandais", "vietnamien", "cambodgien", "indonésien", "taïwanais", "philippin", "tibétain", "fusion", "indien", "asiatique"]],
  ["burger", ["burger", "américain"]],
  ["orient", ["oriental", "libanais", "israélien", "cacher", "grec", "iranien", "turc", "marocain", "russe", "polonais", "africain", "mexicain", "argentin", "colombien", "cubain", "espagnol", "tapas", "poisson"]],
  ["cafe", ["café", "brunch", "pâtisserie", "salon de thé", "crêperie", "vegan"]],
  ["fun", ["activité", "stand-up", "tester"]],
];
function catKey(cat) {
  const c = norm(cat);
  for (const [k, words] of CAT_GROUPS) if (words.some((w) => c.includes(norm(w)))) return k;
  return "other";
}
const catVar = (cat) => `var(--c-${catKey(cat)})`;

// ---------- Données ----------
const TESTED = new Set(["✅", "✔️", "✔"]);
const S = {
  base: [], places: [], view: "", group: store.get("group", "arr"),
  cat: { paris: null, precieuses: null }, fav: { paris: "", precieuses: "" }, q: "",
  arr: null, city: "New York", univ: store.get("univ", "table"), mapList: "paris", mapCat: "", geo: store.get("geo", {}),
  me: null, // position du téléphone, quand elle a été demandée
  price: { paris: 0, precieuses: 0 },
  diet: { paris: "", precieuses: "" }, // "kasher" ou "halal"
};
// Budget par personne, de € à €€€€.
const PRICES = ["Tous les budgets", "€ Petit prix", "€€ Prix moyen", "€€€ Chic", "€€€€ Grande occasion"];
const PRICE_HINT = ["", "moins de 20 € par personne", "20 à 40 € par personne", "40 à 80 € par personne", "plus de 80 € par personne"];
const euros = (n) => (n ? "€".repeat(n) : "");

// ---------- Photos : seulement celles qu'on a le droit de montrer (décision du 13/12/2026, site et appli) ----------
// - « membre » : photos prises et ajoutées par les membres (stockées dans nos projets Supabase) ;
// - « commons » : photos libres de Wikimedia Commons, créditées avec un lien vers leur auteur et leur licence ;
// - « appli » : photos livrées avec l'appli (villes de l'accueil, créditées dans les mentions légales) ;
// - « autre » (sites des restos, Google Maps, TripAdvisor…) : seulement si le resto a donné son accord (Espace resto).
const OUR_PHOTO_HOSTS = /^(vvxkkqcmjrwytagbxdfg|lgccirvrgrghlczdabch)\.supabase\.co$/i;
function photoKind(u) {
  let x;
  try { x = new URL(u, location.href); } catch (e) { return ""; }
  if (x.origin === location.origin) return "appli";
  if (OUR_PHOTO_HOSTS.test(x.hostname)) return "membre";
  // Wikimedia héberge aussi des images non libres (logos « fair use » de Wikipédia) : seulement le dossier commons.
  if (/^(upload|thumb)\.wikimedia\.org$/i.test(x.hostname) ? /^\/wikipedia\/commons\//i.test(x.pathname) : /^commons\.wikimedia\.org$/i.test(x.hostname)) return "commons";
  return "autre";
}
// Page Wikimedia Commons de la photo : on y trouve son auteur et sa licence.
function commonsPage(u) {
  try {
    const path = new URL(u).pathname;
    const f = (path.match(/^\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/i) || path.match(/\/Special:FilePath\/([^/]+)/i) || [])[1];
    return f ? `https://commons.wikimedia.org/wiki/File:${f}` : "https://commons.wikimedia.org/";
  } catch (e) { return "https://commons.wikimedia.org/"; }
}
// Accords donnés par écrit (mail ou Instagram) et notés dans data/consentements.json : valables pour tout le monde,
// sans attendre la base Supabase. Le fichier est relu à chaque ouverture ; un nouvel accord fait réafficher les listes.
let CONSENT = new Set(store.get("consentCache", []));
function loadConsent() {
  return fetch("data/consentements.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((c) => {
    if (!c) return;
    const ids = Object.keys(c).filter((k) => !k.startsWith("_")).sort();
    if (ids.join() === [...CONSENT].sort().join()) return;
    CONSENT = new Set(ids);
    store.set("consentCache", ids);
    if (S.base.length) { rebuild(); renderAll(); if (current && !$("#sheet").hidden) openSheet(current.id, true); }
  }).catch(() => {});
}
const photoConsent = (id) => {
  if (CONSENT.has(id)) return true;
  if (window.Social && window.Social.photoConsent) return window.Social.photoConsent(id);
  try { return JSON.parse(localStorage.getItem("gfl.photoConsent") || "[]").includes(id); } catch (e) { return false; }
};
// L'accord d'un resto vaut pour les photos de SON site (ou de l'outil qui l'héberge), jamais pour celles d'autres
// sites (Google Maps, TripAdvisor, guides…) : elles appartiennent à ceux qui les ont prises.
const SITE_CDN = /(^|\.)(wixstatic\.com|squarespace-cdn\.com|squarespace\.com|prismic\.io|ctfassets\.net|cloudinary\.com|imgix\.net|website-files\.com|webflow\.com|shopify\.com|storyblok\.com|sanity\.io|wp\.com)$/i;
const baseDomain = (h) => { const a = h.toLowerCase().replace(/^www\./, "").split("."); return a.slice(/^(co|com|org|net|gov|ac)$/.test(a[a.length - 2] || "") && (a[a.length - 1] || "").length === 2 ? -3 : -2).join("."); };
function fromOwnSite(u, site) {
  try {
    const h = new URL(u).hostname;
    return SITE_CDN.test(h) || (!!site && baseDomain(h) === baseDomain(new URL(site).hostname));
  } catch (e) { return false; }
}
const photoOk = (u, id, site) => { const k = photoKind(u); return k === "appli" || k === "membre" || k === "commons" || (k === "autre" && photoConsent(id) && fromOwnSite(u, site)); };

function rebuild() {
  // Une adresse publiée pour tous arrive dans la liste commune : sa copie locale s'efface.
  const ids = new Set(S.base.map((p) => p.id));
  const hide = new Set(store.get("masques", []));
  let custom = store.get("custom", []);
  if (custom.some((p) => hide.has(p.id))) { forgetCustom(custom.filter((p) => hide.has(p.id)).map((p) => p.id)); custom = custom.filter((p) => !hide.has(p.id)); store.set("custom", custom); }
  const edits = store.get("edits", {});
  if (custom.some((p) => ids.has(p.id))) {
    for (const p of custom.filter((c) => ids.has(c.id))) {
      const mine = Object.fromEntries(["tested", "rating", "comment", "commentDraft", "commentAvant", "want", "toOrder"].filter((k) => p[k] !== undefined).map((k) => [k, p[k]]));
      edits[p.id] = { ...mine, ...(edits[p.id] || {}) };
    }
    forgetCustom(custom.filter((p) => ids.has(p.id)).map((p) => p.id)); // sinon la synchro la reprend du compte, en boucle
    custom = custom.filter((p) => !ids.has(p.id));
    store.set("custom", custom); store.set("edits", edits);
  }
  S.places = [...S.base, ...custom].map((p) => ({ ...p, ...(edits[p.id] || {}) }));
  // Villes en pause (voir GF_PAUSE dans home.js) : leurs adresses restent dans data/places.json mais ne s'affichent nulle part.
  // Les adresses qu'on a ajoutées soi-même restent visibles.
  if (typeof gfPaused === "function") { const mine = new Set(custom.map((p) => p.id)); S.places = S.places.filter((p) => mine.has(p.id) || !gfPaused(p)); }
  S.removed = S.places.filter((p) => p.removed);
  S.places = S.places.filter((p) => !p.removed);
  const owner = !!(window.Gate && window.Gate.isOwner()) || (typeof isOwner === "function" && isOwner());
  for (const p of S.places) {
    // Dans les notes, ✅ et ✔️ veulent dire « déjà testé ».
    // Ces coches viennent de la note du propriétaire : elles ne comptent que sur son téléphone.
    if (p.tested === undefined) p.tested = TESTED.has(p.mark) && owner;
    if (TESTED.has(p.mark)) p.mark = "";
    // Lien déjà enregistré sans « https:// » (ou d'un autre genre) : réparé, ou retiré de la fiche.
    for (const k of ["menu", "booking", "website", "source"]) if (p[k]) { const u = gfLien(p[k]); if (u) p[k] = u; else delete p[k]; }
    if (p.photo && !photoOk(p.photo, p.id, p.website)) delete p.photo; // S.places est une copie : la liste d'origine n'est pas touchée
    const g = p.address && S.geo[p.address];
    if (!p.lat && g) { p.lat = g[0]; p.lng = g[1]; }
  }
  // Photos d'illustration : dans chaque arrondissement (ou ville) et chaque type, les lieux sans photo prennent chacun
  // une photo différente de la série de leur type (voir stockOf).
  const seen = new Map();
  for (const p of [...S.places].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const g = `${p.list}|${p.arr || p.city || ""}|${p.cat || ""}`;
    p._stk = seen.get(g) || 0; seen.set(g, p._stk + 1);
  }
  if (window.Social) { window.Social.decorate(S.places); window.Social.publish(); }
}

// « forcer » : champs à dater même vides des deux côtés ici (un brouillon peut exister sur un autre téléphone).
function setEdit(id, patch, forcer = []) {
  const custom = store.get("custom", []);
  const i = custom.findIndex((p) => p.id === id);
  // Un premier commentaire est partagé avec les amis d'office (case « Mes amis voient mon commentaire »).
  // Les commentaires écrits avant restent privés tant qu'on ne coche pas.
  if (patch.comment && !("shareComment" in patch)) {
    const prev = i >= 0 ? custom[i] : (store.get("edits", {})[id] || {});
    if (prev.shareComment === undefined && !prev.comment) patch = { ...patch, shareComment: true };
  }
  // Date de l'avis (Code de la consommation, L. 111-7-2) : premier avis, puis dernière modification. Un avis d'avant le 30/12/2026 n'a pas de date connue.
  if (["rating", "comment", "tested", "shareComment", "video"].some((k) => k in patch)) {
    const a = i >= 0 ? custom[i] : (store.get("edits", {})[id] || {}), n = { ...a, ...patch };
    const plein = (x) => !!(x.tested || x.rating || (x.shareComment && x.comment) || x.video);
    const change = ["rating", "tested", "video"].some((k) => (a[k] || "") !== (n[k] || "")) || (a.shareComment ? a.comment || "" : "") !== (n.shareComment ? n.comment || "" : "");
    if (!plein(n)) { if (a.avisLe || a.avisMaj) patch = { ...patch, avisLe: null, avisMaj: null }; }
    else if (change) { const d = new Date(), j = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; patch = { ...patch, ...(plein(a) ? { avisMaj: j } : { avisLe: j, avisMaj: null }) }; }
  }
  // Seuls les champs réellement changés sont datés (voir gfMergeFiche).
  if (i >= 0) { const n = { ...custom[i], ...patch }; if (gfDater(custom[i], n, Object.keys(patch), "updatedAt", forcer)) { custom[i] = n; store.set("custom", custom); } }
  else { const edits = store.get("edits", {}), prev = edits[id] || {}, n = { ...prev, ...patch }; if (gfDater(prev, n, Object.keys(patch), "at", forcer)) { edits[id] = n; store.set("edits", edits); } }
  rebuild();
}

// ---------- Listes ----------
function filtered(list) {
  const q = norm(S.q).trim();
  return S.places.filter((p) => {
    if (p.list !== list && !(list === "precieuses" && p.prec)) return false;
    // Fermé définitivement : masqué des listes (retour testeuse du 22/12), sauf s'il est dans tes testés ou envies.
    if (p.closed && !p.tested && !p.want) return false;
    if (window.Social && !window.Social.match(p)) return false;
    if (S.cat[list] && p.cat !== S.cat[list]) return false;
    if (list === "paris" && S.arr && p.arr !== S.arr) return false;
    if (S.fav[list] === "done" && !p.tested) return false;
    if (S.fav[list] === "todo" && p.tested) return false;
    if (S.fav[list] === "want" && !p.want) return false;
    if (S.price[list] && p.price !== S.price[list]) return false;
    if (S.diet[list] && !p[S.diet[list]]) return false;
    if (q && !norm(`${p.name} ${p.address} ${p.cat} ${p.city || ""} ${p.arr ? arrLabel(p.arr) : ""}`).includes(q)
    && !(/[ '’]/.test(q.trim()) && gfColle(q).length >= 6 && gfColle(p.name).startsWith(gfColle(q)))) return false;
    return true;
  });
}

const CHECK_SVG = '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13"/><path d="M10.5 16.5l4 4 7.5-8.5"/></svg>';
function checkBtn(p) {
  return `<button class="check ${p.tested ? "on" : ""}" data-check="${esc(p.id)}" aria-pressed="${!!p.tested}" aria-label="${p.tested ? "Déjà testé" : "Marquer comme testé"}">${CHECK_SVG}</button>`;
}
// Vignette : photo du lieu, sinon son initiale sur la couleur de son type.
// Sans photo du lieu : la photo d'illustration libre de droits de son type de cuisine (images/stock, crédits dans
// les mentions légales), plutôt qu'une lettre.
// Plusieurs photos d'illustration par famille de cuisine, pour que les vignettes ne se répètent pas : chaque lieu
// prend toujours la même (choisie d'après son identifiant). Ce sont des illustrations, pas des photos du lieu.
const STOCK_FAM = {
  francais: ["francais", "bistrot", "brasserie", "fancy", "menu-degustation", "diner"],
  resto: ["resto", "dejeuner", "diner", "bistrot", "brasserie", "fancy"],
  divers: ["divers", "resto", "dejeuner", "bistrot"],
  italien: ["italien", "pizza"],
  burger: ["burger", "americain", "street-food"],
  americain: ["americain", "burger", "diner"],
  cafe: ["cafe", "brunch", "petit-dejeuner", "patisserie", "salon-de-the"],
  brunch: ["brunch", "petit-dejeuner", "cafe"],
  "petit-dejeuner": ["petit-dejeuner", "brunch", "cafe"],
  soiree: ["soiree", "bar-a-cocktails", "boire-un-verre", "resto-festif", "rooftop"],
  "boire-un-verre": ["boire-un-verre", "bar", "bar-a-vin", "bar-a-cocktails", "bar-resto", "rooftop"],
  bar: ["bar", "bar-a-cocktails", "bar-a-vin", "boire-un-verre"],
  "bar-a-cocktails": ["bar-a-cocktails", "bar", "rooftop"],
  rooftop: ["rooftop", "bar-a-cocktails", "boire-un-verre"],
  "resto-festif": ["resto-festif", "soiree", "bar-resto"],
  oriental: ["oriental", "libanais", "shawarma", "mediterraneen", "grec"],
  libanais: ["libanais", "oriental", "shawarma"],
  israelien: ["israelien", "sabich", "shawarma", "mediterraneen"],
  "street-food": ["street-food", "sandwichs", "burger", "shawarma", "deli"],
  steakhouse: ["steakhouse", "viande", "grillades", "viande-grill"],
  chinois: ["chinois", "taiwanais"],
  patisserie: ["patisserie", "salon-de-the", "glacier"],
  "salon-de-the": ["salon-de-the", "patisserie", "cafe"],
  fusion: ["fusion", "indonesien", "philippin"],
};
const hashOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
// Types qui ont leur propre série de photos (images/stock/<type>.jpg, <type>-2.jpg…, nombre dans STOCK_N) : chaque
// lieu d'un même arrondissement et d'un même type prend une photo différente de la série. Les autres types puisent
// dans leur famille (STOCK_FAM). n = rang de la photo voulue pour ce lieu (0 = sa vignette, 1 = la suivante…).
const STOCK_N = {"activite":4,"boire-un-verre":3,"brunch":11,"burger":10,"cafe":18,"chinois":14,"coreen":16,"francais":18,"indien":3,"italien":18,"japonais":15,"mexicain":5,"oriental":3,"resto":5,"soiree":3,"steakhouse":5,"street-food":3,"thailandais":4};
const series = (k) => Array.from({ length: STOCK_N[k] || 1 }, (_, i) => `${k}${i ? `-${i + 1}` : ""}`);
function stockList(p) {
  const slug = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const ok = typeof GF_STOCK !== "undefined" ? GF_STOCK : null;
  const has = (k) => !ok || ok.has(k);
  let k = slug(p.cat);
  if (!ok || !ok.has(k)) k = { fr: "francais", it: "italien", jp: "japonais", asia: "fusion", burger: "burger", orient: "oriental", cafe: "cafe", bar: "bar", fun: "activite" }[catKey(p.cat)] || "resto";
  const own = (STOCK_N[k] || 1) >= 6; // série assez longue : seulement ses photos ; sinon toute la famille
  const L = own ? series(k) : (STOCK_FAM[k] || [k]).filter(has).flatMap(series);
  return L.length ? L : [k];
}
function stockOf(p, n = 0) {
  const L = stockList(p);
  return `images/stock/${L[((p._stk ?? hashOf(p.id)) + n) % L.length]}.jpg`;
}
// Photos d'illustration pour compléter la galerie d'un lieu jusqu'à `min` photos (toutes différentes).
function stockFill(p, have, min = 2) {
  const out = [], tot = stockList(p).length;
  for (let n = 0; out.length + have < min && n < tot; n++) out.push(stockOf(p, n));
  return out;
}
function thumbHtml(p, cls = "rthumb") {
  const ini = esc(p.name.replace(/^(le|la|les|l'|the)\s*/i, "").charAt(0).toUpperCase());
  // Photo du lieu qui ne s'affiche plus : la photo d'illustration prend sa place (jamais une simple lettre).
  const src = p.photo || stockOf(p), fb = p.photo ? stockOf(p) : "";
  return `<span class="${cls}" style="--hc:${catVar(p.cat)}"><span>${ini}</span><img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" ${fb ? `data-fb="${esc(fb)}" ` : ""}onerror="if(this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb=''}else this.remove()"></span>`;
}
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.7 7.8 3.9 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.7 1.1-1.6 2.7-2.7 4.7-2.7 3.4 0 5.6 3.3 4.5 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/></svg>';
function rowHtml(p, meta) {
  const d = distLabel(p);
  return `<div class="row ${p.tested ? "is-done" : ""}">
    <button class="row-main" data-id="${esc(p.id)}">${thumbHtml(p)}
      <span class="rtext"><span class="row-name">${esc(p.name)}${p.want ? `<span class="row-want" title="Envie d'y aller">${HEART}</span>` : ""}${p.rating ? ` <span class="row-rating">${STAR}${p.rating}</span>` : ""}</span>
      <span class="row-meta">${window.Partenaires && window.Partenaires.badge(p) ? `<span class="diet-tag">Partenaire</span>` : ""}${p.kasher ? `<span class="diet-tag">Kasher</span>` : ""}${p.halal ? `<span class="diet-tag">Halal</span>` : ""}${meta}${p.price ? ` <span class="row-price">· ${euros(p.price)}</span>` : ""}${d ? ` <span class="row-dist">· ${d}</span>` : ""}</span></span>
    </button>${checkBtn(p)}
  </div>`;
}

// ---------- Distances ----------
function distM(a, b) {
  if (!a || !b || !a.lat || !b.lat) return null;
  const k = Math.PI / 180, x = (b.lng - a.lng) * k * Math.cos(((a.lat + b.lat) / 2) * k), y = (b.lat - a.lat) * k;
  return Math.round(Math.hypot(x, y) * 6371000);
}
const fmtDist = (m) => (m == null ? "" : m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : `${(m / 1000).toFixed(m < 9500 ? 1 : 0).replace(".", ",")} km`);
const walkMin = (m) => Math.max(1, Math.round((m * 1.3) / 80)); // 80 m/min, rues pas en ligne droite
// Temps conseillé : à pied si c'est tout près, sinon en transports en commun (même estimation que l'itinéraire).
const transitMin = (m) => Math.round(8 + ((m * 1.3) / 1000) * 3.2);
const tripByFoot = (m) => (m * 1.3) / 1000 < 1.2;
const tripLabel = (m) => (tripByFoot(m) ? `${walkMin(m)} min à pied` : `${transitMin(m)} min en transport`);
const distLabel = (p) => (S.me && p.lat ? fmtDist(distM(S.me, p)) : "");

function groupBy(items, keyFn) {
  const m = new Map();
  for (const p of items) { const k = keyFn(p); if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
  return m;
}

function renderChips(list, el) {
  const counts = groupBy(S.places.filter((p) => p.list === list), (p) => p.cat);
  const cats = [...counts.entries()].sort((a, b) => b[1].length - a[1].length);
  const cur = S.cat[list];
  el.innerHTML = `<button class="chip ${cur ? "" : "on"}" data-cat="">Tout</button>` +
    cats.map(([c, arr]) => `<button class="chip ${cur === c ? "on" : ""}" data-cat="${esc(c)}"><span class="dot" style="background:${catVar(c)}"></span>${esc(c)} <span class="n">${arr.length}</span></button>`).join("");
}

function renderParis() {
  if (S.view !== "paris") return; // ancien écran, jamais affiché depuis le nouvel accueil : ne pas le dessiner pour rien
  renderChips("paris", $("#chipsParis"));
  const items = filtered("paris");
  const el = $("#listParis");
  $("#groupArr").classList.toggle("on", S.group === "arr");
  $("#groupCat").classList.toggle("on", S.group === "cat");
  $("#groupNear").classList.toggle("on", S.group === "near");
  renderArrStrip();
  if (!items.length) { el.innerHTML = `<p class="none">Aucune adresse ne correspond.</p>`; return; }

  if (S.group === "near") {
    if (!S.me) { el.innerHTML = `<p class="none">Recherche de ta position…</p>`; locateMe().then(renderParis, () => { S.group = "arr"; renderParis(); }); return; }
    const near = items.filter((p) => p.lat).sort((a, b) => distM(S.me, a) - distM(S.me, b)).slice(0, 80);
    el.innerHTML = `<section class="group"><div class="subhead">Les plus proches de toi</div>
      <div class="rows">${near.map((p) => rowHtml(p, `${p.arr ? arrLabel(p.arr) + " · " : ""}${esc(p.cat)}`)).join("")}</div></section>`;
    return;
  }
  if (S.group === "arr") {
    const groups = groupBy(items, (p) => p.arr || 0);
    const keys = [...groups.keys()].sort((a, b) => (a || 99) - (b || 99)); // sans arrondissement à la fin
    el.innerHTML = keys.map((arr) => {
      const list = groups.get(arr);
      const byCat = groupBy(list, (p) => p.cat);
      return `<section class="group" id="arr-${arr}">
        <div class="group-head">${arr ? `<span class="plaque"><span class="p-kick">Arrondt</span><span class="p-num">${arrHtml(arr)}</span></span>` : ""}
          <div><h2>${!arr ? "Sans arrondissement" : arr === 1 ? "Premier" : arrLabel(arr) + " arrondissement"}</h2><span class="count" data-compteur="arr-${arr}">${list.length} adresse${list.length > 1 ? "s" : ""}</span></div></div>
        ${[...byCat.entries()].map(([cat, ps]) => `<div class="subhead" style="--sc:${catVar(cat)}"><span class="dot" style="background:${catVar(cat)}"></span>${esc(cat)} <span class="sub-n">${ps.length}</span></div>
          <div class="rows">${ps.map((p) => rowHtml(p, esc(street(p.address)) || "Adresse à compléter")).join("")}</div>`).join("")}
      </section>`;
    }).join("");
  } else {
    const groups = groupBy(items, (p) => p.cat);
    const keys = [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length);
    el.innerHTML = keys.map((cat) => {
      const ps = groups.get(cat).sort((a, b) => (a.arr || 99) - (b.arr || 99));
      return `<section class="group"><div class="group-head"><span class="tag" style="--tc:${catVar(cat)}">${ps.length}</span><h2>${esc(cat)}</h2></div>
        <div class="rows">${ps.map((p) => rowHtml(p, `${p.arr ? arrLabel(p.arr) + " · " : ""}${esc(street(p.address))}`)).join("")}</div></section>`;
    }).join("");
  }
}

function renderArrStrip() {
  const all = S.places.filter((p) => p.list === "paris");
  const counts = groupBy(all, (p) => p.arr);
  const cell = (n, kick, num, count) => `<button class="mini ${S.arr === n ? "on" : ""}" data-arr="${n ?? ""}" aria-pressed="${S.arr === n}">
      <span class="mini-plaque"><span class="mk">${kick}</span><span class="mn">${num}</span></span><span class="mc">${count}</span></button>`;
  $("#arrStrip").innerHTML = cell(null, "Tout", "Paris", all.length) +
    Array.from({ length: 20 }, (_, i) => i + 1).map((n) => cell(n, "Arr.", arrHtml(n), counts.get(n)?.length || 0)).join("");
  const on = $("#arrStrip .mini.on");
  if (on) on.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
}

// « Tout voir » : toutes les adresses de Paris à la suite, rangées comme dans la note d'origine
// (arrondissement par arrondissement, puis par type de cuisine, dans l'ordre de la note).
function renderNote() {
  // Même liste que l'accueil Paris (avec « Autour de Paris »), sinon la liste Paris seule.
  const all = typeof gfPool === "function" ? gfPool() : S.places.filter((p) => p.list === "paris");
  const zoneOf = (p) => (typeof gfZone === "function" ? gfZone(p) : p.arr ? String(p.arr) : "") || "Autres";
  const rank = (z) => (/^\d+$/.test(z) ? +z : z === "Autour de Paris" ? 50 : 99);
  const cord = (c) => (typeof gfCord === "function" ? gfCord(c) : 0);
  const groups = groupBy(all, zoneOf);
  const keys = [...groups.keys()].sort((a, b) => rank(a) - rank(b));
  const label = (z) => (/^\d+$/.test(z) ? `${arrHtml(+z)} arrondissement` : z === "Autres" ? "Sans arrondissement" : esc(z));
  const nt = all.filter((p) => p.tested).length;
  $("#noteCount").textContent = `${all.length} adresse${all.length > 1 ? "s" : ""} · ${nt} déjà testée${nt > 1 ? "s" : ""}`;
  $("#noteArrs").innerHTML = keys.map((z, i) => `<button type="button" data-note-arr="${i}">${/^\d+$/.test(z) ? arrHtml(+z) : z === "Autour de Paris" ? "Autour" : "Autres"}</button>`).join("");
  $("#noteList").innerHTML = keys.map((z, i) => {
    const byCat = [...groupBy(groups.get(z), (p) => p.cat || "Sans type").entries()].sort((a, b) => cord(a[0]) - cord(b[0]));
    return `<section class="note-arr" id="note-arr-${i}"><h3>${label(z)}</h3>
      ${byCat.map(([cat, ps]) => `<h4 style="--sc:${catVar(cat)}">${esc(cat)}</h4>
        <ul>${ps.map((p) => `<li><button type="button" class="note-line ${p.tested ? "is-done" : ""}" data-note-id="${esc(p.id)}">
          <span class="nl-name">${esc(p.name)}</span>${p.tested ? '<span class="nl-ok" aria-label="déjà testé">✓</span>' : ""}
          <span class="nl-addr">${esc(p.list === "villes" && p.city ? p.city : street(p.address)) || "Adresse à compléter"}</span></button></li>`).join("")}</ul>`).join("")}
    </section>`;
  }).join("");
}
function openNote() {
  renderNote();
  const v = $("#noteView");
  v.hidden = false; v.scrollTop = 0; noteOn = -1; noteSpy();
  document.documentElement.classList.add("note-open");
}
function closeNote() {
  $("#noteView").hidden = true;
  document.documentElement.classList.remove("note-open");
}
document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("[data-note-open]")) openNote(); });
$("#noteClose").addEventListener("click", closeNote);
$("#noteView").addEventListener("click", (e) => {
  const line = e.target.closest("[data-note-id]");
  if (line) return openSheet(line.dataset.noteId);
  const a = e.target.closest("[data-note-arr]");
  if (a) {
    const v = $("#noteView"), sec = $(`#note-arr-${a.dataset.noteArr}`);
    v.scrollTo({ top: sec.getBoundingClientRect().top - v.getBoundingClientRect().top + v.scrollTop - $("#noteArrs").getBoundingClientRect().bottom + 6, behavior: "smooth" });
  }
});
// En défilant, l'arrondissement affiché s'allume dans la rangée du haut.
let noteOn = -1;
function noteSpy() {
  const v = $("#noteView"), rail = $("#noteArrs");
  if (v.hidden) return;
  const y = rail.getBoundingClientRect().bottom + 40;
  let i = 0;
  $$(".note-arr", v).forEach((sec, k) => { if (sec.getBoundingClientRect().top <= y) i = k; });
  if (i === noteOn) return;
  noteOn = i;
  $$("button", rail).forEach((b, k) => b.classList.toggle("on", k === i));
  const a = rail.children[i];
  if (a) rail.scrollLeft = a.offsetLeft - (rail.clientWidth - a.offsetWidth) / 2;
}
$("#noteView").addEventListener("scroll", () => requestAnimationFrame(noteSpy), { passive: true });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#noteView").hidden && $("#sheet").hidden) closeNote(); });

// Les Précieuses sont rangées en quatre univers, puis par catégorie.
const UNIVERSES = [
  { id: "table", name: "À table", sub: "Restaurants et brunchs", color: "var(--c-fr)", cats: ["Resto", "Resto festif", "Brunch"],
    labels: { "Resto": "Restaurants", "Resto festif": "Restaurants festifs", "Brunch": "Brunchs" } },
  { id: "verre", name: "Un verre", sub: "Rooftops, bars, cafés", color: "var(--c-bar)", cats: ["Rooftop", "Boire un verre", "Salon de thé", "Café"],
    labels: { "Rooftop": "Rooftops", "Boire un verre": "Bars", "Salon de thé": "Salons de thé", "Café": "Cafés" } },
  { id: "sortir", name: "Sortir", sub: "Soirées et stand-up", color: "var(--c-orient)", cats: ["Soirée", "Stand-up"],
    labels: { "Soirée": "Soirées", "Stand-up": "Stand-up et one man show" } },
  { id: "activites", name: "Activités", sub: "Ateliers, jeux, sorties", color: "var(--c-fun)", cats: ["Activité", "À tester"],
    labels: { "Activité": "Activités et ateliers", "À tester": "À tester" } },
];
// Une adresse de Paris peut aussi être rangée dans les Précieuses (champ prec).
const precCat = (p) => (p.list === "precieuses" ? p.cat : p.prec);
const PREC_CATS = UNIVERSES.flatMap((u) => u.cats.map((c) => [c, `${u.name} · ${u.labels[c] || c}`]));
const universeOf = (cat) => UNIVERSES.find((u) => u.cats.includes(cat)) || UNIVERSES[0];

function renderPrec() {
  if (S.view !== "precieuses") return; // ancien écran, jamais affiché depuis le nouvel accueil : ne pas le dessiner pour rien
  const all = S.places.filter((p) => p.list === "precieuses" || p.prec);
  const cur = UNIVERSES.find((u) => u.id === S.univ) || UNIVERSES[0];
  $("#univPrec").innerHTML = UNIVERSES.map((u) => {
    const n = all.filter((p) => universeOf(precCat(p)) === u).length;
    return `<button class="univ ${u === cur ? "on" : ""}" data-univ="${u.id}" aria-pressed="${u === cur}" style="--uc:${u.color}">
      <span class="u-name">${u.name}</span><span class="u-sub">${u.sub}</span><span class="u-n">${n}</span></button>`;
  }).join("");
  const items = filtered("precieuses").filter((p) => universeOf(precCat(p)) === cur);
  const el = $("#listPrec");
  if (!items.length) { el.innerHTML = `<p class="none">Aucune adresse ne correspond.</p>`; return; }
  const groups = groupBy(items, precCat);
  el.innerHTML = cur.cats.filter((c) => groups.has(c)).map((cat) => {
    const ps = groups.get(cat);
    return `<section class="group"><div class="subhead"><span class="dot" style="background:${cur.color}"></span>${esc(cur.labels[cat] || cat)} <span class="sub-n">${ps.length}</span></div>
      <div class="rows">${ps.map((p) => rowHtml(p, esc(p.address ? street(p.address).replace(/, 750(\d\d) Paris/, " · $1e") : p.note || "Adresse à retrouver"))).join("")}</div></section>`;
  }).join("");
}

// Autres villes : un onglet par ville, New York et Tel-Aviv pour commencer.
const CITIES = [
  { name: "New York", sub: "États-Unis", color: "var(--c-jp)" },
  { name: "Autour de Paris", sub: "Île-de-France", color: "var(--c-fr)" },
];
// Même rangement que l'accueil : les villes voisines vont avec Tel-Aviv et Jérusalem.
const villeOf = (p) => {
  const id = typeof gfCityOf === "function" ? gfCityOf(p) : "";
  return { tlv: "Tel-Aviv", jer: "Jérusalem", ny: "New York", paris: "Autour de Paris" }[id] || (id.startsWith("v:") ? id.slice(2) : p.city);
};
function renderVilles() {
  if (S.view !== "villes") return; // ancien écran, jamais affiché depuis le nouvel accueil : ne pas le dessiner pour rien
  const all = S.places.filter((p) => p.list === "villes");
  const names = [...CITIES.map((c) => c.name), ...new Set(all.map(villeOf).filter((c) => c && !CITIES.some((x) => x.name === c)))];
  if (!names.includes(S.city)) S.city = names[0];
  $("#cityTabs").innerHTML = names.map((n) => {
    const c = CITIES.find((x) => x.name === n) || { sub: "Ville", color: "var(--c-other)" };
    const count = all.filter((p) => villeOf(p) === n).length;
    return `<button class="univ ${n === S.city ? "on" : ""}" data-city="${esc(n)}" aria-pressed="${n === S.city}" style="--uc:${c.color}">
      <span class="u-name">${esc(n)}</span><span class="u-sub">${esc(c.sub)}</span><span class="u-n">${count}</span></button>`;
  }).join("");
  const items = filtered("villes").filter((p) => villeOf(p) === S.city);
  const el = $("#listVilles");
  if (!items.length) {
    el.innerHTML = `<div class="empty"><div class="empty-plaque"><span>${esc(S.city)}</span></div><h2>Pas encore d'adresses</h2>
      <p>Envoie à Claude tes liens Instagram de ${esc(S.city)} : chaque fiche sera remplie et rangée ici. Tu peux aussi en ajouter une à la main dans l'onglet Ajouter.</p></div>`;
    return;
  }
  const groups = groupBy(items, (p) => p.cat || "Autres");
  el.innerHTML = [...groups.entries()].map(([cat, ps]) => `<section class="group"><div class="subhead" style="--sc:${catVar(cat)}"><span class="dot" style="background:${catVar(cat)}"></span>${esc(cat)} <span class="sub-n">${ps.length}</span></div>
    <div class="rows">${ps.map((p) => rowHtml(p, esc(p.address || "Adresse à compléter"))).join("")}</div></section>`).join("");
}

function renderPending() {
  const pend = store.get("custom", []).filter((p) => p.list === "pending");
  $("#listPending").innerHTML = pend.length ? `<div class="subhead">À compléter (${pend.length})</div><div class="rows">${pend.map((p) => `
    <div class="row pend"><span class="row-name" style="font-weight:600;font-size:13px">${esc(p.lu || !p.source ? p.name : p.source)}</span>
      <span class="row-side"><button class="btn" data-fill="${esc(p.id)}" style="padding:6px 10px">${p.lu ? "Vérifier" : "Remplir"}</button><button class="btn danger" data-del="${esc(p.id)}" style="padding:6px 10px" aria-label="Supprimer"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></span>
      <span class="row-meta">${p.lu ? "Fiche lue, pas encore ajoutée" : `Gardé le ${new Date(p.createdAt).toLocaleDateString("fr-FR")}`}</span></div>`).join("")}</div>` : "";
}

function renderAll() {
  if (window.GF_FENETRE) { fillCatOptions(); return; } // fenêtre « Partager » : seul l'écran Ajouter est montré
  if (window.Social) window.Social.renderBars();
  renderParis(); renderPrec(); renderVilles(); renderPending(); fillCatOptions();
  if (window.renderHome) renderHome();
  if (map) refreshMarkers();
}

// ---------- Fiche ----------
const ICONS = {
  gem: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21 8 9l4-6 4 6z"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  book: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 15h3"/>',
  menu: '<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 2-2 6 0 8v10"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  insta: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  transit: '<rect x="5" y="3" width="14" height="15" rx="2"/><path d="M5 11h14M12 3v8M8 18l-2 3M16 18l2 3M8.5 14.5h.01M15.5 14.5h.01"/>',
  walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M10 21l2.2-6.5L15 17v4M8 11l2.5-3.5 3 .5 2 3 2.5 1M12.2 14.5 11 9"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
};
const icon = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>';
const RATING_LABELS = ["", "Décevant", "Moyen", "Bien", "Très bon", "Exceptionnel"];

const igHandle = (p) => {
  const h = String(p.instagram || "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0];
  return /^[A-Za-z0-9._]{2,30}$/.test(h) ? h : "";
};
// Réservation TheFork : passe par le lien d'affiliation s'il est réglé dans data/config.json ("affiliation": {"thefork": "https://…{url}"}).
// Sans réglage, le lien reste tel quel. Le modèle est fourni par le réseau d'affiliation (Kwanko ou Plebicom).
const bookUrl = (u) => { const t = (window.GF_AFFIL || {}).thefork; return t && /^https:\/\/([\w-]+\.)?thefork\.[a-z.]+\//i.test(u || "") ? t.replace("{url}", encodeURIComponent(u)) : u; };
function linkFor(p) {
  const place = p.address || `${p.name}, ${p.city || "Paris"}`;
  const q = (extra) => `https://www.google.com/search?q=${enc(`${p.name} ${p.address || p.city || "Paris"} ${extra}`)}`;
// Fiche Google Maps du lieu : elle a les boutons Appeler et Réserver une table.
  const mapsPage = p.gmaps || `https://www.google.com/maps/search/?api=1&query=${enc(`${p.name}, ${place}`)}${p.gid ? `&query_place_id=${enc(p.gid)}` : ""}`;
  return {
    menu: p.menu || q("menu"),
    apple: `https://maps.apple.com/?daddr=${enc(place)}&dirflg=d`,
    gmaps: `https://www.google.com/maps/dir/?api=1&destination=${enc(`${p.name}, ${place}`)}`,
    waze: `https://waze.com/ul?${p.lat ? `ll=${p.lat},${p.lng}&` : `q=${enc(place)}&`}navigate=yes`,
    citymapper: p.lat ? `https://citymapper.com/directions?endcoord=${p.lat},${p.lng}&endname=${enc(p.name)}&endaddress=${enc(place)}`
      : `https://citymapper.com/directions?endaddress=${enc(place)}&endname=${enc(p.name)}`,
    uber: p.lat ? `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${p.lat}&dropoff[longitude]=${p.lng}&dropoff[nickname]=${enc(p.name)}&dropoff[formatted_address]=${enc(place)}`
      : `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[formatted_address]=${enc(place)}`,
    // Compte Instagram du resto (ouvre l'appli Instagram sur iPhone), sinon la publication gardée,
    // sinon une recherche Google limitée à Instagram : le compte du lieu sort en premier.
    insta: igHandle(p) ? `https://www.instagram.com/${igHandle(p)}/`
      : /instagram\.com/.test(p.source || "") ? p.source
      : `https://www.google.com/search?q=${enc(`site:instagram.com ${p.name} ${p.city || "Paris"}`)}`,
    book: p.booking || mapsPage,
    call: p.phone ? `tel:${gfTel(p.phone)}` : mapsPage,
  };
}

// ---------- Photos de la fiche (galerie à faire défiler) ----------
// data/photos.json : { id: [adresses des photos prises sur le site du lieu, vérifiées à l'œil] }, chargé à part
// pour ne pas alourdir la liste. Elles ne s'affichent que si le resto a donné son accord (voir photoOk).
let GAL = {};
// ---------- Photos Google (en direct, jamais copiées) ----------
// data/google.json : { id: identifiant Google Maps du lieu }. Seul cet identifiant a le droit d'être gardé ; la photo
// est affichée par le kit officiel de Google (Places UI Kit), avec son auteur et la mention Google Maps.
// En Europe, c'est le seul moyen permis de montrer des photos Google dans une appli qui a aussi une carte.
const GMAPS_KEY = "AIzaSyAHq_vSrcJmWRAdNZ6PB-Q4PfKq4RPK_Qo"; // clé publique, limitée au site et à l'appli
let GID = {};
function loadGoogleIds() {
  return fetch("data/google.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).then((g) => {
    GID = g || {};
    if (current && !$("#sheet").hidden && GID[current.id]) openSheet(current.id, true);
  }).catch(() => {});
}
let gmapsReady = null;
function loadGoogleKit() {
  if (gmapsReady) return gmapsReady;
  gmapsReady = new Promise((ok, ko) => {
    window.__gfMapsOk = ok;
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${GMAPS_KEY}&v=weekly&language=fr&region=FR&loading=async&callback=__gfMapsOk`;
    s.async = true; s.onerror = ko;
    document.head.appendChild(s);
  }).then(() => google.maps.importLibrary("places")).catch((e) => { gmapsReady = null; throw e; });
  return gmapsReady;
}
const GPHOTO_RPC = "https://lgccirvrgrghlczdabch.supabase.co/rest/v1/rpc/gf_gphoto_ok";
const GPHOTO_KEY = "sb_publishable_3Kki5YC0p_5aShv3ISVG3Q_EYlGiD-0";
function gphotoOk() {
  return fetch(GPHOTO_RPC, { method: "POST", headers: { apikey: GPHOTO_KEY, "Content-Type": "application/json" }, body: "{}" })
    .then((r) => (r.ok ? r.json() : false)).then((v) => v === true).catch(() => false);
}
// Photo Google du lieu : une diapo de la galerie (kit officiel de Google : sa photo, ouvrable en grand où l'on fait
// défiler les autres, avec son auteur et la mention Google Maps). Si Google ne répond pas, la diapo s'efface.
function mountGoogleHero(root) {
  const slide = root.querySelector(".gal-slide.gslide[data-gid]:not(.on)");
  if (!slide) return;
  const gid = slide.dataset.gid;
  const drop = () => { const t = slide.closest(".gal-track"), h = t && t.closest(".hero"); slide.remove(); if (h) { h.classList.remove("gh"); galFix(h); } };
  // Sans réseau : pas de photo Google (avant : grand rectangle noir sur la fiche).
  if (!navigator.onLine) return drop();
  if (document.documentElement.classList.contains("native-ios")) return mountGoogleFrame(slide, gid, drop);
  // Plafond : un compteur mensuel côté serveur (base Good Food) coupe les photos Google avant la limite gratuite
  // (9 000 affichages par mois, Google en offre 10 000). Si le compteur ne répond pas, pas de photo Google.
  gphotoOk().then((ok) => (ok ? loadGoogleKit() : Promise.reject())).then(() => {
    if (!slide.isConnected) return;
    // Version simple : une seule grande photo (pas de mosaïque) ; Google compte un affichage par lieu.
    const el = document.createElement("gmp-place-details-compact");
    el.setAttribute("orientation", "vertical");
    el.innerHTML = `<gmp-place-details-place-request place="${esc(gid)}"></gmp-place-details-place-request>
      <gmp-place-content-config><gmp-place-media lightbox-preferred></gmp-place-media><gmp-place-attribution light-scheme-color="white" dark-scheme-color="white"></gmp-place-attribution></gmp-place-content-config>`;
    el.addEventListener("gmp-error", drop);
    slide.appendChild(el);
    slide.classList.add("on");
  }).catch(drop);
}

// Appli iPhone : la WebView n'envoie pas l'adresse du site à Google, qui refuse la clé. La carte Google est donc
// affichée dans un cadre qui charge gphoto.html depuis le site (même compteur, même crédit, rien n'est copié).
// Un toucher sur les photos met le cadre en plein écran pour les voir en grand ; « Fermer » le remet en place.
const GPHOTO_SITE = "https://tulliodisegni-art.github.io";
function mountGoogleFrame(slide, gid, drop) {
  const dark = document.documentElement.dataset.theme === "dark" || (document.documentElement.dataset.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const f = document.createElement("iframe");
  f.className = "gframe"; f.title = "Photos du lieu (Google Maps)";
  f.src = `${GPHOTO_SITE}/The-good-food-list/gphoto.html?place=${encodeURIComponent(gid)}&compact=1${dark ? "&theme=dark" : ""}`;
  const close = document.createElement("button");
  close.className = "gframe-close"; close.type = "button"; close.textContent = "Fermer";
  // Plein écran (22/12/2026, vu dans le simulateur iPhone) : dans la galerie, la diapo restait coincée dans l'en-tête
  // de la fiche, car la galerie et la fiche défilent et rognent leur contenu sur iPhone. Le temps du plein écran,
  // html.gfull-on les laisse déborder ; on remet ensuite la fiche et la galerie là où elles étaient.
  let keep = null;
  const setFull = (on) => {
    const sheet = slide.closest(".sheet"), track = slide.closest(".gal-track");
    if (on) {
      if (keep) return;
      keep = { st: sheet ? sheet.scrollTop : 0, sl: track ? track.scrollLeft : 0 };
      document.documentElement.classList.add("gfull-on");
      slide.classList.add("gfull");
    } else {
      slide.classList.remove("gfull");
      document.documentElement.classList.remove("gfull-on");
      if (keep) { if (sheet) sheet.scrollTop = keep.st; if (track) track.scrollLeft = keep.sl; }
      keep = null;
    }
  };
  close.addEventListener("click", (e) => { e.stopPropagation(); setFull(false); });
  // Sans photo affichée au bout de 8 s (réseau coupé ou très lent), la diapo s'efface au lieu de rester noire.
  const attente = setTimeout(() => { window.removeEventListener("message", onMsg); if (slide.isConnected) { setFull(false); drop(); } }, 8000);
  const onMsg = (e) => {
    if (e.origin !== GPHOTO_SITE || e.source !== f.contentWindow || !e.data || !e.data.gphoto) return;
    if (!slide.isConnected) return window.removeEventListener("message", onMsg);
    const d = e.data;
    if (d.ok || d.err) clearTimeout(attente);
    if (d.err) { window.removeEventListener("message", onMsg); return drop(); }
    if (d.full) setFull(true);
  };
  window.addEventListener("message", onMsg);
  slide.append(f, close);
  slide.classList.add("on");
}

function loadGallery() {
  return fetch("data/photos.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).then((g) => {
    GAL = g || {};
    if (current && !$("#sheet").hidden && (GAL[current.id] || []).length) openSheet(current.id, true);
  }).catch(() => {});
}
function photosOf(p) {
  const seen = new Set(), out = [];
  for (const u of [p.photo, ...(window.Social && window.Social.extraPhotos ? window.Social.extraPhotos(p) : []), ...(GAL[p.id] || [])]) if (u && !seen.has(u) && photoOk(u, p.id, p.website)) { seen.add(u); out.push(u); }
  return out;
}
function heroHtml(p, plaque) {
  const ph = photosOf(p);
  // Au moins 2 photos par fiche, qu'on fait défiler : celles du lieu, sinon sa photo Google, complétées par des photos
  // d'illustration de son type (jamais deux fois la même).
  const gid = ph.length < 2 && GID[p.id];
  const fill = stockFill(p, ph.length);
  // Crédit de chaque photo : un membre, Wikimedia Commons (lien vers l'auteur et la licence), ou le site du lieu
  // quand le resto a donné son accord.
  const credit = (u) => {
    const k = photoKind(u);
    if (k === "membre") return `<span class="gal-credit">Photo d'un membre</span>`;
    if (k === "commons") return `<a class="gal-credit" href="${esc(commonsPage(u))}" target="_blank" rel="noopener" title="Auteur et licence de la photo">Photo : Wikimedia Commons</a>`;
    if (k === "appli" && !/(^|\/)images\/restos\//.test(u)) return ""; // photos envoyées par le resto : créditées à son site
    let src = p.website || u, host = "";
    try { host = new URL(src).hostname.replace(/^www\./, ""); } catch (e) { src = u; }
    try { if (!host) host = new URL(u).hostname.replace(/^www\./, ""); } catch (e) {}
    return host ? `<a class="gal-credit" href="${esc(src)}" target="_blank" rel="noopener">Photo : ${esc(host)}</a>` : "";
  };
  const slide = (u, i, cr) => `<div class="gal-slide"><img src="${esc(u)}" alt="Photo de ${esc(p.name)}" ${i ? 'loading="lazy"' : ""} referrerpolicy="no-referrer" decoding="async" onerror="galDrop(this)">${cr}</div>`;
  const slides = [...ph.map((u, i) => slide(u, i, credit(u))),
    ...(gid ? [`<div class="gal-slide gslide" data-gid="${esc(gid)}"></div>`] : []),
    ...fill.map((u, i) => slide(u, ph.length + i + 1, `<span class="gal-credit">Illustration</span>`))];
  const n = slides.length;
  return `<div class="hero photo gal${gid ? " gh" : ""}" style="--hc:${catVar(p.cat)}">
      <div class="gal-track" data-gal>${slides.join("")}</div>
      ${n > 1 ? `<div class="gal-dots" aria-hidden="true">${slides.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div><span class="gal-count"><b>1</b>/${n}</span>` : ""}
      ${window.Partenaires ? window.Partenaires.badge(p) : ""}
      ${plaque}
    </div>`;
}
// Photo qui ne s'affiche plus (lien mort) : retirée de la galerie ; plus aucune : l'en-tête coloré revient.
window.galDrop = (img) => {
  const hero = img.closest(".hero"), slide = img.closest(".gal-slide");
  if (!hero || !slide) return;
  slide.remove();
  galFix(hero);
};
// Après le retrait d'une diapo : points et compteur remis à jour ; plus aucune photo : l'en-tête coloré revient.
function galFix(hero) {
  if (!hero) return;
  const n = hero.querySelectorAll(".gal-slide").length;
  if (!n) { hero.classList.remove("photo", "gal"); hero.querySelector(".gal-track")?.remove(); hero.querySelector(".gal-dots")?.remove(); hero.querySelector(".gal-count")?.remove(); return; }
  const dots = hero.querySelector(".gal-dots");
  if (dots) { if (n < 2) { dots.remove(); hero.querySelector(".gal-count")?.remove(); } else { while (dots.children.length > n) dots.lastElementChild.remove(); galSync(hero.querySelector(".gal-track")); } }
}
function galSync(track) {
  const hero = track.closest(".hero"), i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  hero.querySelectorAll(".gal-dots i").forEach((d, k) => d.classList.toggle("on", k === i));
  const c = hero.querySelector(".gal-count");
  if (c) c.innerHTML = `<b>${i + 1}</b>/${hero.querySelectorAll(".gal-slide").length}`;
}
document.addEventListener("scroll", (e) => { if (e.target.matches?.("[data-gal]")) galSync(e.target); }, true);

// ---------- Liens vers l'extérieur (menu, réservation, itinéraires…) ----------
// Sur iPhone, depuis l'écran d'accueil, un lien « nouvel onglet » touché plusieurs fois pouvait ouvrir une page blanche.
// On ouvre chaque lien nous-mêmes, une seule fois par toucher, dans une fenêtre neuve.
let lastExt = { u: "", t: 0 };
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest('a[target="_blank"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const u = a.href;
  if (!/^https?:/i.test(u)) return;
  e.preventDefault();
  const now = Date.now();
  if (u === lastExt.u && now - lastExt.t < 1500) return; // double toucher : déjà en train de s'ouvrir
  lastExt = { u, t: now };
  let w = null;
  try { w = window.open(u, "_blank"); } catch { w = null; }
  if (w) { try { w.opener = null; } catch { /* autre site */ } } else location.href = u;
}, true);

let current = null;
function openSheet(id, keepScroll) {
  const p = S.places.find((x) => x.id === id);
  if (!p) return;
  if (!keepScroll) window.mesure && mesure("fiche_ouverte");
  if (!keepScroll && window.Partenaires) window.Partenaires.fiche(p);
  current = p;
  const L = linkFor(p);
  const custom = store.get("custom", []).some((c) => c.id === id);
  const sheet = $("#sheet");
  const prevScroll = sheet.scrollTop;
  // Les parties dépliées restent dépliées quand la fiche se redessine (note, envie…).
  const openFolds = keepScroll ? [...sheet.querySelectorAll("details[data-fold][open]")].map((d) => d.dataset.fold) : [];
  const plaque = p.list === "paris" && p.arr
    ? `<span class="plaque" aria-hidden="true"><span class="p-kick">Arrondt</span><span class="p-num">${arrHtml(p.arr)}</span></span>`
    : `<span class="plaque"><span class="p-kick">${p.list === "precieuses" ? "Précieuses" : p.list === "sorties" ? "Sortie" : esc(p.city || (p.list === "paris" ? "Paris" : "Ville"))}</span><span class="p-num" style="font-size:17px">${esc(p.cat || "")}</span></span>`;
  const r = p.rating || 0;
  // La photo Google déjà affichée est gardée quand la fiche se redessine (chaque affichage neuf compte chez Google).
  const oldSlide = sheet.querySelector(".gslide.on"), oldG = oldSlide && oldSlide.querySelector("gmp-place-details-compact");
  const oldGid = oldSlide && oldSlide.dataset.gid;
  sheet.innerHTML = `
    <div class="sheet-top"><span class="grab"></span>
      <button class="top-btn share-btn" data-share aria-label="Partager">${icon("share")}</button>
      <button class="close" data-close aria-label="Fermer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <div class="top-nom" aria-hidden="true">${esc(p.name)}</div></div>
    ${heroHtml(p, plaque)}
    <div class="sheet-body">
      ${window.Social && window.Social.videoHaut ? window.Social.videoHaut(p) : ""}
      <div>
        <h2 id="sheetName">${esc(p.name)}</h2>
        ${noteAmis(p)}
        <div class="sheet-sub"><span class="tag" style="--tc:${catVar(p.cat)}">${esc(p.cat || "Sans type")}</span>
          ${p.arr ? `<span>${arrLabel(p.arr)} arrondissement</span>` : ""}
          ${p.price ? `<span class="price-tag">${euros(p.price)} · ${PRICE_HINT[p.price]}${p.priceSrc === "estim" ? " (estimation)" : ""}</span>` : ""}
          ${p.gRating ? `<span class="g-rating">${STAR}${esc(p.gRating)} Google</span>` : ""}</div>
        ${ohLine(p)}
        ${window.Partenaires ? window.Partenaires.bloc(p) : ""}
        ${window.Social ? window.Social.sheetHtml(p) : ""}
        <div class="class-line">${p.list === "precieuses" || p.prec ? `<span class="prec-badge">${icon("gem")}Précieuse</span>` : ""}
          ${p.kasher ? `<span class="prec-badge diet">Kasher</span>` : ""}${p.halal ? `<span class="prec-badge diet">Halal</span>` : ""}
</div>
        ${p.kasher || p.halal ? `<p class="muted small">${p.kasher && p.halal ? "Kasher et halal" : p.kasher ? "Kasher" : "Halal"} : info trouvée en ligne, sans certificat vérifié. À confirmer auprès du lieu.</p>` : ""}
        ${S.me && p.lat ? `<div class="dist-line">${icon(tripByFoot(distM(S.me, p)) ? "walk" : "transit")}<span>À ${fmtDist(distM(S.me, p))} de toi · ${tripLabel(distM(S.me, p))}</span></div>` : ""}
      </div>

      <div class="quick">
        ${p.closed ? `<span class="q off">${icon("phone")}<span>Appeler</span></span>`
          : p.phone ? `<a class="q" href="${esc(L.call)}">${icon("phone")}<span>Appeler</span></a>`
          : p.noPhone ? `<span class="q off">${icon("phone")}<span>Appeler</span><i>sans numéro</i></span>`
          : `<button class="q missing" data-need="phone">${icon("phone")}<span>Appeler</span><i>+ numéro</i></button>`}
        ${p.closed ? `<span class="q off">${icon("book")}<span>Réserver</span></span>`
          : p.booking ? `<a class="q" href="${esc(bookUrl(p.booking))}" target="_blank" rel="noopener">${icon("book")}<span>Réserver</span></a>`
          : p.resa === "sans" ? `<span class="q off">${icon("book")}<span>Sans résa</span><i>premier arrivé</i></span>`
          : (p.resa === "telephone" || p.resa === "inconnu") && p.phone ? `<a class="q" href="${esc(L.call)}">${icon("book")}<span>Réserver</span><i>par tél.</i></a>`
          : `<button class="q missing" data-need="booking">${icon("book")}<span>Réserver</span><i>+ lien</i></button>`}
        ${menuQuick(p, L)}
        ${igHandle(p) ? `<button class="q" data-ig="${esc(igHandle(p))}">${icon("insta")}<span>Instagram</span></button>`
          : /instagram\.com/.test(p.source || "") ? `<a class="q" href="${esc(p.source)}" target="_blank" rel="noopener">${icon("insta")}<span>Instagram</span></a>`
          : p.noInsta ? `<span class="q off">${icon("insta")}<span>Instagram</span><i>pas de compte</i></span>`
          : p.closed ? `<span class="q off">${icon("insta")}<span>Instagram</span></span>`
          : `<button class="q missing" data-need="instagram">${icon("insta")}<span>Instagram</span><i>+ compte</i></button>`}
      </div>

      ${collLine(p)}
      ${closedBanner(p)}

      ${p.summary || p.note ? `<section class="block lieu"><h3>Le lieu</h3>${p.summary ? `<p class="summary">${esc(p.summary)}</p>` : ""}${p.note ? `<p class="note">${esc(p.note)}</p>` : ""}${p.summary && p.aiFill && !custom ? `<p class="ia-note">Résumé rédigé automatiquement</p>` : ""}</section>` : ""}
      ${custom ? "" : proHtml(p)}

      <section class="mon-avis" id="monAvis">
        <div class="block-head"><h3>Ton avis</h3><span class="rating-label">${r ? RATING_LABELS[r] : ""}</span></div>
        <div class="status-row">
          <button class="tested-btn ${p.tested ? "on" : ""}" data-tested aria-pressed="${p.tested}">
            <span class="check big ${p.tested ? "on" : ""}">${CHECK_SVG}</span>
            <span class="tb-text"><strong>${p.tested ? "Déjà testé" : "Déjà testé ?"}</strong>
            <small>${p.tested ? "Touche pour annuler" : "Touche ici, puis donne ta note"}</small></span>
          </button>
          <button class="want-btn ${p.want ? "on" : ""}" data-want aria-pressed="${!!p.want}">${HEART}<span>${p.want ? "Envie notée" : "Envie"}</span></button>
        </div>
        <div class="avis-step"${p.tested || r || avisTexte(p) ? "" : " hidden"}>
          <p class="avis-q">Ta note</p>
          <div class="stars" role="radiogroup" aria-label="Ma note">
            ${[1, 2, 3, 4, 5].map((n) => `<button class="star ${n <= r ? "on" : ""}" data-rate="${n}" role="radio" aria-checked="${n === r}" aria-label="${n} sur 5, ${RATING_LABELS[n]}">${STAR}</button>`).join("")}
          </div>
          <p class="avis-q">Ton commentaire <span class="muted small">(facultatif)</span></p>
          <label class="sr" for="comment">Ton commentaire</label>
          <textarea id="comment" rows="3" maxlength="1000" placeholder="Ce que tu as aimé, les plats à prendre, l'ambiance… (le micro 🎤 du clavier marche aussi)"${window.AvisVocal && window.AvisVocal.hideField(p) ? " hidden" : ""}>${esc(avisTexte(p))}</textarea>
          ${window.AvisVocal ? window.AvisVocal.sheetHtml(p) : ""}
          ${window.Social && window.Social.shareBox ? window.Social.shareBox(p) : ""}
          <button class="btn primary wide" data-avis-save>Enregistrer mon avis</button>
          ${avisStatus(p)}
          ${r || avisTexte(p) || p.comment || p.video ? `<button type="button" class="link-btn" data-avis-del>Supprimer mon avis</button>` : ""}
        </div>
        <details class="fold to-order-fold" data-fold="order"${p.toOrder ? " open" : ""}><summary>Pense-bête : ce que je veux commander</summary>
          <label class="to-order"><span class="sr">À commander</span><input id="toOrder" value="${esc(p.toOrder || "")}" placeholder="la burrata, le tiramisu…" autocomplete="off" enterkeyhint="done"></label></details>
      </section>

      ${typeof avisBlock === "function" ? avisBlock(p) : ""}

      <section class="block">
        <h3>Y aller</h3>
        ${p.address ? `<div class="addr"><span>${esc(p.address)}</span><button data-copy>Copier</button></div>` : `<p class="note">Adresse pas encore renseignée : les itinéraires cherchent le lieu par son nom.</p>`}
        ${p.lat ? `<button class="btn primary wide route-btn" data-route-sheet>${icon("walk")}Voir l'itinéraire et le temps de trajet</button>` : ""}
        <div class="nav-apps">
          <a class="nav-app apple" href="${esc(L.apple)}" target="_blank" rel="noopener"><span class="app-dot"></span>Plans</a>
          <a class="nav-app google" href="${esc(L.gmaps)}" target="_blank" rel="noopener"><span class="app-dot"></span>Google Maps</a>
          <a class="nav-app waze" href="${esc(L.waze)}" target="_blank" rel="noopener"><span class="app-dot"></span>Waze</a>
          <a class="nav-app citymapper" href="${esc(L.citymapper)}" target="_blank" rel="noopener"><span class="app-dot"></span>Citymapper</a>
          <a class="nav-app uber" href="${esc(L.uber)}" target="_blank" rel="noopener"><span class="app-dot"></span>Uber</a>
        </div>
      </section>

      ${window.Social && window.Social.sheetMore && window.Account && window.Account.user ? `<details class="fold" data-fold="social"${!keepScroll && (window.Social.state.offers || []).some((o) => o.place_id === p.id) ? " open" : ""}><summary>Bons plans et photos</summary>${window.Social.sheetMore(p)}</details>` : ""}

      <details class="fold" data-fold="infos"><summary>Infos pratiques</summary>
      <section class="block infos">
        <div class="block-head"><h3 class="sr">Infos</h3><button class="link-btn" data-editinfo>${icon("pencil")}Compléter ou corriger</button></div>
        ${infoRow("phone", "Téléphone", p.phone || (p.noPhone ? "Pas de numéro trouvé" : ""), p.phone ? L.call : "")}
        ${ohRow(p)}
        ${p.booking ? infoRow("book", "Réservation", "Réserver en ligne", bookUrl(p.booking))
          : p.resa === "sans" ? infoRow("book", "Réservation", "Ne prend pas de réservation (premier arrivé, premier servi)", "")
          : p.resa === "telephone" ? infoRow("book", "Réservation", p.phone ? "Pas de résa en ligne : par téléphone uniquement" : "Par téléphone uniquement", p.phone ? L.call : "")
          : p.resa === "inconnu" ? infoRow("book", "Réservation", p.phone ? "Pas de résa en ligne : appelle pour réserver" : "Pas de réservation en ligne", p.phone ? L.call : "")
          : infoRow("book", "Réservation", "", "")}
        ${p.menu ? infoRow("menu", "Menu", /\.pdf($|\?)/i.test(p.menu) ? "Voir le menu (PDF)" : "Voir le menu", p.menu)
          : sansCarte(p) ? "" : p.website ? infoRow("menu", "Menu", "Pas de carte en ligne : voir le site", p.website)
          : infoRow("menu", "Menu", "Chercher le menu sur Google", L.menu)}
        ${infoRow("insta", "Instagram", igHandle(p) ? "@" + igHandle(p) : p.noInsta ? "Pas de compte Instagram" : "", igHandle(p) ? L.insta : "")}
        ${p.source && p.source !== L.insta ? infoRow("insta", "Publication", "Voir la publication", p.source) : ""}
        ${infoRow("web", "Site web", p.website ? p.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : "", p.website)}
        ${corrHtml(p)}
        <form class="edit-info" id="editInfo" hidden>
          <label for="e-price">Budget</label><select id="e-price" name="price">${PRICES.map((l, i) => `<option value="${i}" ${(p.price || 0) === i ? "selected" : ""}>${i ? `${l} (${PRICE_HINT[i]})` : "Je ne sais pas"}</option>`).join("")}</select>
          ${editField("phone", "Téléphone", "tel", p.phone, "01 23 45 67 89")}
          <p class="ai-status err" id="e-phone-err" role="alert" hidden>Ce n'est pas un numéro de téléphone : au moins 8 chiffres, sans lettres (les horaires vont plus bas).</p>
          ${editField("booking", "Lien de réservation", "url", p.booking, "https://www.thefork.fr/…")}
          ${editField("menu", "Lien du menu", "url", p.menu, "https://…")}
          ${editField("website", "Site web", "url", p.website, "https://…")}
          ${editField("hours", "Horaires", "text", p.hours || ohTexte(p), "Mar–Sam 12h–14h30, 19h–23h")}
          ${ohTexte(p) ? `<p class="note">${p.hours ? "Ce texte remplace la ligne « Ouvert / Fermé ». Efface-le pour la retrouver." : "Si tu changes ce texte, la ligne « Ouvert / Fermé » disparaîtra de la fiche."}</p>` : ""}
          ${editField("instagram", "Compte Instagram", "text", p.instagram, "@nomdurestaurant")}
          ${editField("source", "Lien d'une publication", "url", p.source, "https://www.instagram.com/reel/…")}
          <div class="row-actions"><button class="btn primary" type="submit">Enregistrer</button><button class="btn ghost" type="button" data-canceledit>Annuler</button></div>
        </form>
      </section>
      </details>

      ${nearbyHtml(p)}

      <details class="fold" data-fold="more"><summary>Autres options</summary><div class="fold-body">
      <button class="link-btn" data-classify>${icon("pencil")}Changer le classement (liste, type, quartier)</button>
      ${classifyForm(p)}
      ${p.mark && window.Gate && window.Gate.isOwner() ? `<p class="note">Marque de ta note d'origine : ${esc(p.mark)}</p>` : ""}
      ${custom && p.list !== "pending" && canPublish() ? (p.published
        ? `<p class="note">Publiée pour tous, elle apparaît chez chacun dans quelques minutes.</p>`
        : `<button class="btn primary wide" data-publish>Publier pour tous</button>`) : ""}
      ${p.shared && !p.valide && store.get("ghToken", "") ? `<button class="btn wide" data-valide>Valider pour l'appli des stores</button><p class="note">Adresse publiée par un membre : elle n'apparaît dans l'appli App Store / Google Play qu'une fois validée.</p>` : ""}
      <div class="row-actions remove-row">
        <button class="btn danger" data-remove>${store.get("ghToken", "") ? "Supprimer de la liste" : custom ? "Supprimer" : "Masquer"}</button></div>
      ${window.Moderation && !custom ? `<p class="sheet-report muted small">Une erreur ou un contenu choquant ? ${window.Moderation.reportBtn("adresse", p.id, p.name, p.fromFriend || "", !!p.fromFriend)}</p>` : ""}
      </div></details>
    </div>`;
  openFolds.forEach((f) => { const d = sheet.querySelector(`details[data-fold="${f}"]`); if (d) d.open = true; });
  const newSlide = sheet.querySelector(".gslide[data-gid]");
  if (newSlide && oldG && oldGid === newSlide.dataset.gid) { newSlide.appendChild(oldG); newSlide.classList.add("on"); }
  else mountGoogleHero(sheet);
  sheet.hidden = false; $("#backdrop").hidden = false;
  sheet.scrollTop = keepScroll ? prevScroll : 0;
}
// Le commentaire en cours d'écriture (« commentDraft ») reste un brouillon : seul « comment » part chez les amis,
// quand on touche « Enregistrer mon avis ». Avant, une demi-phrase partait à la première pause de frappe.
const avisTexte = (p) => String(p.commentDraft ?? p.comment ?? "");
const avisBrouillon = (p) => p.commentDraft != null && p.commentDraft !== (p.comment || "");
// Note moyenne des amis, sous le nom : toucher fait descendre jusqu'à leurs avis.
function noteAmis(p) {
  const notes = (window.Social && window.Social.friendReviews ? window.Social.friendReviews(p) : []).filter((r) => r.rating);
  if (!notes.length) return "";
  const moy = notes.reduce((s, r) => s + r.rating, 0) / notes.length;
  return `<button class="amis-note" data-voir-avis><b><span aria-hidden="true">★</span> ${moy.toFixed(1).replace(".", ",")}</b> · ${notes.length} avis d'ami${notes.length > 1 ? "s" : ""}</button>`;
}
// La liste cachée derrière la fiche (jusqu'à 600 cartes) se redessine après elle : le toucher répond tout de suite.
let redessinPrevu = false;
function renderPlusTard() {
  if (redessinPrevu) return;
  redessinPrevu = true;
  requestAnimationFrame(() => setTimeout(() => { redessinPrevu = false; renderAll(); }, 0));
}
// Sous « Enregistrer mon avis » : ce qui est gardé, et qui le voit. Toujours visible, pour ne pas se demander si c'est parti.
function avisStatus(p) {
  if (avisBrouillon(p)) return `<p class="avis-status off" id="avisStatus">Brouillon gardé : touche « Enregistrer mon avis » pour le valider.</p>`;
  // Sans note ni texte, il n'y a pas d'avis : seulement « J'y suis allé ».
  if (!p.rating && !p.comment && !p.video) return `<p class="avis-status off" id="avisStatus">${p.tested ? "« J'y suis allé » noté." : "Rien d'enregistré pour l'instant."}</p>`;
  const acc = window.Account && window.Account.user;
  const e = store.get("custom", []).find((c) => c.id === p.id) || store.get("edits", {})[p.id] || {};
  const ok = (who) => `<p class="avis-status" id="avisStatus"><span aria-hidden="true">✓</span> Avis enregistré · ${who}</p>`;
  if (!acc) return ok("gardé sur ce téléphone (connecte-toi pour le montrer à tes amis)");
  if (p.hidden) return ok("visible par toi seul (adresse masquée pour tes amis)");
  if (p.fromFriend) return ok("visible par toi seul");
  const etat = window.Social && window.Social.avisEtat ? window.Social.avisEtat(p.id) : "attente";
  if (etat === "envoye") return ok(p.comment && !e.shareComment ? "tes amis voient ta note, ton commentaire reste privé" : "tes amis le voient");
  if (etat === "pseudo") return ok("choisis un pseudo dans « Amis » pour que tes amis le voient");
  const suite = { envoi: "envoi à tes amis…", refuse: "tes amis ne l'ont pas reçu : modifie le texte puis enregistre à nouveau", erreur: "pas encore parti chez tes amis, nouvel essai un peu plus tard" }[etat] || "partira à tes amis au retour du réseau";
  return `<p class="avis-status off" id="avisStatus">Enregistré sur ton téléphone · ${suite}</p>`;
}
// Les adresses les plus proches de ce lieu, toutes listes confondues.
function nearbyHtml(p) {
  if (!p.lat) return "";
  // Sans les lieux fermés définitivement, ni le même lieu rangé dans deux listes (Paris et Précieuses), ni lui-même.
  const cle = (o) => norm(o.name).replace(/[^a-z0-9]/g, "") + "|" + (o.arr || norm(o.address).replace(/[^a-z0-9]/g, "").slice(0, 24)), vus = new Set([cle(p)]);
  const near = S.places.filter((o) => o.id !== p.id && o.lat && o.list !== "pending" && !o.closed && (typeof gfVisible !== "function" || gfVisible(o)))
    .map((o) => [o, distM(p, o)]).filter(([, d]) => d < 1500).sort((a, b) => a[1] - b[1])
    .filter(([o]) => { const k = cle(o); if (vus.has(k)) return false; vus.add(k); return true; }).slice(0, 5);
  if (!near.length) return "";
  return `<section class="block"><h3>Juste à côté</h3><div class="near-list">${near.map(([o, d]) => `
    <button class="near" data-goto="${esc(o.id)}">${thumbHtml(o)}<span class="rtext"><span class="row-name">${esc(o.name)}</span>
      <span class="row-meta">${esc(o.cat || "")} · ${fmtDist(d)}${o.tested ? " · testé" : ""}</span></span></button>`).join("")}</div></section>`;
}
// Bouton « Menu » : il ouvre la carte elle-même quand on a son lien. Sinon il dit la vérité :
// le site du lieu (pas de carte en ligne), une recherche Google, ou rien pour une activité ou une soirée.
const SANS_CARTE = /^(activit|soir|mus|stand-?up|spectacle|cin|th[ée][âa]tre|club|bo[iî]te)/i;
function sansCarte(p) { return !p.menu && SANS_CARTE.test(p.cat || ""); }
function menuQuick(p, L) {
  if (p.menu) return `<a class="q" href="${esc(p.menu)}" target="_blank" rel="noopener">${icon("menu")}<span>Menu</span></a>`;
  if (sansCarte(p)) return p.website ? `<a class="q" href="${esc(p.website)}" target="_blank" rel="noopener">${icon("web")}<span>Site</span></a>` : "";
  if (p.website) return `<a class="q" href="${esc(p.website)}" target="_blank" rel="noopener">${icon("web")}<span>Site</span><i>pas de carte en ligne</i></a>`;
  return `<a class="q" href="${esc(L.menu)}" target="_blank" rel="noopener">${icon("menu")}<span>Menu</span><i>sur Google</i></a>`;
}
function infoRow(ic, label, value, href) {
  const v = value ? (href ? `<a href="${esc(href)}" ${href.startsWith("tel:") ? "" : 'target="_blank" rel="noopener"'}>${esc(value)}</a>` : `<span>${esc(value)}</span>`) : `<span class="empty-val">À compléter</span>`;
  return `<div class="info-row">${icon(ic)}<span class="info-label">${label}</span>${v}</div>`;
}
function classifyForm(p) {
  const cats = [...new Set(S.places.filter((x) => x.list !== "precieuses").map((x) => x.cat).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "fr"));
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  return `<form class="edit-info class-form" id="classForm" hidden>
    <label for="c-list">Liste</label>
    <select id="c-list" name="list">${opt("paris", "Paris", p.list)}${opt("precieuses", "Précieuses (haut de gamme)", p.list)}${opt("sorties", "Sorties & activités", p.list)}${opt("villes", "Autre ville", p.list)}</select>
    <div data-for="paris" ${p.list !== "paris" ? "hidden" : ""}><label for="c-arr">Arrondissement</label>
      <select id="c-arr" name="arr">${opt("", "Choisir", "")}${opt("0", "Je ne sais pas", p.list === "paris" && !p.arr ? "0" : "")}${Array.from({ length: 20 }, (_, i) => opt(String(i + 1), `${arrLabel(i + 1)} arrondissement`, String(p.arr || ""))).join("")}</select></div>
    <div data-for="villes" ${p.list !== "villes" ? "hidden" : ""}><label for="c-city">Ville</label><input id="c-city" name="city" maxlength="60" value="${esc(p.city || "")}" placeholder="Ex. New York"></div>
    <label for="c-cat">Type</label>
    <input id="c-cat" name="cat" maxlength="40" value="${esc(p.cat || "")}" list="c-cats" placeholder="Ex. Italien, Japonais…">
    <datalist id="c-cats">${(p.list === "precieuses" ? PREC_CATS.map(([c]) => c) : cats).map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
    <div data-for="paris" ${p.list !== "paris" ? "hidden" : ""}><label for="c-prec">Aussi dans les Précieuses</label>
      <select id="c-prec" name="prec">${opt("", "Non", p.prec || "")}${PREC_CATS.map(([c, l]) => opt(c, l, p.prec || "")).join("")}</select></div>
    <div class="diet-checks"><label><input type="checkbox" name="kasher" ${p.kasher ? "checked" : ""}> Kasher</label>
      <label><input type="checkbox" name="halal" ${p.halal ? "checked" : ""}> Halal</label></div>
    <div class="row-actions"><button class="btn primary" type="submit">Enregistrer</button><button class="btn ghost" type="button" data-cancelclass>Annuler</button></div>
  </form>`;
}
// Montre seulement les champs utiles à la liste choisie.
document.addEventListener("change", (e) => {
  if (e.target.id !== "c-list") return;
  const f = $("#classForm"), list = e.target.value;
  f.querySelectorAll("[data-for]").forEach((d) => (d.hidden = d.dataset.for !== list));
  $("#c-cats").innerHTML = (list === "precieuses" ? PREC_CATS.map(([c]) => c) : [...new Set(S.places.filter((x) => x.list === list).map((x) => x.cat))]).map((c) => `<option value="${esc(c)}">`).join("");
});
// Les horaires affichés, écrits comme dans le champ « Horaires » (pour le préremplir).
function ohTexte(p) {
  if (!Array.isArray(p.oh) || p.oh.length !== 7) return "";
  const j = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"], g = [];
  p.oh.forEach((x, i) => { const t = ohDayTxt(x).replace("Fermé", "fermé"), d = g[g.length - 1]; if (d && d.t === t) d.b = i; else g.push({ a: i, b: i, t }); });
  return g.map(({ a, b, t }) => `${j[a]}${b > a ? `–${j[b]}` : ""} ${t}`).join(" ; ");
}
// E-mail pré-rempli à Cozy Spots. Le texte est aussi copié : sans appli d'e-mail, on peut le coller ailleurs.
const GF_CONTACT = "contact@officinadisegni.fr";
function lienMail(label, sujet, corps, cls) {
  return `<a class="${cls}" href="${esc(`mailto:${GF_CONTACT}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`)}" data-mail="${esc(`À : ${GF_CONTACT}\nObjet : ${sujet}\n\n${corps}`)}">${label}</a><p class="note mail-note" role="status" hidden></p>`;
}
document.addEventListener("click", async (e) => {
  const a = e.target.closest && e.target.closest("a[data-mail]");
  if (!a) return;
  const note = a.nextElementSibling;
  let copie = false;
  try { await navigator.clipboard.writeText(a.dataset.mail); copie = true; } catch (x) {}
  note.textContent = copie ? `Aucun e-mail ne s'ouvre ? Le texte est copié : colle-le dans un message à ${GF_CONTACT}.` : `Aucun e-mail ne s'ouvre ? Écris à ${GF_CONTACT} avec le nom du lieu.`;
  note.hidden = false;
});
// Les infos changées ici sur une adresse de la liste fournie (elles ne changent rien pour les autres).
const CHAMPS = { price: "Budget", phone: "Téléphone", booking: "Lien de réservation", menu: "Lien du menu", website: "Site web", hours: "Horaires", instagram: "Compte Instagram", source: "Lien d'une publication" };
function corrections(p) {
  if (store.get("ghToken", "") || store.get("custom", []).some((c) => c.id === p.id)) return [];
  const e = store.get("edits", {})[p.id] || {}, base = S.base.find((x) => x.id === p.id);
  if (!base) return [];
  return Object.keys(CHAMPS).filter((k) => k in e && String(e[k] || "") !== String(base[k] || "") && !(k === "price" && !e[k] && !base[k]));
}
function corrHtml(p) {
  const ks = corrections(p);
  if (!ks.length) return "";
  const val = (k) => (k === "price" ? (p.price ? PRICE_HINT[p.price] : "je ne sais pas") : p[k] || "(effacé)");
  const corps = `Bonjour,\n\nVoici une correction pour la fiche « ${p.name} ».\nIdentifiant de la fiche : ${p.id}\n\n${ks.map((k) => `${CHAMPS[k]} : ${val(k)}`).join("\n")}\n`;
  return `<div class="envoi-corr"><p class="note">Modifié sur ton téléphone (${ks.map((k) => CHAMPS[k]).join(", ")}) : les autres ne le voient pas.</p>${lienMail("Envoyer la correction à Cozy Spots", `Correction de fiche : ${p.name}`, corps, "btn wide")}</div>`;
}
// Sur une fiche de la liste : la demande d'Espace resto, et le moyen de faire corriger ou retirer la fiche.
function proHtml(p) {
  const corps = `Bonjour,\n\nJe suis responsable de ce lieu : ${p.name}\nIdentifiant de la fiche : ${p.id}\n\nMa demande (corriger ou retirer la fiche) : \n\nMon rôle et un téléphone pour vérifier : `;
  return `<div class="pro-fiche">${window.Social && window.Social.claimHtml ? window.Social.claimHtml(p) : ""}${lienMail("Responsable de ce lieu ? Corriger ou retirer", `Fiche à corriger ou retirer : ${p.name}`, corps, "link-btn")}</div>`;
}
function editField(key, label, type, value, ph) {
  // Liens en champ texte : un champ « url » refusait « www.x.fr » avant qu'on puisse ajouter https://.
  const max = { phone: 30, hours: 300, instagram: 100 }[key] || 1000;
  return `<label for="e-${key}">${label}</label><input id="e-${key}" name="${key}" type="${type === "url" ? "text" : type}" maxlength="${max}" value="${esc(value || "")}" placeholder="${esc(ph)}" ${type === "url" ? 'inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"' : ""}>`;
}
// Fermeture par la personne (croix, fond, glisser, retour) : sur le partage ouvert depuis une fiche, on revient à la fiche.
function fermerFiche() {
  const r = $("#sheet .share-panel") && SHARE_CARD && SHARE_CARD.retour;
  const avant = GF_FICHES.slice();
  closeSheet();
  if (!r) return;
  GF_FICHES.push(...avant);
  SHARE_CARD.retour = null;
  openSheet(r.id, true); $("#sheet").scrollTop = r.y;
}
// Fiches traversées par « Juste à côté » : le retour du téléphone revient à la précédente (la croix ferme tout).
const GF_FICHES = [];
function ficheAvant() {
  if (!current || !GF_FICHES.length) return false;
  const { id, y } = GF_FICHES.pop();
  openSheet(id, true); $("#sheet").scrollTop = y;
  return true;
}
function closeSheet() {
  GF_FICHES.length = 0;
  const sheet = $("#sheet");
  sheet.hidden = true; sheet.style.transform = ""; sheet.style.transition = "";
  document.documentElement.classList.remove("gfull-on");
  $("#backdrop").hidden = true; $("#backdrop").style.opacity = ""; current = null;
  try { localStorage.removeItem("gfl.avisEnCours"); } catch (e) {}
}

// Glisser la fiche vers le bas pour la fermer (quand elle est déjà en haut de son contenu).
(() => {
  const sheet = $("#sheet"), back = $("#backdrop");
  let y0 = null, dy = 0, t0 = 0;
  const mobile = () => !matchMedia("(min-width: 1000px)").matches;
  sheet.addEventListener("scroll", () => {
    sheet.classList.toggle("scrolled", sheet.scrollTop > 20);
    // Une fois la photo passée, un bandeau avec le nom passe derrière la croix et le partage : ils ne cachent plus le texte.
    const hero = sheet.querySelector(".hero");
    sheet.classList.toggle("barre", sheet.scrollTop > (hero ? hero.offsetHeight - 60 : 200));
  }, { passive: true });
  sheet.addEventListener("touchstart", (e) => {
    if (!mobile() || sheet.scrollTop > 0 || e.target.closest("textarea, input, select")) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0; t0 = Date.now(); sheet.style.transition = "none";
  }, { passive: true });
  sheet.addEventListener("touchmove", (e) => {
    if (y0 === null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 0 || sheet.scrollTop > 0) { dy = 0; sheet.style.transform = ""; return; }
    e.preventDefault();
    sheet.style.transform = `translateY(${dy}px)`;
    back.style.opacity = String(Math.max(0.2, 1 - dy / 400));
  }, { passive: false });
  sheet.addEventListener("touchend", () => {
    if (y0 === null) return;
    y0 = null;
    const fast = dy > 40 && Date.now() - t0 < 250;
    sheet.style.transition = "transform .2s ease-out";
    if (dy > 120 || fast) {
      sheet.style.transform = "translateY(100%)";
      setTimeout(fermerFiche, 190);
    } else {
      sheet.style.transform = ""; back.style.opacity = "";
    }
  });
})();

let commentTimer;
$("#sheet").addEventListener("input", (e) => {
  if (e.target.id !== "comment" || !current) return;
  const id = current.id, text = e.target.value;
  clearTimeout(commentTimer);
  // Si le téléphone ferme l'appli en arrière-plan, on rouvrira cette fiche (le brouillon est gardé).
  try { localStorage.setItem("gfl.avisEnCours", JSON.stringify({ id, at: Date.now() })); } catch (x) {}
  commentTimer = setTimeout(() => {
    const p = S.places.find((x) => x.id === id);
    if (!p) return;
    setEdit(id, { commentDraft: text === (p.comment || "") ? null : text });
    // La fiche a pu être fermée ou remplacée entre-temps : on ne la « rouvre » pas.
    if (!current || current.id !== id) return;
    current = S.places.find((x) => x.id === id) || current;
    const st = $("#avisStatus"); if (st) st.outerHTML = avisStatus(current);
  }, 400);
});
$("#sheet").addEventListener("submit", (e) => {
  if (e.target.id === "classForm" && current) {
    e.preventDefault();
    const f = e.target, list = f.list.value;
    const patch = { list, cat: f.cat.value.trim() || current.cat, arr: list === "paris" ? +f.arr.value || null : null,
      city: list === "villes" ? f.city.value.trim() : "", prec: list === "paris" ? f.prec.value : "",
      kasher: f.kasher.checked, halal: f.halal.checked };
    if (list === "paris" && !patch.arr && f.arr.value !== "0") { toast("Choisis l'arrondissement"); return; }
    if (list === "villes" && !patch.city) { toast("Indique la ville"); return; }
    for (const k of Object.keys(patch)) if ((patch[k] || "") === (current[k] || "")) delete patch[k];
    if (patch.kasher === false && !current.kasher) delete patch.kasher;
    if (patch.halal === false && !current.halal) delete patch.halal;
    if (!Object.keys(patch).length) { f.hidden = true; return; }
    setEdit(current.id, patch); renderAll(); openSheet(current.id, true); toast("Classement mis à jour");
    shareFix(current.id, patch);
    return;
  }
  if (e.target.id !== "editInfo" || !current) return;
  e.preventDefault();
  // On ne garde que ce qui a changé, pour ne pas masquer les infos ajoutées plus tard.
  const patch = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, k === "price" ? +v : String(v).trim()]).filter(([k, v]) => v !== (current[k] || (k === "price" ? 0 : "")) && !(k === "hours" && !current.hours && v === ohTexte(current))));
  const telFaux = patch.phone && (/\p{L}/u.test(patch.phone) || patch.phone.replace(/\D/g, "").length < 8);
  const telErr = e.target.querySelector("#e-phone-err"); telErr.hidden = !telFaux;
  if (telFaux) { e.target.elements.phone.focus(); telErr.scrollIntoView({ block: "center" }); return; }
  for (const k of ["booking", "menu", "website", "source"]) if (k in patch) {
    const u = gfLien(patch[k]);
    if (u === null) { toast("Ce lien n'est pas valable : il doit ressembler à https://www.exemple.fr"); e.target.elements[k].focus(); return; }
    patch[k] = u;
  }
  if (!Object.keys(patch).length) { e.target.hidden = true; return; }
  if ("price" in patch) patch.priceSrc = "moi";
  setEdit(current.id, patch); renderAll(); openSheet(current.id, true);
  const envoi = $("#sheet .envoi-corr");
  toast(envoi ? "Modifié sur ton téléphone" : "Fiche mise à jour");
  envoi?.scrollIntoView({ block: "center" });
  shareFix(current.id, patch);
});

$("#sheet").addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.hasAttribute("data-close")) return fermerFiche();
  if (t.dataset.goto) { if (current) GF_FICHES.push({ id: current.id, y: $("#sheet").scrollTop }); openSheet(t.dataset.goto); return; }
  if (t.hasAttribute("data-voir-avis")) { $("#sheet .block.avis")?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
  if (!current) return;
  if (t.hasAttribute("data-want")) {
    const id = current.id, now = !current.want;
    setEdit(id, { want: now }); openSheet(id, true); renderPlusTard();
    if (now) window.mesure && mesure("envie_ajoutee");
    $("#sheet .want-btn")?.classList.add("pop");
    toast(now ? "Ajouté à tes envies" : "Retiré de tes envies");
    return;
  }
  if (t.hasAttribute("data-share")) return sharePlace(current);
  if (t.hasAttribute("data-copy")) {
    try { await navigator.clipboard.writeText(current.address); toast("Adresse copiée"); } catch { toast("Copie impossible, garde le doigt appuyé sur l'adresse"); }
    return;
  }
  if (t.hasAttribute("data-avis-save")) {
    // Le texte tapé n'est qu'un brouillon : c'est ce bouton qui le valide et l'envoie aux amis.
    const id = current.id, c = $("#comment"), badVideo = $('[data-avis-video][aria-invalid="true"]');
    if (badVideo) { badVideo.focus(); toast("Vérifie le lien de ta vidéo"); return; }
    clearTimeout(commentTimer);
    const texte = c ? c.value : avisTexte(current);
    if (!current.rating && !texte.trim() && !current.comment && !current.video) { toast("Donne une note ou écris un petit mot"); return; }
    const patch = {};
    if (texte !== (current.comment || "")) patch.comment = texte;
    if (current.commentDraft != null) patch.commentDraft = null;
    if (!current.tested && (current.rating || texte.trim())) patch.tested = true;
    setEdit(id, patch);
    window.AvisVocal?.oublier(id);
    try { localStorage.removeItem("gfl.avisEnCours"); } catch (e) {}
    openSheet(id, true); renderPlusTard();
    const acc = window.Account && window.Account.user, p = current;
    if (!acc) { toast("Avis enregistré sur ce téléphone"); return; }
    if (!window.Social || !window.Social.publishNow || p.hidden || p.fromFriend) { toast("Avis enregistré"); return; }
    toast("Avis enregistré. Envoi à tes amis…", "attente");
    await window.Social.publishNow();
    const etat = window.Social.avisEtat(id);
    toast(etat === "envoye" ? (p.comment && !p.shareComment ? "Avis enregistré, commentaire gardé privé" : "Avis enregistré, tes amis le voient")
      : etat === "pseudo" ? "Avis enregistré. Choisis un pseudo dans « Amis » pour le partager"
      : etat === "refuse" ? "Avis enregistré sur ton téléphone, mais il n'a pas pu être envoyé : modifie le texte"
      : etat === "erreur" || (etat === "envoi" && navigator.onLine) ? "Avis enregistré sur ton téléphone · il partira à tes amis un peu plus tard"
      : "Enregistré sur ton téléphone · partira à tes amis au retour du réseau");
    return;
  }
  if (t.hasAttribute("data-avis-del")) {
    const id = current.id, video = current.videoPhoto;
    if (!confirm("Supprimer ton avis (note, « testé » et commentaire) ? Tes amis ne le verront plus.")) return;
    clearTimeout(commentTimer);
    setEdit(id, { tested: false, rating: 0, comment: "", commentDraft: null, commentAvant: null, shareComment: undefined, collab: false, video: "", videoPhoto: "" }, ["commentDraft"]);
    try { localStorage.removeItem("gfl.avisEnCours"); } catch (e) {}
    openSheet(id, true); renderPlusTard();
    if (window.Account && window.Account.user && window.Social && window.Social.retirerAvis) {
      toast("Suppression de ton avis…", "attente");
      const parti = await window.Social.retirerAvis(id, video);
      toast(parti ? "Avis supprimé" : navigator.onLine ? "Avis supprimé ici · il sera retiré chez tes amis un peu plus tard" : "Avis supprimé ici · il sera retiré chez tes amis au retour du réseau");
    } else toast("Avis supprimé");
    return;
  }
  if (t.dataset.rate) {
    const n = +t.dataset.rate;
    const next = current.rating === n ? 0 : n;
    // Une note veut dire qu'on y est allé.
    setEdit(current.id, next && !current.tested ? { rating: next, tested: true } : { rating: next }); openSheet(current.id, true); renderPlusTard();
    $$("#sheet .star.on").forEach((st, i) => { st.style.animationDelay = `${i * 40}ms`; st.classList.add("pop"); });
    return;
  }
  if (t.hasAttribute("data-editinfo")) { const f = $("#editInfo"); f.hidden = !f.hidden; if (!f.hidden) f.querySelector("input").focus(); return; }
  if (t.hasAttribute("data-canceledit")) { $("#editInfo").hidden = true; return; }
  if (t.hasAttribute("data-classify")) { const f = $("#classForm"); f.hidden = !f.hidden; return; }
  if (t.hasAttribute("data-cancelclass")) { $("#classForm").hidden = true; return; }
  if (t.hasAttribute("data-tested")) {
    const id = current.id;
    toggleTested(id, null);
    openSheet(id, true); renderPlusTard();
    $("#sheet .check.big")?.classList.add("pop");
    if (current && current.tested && !current.rating) $("#sheet .avis-step .stars")?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  if (t.hasAttribute("data-publish")) {
    const avant = t.textContent; t.disabled = true; t.classList.add("busy"); t.textContent = "Publication…";
    await publishPlace(current.id);
    t.disabled = false; t.classList.remove("busy"); t.textContent = avant;
    return;
  }
  if (t.hasAttribute("data-valide")) { const id = current.id; current.valide = true; publishFix(id, { valide: true }); openSheet(id, true); return; }
  if (t.hasAttribute("data-edit")) { const id = current.id; closeSheet(); editPlace(id); return; }
  if (t.hasAttribute("data-remove")) {
    if (t.dataset.confirm) {
      if (Date.now() - t.dataset.confirm < 700) return; // double toucher : ce n'est pas une confirmation
      const id = current.id, name = current.name;
      const mine = store.get("custom", []).find((c) => c.id === id);
      // Supprimée pour tous avec la clé de publication ; sinon seulement sur ce téléphone.
      let masquees = null;
      if (mine && !mine.published) { store.set("custom", store.get("custom", []).filter((c) => c.id !== id)); forgetCustom([id]); }
      else {
        // La même adresse rangée dans une autre liste (version Précieuses) se masque avec elle. Seulement chez soi :
        // une suppression publiée pour tous ne touche que la fiche choisie.
        const jumelles = store.get("ghToken", "") ? [] : S.places.filter((o) => o.id !== id && gfCle(o) === gfCle(current) && gfCityOf(o) === gfCityOf(current)).map((o) => o.id);
        masquees = [id, ...jumelles];
        for (const x of masquees) setEdit(x, { removed: true });
      }
      if (store.get("ghToken", "") && (!mine || mine.published)) publishFix(id, { removed: true });
      // « supprimé » seulement quand c'est vrai : sa propre adresse jamais publiée, ou la clé de publication.
      const vrai = store.get("ghToken", "") || (mine && !mine.published);
      rebuild(); closeSheet(); renderAll();
      const annuler = !vrai && masquees ? () => { for (const x of masquees) setEdit(x, { removed: false }); rebuild(); renderAll(); toast(`${gfNomCourt(name)} réaffichée`); } : null;
      toast(`${gfNomCourt(name)} ${vrai ? "supprimé" : "masquée chez toi"}`, annuler);
    } else { t.dataset.confirm = Date.now(); t.textContent = "Touche encore pour confirmer"; }
  }
});
$("#backdrop").addEventListener("click", fermerFiche);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fermerFiche(); });

// Coche « déjà testé » : animée sur place, puis la liste se met à jour.
function toggleTested(id, btn) {
  const p = S.places.find((x) => x.id === id);
  if (!p) return;
  const now = !p.tested;
  setEdit(id, { tested: now });
  if (now) window.mesure && mesure("adresse_testee");
  for (const b of $$(`.check[data-check="${CSS.escape(id)}"]`)) {
    b.classList.toggle("on", now); b.setAttribute("aria-pressed", now);
    b.closest(".row")?.classList.toggle("is-done", now);
  }
  if (btn) { btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop"); }
  try { navigator.vibrate?.(12); } catch { /* pas de vibration */ }
  toast(now ? `${gfNomCourt(p.name)} : testé` : `${gfNomCourt(p.name)} : pas encore testé`);
  if (S.fav.paris || S.fav.precieuses) setTimeout(renderAll, 450);
  else if (map) refreshMarkers();
}
const headerBottom = () => $(".top").getBoundingClientRect().bottom;

// Erreurs réseau : le même message partout, qui dit quoi faire.
const PAS_CONNEXION = "Pas de connexion. Vérifie ton Wi-Fi ou tes données, puis réessaie.";
const gfSansReseau = (e) => !navigator.onLine || /failed to fetch|load failed|networkerror|network request failed|connection error/i.test((e && (e.message || e)) + "");
// Blocs gris pendant qu'une liste arrive du réseau (lus « Chargement » par VoiceOver).
const gfSquelette = (n = 4, texte = "Chargement…") => `<div class="squelette" role="status"><span class="sr">${texte}</span>${'<div class="sq" aria-hidden="true"><i></i><span><b></b><b></b></span></div>'.repeat(n)}</div>`;

let toastTimer;
// action : une fonction (bouton « Annuler »), { retry: fn } (bouton « Réessayer ») ou "attente" (envoi en cours :
// le message reste jusqu'au résultat, qui le remplace).
function toast(msg, action) {
  const retry = action && action.retry, annuler = typeof action === "function" ? action : null, attente = action === "attente";
  // « … À compléter » : un toucher sur le message y mène.
  const vers = !window.GF_FENETRE && msg.includes("À compléter");
  const t = $("#toast"); t.hidden = false; t.textContent = vers ? `${msg} · Voir ›` : msg; // visible d'abord : le lecteur d'écran l'annonce
  t.style.cursor = vers ? "pointer" : "";
  t.onclick = vers ? () => { t.hidden = true; voirAttente(); } : null;
  if (annuler || retry) {
    const b = document.createElement("button"); b.type = "button"; b.className = "toast-annuler"; b.textContent = retry ? "Réessayer" : "Annuler";
    b.onclick = () => { t.hidden = true; (retry || annuler)(); };
    t.append(" ", b);
  }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), attente ? 60000 : annuler || retry ? 7000 : vers ? 5000 : msg.length > 40 ? 4000 : 2600);
}
function voirAttente() {
  closeSheet();
  if (S.view !== "ajouter") { location.hash = "ajouter"; show("ajouter"); }
  setTimeout(() => $("#listPending").scrollIntoView({ block: "center" }), 80);
}

// ---------- Navigation ----------
const VIEWS = {
  accueil: ["Bonjour", "Cozy Spots"],
  paris: ["Paris intra-muros", "Paris"],
  carte: ["Toutes les adresses", "La carte"],
  precieuses: ["Liste d'exception", "Les Précieuses"],
  villes: ["Hors de Paris", "Autres villes"],
  ajouter: ["Nouvelle adresse", "Ajouter"],
};
// Sans compte (appli des stores) : sous « Ajouter », on invite à créer son compte pour garder ses adresses partout.
function addNote() {
  const n = $("#addNote"), A = window.Account; if (!n) return;
  if (A && A.guest && !A.user) n.innerHTML = `Tes adresses restent sur ce téléphone. Avec un compte gratuit, tu les retrouves sur tous tes appareils, même si tu changes de téléphone, et tes amis les voient.<span class="row-actions" style="display:flex;justify-content:center;margin-top:8px"><button class="btn" type="button" data-signin>Créer mon compte gratuit</button></span>`;
  else n.textContent = A && A.user ? "Ce que tu ajoutes ici est gardé sur ton compte." : "Ce que tu ajoutes ici est gardé sur ce téléphone.";
}
// Hauteur de l'en-tête, pour que les sauts (fiche, arrondissements) s'arrêtent dessous et pas derrière.
function gfHeadH() { document.documentElement.style.setProperty("--head-h", `${Math.round($(".top").offsetHeight)}px`); }
function show(view) {
  if (view === "ajouter") addNote();
  // Nouvel accueil : Précieuses et Mes listes s'ouvrent dans l'accueil.
  const gf = typeof gfRoute === "function" && gfRoute(view);
  if (gf || !VIEWS[view]) view = "accueil";
  S.view = view; S.shown = true;
  for (const v of $$(".view")) v.hidden = v.dataset.view !== view;
  for (const a of $$(".tabs a")) a.classList.toggle("on", a.dataset.tab === view);
  $("#viewKicker").textContent = view === "accueil" ? greeting() : VIEWS[view][0];
  $("#viewTitle").textContent = VIEWS[view][1];
  titreAjouter();
  $("#searchWrap").hidden = view === "carte" || view === "ajouter";
  closeSheet();
  if (view !== "carte" && typeof stopWatch === "function") stopWatch();
  if (view === "carte") initMap();
  if (typeof gfBody === "function") { if (view === "accueil") renderHome(); else gfBody(); }
  gfHeadH();
  window.scrollTo(0, 0);
  // « Mes listes » s'ouvre sur son titre, sinon son contenu reste caché sous la photo (tous les écrans, iPad compris).
  if (gf && S.view === "accueil" && location.hash === "#envies") $("#home .list-h")?.scrollIntoView({ block: "start" });
}
// En haut de l'écran : « Modifier l'adresse » tant que le formulaire modifie une fiche (bouton Annuler visible).
function titreAjouter() {
  if (S.view !== "ajouter") return;
  const modif = !$("#fCancel").hidden;
  $("#viewKicker").textContent = modif ? "Ton adresse" : VIEWS.ajouter[0];
  $("#viewTitle").textContent = modif ? "Modifier l'adresse" : VIEWS.ajouter[1];
  gfHeadH();
}
window.addEventListener("hashchange", () => show(location.hash.slice(1)));

/* Onglets du bas : on réagit au doigt nous-mêmes au lieu d'attendre le « clic » du lien.
   Dans l'appli iPhone, le toucher sur Précieuses / Carte / Mes listes n'arrivait plus jusqu'au lien
   (signalé le 21/12/2026) : on prend le doigt levé dans la barre et on change d'écran directement.
   Si quelque chose d'invisible recouvrait la barre, l'élément touché est envoyé à la mesure (« onglet_bloque »)
   pour trouver la cause. Une fiche ou une fenêtre vraiment ouverte au-dessus garde la priorité. */
(function () {
  const nav = $(".tabs");
  if (!nav) return;
  let start = null, dernier = 0;
  const go = (tab) => {
    if (location.hash.slice(1) === tab) show(tab); else location.hash = tab;
  };
  const dedans = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  const decrit = (el) => el ? (el.tagName || "").toLowerCase() + (el.id ? "#" + el.id : "") + (typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : "") : "rien";
  const PAR_DESSUS = ".sheet,.sheet-backdrop,.note-view,.ac-ov,.cpt-ov,.gt-ov,dialog,[role=dialog]";
  document.addEventListener("touchstart", (e) => {
    const t = e.touches && e.touches.length === 1 && e.touches[0];
    // Doigt posé sur une fiche ou une fenêtre (ex. maintenir « Supprimer ») : même si elle se ferme avant qu'il se lève,
    // ce n'est pas un toucher d'onglet.
    const dessus = e.target && e.target.closest && e.target.closest(PAR_DESSUS);
    start = t && !dessus && dedans(nav.getBoundingClientRect(), t.clientX, t.clientY) ? { x: t.clientX, y: t.clientY } : null;
  }, { capture: true, passive: true });
  document.addEventListener("touchend", (e) => {
    const s = start; start = null;
    const t = s && e.changedTouches && e.changedTouches[0];
    if (!t || Math.abs(t.clientX - s.x) > 12 || Math.abs(t.clientY - s.y) > 12) return;
    if (!dedans(nav.getBoundingClientRect(), t.clientX, t.clientY)) return;
    const a = [...nav.querySelectorAll("a[data-tab]")].find((x) => { const r = x.getBoundingClientRect(); return t.clientX >= r.left && t.clientX <= r.right; });
    if (!a) return;
    const touche = document.elementFromPoint(t.clientX, t.clientY);
    if (!nav.contains(touche)) {
      if (touche && touche.closest && touche.closest(PAR_DESSUS)) return; // une fiche ou une fenêtre est ouverte par-dessus
      if (window.mesure) window.mesure("onglet_bloque", { onglet: a.dataset.tab, cible: decrit(touche) });
    }
    if (e.cancelable) e.preventDefault(); // pas de second « clic » derrière
    dernier = Date.now();
    go(a.dataset.tab);
  }, { capture: true, passive: false });
  nav.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-tab]");
    if (!a) return;
    e.preventDefault();
    if (Date.now() - dernier < 700) return; // déjà fait au doigt levé
    go(a.dataset.tab);
  });
})();

$("#search").addEventListener("input", (e) => { S.q = e.target.value; renderParis(); renderPrec(); renderVilles(); if (window.renderHome) renderHome(); });

document.addEventListener("click", (e) => {
  const chk = e.target.closest(".check[data-check]");
  if (chk) return toggleTested(chk.dataset.check, chk);
  const row = e.target.closest(".row-main[data-id]");
  if (row) return openSheet(row.dataset.id);
  const city = e.target.closest(".univ[data-city]");
  if (city) { S.city = city.dataset.city; renderVilles(); return; }
  const univ = e.target.closest(".univ[data-univ]");
  if (univ) { S.univ = univ.dataset.univ; store.set("univ", S.univ); renderPrec(); return; }
  const mini = e.target.closest(".mini[data-arr]");
  if (mini) {
    const n = +mini.dataset.arr || null;
    S.arr = S.arr === n ? null : n;
    renderParis();
    const top = $("#listParis").getBoundingClientRect().top + scrollY - headerBottom() - 70;
    if (scrollY > top) window.scrollTo({ top, behavior: "smooth" });
    return;
  }
  const chip = e.target.closest(".chip");
  if (chip) {
    const list = chip.parentNode.id === "chipsParis" ? "paris" : "precieuses";
    S.cat[list] = chip.dataset.cat || null;
    list === "paris" ? renderParis() : renderPrec();
    return;
  }
  const g = e.target.closest("[data-group]");
  if (g) { S.group = g.dataset.group; store.set("group", S.group); renderParis(); }
});
const FAV_STEPS = [["", "Tous les lieux"], ["done", "Déjà testés"], ["todo", "Pas encore testés"], ["want", "Mes envies"]];
for (const [btn, list] of [["#priceParis", "paris"], ["#pricePrec", "precieuses"]]) {
  $(btn).addEventListener("click", (e) => setPrice(list, (S.price[list] + 1) % PRICES.length));
}
for (const [btn, list, d] of [["#kasherParis", "paris", "kasher"], ["#halalParis", "paris", "halal"], ["#kasherPrec", "precieuses", "kasher"], ["#halalPrec", "precieuses", "halal"]]) {
  $(btn).addEventListener("click", () => setDiet(list, S.diet[list] === d ? "" : d));
}
function setDiet(list, d) {
  S.diet[list] = d;
  const sfx = list === "paris" ? "Paris" : "Prec";
  for (const k of ["kasher", "halal"]) $(`#${k}${sfx}`).setAttribute("aria-pressed", d === k);
  list === "paris" ? renderParis() : renderPrec();
}
function setPrice(list, n) {
  S.price[list] = n;
  const b = $(list === "paris" ? "#priceParis" : "#pricePrec");
  b.textContent = PRICES[n]; b.setAttribute("aria-pressed", n > 0);
  list === "paris" ? renderParis() : renderPrec();
}
for (const [btn, list] of [["#favParis", "paris"], ["#favPrec", "precieuses"]]) {
  $(btn).addEventListener("click", (e) => {
    const i = (FAV_STEPS.findIndex(([k]) => k === S.fav[list]) + 1) % FAV_STEPS.length;
    S.fav[list] = FAV_STEPS[i][0];
    e.currentTarget.textContent = FAV_STEPS[i][1];
    e.currentTarget.setAttribute("aria-pressed", i > 0);
    list === "paris" ? renderParis() : renderPrec();
  });
}

// ---------- Carte ----------
let map, cluster;
const markers = new Map();
// La carte commence sous le bandeau du haut, recalculé dès que sa taille change (titre, mise à jour, rotation).
const setMapTop = () => { if (S.view !== "carte") return; const top = $(".top").getBoundingClientRect().bottom; if (top > 0) document.documentElement.style.setProperty("--map-top", `${Math.round(top)}px`); if (typeof map !== "undefined" && map) map.invalidateSize(); };
if (window.ResizeObserver) new ResizeObserver(setMapTop).observe($(".top"));
addEventListener("resize", setMapTop);
// Les outils de la carte (≈ 300 Ko) ne sont chargés qu'au premier besoin : l'appli s'ouvre plus vite.
let mapLibs = null;
function loadMapLibs() {
  if (window.L && window.L.markerClusterGroup) return Promise.resolve();
  if (!mapLibs) {
    const add = (src) => new Promise((ok, ko) => { const el = document.createElement("script"); el.src = src; el.onload = ok; el.onerror = ko; document.head.appendChild(el); });
    mapLibs = add("vendor/leaflet/leaflet.js")
      .then(() => Promise.all([add("vendor/markercluster/leaflet.markercluster.js"), add("vendor/protomaps/protomaps-leaflet.js").catch(() => {})]))
      .catch((e) => { mapLibs = null; throw e; });
  }
  return mapLibs;
}
// Plans de ville faits maison (données OpenStreetMap), sans clé ni service extérieur :
// - tiles/<ville>.pmtiles : plan vectoriel hébergé sur le site (voir deploy.yml), dessiné par le téléphone ;
// - « images » : le même plan déjà dessiné (scripts/plan_images.cjs) et livré DANS l'appli, affiché tout de suite même
//   hors connexion. { zoom: [x0, y0, x1, y1] } = les cases fournies. De plus près (zoom 16+), le plan vectoriel prend la suite.
// Avant, le fond venait de CARTO : depuis le 25/09/2026 ses images sans clé n'affichent plus que « API KEY REQUIRED »,
// et la carte restait vide le temps que le plan vectoriel arrive par-dessus (signalé le 02/01/2027).
const GF_PLANS = {
  paris: { zone: [2.15, 48.76, 2.55, 48.95], images: { 11: [1036, 704, 1038, 705], 12: [2073, 1408, 2076, 1410], 13: [4146, 2816, 4152, 2820], 14: [8292, 5632, 8304, 5640], 15: [16584, 11264, 16609, 11280] } },
  newyork: { zone: [-74.05, 40.56, -73.8, 40.85] },
};
const GF_PLAN_MIN = 11, GF_IMG_MAX = 15;
const gfImgUrl = (ville, z, x, y) => `images/plan/${ville}/${z}/${x}/${y}.webp`;
// La case c (x, y, z) est-elle couverte par les images de ce plan ? Au-delà du zoom 15, on regarde la case du zoom 15 agrandie.
function gfDansImages(plan, c) {
  const z = Math.min(c.z, GF_IMG_MAX), r = plan.images && plan.images[z], k = 2 ** (c.z - z);
  if (!r) return false;
  const x = Math.floor(c.x / k), y = Math.floor(c.y / k);
  return x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3];
}
// La case touche-t-elle la zone du plan vectoriel ?
function gfDansZone(plan, c) {
  const n = 2 ** c.z, [o, s, e, no] = plan.zone;
  const X = (lng) => (lng + 180) / 360 * n, Y = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n;
  return c.z >= GF_PLAN_MIN && c.x + 1 > X(o) && c.x < X(e) && c.y + 1 > Y(no) && c.y < Y(s);
}
// Ne demander à un calque que les cases utiles.
function gfLimiter(calque, garde) { const base = calque._isValidTile; calque._isValidTile = function (c) { return base.call(this, c) && garde(c); }; return calque; }

function initMap() {
  if (!map && !(window.L && window.L.markerClusterGroup)) {
    return loadMapLibs().then(() => { if (!map) initMap(); }, () => { $("#geoStatus").hidden = false; $("#geoStatus").textContent = "Carte indisponible hors connexion"; });
  }
  setMapTop(); requestAnimationFrame(setMapTop); setTimeout(setMapTop, 300);
  if (map) { map.invalidateSize(); gfCarteVille(); setTimeout(() => map.invalidateSize(), 50); if (typeof autoLocateOnMap === "function") autoLocateOnMap(); if (!geoDone) { geoDone = true; geocodeMissing(); } return; }
  if (!window.L) { $("#geoStatus").hidden = false; $("#geoStatus").textContent = "Carte indisponible hors connexion"; return; }
  // Bulle ouverte pendant que la carte glisse encore : Leaflet arrête le glissement, ce qui redessine les points et peut
  // fermer cette bulle ; il plantait ensuite en cherchant sa carte. On arrête le glissement d'abord, puis on vérifie.
  if (!L.Popup.prototype.gfSure) {
    const place = L.Popup.prototype._adjustPan;
    L.Popup.include({ gfSure: true, _adjustPan() { if (this._map && this._map._panAnim) this._map._panAnim.stop(); if (this._map) place.call(this); } });
  }
  map = L.map("map", { zoomControl: false, attributionControl: true });
  // Position déjà connue : la carte naît directement autour de moi (sans passer par le centre de Paris,
  // dont les tuiles auraient été téléchargées pour rien), avec la vue que gfPrechaufferCarte a préparée.
  const me = typeof geoOk === "function" && geoOk() && !geoOff() && !geoDenied && S.me && isFresh(S.me) && gfMapVille() === "paris" ? S.me : null;
  const taille = map.getSize(), vue = me && gfVueMoi(me, gfPtsCarte(), taille.x, taille.y);
  if (vue) mapCentered = true;
  map.setView(vue ? vue.c : [48.8606, 2.3425], vue ? vue.z : 13);
  // Fond de carte clair et lisible, même en mode sombre. Trois étages :
  // 1. le reste du monde (Esri, puis OpenStreetMap si Esri ne répond pas), jamais demandé là où l'appli a ses images ;
  // 2. les images du plan livrées avec l'appli ; 3. le plan vectoriel, de près et autour des images.
  const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', plans = Object.entries(GF_PLANS);
  const BASEMAPS = [
    ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", { attribution: "Tiles &copy; Esri" }],
    ["https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: OSM, referrerPolicy: "strict-origin-when-cross-origin" }],
  ];
  // OpenStreetMap refuse les applis installées (aucun « Referer ») : ses images diraient « Access blocked ».
  if (window.GF_NATIVE) BASEMAPS.pop();
  const sansImages = (c) => !plans.some(([, p]) => gfDansImages(p, c));
  let base = 0, layer = null, loaded = false;
  const vecteurs = {};
  const useBase = (i) => {
    if (layer) map.removeLayer(layer);
    base = i; loaded = false;
    const [url, opts] = BASEMAPS[i];
    let errors = 0, timer = 0;
    layer = gfLimiter(L.tileLayer(url, { maxZoom: 19, zIndex: 1, ...opts }), sansImages);
    layer.on("tileload", () => { loaded = true; if (sansFond) { sansFond = false; $("#geoStatus").hidden = true; } });
    layer.on("tileerror", () => {
      if (loaded || ++errors !== 3) return;
      if (base + 1 < BASEMAPS.length) useBase(base + 1);
      // Aucun fond ne vient (mode avion) et aucun plan : on le dit au lieu de laisser une carte vide.
      else if (!Object.keys(vecteurs).length) { sansFond = true; direSansFond(); }
    });
    // Le délai part à la première image demandée : au milieu de Paris, il n'y en a aucune.
    layer.on("tileloadstart", () => { timer = timer || setTimeout(() => { if (!loaded && base === i && base + 1 < BASEMAPS.length) useBase(base + 1); }, 5000); });
    layer.addTo(map);
  };
  useBase(0);
  const credit = `${OSM} · <a href="https://protomaps.com">Protomaps</a>`;
  for (const [ville, p] of plans) if (p.images) gfLimiter(L.tileLayer(gfImgUrl(ville, "{z}", "{x}", "{y}"), { minZoom: GF_PLAN_MIN, maxNativeZoom: GF_IMG_MAX, maxZoom: 19, zIndex: 2, className: "gf-plan", attribution: credit }), (c) => gfDansImages(p, c)).addTo(map);
  map.createPane("plan").style.zIndex = 250;
  const chargerPlan = (ville) => { const p = GF_PLANS[ville], url = `tiles/${ville}.pmtiles`; return fetch(url, { method: "HEAD" }).then((r) => {
    if (!r.ok || !window.protomapsL || vecteurs[ville]) return;
    // Là où une image existe (zoom 15 et moins), le redessiner ferait ramer le téléphone 1 à 2 s pour rien.
    vecteurs[ville] = gfLimiter(protomapsL.leafletLayer({ url, flavor: "light", lang: "fr", maxDataZoom: 15, pane: "plan", attribution: credit }),
      (c) => gfDansZone(p, c) && !(c.z <= GF_IMG_MAX && gfDansImages(p, c))).addTo(map);
  }).catch(() => {}); };
  for (const [ville] of plans) chargerPlan(ville);
  // Réseau revenu : le fond, le plan de Paris et les repères manquants sont redemandés tout de suite.
  addEventListener("online", () => {
    if (!loaded) useBase(0); else layer.redraw();
    for (const [ville] of plans) if (vecteurs[ville]) vecteurs[ville].redraw(); else chargerPlan(ville);
    sansFond = false; $("#geoStatus").hidden = true;
    geocodeMissing();
  });
  setTimeout(() => map.invalidateSize(), 300);
  cluster = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 42, disableClusteringAtZoom: 16 });
  map.addLayer(cluster);
  map.on("zoomend moveend", scheduleLabels);
  map.on("moveend", carteVide);
  cluster.on("animationend", scheduleLabels);
  map.on("layeradd", scheduleLabels); // points qui apparaissent en faisant glisser la carte
  // Glisser la carte arrête le mode « Me guider » (comme dans Plans).
  map.on("dragstart", () => { if (typeof RT !== "undefined" && RT.follow) { RT.follow = false; renderRouteCard(); } });
  map.on("popupopen", (e) => {
    const b = e.popup.getElement().querySelector("[data-open]");
    if (b) b.onclick = () => openSheet(b.dataset.open);
    const r = e.popup.getElement().querySelector("[data-route]");
    if (r) r.onclick = () => { map.closePopup(); showRoute(r.dataset.route); };
  });
  if (typeof showMe === "function") showMe();
  if (typeof autoLocateOnMap === "function") autoLocateOnMap();
  initTraficLayer();
  fillMapCats();
  refreshMarkers();
  gfCarteVille();
  geoDone = true; geocodeMissing();
}
let geoDone = false;
// La carte n'a pas pu se préparer hors connexion : on réessaie quand le réseau revient.
addEventListener("online", () => { if (!map && S.view === "carte") { $("#geoStatus").hidden = true; initMap(); } });
// Calque « trafic en direct » (routes colorées selon les bouchons), seulement si la fonction trafic a sa clé.
function initTraficLayer(tries = 0) {
  const btn = $("#traficBtn");
  if (!btn) return;
  if (typeof AVIS === "undefined" || !AVIS.url) { if (tries < 5) setTimeout(() => initTraficLayer(tries + 1), 3000); return; }
  fetch(`${AVIS.url}/functions/v1/trafic?z=0&x=0&y=0`).then((r) => {
    if (r.status !== 400) return;
    btn.hidden = false;
    let layer = null;
    btn.onclick = () => {
      if (layer) { map.removeLayer(layer); layer = null; btn.classList.remove("on"); return; }
      if (!map.getPane("trafic")) map.createPane("trafic").style.zIndex = 260;
      layer = L.tileLayer(`${AVIS.url}/functions/v1/trafic?z={z}&x={x}&y={y}`, { maxZoom: 19, maxNativeZoom: 18, minZoom: 6, opacity: 0.85, pane: "trafic", attribution: "Trafic &copy; TomTom" }).addTo(map);
      btn.classList.add("on"); toast("Trafic en direct : vert = fluide, orange = ralenti, rouge = bouchons");
    };
  }).catch(() => {});
}

// La carte suit la ville choisie à l'accueil (Paris par défaut) : premier bouton, lieux affichés et cadrage.
const gfMapVille = () => (typeof gfCity === "function" ? gfCity().id : "paris");
// v : la ville de la carte, calculée une fois par passage (gfMapVille relit toutes les adresses : la redemander
// pour chaque lieu rendait l'ouverture de la carte lente, ~0,5 s sur un téléphone).
function gfMapListe(p, v = gfMapVille()) {
  if (S.mapList === "all") return p.list !== "pending";
  if (v === "paris") return p.list === S.mapList;
  if (p.list === "pending" || gfCityOf(p) !== v) return false;
  return S.mapList === "paris" || (S.mapList === "precieuses" ? gfIsPrec(p) : p.list === S.mapList);
}
// Fermé définitivement : pas d'épingle non plus, sauf dans tes testés ou envies (comme les listes, voir filtered).
const gfFerme = (p) => !!p.closed && !p.tested && !p.want;
// Les adresses que la carte affiche (liste et ville choisies), sans attendre que les points soient posés.
function gfPtsCarte() {
  const v = gfMapVille();
  return S.places.filter((p) => p.lat && p.list !== "pending" && !gfFerme(p) && gfMapListe(p, v)).map((p) => L.latLng(p.lat, p.lng));
}
// Vue d'ouverture autour de moi (carte de w × h px). S'il y a une adresse près de moi : ma position au zoom 15.
// Sinon (ex. à Vincennes, sans adresse autour) : ma position ET les 3 adresses les plus proches, plutôt qu'une
// carte vide avec « Aucune adresse ici ». Aucune adresse à moins de 30 km : null (la carte reste sur la ville).
// Sans carte créée (calcul à la main), pour que le fond puisse être téléchargé d'avance (gfPrechaufferCarte).
function gfVueMoi(me, pts, w, h) {
  const moi = L.latLng(me.lat, me.lng), crs = L.CRS.EPSG3857;
  const proches = pts.filter((x) => moi.distanceTo(x) < 30000).sort((a, b) => moi.distanceTo(a) - moi.distanceTo(b));
  if (!proches.length) return null;
  // Mêmes marges que « Voir les adresses les plus proches » : 30 px sur les côtés, 170 en haut (filtres), 100 en bas (onglets).
  const px = (ll, z) => crs.latLngToPoint(ll, z);
  const a = px(moi, 15), b = px(proches[0], 15);
  if (Math.abs(b.x - a.x) < w / 2 - 30 && b.y - a.y > 170 - h / 2 && b.y - a.y < h / 2 - 100) return { c: moi, z: 15 };
  const zone = L.latLngBounds([moi, ...proches.slice(0, 3)]);
  for (let z = 15; z >= 9; z--) {
    const nw = px(zone.getNorthWest(), z), se = px(zone.getSouthEast(), z);
    if (se.x - nw.x <= w - 60 && se.y - nw.y <= h - 270) {
      // La zone utile est décalée de 35 px vers le bas (170 en haut, 100 en bas) : le centre de la carte remonte d'autant.
      return { c: crs.pointToLatLng(L.point((nw.x + se.x) / 2, (nw.y + se.y) / 2 - 35), z), z };
    }
  }
  return { c: moi, z: 15 };
}
let gfVilleCadree = "paris"; // la carte naît sur Paris
function gfCarteVille() {
  const v = gfMapVille();
  if (!map || v === gfVilleCadree) return;
  gfVilleCadree = v;
  $('#mapLists [data-list="paris"]').textContent = v === "paris" ? "Paris" : gfCity().name;
  fillMapCats(); refreshMarkers();
  if (v === "paris") { map.setView([48.8606, 2.3425], 13); return; }
  const c = gfMapCentre();
  if (!c) return;
  const pts = S.places.filter((p) => p.lat && p.list !== "pending" && gfCityOf(p) === v && c.distanceTo([p.lat, p.lng]) < 30000).map((p) => [p.lat, p.lng]);
  if (!pts.length) { map.setView(c, 12); return; }
  map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [30, 170], paddingBottomRight: [30, 100], maxZoom: 15, animate: false });
}
// Milieu des adresses de la ville affichée (médiane : une adresse mal placée ne déplace pas la carte).
function gfMapCentre() {
  const v = gfMapVille(), P = S.places.filter((p) => p.lat && p.list !== "pending" && gfCityOf(p) === v);
  if (!P.length) return null;
  const med = (k) => P.map((p) => p[k]).sort((a, b) => a - b)[P.length >> 1];
  return L.latLng(med("lat"), med("lng"));
}

function fillMapCats() {
  const v = gfMapVille(), cats = [...new Set(S.places.filter((p) => gfMapListe(p, v)).map((p) => p.cat))].sort((a, b) => String(a).localeCompare(String(b), "fr"));
  if (!cats.includes(S.mapCat)) S.mapCat = "";
  $("#mapCat").innerHTML = `<option value="">Tous les types</option>` + cats.map((c) => `<option ${c === S.mapCat ? "selected" : ""}>${esc(c)}</option>`).join("");
}

function markerFor(p) {
  // Le nom du lieu est écrit à côté du point ; il n'apparaît qu'une fois la carte assez zoomée (voir layoutLabels).
  const icon = L.divIcon({ className: "pin-wrap", html: `<div class="pin ${p.tested ? "done" : ""} ${p.mark ? "star" : ""}" style="--pc:${catVar(p.cat)}"></div><span class="pin-lbl" style="--pc:${catVar(p.cat)}"><b>${p.tested ? '<i class="pl-ok" aria-hidden="true">✓</i>' : ""}${esc(p.name)}</b>${p.cat ? `<small>${esc(gfLblCat(p))}</small>` : ""}</span>`, iconSize: [20, 20], iconAnchor: [10, 10], popupAnchor: [0, -10] });
  const m = L.marker([p.lat, p.lng], { icon, title: p.name });
  const html = `<div class="pop-name">${esc(p.name)}</div><div class="pop-meta">${esc(p.cat)}${p.arr ? " · " + arrLabel(p.arr) : ""} ${p.tested ? "· testé" : ""} ${esc(p.mark || "")}</div><div class="pop-actions"><button class="pop-btn" data-open="${esc(p.id)}">Voir la fiche</button><button class="pop-btn alt" data-route="${esc(p.id)}">Itinéraire</button></div>`;
  // Leaflet ne voit pas les filtres posés sur la carte : à l'ouverture, on mesure la place qu'ils prennent
  // (puces d'amis comprises) et la barre du bas, pour que la bulle entière reste dessous.
  m.bindPopup(() => {
    const o = m.getPopup().options, r = map.getContainer().getBoundingClientRect();
    const ui = $("#view-carte .map-ui").getBoundingClientRect(), tabs = $(".tabs").getBoundingClientRect();
    o.autoPanPaddingTopLeft = L.point(10, Math.max(10, ui.bottom - r.top + 10));
    o.autoPanPaddingBottomRight = L.point(10, Math.max(10, tabs.top > r.top + r.height / 2 ? r.bottom - tabs.top + 10 : 10));
    return html;
  });
  return m;
}

function refreshMarkers() {
  if (!map) return;
  cluster.clearLayers(); markers.clear();
  const ms = [];
  const fm = window.Social && window.Social.mapMatch, v = gfMapVille();
  for (const p of S.places) {
    if (!p.lat || p.list === "pending" || gfFerme(p)) continue;
    const f = fm ? fm(p) : null;
    if (f === false) continue;
    if (f === null) {
    if (!gfMapListe(p, v)) continue;
    if (S.mapCat && p.cat !== S.mapCat) continue;
    if (window.Social && !window.Social.match(p)) continue;
    }
    const m = markerFor(p); markers.set(p.id, m); ms.push(m);
  }
  cluster.addLayers(ms);
  scheduleLabels();
  carteVide();
}
// Rien à voir dans la zone affichée (ex. « Brunch » avec la carte zoomée ailleurs) : on le dit, et on propose d'y aller.
function carteVide() {
  if (!map) return;
  let box = $("#mapVide");
  if (!box) {
    box = document.createElement("div"); box.id = "mapVide"; box.className = "map-vide"; box.setAttribute("role", "status");
    box.innerHTML = `<b></b><button type="button" class="btn primary"></button>`;
    $("#view-carte").appendChild(box);
    box.querySelector("button").onclick = recadrer;
  }
  const zone = map.getBounds(), tous = [...markers.values()];
  box.hidden = tous.some((m) => zone.contains(m.getLatLng()));
  // Une ville sans aucune sortie (ou Précieuse) : on le dit avec son nom.
  const v = gfMapVille(), sansRien = !tous.length && v !== "paris" && (S.mapList === "sorties" || S.mapList === "precieuses") && !S.places.some((p) => p.lat && gfMapListe(p, v));
  box.querySelector("b").textContent = tous.length ? "Aucune adresse dans cette zone" : sansRien ? `Pas encore de ${S.mapList === "sorties" ? "sorties" : "Précieuses"} à ${gfCity().name}` : "Aucune adresse avec ce filtre";
  const b = box.querySelector("button");
  b.hidden = !tous.length; b.textContent = tous.length > 1 ? "Voir les adresses les plus proches" : "Voir l'adresse";
}
// L'adresse la plus proche du centre et ses voisines à moins de 30 km (pas un zoom arrière jusqu'à New York).
function recadrer() {
  const c = map.getCenter(), pts = [...markers.values()].map((m) => m.getLatLng()).sort((a, b) => c.distanceTo(a) - c.distanceTo(b));
  if (!pts.length) return;
  map.fitBounds(L.latLngBounds(pts.filter((x) => pts[0].distanceTo(x) < 30000)), { paddingTopLeft: [30, 170], paddingBottomRight: [30, 100], maxZoom: 16 });
}

// Noms des lieux à côté des points : à partir du zoom LABEL_ZOOM, et sans qu'ils se chevauchent
// (en cas de collision, on garde d'abord les coups de cœur et les lieux testés, puis les plus au centre).
const LABEL_ZOOM = 15;
// Petite ligne sous le nom (cuisine ou type), affichée seulement de très près (zoom 17 et plus).
const gfLblCat = (p) => String((typeof gfCuis === "function" && gfCuis(p)) || p.cat || "").slice(0, 28);
let labelTimer = 0;
function scheduleLabels() { clearTimeout(labelTimer); labelTimer = setTimeout(layoutLabels, 350); } // après les animations des groupes de points
function layoutLabels() {
  if (!map) return;
  const box = map.getContainer();
  const on = map.getZoom() >= LABEL_ZOOM;
  box.classList.toggle("show-labels", on);
  box.classList.toggle("labels-near", map.getZoom() >= 17);
  if (!on) return;
  const view = box.getBoundingClientRect();
  const cx = view.left + view.width / 2, cy = view.top + view.height / 2;
  const items = [];
  for (const el of box.querySelectorAll(".pin-wrap")) {
    const lbl = el.querySelector(".pin-lbl");
    if (!lbl) continue;
    lbl.classList.remove("ok", "left");
    const pin = el.getBoundingClientRect();
    if (pin.right < view.left || pin.left > view.right || pin.bottom < view.top || pin.top > view.bottom) continue;
    const pinEl = el.querySelector(".pin");
    const rank = (pinEl.classList.contains("star") ? 0 : pinEl.classList.contains("done") ? 1 : 2) * 1e7 + Math.hypot(pin.left - cx, pin.top - cy);
    items.push({ lbl, pin, w: lbl.offsetWidth, h: lbl.offsetHeight, rank });
  }
  items.sort((a, b) => a.rank - b.rank);
  // Les points et les groupes de points ne doivent pas être cachés par un nom.
  const taken = items.map((i) => ({ l: i.pin.left, t: i.pin.top, r: i.pin.right, b: i.pin.bottom }));
  for (const c of box.querySelectorAll(".marker-cluster")) { const r = c.getBoundingClientRect(); taken.push({ l: r.left, t: r.top, r: r.right, b: r.bottom }); }
  // Ni sous les boutons posés sur la carte (listes, types, amis, ma position) ni sous la barre d'onglets.
  for (const c of document.querySelectorAll("#view-carte .map-ui > *:not([hidden]), #view-carte .locate, .tabs")) { const r = c.getBoundingClientRect(); if (r.width) taken.push({ l: r.left, t: r.top, r: r.right, b: r.bottom }); }
  const hit = (r) => taken.some((o) => r.l < o.r && r.r > o.l && r.t < o.b && r.b > o.t);
  for (const it of items) {
    const midY = (it.pin.top + it.pin.bottom) / 2;
    const t = midY - it.h / 2, b = midY + it.h / 2;
    const right = { l: it.pin.right + 3, t, r: it.pin.right + 3 + it.w, b };
    const left = { l: it.pin.left - 3 - it.w, t, r: it.pin.left - 3, b };
    // On ignore son propre point dans le test.
    const own = taken.findIndex((o) => o.l === it.pin.left && o.t === it.pin.top);
    const saved = own >= 0 ? taken.splice(own, 1)[0] : null;
    if (!hit(right) && right.r <= view.right) { taken.push(right); it.lbl.classList.add("ok"); }
    else if (!hit(left) && left.l >= view.left) { taken.push(left); it.lbl.classList.add("ok", "left"); }
    if (saved) taken.push(saved);
  }
}

$("#mapLists").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  S.mapList = b.dataset.list;
  for (const x of $$("#mapLists button")) x.classList.toggle("on", x === b);
  fillMapCats(); refreshMarkers();
});
$("#mapCat").addEventListener("change", (e) => { S.mapCat = e.target.value; refreshMarkers(); });
$("#locate").addEventListener("click", () => {
  if (!map) return toast("Localisation indisponible");
  if (typeof startCompass === "function") startCompass();
  locateMe(true).then((me) => { map.setView([me.lat, me.lng], 16); showMe(); }).catch(() => {});
});

// Place les pins à partir des adresses (Base Adresse Nationale), une seule fois par adresse.
const GEOCODERS = [
  (q) => `https://data.geopf.fr/geocodage/search?q=${enc(q)}&limit=1`,
  (q) => `https://api-adresse.data.gouv.fr/search/?q=${enc(q)}&limit=1`,
];
async function geocodeOne(address) {
  for (const url of GEOCODERS) {
    try {
      const r = await fetch(url(address));
      if (!r.ok) continue;
      const f = (await r.json()).features?.[0];
      if (!f || f.properties.score < 0.45) return null;
      const [lng, lat] = f.geometry.coordinates;
      return [lat, lng];
    } catch { /* on essaie le service suivant */ }
  }
  return undefined;
}
let geocoding = false;
// Aucun fond de carte ne s'est affiché (mode avion) : la phrase reste jusqu'au retour du réseau.
let sansFond = false;
const direSansFond = () => { $("#geoStatus").textContent = "Pas de connexion : le fond de carte reviendra tout seul."; $("#geoStatus").hidden = false; };
async function geocodeMissing() {
  if (geocoding) return;
  const todo = [...new Set(S.places.filter((p) => !p.lat && p.address && !(p.address in S.geo)).map((p) => p.address))];
  if (!todo.length) return;
  geocoding = true;
  const status = $("#geoStatus");
  let done = 0, failed = false;
  const tick = () => { status.hidden = false; status.textContent = `Placement des repères : ${done}/${todo.length}`; };
  tick();
  const worker = async () => {
    while (todo.length) {
      const a = todo.shift();
      const res = await geocodeOne(a);
      if (res === undefined) { failed = true; todo.length = 0; break; }
      S.geo[a] = res; done++;
      if (done % 20 === 0) { store.set("geo", S.geo); tick(); rebuild(); refreshMarkers(); }
    }
  };
  const total = todo.length;
  await Promise.all([worker(), worker(), worker(), worker()]);
  store.set("geo", S.geo); rebuild(); refreshMarkers();
  status.textContent = !failed ? `${total} adresses placées sur la carte` : navigator.onLine === false
    ? "Pas de connexion. Le fond de carte et les repères manquants s'afficheront quand elle reviendra." : "Connexion faible, les repères manquants seront placés plus tard";
  setTimeout(() => { if (sansFond) direSansFond(); else status.hidden = true; }, 3500);
  geocoding = false;
}

// ---------- Ajout ----------
const fArr = $("#fArr");
fArr.innerHTML = `<option value="">—</option><option value="0">Je ne sais pas</option>` + Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}">${arrLabel(i + 1)}</option>`).join("");
function fillCatOptions() {
  $("#catOptions").innerHTML = [...new Set(S.places.map((p) => p.cat).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "fr")).map((c) => `<option value="${esc(c)}">`).join("");
}
$("#fAddress").addEventListener("input", (e) => {
  const m = e.target.value.match(/750(\d\d)/);
  if (m) fArr.value = String(+m[1]);
});
$("#fList").addEventListener("change", (e) => {
  const v = e.target.value === "villes";
  $("#fCity").hidden = !v; $("#fCityLabel").hidden = !v;
});

// Ce qui attend dans « À compléter » : un lien, un texte partagé sans lien, ou une fiche déjà lue par l'IA pas encore ajoutée.
function aiAttente({ link = "", texte = "", r = null, id = uid() }) {
  const t = String(texte || "").trim().slice(0, 6000), mots = t.replace(/\s+/g, " ");
  const nom = r ? String(r.name).slice(0, 120) : link ? "Lien à compléter" : mots ? (mots.length > 40 ? mots.slice(0, 40).replace(/\s+\S*$/, "") + "…" : mots) : "Texte à compléter";
  const p = { id, list: "pending", name: nom, source: link, createdAt: Date.now() };
  if (t) p.texteRecu = t;
  if (r) {
    const liste = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
    const lu = { ...r, summary: String(r.summary || "").slice(0, 1000), doubt: String(r.doubt || "").slice(0, 500), branches: liste(r.branches, 30) };
    if (r.autres) lu.autres = liste(r.autres, 10).filter(Boolean).map((a) => ({ ...a, summary: String(a.summary || "").slice(0, 400), branches: liste(a.branches, 30) }));
    // « lu » est coupé à 40 000 caractères (cleanPlace) : un JSON coupé serait illisible, on raccourcit les chaînes avant.
    for (let n = 16; lu.autres && n && JSON.stringify(lu).length > 39000; n >>= 1) lu.autres.forEach((a) => { a.branches = a.branches.slice(0, n); });
    p.lu = JSON.stringify(lu);
  }
  return p;
}
// Range l'entrée dans l'appli, une seule fois par lien (ou par texte) : la fiche lue remplace le simple lien.
// « ancien » : le brouillon que cette nouvelle lecture du même partage remplace, quel que soit son nom.
function rangerAttente(p, ancien) {
  const custom = store.get("custom", []), cle = gfCleLien(p.source);
  const double = (x) => x.list === "pending" && x.id !== p.id && (!x.lu || (!!p.lu && x.name === p.name))
    && (cle ? gfCleLien(x.source) === cle : !p.source && !x.source && !!p.texteRecu && x.texteRecu === p.texteRecu);
  const vieux = custom.filter((x) => (x.id === ancien && x.list === "pending" && x.id !== p.id) || double(x)).map((x) => x.id);
  store.set("custom", [p, ...custom.filter((x) => x.id !== p.id && !vieux.includes(x.id))]);
  if (vieux.length) forgetCustom(vieux);
  rebuild(); renderAll();
}
function keepLink(url, texte) {
  if (window.GF_FENETRE) { gfFenetre.envoyer({ places: [aiAttente({ link: url, texte })] }, `${url ? "Lien" : "Texte"} gardé dans « À compléter »`); return; }
  rangerAttente(aiAttente({ link: url, texte }));
  window.mesure && mesure("adresse_ajoutee", { source: "lien" });
}
// Lecture qui n'aboutit pas, ou plus de lecture gratuite : ce qui a été partagé ne se perd pas, il va dans « À compléter »
// (une seule fois). Dans la fenêtre « Partager », Swift le range sans fermer la fenêtre. Rend false s'il n'y a rien à garder.
function aiGarde(link, texte) {
  const cle = gfCleLien(link), t = String(texte || "").trim().slice(0, 6000);
  if (!cle && !t) return false;
  const deja = [...store.get("custom", []), ...(S.places || [])].find((p) => !p.removed && (cle ? gfCleLien(p.source) === cle : p.texteRecu === t));
  if (deja) { toast(deja.list === "pending" ? "Déjà gardé dans « À compléter »" : "Ce lien est déjà dans tes adresses"); return deja.list === "pending" ? "attente" : "deja"; }
  if (window.GF_FENETRE) gfFenetre.garder(cle ? link : "", t); else keepLink(cle ? link : "", t);
  toast(`${cle ? "Lien" : "Texte"} gardé dans « À compléter »`);
  return true;
}
// Nouvelle lecture alors que le formulaire est encore lié à un brouillon : est-ce le même partage (lieu mal lu, relu) ?
// Même lien ; sans lien d'un des deux côtés, même texte (ou complété) ou même adresse. Au moindre doute, non : le
// brouillon d'un autre partage n'est jamais supprimé. Rend aussi le lien et le texte à garder avec la nouvelle fiche.
function aiSuite(r, link, texte) {
  if (window.GF_FENETRE) return gfFenetre.suite(link, texte);
  const id = $("#fId").value, d = id && store.get("custom", []).find((x) => x.id === id && x.list === "pending");
  if (!d) return { link, texte };
  const a = gfCleLien(link), b = gfCleLien(d.source);
  const net = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  let avant = ""; try { avant = net(JSON.parse(d.lu || "null")?.address); } catch (e) { /* illisible */ }
  const t = String(texte || "").trim().slice(0, 6000), vieux = d.texteRecu || "";
  const meme = a && b ? a === b : (!!vieux && (t === vieux || (vieux.length >= 20 && t.includes(vieux)))) || (/\d/.test(avant) && avant === net(r.address));
  return meme ? { link: link || (b ? d.source : ""), texte: t || vieux, ancien: id } : { link, texte };
}
// Fiche remplie par l'IA : gardée dans « À compléter » jusqu'à « Ajouter » (appli fermée, fenêtre fermée : la lecture
// comptée n'est pas perdue). Le formulaire reprend son numéro : « Ajouter » remplace le brouillon.
function aiBrouillon(r, { link, texte, ancien }) {
  let p;
  if (window.GF_FENETRE) p = gfFenetre.brouillon(r, link, texte, ancien);
  else { p = aiAttente({ link, texte, r }); rangerAttente(p, ancien); }
  $("#fId").value = p.id;
}
// Lien Cozy Spots tapé dans la page Ajouter : ses paramètres, et les champs sont vidés. La légende ne compte que
// si rien d'autre n'est à lire (ni autre lien ni capture).
function gfCozySaisi() {
  const raw = $("#linkUrl").value.trim();
  let q = gfLienCozy(raw);
  if (!q && !aiImages.length && !/https?:\/\/|\.[a-z]{2,}\//i.test(raw)) q = gfLienCozy($("#aiText").value);
  if (q) { $("#linkUrl").value = ""; $("#aiText").value = ""; }
  return q;
}
// Le lien du champ « Lien » (même collé avec du texte autour) ; vide s'il n'y en a pas.
function gfLienSaisi(raw) {
  return (raw.match(/https?:\/\/[^\s<>"]+/) || [""])[0] || (/^(www\.|m\.)?[\w-]+\.[a-z]{2,}\//i.test(raw) ? "https://" + raw : "");
}
// Du texte mais pas de lien : le bouton parle du texte.
function gfGarderLabel() {
  const raw = $("#linkUrl").value.trim();
  $("#keepLink").textContent = !gfLienSaisi(raw) && (raw || $("#aiText").value.trim()) ? "Garder juste le texte" : "Garder juste le lien";
}
$("#linkUrl").addEventListener("input", gfGarderLabel);
$("#aiText").addEventListener("input", gfGarderLabel);
$("#keepLink").addEventListener("click", () => {
  const cozy = gfCozySaisi();
  if (cozy) { gfOuvrirCozy(cozy); return; }
  const raw = $("#linkUrl").value.trim(), lien = !!gfLienSaisi(raw);
  const texte = lien ? $("#aiText").value : [$("#aiText").value.trim(), raw].filter(Boolean).join("\n");
  if (!lien && !texte) { toast("Colle d'abord un lien"); return; }
  keepLink(lien ? raw : "", texte); $("#linkUrl").value = ""; if (!lien) $("#aiText").value = "";
  gfGarderLabel();
  const st = $("#aiStatus"); st.hidden = true; st.textContent = ""; // le message d'erreur de la lecture n'a plus lieu d'être
  toast(`${lien ? "Lien" : "Texte"} gardé dans « À compléter »`);
});

// ---------- Lecture par l'IA (Claude) ----------
// La clé reste dans le stockage du téléphone : elle n'est jamais dans le code publié.
const AI_MODEL = "claude-opus-5-5";
let aiImages = [], aiExtra = null;
function aiKeyState() {
  const has = !!store.get("aiKey", "");
  $("#aiKeyState").textContent = has ? "· enregistrée" : "· facultative";
  $("#aiKeyState").className = has ? "ok" : "";
}
aiKeyState();
$("#aiKeySave").addEventListener("click", () => {
  const k = $("#aiKey").value.trim();
  if (k && !/^sk-ant-/.test(k)) { toast("La clé commence par sk-ant-"); return; }
  store.set("aiKey", k); $("#aiKey").value = "";
  aiKeyState(); $("#aiKeyBox").open = !k;
  toast(k ? "Clé enregistrée sur ce téléphone" : "Clé supprimée");
});

// Réduit chaque capture (1568 px max) pour un envoi rapide et moins cher.
function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1568 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image illisible")); };
    img.src = url;
  });
}
async function addImages(files) {
  for (const f of [...files].filter((f) => f.type.startsWith("image/")).slice(0, 6 - aiImages.length)) {
    try { aiImages.push(await shrink(f)); } catch { toast("Une image n'a pas pu être lue"); }
  }
  renderThumbs();
}
function renderThumbs() {
  $("#aiThumbs").innerHTML = aiImages.map((src, i) => `<span class="thumb"><img src="${src}" alt=""><button type="button" data-rm="${i}" aria-label="Retirer"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></span>`).join("");
  $("#aiDrop").classList.toggle("has", aiImages.length > 0);
}
$("#aiFiles").addEventListener("change", (e) => { addImages(e.target.files); e.target.value = ""; });
$("#aiThumbs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-rm]");
  if (b) { aiImages.splice(+b.dataset.rm, 1); renderThumbs(); }
});
const drop = $("#aiDrop");
["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove("over")));
drop.addEventListener("drop", (e) => { e.preventDefault(); addImages(e.dataTransfer.files); });
document.addEventListener("paste", (e) => {
  if (S.view !== "ajouter") return;
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) addImages(files);
});

function aiPrompt(link, text) {
  const cats = [...new Set(S.places.map((p) => p.cat).filter(Boolean))].sort().join(", ");
  return `Tu aides à remplir une fiche dans « Cozy Spots », un carnet personnel d'adresses (restos, bars, sorties).
Les images sont des captures d'écran d'une publication (Instagram, TikTok, Facebook, site…).${link ? `\nLien de la publication : ${link}` : ""}${text ? `\nTexte de la légende :\n${text}` : ""}

Identifie le lieu présenté.${link && !text ? " S'il n'y a que le lien, ouvre-le ; s'il est illisible (Instagram, TikTok, Facebook), cherche le compte et la publication sur le web." : ""} Si l'adresse ou la ville n'apparaissent pas, cherche-les sur le web à partir du nom, du compte et des indices visibles. N'invente rien : laisse vide ce que tu ne trouves pas.
Attention : le compte qui publie est souvent un média ou un influenceur food, pas le lieu lui-même. Le lieu est celui nommé ou tagué dans la légende ou visible sur les images. Ne propose JAMAIS un lieu au hasard ou seulement « ressemblant » : si tu n'as pas d'indice clair (nom, tag, adresse), laisse "name" vide et explique dans "doubt" ce qui manque.

Choix de la liste :
- "paris" : restaurant ou adresse à manger dans Paris intra-muros (75001 à 75020).
- "precieuses" : UNIQUEMENT le haut de gamme : restaurant chic ou gastronomique, palace, rooftop ou bar chic, soirée select, à Paris ou en Île-de-France.
- "sorties" : activité, atelier, jeu, escape game, stand-up, bar ou soirée festive, rooftop ou guinguette décontractés (pas haut de gamme), à Paris ou en Île-de-France.
- "villes" : tout lieu hors région parisienne (ex. New York, Tel-Aviv).
Types déjà utilisés (réutilise-en un si ça colle) : ${cats}.

Réponds uniquement avec un objet JSON, sans texte autour :
{"name": "", "address": "adresse complète avec code postal et ville", "list": "paris|precieuses|sorties|villes", "arr": 0, "city": "", "cat": "", "price": "budget par personne : 1 = moins de 20 €, 2 = 20 à 40 €, 3 = 40 à 80 €, 4 = plus de 80 €", "summary": "1 à 2 phrases en français : ce qu'il faut y goûter, l'ambiance", "menu": "lien du menu ou du site si trouvé", "phone": "", "website": "", "instagram": "compte Instagram du lieu, sans @", "booking": "lien direct de réservation (TheFork, Zenchef, page Réserver du site…) si trouvé", "doubt": "ce qui reste incertain, sinon vide", "branches": [{"address": "", "arr": 0}], "autres": []}
"autres" : si la publication présente plusieurs lieux DIFFÉRENTS (top, sélection, tournée), mets le premier dans les champs du haut et TOUS les autres dans "autres" (10 maximum), chacun sous la forme {"name": "", "address": "", "list": "", "arr": 0, "city": "", "cat": "", "price": 0, "summary": "", "instagram": "", "website": "", "branches": []}, avec les mêmes règles (cherche l'adresse, n'invente rien, "branches" si c'est une chaîne). Un seul lieu : [].
"branches" : vérifie si c'est une chaîne. S'il y a plusieurs adresses dans la même ville, liste-les TOUTES (adresse complète, arrondissement pour Paris), y compris celle de "address". Sinon laisse [].
"arr" est le numéro d'arrondissement (1 à 20) pour Paris, sinon 0.`;
}

const isFacebook = (u) => /(^|\.|\/\/)(facebook\.com|fb\.com|fb\.watch|fb\.me)\b/i.test(u || "");
function aiError(e) {
  if (e?.clair) return e.message; // message déjà complet, sans préfixe
  const st = e?.status;
  if (st === 401) return "Clé refusée : vérifie la clé de l'IA";
  if (st === 400 && /credit/i.test(e.message)) return "Plus de crédit sur le compte Anthropic";
  if (st === 429) return "Trop de demandes, réessaie dans une minute";
  if (st >= 500) return "Le service de l'IA est indisponible, réessaie";
  if (gfSansReseau(e)) return PAS_CONNEXION;
  // Un message technique (réponse du serveur, erreur JavaScript) ne s'affiche jamais : seuls nos messages passent.
  if (st || e?.name !== "Error" || !e.message) return "La lecture a échoué. Réessaie dans un moment.";
  return "La lecture a échoué : " + e.message;
}

// Sans clé sur le téléphone, la lecture passe par la fonction « ia » de Supabase, qui garde la clé côté serveur.
// Appli des stores (App Store, Google Play) : règles du lancement public.
// - lecture des captures et des reels : pour tous, avec aiGratuit() lectures par mois et par téléphone (sans limite pour
//   le propriétaire). L'appli marche entièrement sans IA (choix de Tullio du 22/12/2026) ; avec Cozy+ (cozyplus.js, achat
//   intégré d'Apple / Google), aiPlusMax() lectures par mois. « Réécrire » un avis reste libre pour tous ;
// - « Publier pour tous » y est réservé au propriétaire, et seules les adresses validées par lui y apparaissent.
// (Les photos suivent la même règle partout, site et appli : voir photoOk.)
const storeMember = () => !!window.GF_NATIVE && !(typeof isOwner === "function" && isOwner());
window.gfStoreMember = storeMember;
const aiServer = () => !store.get("aiKey", "") && typeof AVIS !== "undefined" && AVIS.url;
// Lectures gratuites du mois dans l'appli des stores (le site, lui, n'est pas compté, et le propriétaire n'est pas compté,
// choix de Tullio 25/12). Les plafonds du serveur restent en place.
const AI_GRATUIT = 15; // choix de Tullio du 30/12/2026 (5 avant) ; sert tant que la base n'a pas répondu
// Le vrai nombre est dans la base, à côté de l'interrupteur Cozy+ (supabase/cozy-plus.sql), gardé par cozyplus.js.
const aiNombre = (k, repli) => { const n = (store.get("cozyCles", null) || {})[k]; return Number.isInteger(n) && n > 0 ? n : repli; };
const aiGratuit = () => aiNombre("gratuites", AI_GRATUIT);
const aiPlusMax = () => aiNombre("abonnes", AI_ABONNE);
const AI_ABONNE = 80; // abonnés Cozy+, par mois (30/12/2026) : un abonné ne doit pas coûter plus qu'il ne rapporte. Même règle : « abonnes » dans la base
const AI_BIENVENUE = 200; // garde-fou contre les abus pendant les 7 premiers jours
const aiPlus = () => !!(window.gfCozy && window.gfCozy.abonne());
const aiFini = () => (aiPlus() || (window.GF_NATIVE && aiAccueil()) ? "Tu as atteint le maximum de lectures de ce mois-ci" : `Tes ${aiGratuit()} lectures gratuites du mois sont utilisées`);
const aiPropose = () => (window.gfCozy ? window.gfCozy.propose() : "");
const aiMois = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }; // mois de Paris, pas UTC
// Bienvenue (choix de Tullio 25/12, comme Mijonote) : les 7 premiers jours, lectures sans compter pour remplir sa liste,
// avec un garde-fou (AI_BIENVENUE par mois). Le jour de départ est gardé une fois pour toutes sur le téléphone.
const AI_ACCUEIL_J = 7;
const aiDebut = () => { let d = +store.get("aiDebut", 0); if ((!d && window.GF_NATIVE) || d > Date.now()) { d = Date.now(); store.set("aiDebut", d); } return d; }; // horloge reculée : pas de jours en plus
const aiAccueil = () => { const d = aiDebut(); return d ? Math.max(0, Math.ceil((d + AI_ACCUEIL_J * 864e5 - Date.now()) / 864e5)) : 0; };
// Le départ de la bienvenue suit le téléphone (appareil.js + supabase/essai-par-appareil.sql) : réinstaller ne la redonne pas.
// La date du serveur ne sert que si elle est plus ancienne ; sans réponse, rien ne change. La fenêtre « Partager » reçoit
// la date de l'appli (native.js), elle ne demande rien.
async function aiDebutServeur() {
  const sb = window.Account && window.Account.sb;
  if (!window.GF_NATIVE || window.GF_FENETRE || !window.Appareil || !sb) return;
  try {
    const empreinte = await window.Appareil.empreinte();
    if (!empreinte) return;
    const { data, error } = await sb.rpc("gf_appareil_debut", { p_empreinte: empreinte });
    const premier = !error && data ? Date.parse(data) : 0;
    if (!(premier > 0 && premier < aiDebut())) return;
    store.set("aiDebut", premier);
    aiBouton();
    if (window.gfContexte) window.gfContexte(); // la fenêtre « Partager » de l'iPhone
  } catch (e) {}
}
const aiMoi = () => typeof isOwner === "function" && isOwner();
// Les lectures faites pendant les 7 jours de bienvenue ne mangent pas les gratuites du mois (« aiLuAccueil », par mois).
const aiLus = () => ((store.get("aiLectures", {}) || {})[aiMois()] || 0);
const aiLusAccueil = () => ((store.get("aiLuAccueil", {}) || {})[aiMois()] || 0);
// Celles faites avec Cozy+ sont comptées à part (« aiLuPlus ») : s'abonner donne tout de suite le compte entier.
const aiLusPlus = () => ((store.get("aiLuPlus", {}) || {})[aiMois()] || 0);
const aiReste = () => (!window.GF_NATIVE || aiMoi() ? Infinity : aiPlus() ? Math.max(0, aiPlusMax() - aiLusPlus()) : aiAccueil() ? Math.max(0, AI_BIENVENUE - aiLus()) : Math.max(0, aiGratuit() - Math.max(0, aiLus() - aiLusAccueil())));
function aiCompteAccueil(m) {
  const plusUn = (k) => store.set(k, { [m]: (((store.get(k, {}) || {})[m]) || 0) + 1 });
  if (aiAccueil() || aiPlus()) plusUn("aiLuAccueil");
  if (aiPlus()) plusUn("aiLuPlus");
}
window.gfAiCompteAccueil = aiCompteAccueil;
function aiCompte() { if (!window.GF_NATIVE) return; const m = aiMois(); store.set("aiLectures", { [m]: aiLus() + 1 }); aiCompteAccueil(m); aiBouton(); if (window.GF_FENETRE) gfFenetre.poster({ type: "lecture", mois: m }); }
function aiBouton() {
  const go = $("#aiGo"); if (!go) return;
  const n = aiReste();
  const accueil = window.GF_NATIVE && !aiMoi() && !aiPlus() ? aiAccueil() : 0;
  go.textContent = n === Infinity || (n && accueil) ? "Lire avec l'IA" : n ? `Lire avec l'IA · encore ${n} ce mois-ci` : aiPlus() || accueil ? "Maximum de lectures du mois atteint" : "Lectures gratuites du mois utilisées";
  go.disabled = n === 0;
  gfGarderLabel(); // les champs ont pu être remplis ou vidés par l'appli
  // Plus de lecture ce mois-ci : Cozy+ est proposé sous les boutons (seulement s'il est ouvert).
  let plus = $("#aiPlus");
  if (!plus) { plus = document.createElement("div"); plus.id = "aiPlus"; go.parentElement.after(plus); }
  plus.innerHTML = n === 0 && aiPropose() ? window.gfCozy.invite(aiPropose().trim()) : "";
  // Les 7 jours de bienvenue : dit clairement, avec les jours restants, et ce qui vient après (sans fausse urgence).
  let bienvenue = $("#aiAccueil");
  if (!bienvenue) { bienvenue = document.createElement("p"); bienvenue.id = "aiAccueil"; bienvenue.className = "muted small"; plus.after(bienvenue); }
  // Plus de lecture ce mois-ci : quand elles reviennent, et quoi faire en attendant.
  bienvenue.hidden = !(accueil && n) && n !== 0;
  bienvenue.textContent = n === 0 ? `Tes lectures reviennent le 1er ${aiMoisSuivant()}. En attendant, remplis la fiche à la main.` : accueil && n ? `Profites-en : jusqu'à ${AI_BIENVENUE} lectures ${accueil > 1 ? `pendant encore ${accueil} jours` : aiFinAccueil()} pour remplir ta liste. Ensuite, ${aiGratuit()} par mois${aiPropose() ? `, ou ${aiPlusMax()} avec Cozy+` : ""}.` : "";
}
window.gfAiReste = aiReste;
const aiMoisSuivant = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 1).toLocaleDateString("fr-FR", { month: "long" }); };
// Dernier jour de bienvenue : « jusqu'à demain » ou, si ça finit aujourd'hui, l'heure exacte.
function aiFinAccueil() {
  const f = new Date(aiDebut() + AI_ACCUEIL_J * 864e5);
  return f.toDateString() === new Date().toDateString() ? `jusqu'à ${f.getHours()} h ${String(f.getMinutes()).padStart(2, "0")}` : "jusqu'à demain";
}
// Accord avant le premier envoi à l'IA (App Store 5.1.2, RGPD) : rien ne part sans lui. Révocable dans Réglages › Aide et confidentialité.
function aiConsent() {
  if (store.get("aiOk", false)) return true;
  const ok = confirm(`Aide de l'IA

Pour lire une capture, réécrire ton avis ou compléter une fiche, Cozy Spots envoie ce que tu lui confies (captures d'écran, lien, texte de ton avis, et le nom et l'adresse des lieux que tu ajoutes, pour compléter leur fiche) à un service d'intelligence artificielle (Google Gemini ou Anthropic Claude). Ce service ne s'en sert pas pour entraîner son IA, et Cozy Spots ne garde pas tes captures.

Tu acceptes ? Tu pourras retirer ton accord dans les Réglages.`);
  store.set("aiOk", ok);
  if (window.GF_FENETRE) gfFenetre.poster({ type: "accord", ok });
  if (!ok) toast("D'accord : rien n'est envoyé. Tu peux remplir la fiche à la main.");
  return ok;
}
async function aiAsk(prompt, images = [], web = true, extra = {}) {
  const { reecrire, ...rest } = extra;
  if (!reecrire && aiReste() <= 0) throw new Error(`${aiFini().replace(/^T/, "t")}. Remplis la fiche à la main, ça marche aussi bien.${aiPropose()}`.replace(/\.$/, ""));
  const r = await fetch(`${AVIS.url}/functions/v1/ia`, { method: "POST", headers: { ...sbHead(), "content-type": "application/json" }, body: JSON.stringify({ prompt, images, web, ...rest }) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(out.error || `erreur ${r.status}`); e.status = out.status || r.status; throw e; }
  return out.text || "";
}
async function aiRead(link, text) {
  if (aiServer()) {
    // Le serveur range aussi le résultat sous ce numéro : si on quitte l'appli, on le récupère au retour.
    // Une lecture restée en plan (page rechargée) va être remplacée : son lien est gardé.
    const avant = store.get("aiJob", null);
    if (avant && avant.job !== aiReprise && (gfCleLien(avant.link) !== gfCleLien(link) || (!gfCleLien(link) && avant.texte !== text))) aiGarde(avant.link, avant.texte);
    const job = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2));
    store.set("aiJob", { job, link, texte: String(text || "").slice(0, 6000), at: Date.now() });
    let out;
    try { out = await aiAsk(aiPrompt(link, text), aiImages, true, { link, job }); }
    catch (e) {
      if (e.status) { store.set("aiJob", null); throw e; }
      // Envoi raté, noté aussi pour la reprise si l'appli est fermée pendant l'attente.
      store.set("aiJob", { ...store.get("aiJob", null), rate: true });
      out = await aiWait(job, Date.now(), true);
    }
    store.set("aiJob", null);
    return aiParse(out);
  }
  const { default: Anthropic } = await import("./vendor/anthropic/anthropic.mjs");
  const client = new Anthropic({ apiKey: store.get("aiKey", ""), dangerouslyAllowBrowser: true });
  const content = [
    ...aiImages.map((d) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: d.split(",")[1] } })),
    { type: "text", text: aiPrompt(link, text) },
  ];
  const messages = [{ role: "user", content }];
  let res;
  // La recherche web peut demander plusieurs tours (pause_turn) : on relance jusqu'à la réponse finale.
  for (let i = 0; i < 4; i++) {
    res = await client.beta.messages.create({
      model: AI_MODEL, max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "medium" },
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 4 }],
      messages,
    });
    if (res.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: res.content });
  }
  if (res.stop_reason === "refusal") throw new Error("l'IA n'a pas pu lire ces images");
  const out = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const json = out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1);
  try { return JSON.parse(json); } catch { throw new Error("réponse incomplète, réessaie"); }
}

function aiParse(out) {
  const json = String(out || "").slice(out.indexOf("{"), out.lastIndexOf("}") + 1);
  try { return JSON.parse(json); } catch { throw new Error("réponse incomplète, réessaie"); }
}
const HORS_LIGNE = PAS_CONNEXION;
// Écrit la coupure dans #aiStatus pendant une lecture, et remet le message d'avant au retour. Rend la fonction d'arrêt.
function aiSurveille(status) {
  let avant = status.textContent;
  // Lecture lente : on peut partir. Le serveur garde le résultat un quart d'heure (seulement sans clé personnelle).
  const lent = aiServer() && setTimeout(() => {
    const plus = " Tu peux fermer, la lecture continue et l'appli la reprendra si tu l'ouvres dans les 10 minutes.";
    avant += plus;
    if (navigator.onLine !== false) status.textContent = avant;
  }, 10000);
  const couper = () => { status.textContent = "Réseau coupé, je reprends dès qu'il revient"; };
  const revenir = () => { status.textContent = avant; };
  addEventListener("offline", couper); addEventListener("online", revenir);
  if (navigator.onLine === false) couper();
  return () => { clearTimeout(lent); removeEventListener("offline", couper); removeEventListener("online", revenir); };
}
const aiErreur = (m) => Object.assign(new Error(m), { clair: true });
// Attend le résultat rangé par le serveur (table « lectures »), jusqu'à 3 minutes après le lancement.
// envoiRate : l'envoi lui-même a échoué (erreur réseau), la demande n'est peut-être jamais arrivée. On n'attend alors que
// 45 s de réseau, puis on rend la main : jamais de renvoi automatique (pas de double envoi).
async function aiWait(job, since = Date.now(), envoiRate = false) {
  let attente = 0;
  while (Date.now() - since < 180000) {
    const debut = Date.now();
    await new Promise((ok) => setTimeout(ok, 3000));
    if (navigator.onLine === false) {
      // Sans réseau on attend son retour, sans rien renvoyer ; le temps coupé ne compte pas dans les 3 minutes.
      const coupe = Date.now();
      await new Promise((ok) => addEventListener("online", ok, { once: true }));
      since += Date.now() - coupe;
      attente = 0;
      continue;
    }
    if (document.hidden) continue;
    try {
      let r = await fetch(`${AVIS.url}/rest/v1/rpc/gf_lecture`, { method: "POST", headers: { ...sbHead(), "Content-Type": "application/json" }, body: JSON.stringify({ p_id: job }) });
      // Fonction pas encore installée sur le serveur : ancienne lecture directe de la table.
      if (r.status === 404 || (!r.ok && (await r.clone().json().catch(() => ({}))).code === "PGRST202")) r = await fetch(`${AVIS.url}/rest/v1/lectures?id=eq.${encodeURIComponent(job)}&select=text,error`, { headers: sbHead() });
      const row = r.ok ? (await r.json())[0] : null;
      if (row?.error) { store.set("aiJob", null); throw Object.assign(new Error(row.error), { status: 500 }); }
      if (row?.text) return row.text;
    } catch (e) { if (!(e instanceof TypeError)) throw e; }
    // Un tour compte 5 s au plus : le temps passé appli en arrière-plan n'épuise pas les 45 s.
    attente += Math.min(Date.now() - debut, 5000);
    if (envoiRate && attente >= 45000) {
      store.set("aiJob", null);
      throw aiErreur("La demande n'est peut-être pas partie. Touche « Lire avec l'IA » pour réessayer.");
    }
  }
  store.set("aiJob", null);
  throw aiErreur("La lecture n'a pas abouti. Réessaie.");
}
// Attend que la config (adresse du serveur, data/config.json) soit lue ; téléphone lent : 10 s au plus.
async function aiPret(max = 10000) {
  if (typeof AVIS === "undefined") return;
  await Promise.race([new Promise((r) => setTimeout(r, max)), (async () => {
    await AVIS.pret;
    if (!AVIS.url) Object.assign(AVIS, (await (await fetch("data/config.json", { cache: "no-cache" })).json()).avis || {});
  })().catch(() => {})]);
}
// Une lecture lancée avant de quitter l'appli : on la reprend à l'ouverture.
const AI_REPRISE = 14 * 60000; // le serveur rend le résultat pendant 15 minutes
let aiReprise = ""; // numéro de la lecture en cours de reprise : jamais deux fois à la fois (donc comptée une fois)
async function aiResume() {
  const p = store.get("aiJob", null);
  if (!p || aiReprise === p.job) return;
  aiReprise = p.job;
  const oublie = () => { if (store.get("aiJob", null)?.job === p.job) store.set("aiJob", null); };
  // À la réouverture, la config (adresse du serveur) peut ne pas être lue encore : on l'attend avant de juger.
  if (!aiServer()) await aiPret();
  if (Date.now() - p.at > AI_REPRISE) {
    oublie(); aiReprise = "";
    if (!aiGarde(p.link, p.texte)) toast("Une lecture n'a pas abouti : partage à nouveau le lieu");
    return;
  }
  if (!aiServer()) { aiReprise = ""; return; } // config toujours absente : on garde la demande pour la prochaine ouverture
  const status = $("#aiStatus");
  location.hash = "ajouter"; show("ajouter");
  status.hidden = false; status.className = "ai-status"; status.textContent = "Je récupère la lecture lancée tout à l'heure…";
  const fini = aiSurveille(status);
  try {
    // Au-delà de 3 minutes, le résultat est peut-être déjà là : on le demande encore quelques fois.
    const r = aiParse(await aiWait(p.job, Math.max(p.at, Date.now() - 165000), p.rate));
    if (!r.name) { oublie(); throw new Error("aucun lieu reconnu"); }
    const suite = aiSuite(r, p.link, p.texte); // avant de remplir : fillFromAi délie le formulaire
    fillFromAi(r, suite.link);
    aiBrouillon(r, suite);
    oublie();
    aiCompte();
    status.className = "ai-status ok";
    status.textContent = r.doubt ? `Fiche remplie. À vérifier : ${r.doubt}` : "Fiche remplie, vérifie et touche Ajouter.";
    setTimeout(gfVoirFiche, 80);
  } catch (err) {
    status.className = "ai-status err"; status.textContent = aiError(err);
    aiVoirErreur(status);
    // Le lien et le texte reviennent dans les champs : « Lire avec l'IA » peut être touché tout de suite.
    const garde = aiGarde(p.link, p.texte);
    if (p.link && !$("#linkUrl").value) $("#linkUrl").value = p.link;
    if (p.texte && !$("#aiText").value) $("#aiText").value = p.texte;
    gfGarderLabel();
    if (garde && garde !== "deja") status.textContent += ` Ton ${p.link ? "lien" : "texte"} est gardé dans « À compléter ».`;
  } finally { fini(); aiReprise = ""; }
}

// ---------- Plusieurs lieux dans un même reel (« 5 restos à tester ») : une fiche par lieu ----------
const gfNk = (x) => norm(x).replace(/[^a-z0-9]/g, "");
const gfAutres = (n) => (n > 1 ? `${n} autres lieux` : "1 autre lieu");
// Adresse déjà dans Cozy Spots : même nom au même arrondissement (ou même ville).
const dejaLa = (p) => gfNk(p.name) && S.places.find((x) => x.list !== "pending" && !x.fromFriend && gfNk(x.name) === gfNk(p.name) && (p.arr ? x.arr === p.arr : gfNk(x.city) === gfNk(p.city)));
// Les autres lieux lus par l'IA, remis au propre (sans le lieu principal ni les répétitions).
function autresLieux(r) {
  const t = (v, n) => String(v || "").trim().slice(0, n), vus = new Set([gfNk(r.name) + "|" + gfNk(r.address), gfNk(r.name) + "|"]);
  return (Array.isArray(r.autres) ? r.autres : []).filter((a) => a && t(a.name, 80)).map((a) => ({
    name: t(a.name, 80), address: t(a.address, 200), list: ["paris", "precieuses", "sorties", "villes"].includes(a.list) ? a.list : "paris",
    arr: arrNum(a.arr), city: t(a.city, 60), cat: t(a.cat, 40), price: a.price >= 1 && a.price <= 4 ? Math.round(a.price) : 0,
    summary: t(a.summary, 400), instagram: igHandle({ instagram: a.instagram }),
    website: /^https?:\/\/[^\s"'<>]+$/i.test(t(a.website, 1000)) ? t(a.website, 1000) : "",
    branches: (Array.isArray(a.branches) ? a.branches : []).filter((b) => b && t(b.address, 200)).slice(0, 30).map((b) => ({ address: t(b.address, 200), arr: arrNum(b.arr) })),
  })).filter((a) => { const k = gfNk(a.name) + "|" + gfNk(a.address); if (vus.has(k)) return false; vus.add(k); return true; }).slice(0, 10);
}
// La liste à cocher sous le doute, en haut de la fiche (tout est coché) : gratuit pour tous.
function montrerAutres(lieux) {
  let bloc = $("#formAutres");
  if (!bloc) { bloc = document.createElement("div"); bloc.id = "formAutres"; $("#formDoubt").after(bloc); }
  bloc.hidden = !lieux.length;
  bloc.innerHTML = lieux.length ? `<p>Ce reel montre aussi :</p>` + lieux.map((a, i) => `<label><input type="checkbox" data-autre="${i}" checked><span><b>${esc(a.name)}</b><small>${esc(a.address || "adresse à vérifier")}${a.branches.length > 1 ? ` (${a.branches.length} adresses)` : ""}</small></span></label>`).join("") : "";
}
// Les fiches des lieux cochés : une par lieu, et une par adresse pour une chaîne. « envies » : déjà dans Cozy Spots
// (gardées dans Mes listes) ; « attente » : à Paris sans arrondissement, gardées dans « À compléter ».
function autresFiches(lieux, source, deja = []) {
  const fiches = [], groupes = [], envies = new Set(), attente = [], now = Date.now();
  // Une adresse déjà préparée (lieu principal, ses adresses, ou un autre lieu) n'est pas refaite.
  const prises = new Set(deja.map((x) => gfNk(x.name) + "|" + gfNk(x.address)));
  for (const a of lieux) {
    const base = uid(), vues = new Set(), ids = [];
    let connu = false;
    for (const b of [{ address: a.address, arr: a.arr }, ...a.branches]) {
      const k = gfNk(b.address);
      if (vues.has(k) || (!k && a.branches.length)) continue;
      vues.add(k);
      let list = a.list, address = b.address, city = list === "villes" ? a.city : undefined;
      const zip = address.match(/\b750(\d\d)\b|\b75(116)\b/);
      let arr = list === "villes" ? null : b.arr || arrNum(zip && (zip[2] ? 16 : zip[1])) || null;
      if (list === "paris" && !arr) {
        if (!/\b(77|78|91|92|93|94|95)\d{3}\b/.test(address)) continue;
        list = "villes"; city = "Autour de Paris";
      }
      if (address && list === "paris" && !zip) address += `, 750${String(arr).padStart(2, "0")} Paris`;
      const q = { id: ids.length ? `${base}-${ids.length + 1}` : base, list, name: a.name, address, arr, cat: a.cat || "Restaurant", city,
        menu: a.website, source, summary: a.summary, mark: "", createdAt: now, updatedAt: now, price: a.price || undefined, want: true };
      if (a.website) q.website = a.website;
      if (a.instagram) q.instagram = a.instagram;
      const cle = gfNk(q.name) + "|" + gfNk(q.address);
      if (gfNk(q.address) && prises.has(cle)) { connu = true; continue; }
      const deja = dejaLa(q);
      if (deja) { envies.add(deja.id); connu = true; } else { fiches.push(q); ids.push(q.id); prises.add(cle); }
    }
    if (ids.length) groupes.push(ids);
    else if (!connu) attente.push(aiAttente({ link: source, r: a }));
  }
  return { fiches, groupes, envies: [...envies], attente };
}

function fillFromAi(r, link) {
  resetForm();
  const list = ["paris", "precieuses", "sorties", "villes"].includes(r.list) ? r.list : "paris";
  $("#fName").value = r.name || ""; $("#fAddress").value = r.address || "";
  $("#fList").value = list;
  const zip = String(r.address || "").match(/750(\d\d)/);
  $("#fArr").value = r.arr >= 1 && r.arr <= 20 ? String(r.arr) : zip ? String(+zip[1]) : "";
  $("#fCat").value = r.cat || ""; $("#fCity").value = list === "villes" ? r.city || "" : "";
  $("#fCity").hidden = list !== "villes"; $("#fCityLabel").hidden = list !== "villes";
  $("#fMenu").value = /^https?:/.test(r.menu || "") ? r.menu : /^https?:/.test(r.website || "") ? r.website : "";
  $("#fSource").value = link || ""; $("#fSummary").value = r.summary || "";
  const url = (u) => (/^https?:/.test(u || "") ? u : "");
  if (r.price >= 1 && r.price <= 4) $("#fPrice").value = String(r.price);
  aiExtra = { phone: r.phone || "", website: url(r.website), booking: url(r.booking), instagram: igHandle({ instagram: r.instagram }),
    branches: Array.isArray(r.branches) ? r.branches.filter((b) => b && b.address) : [], autres: autresLieux(r) };
  const n = aiExtra.autres.length;
  $("#formTitle").textContent = "Vérifie la fiche" + (aiExtra.branches.length > 1 ? ` · chaîne de ${aiExtra.branches.length} adresses` : "") + (n ? ` et ${gfAutres(n)}` : "");
  montrerAutres(aiExtra.autres);
  // Le message (et le doute de l'IA) s'affiche en haut de la fiche : #aiStatus reste hors de l'écran.
  $("#formDoubt").textContent = r.doubt ? `À vérifier : ${r.doubt}` : "Fiche remplie, vérifie et touche Ajouter.";
  $("#formDoubt").className = `ai-status ${r.doubt ? "err" : "ok"}`; $("#formDoubt").hidden = false;
  $("#fCancel").hidden = false;
}

// Après une lecture réussie : la fiche à l'écran, et le curseur de VoiceOver sur son titre (sauf si une boîte est ouverte).
function gfVoirFiche() {
  $("#formTitle").scrollIntoView({ behavior: "smooth" }); // marge sous l'en-tête : style.css
  if (!document.querySelector("dialog[open]")) $("#formTitle").focus({ preventScroll: true });
}

// Échec d'une lecture : VoiceOver et le clavier vont sur le message, comme sur « Vérifie la fiche » quand elle réussit.
function aiVoirErreur(s) { if (!document.querySelector("dialog[open]")) s.focus({ preventScroll: true }); }
// Chaque message de lecture est ramené dans la partie visible, au-dessus de la barre du bas (marge : .ai-status dans style.css).
{
  const s = $("#aiStatus");
  new MutationObserver(() => { if (!s.hidden && s.textContent) s.scrollIntoView({ block: "nearest" }); }).observe(s, { childList: true, attributes: true });
}
$("#aiForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  // Le lien collé peut venir avec du texte autour (partage Facebook, TikTok…) : on garde le lien, le reste va dans la légende.
  const raw = $("#linkUrl").value.trim(), found = (raw.match(/https?:\/\/[^\s<>"]+/) || [""])[0];
  const link = found || (/^(www\.|m\.)?[\w-]+\.[a-z]{2,}\//i.test(raw) ? "https://" + raw : "");
  const around = found ? raw.replace(found, "").trim() : link ? "" : raw;
  const text = [$("#aiText").value.trim(), around].filter(Boolean).join("\n");
  const status = $("#aiStatus"), go = $("#aiGo");
  if (go.classList.contains("busy")) return;
  // Un lien Cozy Spots s'ouvre, il ne se « lit » pas : collé dans le champ du lien ou dans la légende.
  const cozy = gfCozySaisi();
  if (cozy) { gfOuvrirCozy(cozy); return; }
  // Lecture d'un partage reçu par l'appli (Android, lien cozyspots://) qui ne se fait pas : on le garde.
  const garderPartage = () => { if (!window.GF_FENETRE && pendingShare()) aiGarde(link, text); };
  if (navigator.onLine === false && (link || text || aiImages.length)) {
    // Le lien collé se garde comme un lien reçu par « Partager ».
    const garde = (link || (!window.GF_FENETRE && pendingShare())) && aiGarde(link, text);
    status.hidden = false; status.className = "ai-status err";
    status.textContent = HORS_LIGNE + (!garde ? "" : garde === "deja" ? " Ce lien est déjà dans tes adresses." : ` Ton ${link ? "lien" : "texte"} est gardé dans « À compléter ».`);
    return;
  }
  // Téléphone lent : la config n'est peut-être pas encore lue (lecture lancée toute seule après un partage).
  if (!store.get("aiKey", "") && !aiServer() && (link || text || aiImages.length)) {
    go.disabled = true; go.classList.add("busy");
    status.hidden = false; status.className = "ai-status"; status.textContent = "Préparation de la lecture…";
    await aiPret();
    go.classList.remove("busy"); aiBouton(); status.textContent = "";
    if (!aiServer() && window.GF_NATIVE) { garderPartage(); status.hidden = false; status.className = "ai-status err"; status.textContent = "La lecture n'est pas prête (connexion trop lente ?). Touche « Lire avec l'IA » pour réessayer, ou « " + $("#keepLink").textContent + " »."; return; }
  }
  if (!aiImages.length && !text && !(link && aiServer())) { toast(window.GF_FENETRE ? (link ? "Lecture impossible pour l'instant : garde juste le lien" : "Colle le lien ou le texte de la publication") : link ? "Ajoute une capture, ou garde juste le lien" : "Colle un lien ou ajoute une capture"); return; }
  if (!store.get("aiKey", "") && !aiServer()) { $("#aiKeyBox").open = true; $("#aiKey").focus(); toast("Ajoute d'abord la clé de l'IA"); return; }
  if (aiReste() <= 0) { status.hidden = false; status.className = "ai-status err"; status.textContent = `${aiFini()}. Remplis la fiche à la main juste en dessous.${aiPropose()}`; return; }
  if (!aiConsent()) { garderPartage(); return; }
  go.disabled = true; go.classList.add("busy");
  status.hidden = false; status.className = "ai-status"; status.textContent = `Lecture ${aiImages.length ? "des captures" : link ? "du lien" : "du texte"} et recherche de l'adresse…`;
  const fini = aiSurveille(status);
  try {
    const r = await aiRead(link, text);
    if (!r.name && isFacebook(link) && !$("#aiText").value.trim() && !aiImages.length) throw new Error("FB");
    if (!r.name) throw new Error(`lieu pas trouvé avec certitude${r.doubt ? ` (${r.doubt})` : ""}${window.GF_FENETRE ? ". Colle le texte de la publication où on voit le nom du lieu, ou garde juste le lien" : ". Ajoute une capture où on voit le nom du lieu"}`);
    const suite = aiSuite(r, link, text); // avant de remplir : fillFromAi délie le formulaire
    fillFromAi(r, suite.link);
    aiBrouillon(r, suite);
    aiCompte();
    status.className = "ai-status ok";
    status.textContent = r.doubt ? `Fiche remplie. À vérifier : ${r.doubt}` : "Fiche remplie, vérifie et touche Ajouter.";
    aiImages = []; renderThumbs(); $("#linkUrl").value = ""; $("#aiText").value = "";
    setTimeout(gfVoirFiche, 80);
  } catch (err) {
    status.className = "ai-status err";
    status.textContent = err?.message === "FB"
      ? "Facebook ne laisse pas lire ses publications sans compte. Sur Facebook, copie le texte de la publication et colle-le dans « Texte de la légende » " + (window.GF_FENETRE ? "" : "(ou ajoute une capture d'écran), ") + "puis touche encore « Lire avec l'IA ». Le lien reste en place."
      : aiError(err);
    if (err?.message === "FB") { $("#linkUrl").value = link; $("#aiText").focus(); }
    garderPartage();
    // Texte seul : ni lien à garder ni texte à recoller, il reste à écrire le nom.
    if (!link && text && !aiImages.length) status.textContent = `${aiError(err).replace(/\. (Colle le texte|Ajoute une capture)[\s\S]*$/, "").replace(/[.\s]*$/, "")}. ${window.GF_FENETRE ? "Complète le nom à la main, ton texte est gardé" : "Complète le nom à la main, ou touche « Garder juste le texte » pour le garder"}`;
    else if (window.GF_FENETRE && (link || text)) status.textContent = `${status.textContent.replace(/[.\s]*$/, "")}. Si tu fermes, ton ${link ? "lien" : "texte"} est gardé dans « À compléter ».`;
    if (err?.message !== "FB") aiVoirErreur(status);
  } finally {
    fini();
    go.disabled = false; go.classList.remove("busy"); aiBouton();
    pendingShare(null);
  }
});
$("#listPending").addEventListener("click", (e) => {
  const del = e.target.closest("[data-del]"), fill = e.target.closest("[data-fill]");
  if (del) {
    // La croix : un 2e toucher confirme, comme « Supprimer » sur une fiche.
    if (!del.dataset.confirm) { del.dataset.confirm = Date.now(); del.textContent = "Touche encore pour supprimer"; del.removeAttribute("aria-label"); return; }
    if (Date.now() - del.dataset.confirm < 700) return; // double toucher : ce n'est pas une confirmation
    store.set("custom", store.get("custom", []).filter((p) => p.id !== del.dataset.del)); forgetCustom([del.dataset.del]); rebuild(); renderPending();
    if ($("#fId").value === del.dataset.del) $("#fId").value = ""; // un numéro supprimé ne doit pas resservir
  }
  if (fill) {
    const p = store.get("custom", []).find((x) => x.id === fill.dataset.fill);
    let lu = null; try { lu = JSON.parse(p.lu || "null"); } catch (err) { /* illisible : à remplir à la main */ }
    if (lu) fillFromAi(lu, p.source);
    else {
      resetForm(); $("#fSource").value = p.source || ""; $("#linkUrl").value = p.source || "";
      if (p.texteRecu) $("#aiText").value = p.texteRecu;
      gfGarderLabel();
    }
    $("#fId").value = p.id; if (!lu) $("#fName").focus();
    $("#formTitle").scrollIntoView({ behavior: "smooth" });
  }
});

function resetForm() {
  $("#placeForm").reset(); $("#fId").value = ""; aiExtra = null;
  $("#formTitle").textContent = "Ajouter à la main"; $("#fSubmit").textContent = "Ajouter"; $("#fCancel").hidden = true;
  titreAjouter();
  $("#formDoubt").textContent = "";
  // Le message de la lecture précédente (« Fiche remplie… ») ne vaut plus pour un formulaire vide.
  if (!$("#aiGo").classList.contains("busy")) { $("#aiStatus").textContent = ""; $("#aiStatus").className = "ai-status"; }
  montrerAutres([]);
  $("#fCity").hidden = true; $("#fCityLabel").hidden = true;
}
// Ce que montrait le formulaire à l'ouverture de « Modifier » : un champ non touché garde la valeur actuelle de la
// fiche (elle a pu changer entre-temps, sur l'autre téléphone) et n'est pas daté.
const FORM_CHAMPS = { fName: "name", fAddress: "address", fList: "list", fArr: "arr", fCat: "cat", fCity: "city", fMenu: "menu", fSource: "source", fPhoto: "photo", fSummary: "summary", fPrice: "price" };
let formAvant = null;
function editPlace(id) {
  const p = store.get("custom", []).find((x) => x.id === id);
  if (!p) return;
  location.hash = "ajouter"; show("ajouter");
  $("#fId").value = p.id; $("#fName").value = p.name || ""; $("#fAddress").value = p.address || "";
  $("#fList").value = p.list; $("#fArr").value = p.arr || (p.list === "paris" ? "0" : ""); $("#fCat").value = p.cat || "";
  $("#fCity").value = p.city || ""; $("#fMenu").value = p.menu || ""; $("#fSource").value = p.source || "";
  $("#fPhoto").value = p.photo || ""; $("#fSummary").value = p.summary || ""; $("#fPrice").value = p.price || "";
  $("#fCity").hidden = p.list !== "villes"; $("#fCityLabel").hidden = p.list !== "villes";
  formAvant = { id: p.id, v: Object.fromEntries(Object.keys(FORM_CHAMPS).map((f) => [f, $("#" + f).value])) };
  $("#formTitle").textContent = "Modifier l'adresse"; $("#fSubmit").textContent = "Enregistrer"; $("#fCancel").hidden = false;
  titreAjouter();
  setTimeout(() => $("#formTitle").scrollIntoView({ behavior: "smooth" }), 50);
}
$("#fCancel").addEventListener("click", () => {
  // « Modifier » puis « Annuler » : retour à la fiche, comme après « Enregistrer ».
  const modif = $("#fSubmit").textContent === "Enregistrer" && S.places.find((p) => p.id === $("#fId").value);
  resetForm();
  if (modif) gfRevenirFiche(modif);
});
// La page de l'adresse (sur l'accueil, la ville de l'adresse), sa fiche ouverte.
function gfRevenirFiche(cible) {
  if (typeof gfCityOf === "function") { GF.city = gfCityOf(cible); store.set("gfCity", GF.city); if (typeof gfSetHidden === "function") gfSetHidden(GF.city, false); }
  location.hash = cible.list; show(cible.list);
  setTimeout(() => openSheet(cible.id), 60);
}
$("#versMain").addEventListener("click", () => {
  // Le curseur d'abord (l'iPhone n'ouvre le clavier que pendant le toucher), sans saut, puis le défilement.
  $("#fName").focus({ preventScroll: true });
  $("#formTitle").scrollIntoView({ behavior: "smooth" });
});
$("#placeForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = $("#fId").value || uid();
  let list = $("#fList").value;
  let address = $("#fAddress").value.trim();
  // Code postal hors Paris et hors Île-de-France (« 69002 Lyon ») : la fiche passe seule sur « Autre ville ».
  // (L'Île-de-France reste traitée plus bas : « Autour de Paris ».)
  let ailleurs = "";
  const cp = list === "paris" && !/\b75\d{3}\b/.test(address) && [...address.matchAll(/\b\d{5}\b/g)].pop();
  if (cp && !/^(77|78|91|92|93|94|95)/.test(cp[0])) {
    const apres = address.slice(cp.index + 5).split(",")[0].replace(/\bcedex\b.*$/i, "").trim();
    // « …, New York, NY 10001 » : la ville est avant le code.
    const avant = address.slice(0, cp.index).split(",").map((s) => s.trim()).filter((s) => s && !/\d/.test(s) && !/^[A-Z]{2}$/.test(s)).pop();
    ailleurs = (apres || avant || "").slice(0, 60);
    list = "villes"; $("#fList").value = list; $("#fArr").value = ""; $("#fCity").value = ailleurs;
    $("#fCity").hidden = false; $("#fCityLabel").hidden = false;
    if (!ailleurs) { $("#fCity").focus(); toast("Indique la ville, puis touche encore « " + $("#fSubmit").textContent + " »"); return; }
  }
  const arr = +$("#fArr").value || (/\b75116\b/.test(address) ? 16 : null);
  if (address && list === "paris" && arr && !/75(0\d\d|116)/.test(address)) address += `, 750${String(arr).padStart(2, "0")} Paris`;
  for (const f of ["#fMenu", "#fSource", "#fPhoto"]) {
    const u = gfLien($(f).value);
    // Une fiche « à compléter » peut avoir été gardée avec un lien bizarre : on ne bloque que ce qui est tapé ici.
    if (u === null) { toast("Ce lien n'est pas valable : il doit ressembler à https://www.exemple.fr"); $(f).focus(); return; }
  }
  if (!$("#fName").value.trim()) { toast("Écris le nom de l'adresse"); $("#fName").focus(); return; }
  const p = {
    id, list, name: $("#fName").value.trim(), address, arr: list === "villes" ? null : arr,
    cat: $("#fCat").value.trim() || "Restaurant", city: list === "villes" ? $("#fCity").value.trim() : undefined,
    menu: gfLien($("#fMenu").value), source: gfLien($("#fSource").value), photo: gfLien($("#fPhoto").value),
    summary: $("#fSummary").value.trim(), mark: "", createdAt: Date.now(),
    price: +$("#fPrice").value || undefined,
  };
  // Arrondissement lu dans le code postal (« 12 rue X, 75011 ») : plus besoin de le choisir à la main.
  if (list === "paris" && !p.arr) { const z = address.match(/\b750(\d\d)\b/); if (z && +z[1] >= 1 && +z[1] <= 20) p.arr = +z[1]; }
  if (list === "paris" && !p.arr && ($("#fArr").value !== "0" || /\b(77|78|91|92|93|94|95)\d{3}\b/.test(address))) {
    // Code postal d'Île-de-France hors Paris : l'adresse va dans « Autour de Paris » au lieu d'être bloquée.
    if (/\b(77|78|91|92|93|94|95)\d{3}\b/.test(address)) { p.list = "villes"; p.city = "Autour de Paris"; p.arr = null; }
    else {
      const sel = $("#fArr");
      sel.classList.add("need"); sel.focus(); sel.scrollIntoView({ behavior: "smooth", block: "center" });
      toast("Choisis l'arrondissement, puis touche encore « " + $("#fSubmit").textContent + " ». Hors de Paris : choisis « Autre ville »");
      sel.addEventListener("change", () => sel.classList.remove("need"), { once: true });
      return;
    }
  }
  if (aiExtra) { if (aiExtra.phone) p.phone = aiExtra.phone; if (aiExtra.website) p.website = aiExtra.website; if (aiExtra.booking) p.booking = aiExtra.booking; if (aiExtra.instagram) p.instagram = aiExtra.instagram; }
  const custom = store.get("custom", []).filter((x) => x.id !== id);
  const prev = store.get("custom", []).find((x) => x.id === id);
  // Les autres lieux du reel restés cochés (nouvelle adresse seulement, jamais en modifiant une fiche).
  const autres = !prev || prev.list === "pending" ? $$("#formAutres input:checked").map((c) => aiExtra.autres[+c.dataset.autre]) : [];
  let connu = null; // lieu principal déjà dans Cozy Spots, à garder dans Mes listes pendant qu'on ajoute les autres
  // Adresse déjà dans Cozy Spots : on propose d'ouvrir sa fiche plutôt que d'en créer une 2e (jugement du 23/12/2026).
  if (!prev || prev.list === "pending") {
    const deja = dejaLa(p);
    if (deja && (window.GF_FENETRE || autres.length)) {
      // Fenêtre « Partager » (ou d'autres lieux à ajouter) : pas de fiche à ouvrir, on la garde dans Mes listes.
      if (confirm(`${deja.name} est déjà dans Cozy Spots. La garder dans Mes listes au lieu d'en créer une autre ?`)) {
        if (!autres.length) { gfFenetre.envoyer({ envie: deja.id }, `${deja.name} gardée dans Mes listes`); return; }
        connu = deja;
      }
    } else if (deja && confirm(`${deja.name} est déjà dans Cozy Spots. Ouvrir sa fiche au lieu d'en créer une autre ?`)) {
      if (prev) { store.set("custom", custom); forgetCustom([id]); rebuild(); renderAll(); }
      setEdit(deja.id, { want: true }); resetForm(); openSheet(deja.id); toast("Gardée dans Mes listes"); return;
    }
    p.want = true; // une adresse qu'on ajoute soi-même se retrouve dans Mes listes
  }
  // Modifier une fiche ne garde du formulaire que ses propres champs : la note, le commentaire, le cœur,
  // le téléphone, la position, les photos, le bon plan et la vidéo restent (jugement du 23/12/2026).
  const touches = [];
  if (prev && prev.list !== "pending") {
    const listeChangee = !formAvant || $("#fList").value !== formAvant.v.fList;
    for (const [f, k] of Object.entries(FORM_CHAMPS)) {
      if (formAvant && formAvant.id === id && $("#" + f).value === formAvant.v[f] && !((k === "arr" || k === "city") && listeChangee)) {
        if (prev[k] === undefined) delete p[k]; else p[k] = prev[k];
      } else touches.push(k);
    }
    for (const k of ["phone", "website", "booking", "instagram"]) if (aiExtra && aiExtra[k]) touches.push(k);
    Object.assign(p, { ...prev, ...p, mark: prev.mark || "", tested: !!prev.tested, createdAt: prev.createdAt });
  }
  // Adresse changée : l'ancienne position ne vaut plus, elle sera recherchée à nouveau.
  if (prev && (prev.address || "") !== p.address) { delete p.lat; delete p.lng; }
  if (prev && prev.list !== "pending") { p.updatedAt = prev.updatedAt; gfDater(prev, p, touches, "updatedAt"); }
  else p.updatedAt = Date.now();
  if (!connu) custom.unshift(p);
  // Chaîne : une fiche par adresse, chacune dans son arrondissement.
  const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const extra = (connu ? [] : aiExtra?.branches || []).filter((b) => norm(b.address) !== norm(p.address)).map((b, i) => {
    const zip = String(b.address).match(/750(\d\d)/);
    const a2 = b.arr >= 1 && b.arr <= 20 ? +b.arr : zip ? +zip[1] : null;
    return { ...p, id: `${id}-${i + 2}`, address: b.address, arr: p.list === "villes" ? null : a2 };
  }).filter((b) => list !== "paris" || b.arr || !p.arr);
  custom.unshift(...extra);
  const plus = autresFiches(autres, p.source, connu ? [] : [p, ...extra]);
  const envies = [...new Set([...(connu ? [connu.id] : []), ...plus.envies])];
  // Le lien était aussi gardé « à compléter » (lecture impossible) : la vraie fiche le remplace.
  const cle = list !== "pending" && gfCleLien(p.source);
  const restes = cle && !window.GF_FENETRE ? custom.filter((x) => x.list === "pending" && (!x.lu || x.name === p.name) && gfCleLien(x.source) === cle).map((x) => x.id) : [];
  const modif = !!(prev && prev.list !== "pending");
  const nouvelles = [...(connu ? [] : [p, ...extra]), ...plus.fiches];
  const n = plus.groupes.length, attente = plus.attente.length;
  const message = (connu ? `${gfNomCourt(connu.name)} gardé${plus.envies.length ? "" : " dans Mes listes"}` : modif ? "Adresse modifiée" : extra.length ? `${gfNomCourt(p.name)} ajouté avec ses ${extra.length + 1} adresses` : `${gfNomCourt(p.name)} ajouté`)
    + (ailleurs ? ` dans « Autre ville » (${ailleurs})` : "") + (n ? ` + ${gfAutres(n)}` : "") + (plus.envies.length ? ` · ${plus.envies.length} déjà dans Mes listes` : "") + (attente ? ` · ${attente} dans « À compléter »` : "");
  // Fenêtre « Partager » (extension iPhone) : tout part en une fois dans le trousseau partagé, l'appli l'ajoute à sa prochaine ouverture.
  if (window.GF_FENETRE) {
    gfFenetre.envoyer({ places: [...nouvelles, ...plus.attente], modif, ...(envies.length ? { envies } : {}) }, message);
    return;
  }
  // Lieu principal déjà là : son brouillon « À compléter » ne sert plus.
  if (connu && prev) restes.push(id);
  // Le même lieu déjà en attente pour ce lien n'est pas gardé deux fois.
  restes.push(...custom.filter((x) => x.list === "pending" && x.lu && plus.attente.some((q) => q.name === x.name && gfCleLien(q.source) === gfCleLien(x.source))).map((x) => x.id));
  store.set("custom", [...plus.fiches, ...plus.attente, ...custom.filter((x) => !restes.includes(x.id))]);
  if (restes.length) forgetCustom(restes);
  envies.forEach((i) => setEdit(i, { want: true }));
  rebuild(); renderAll(); resetForm();
  if (map) geocodeMissing();
  if (!modif && nouvelles.length) window.mesure && mesure("adresse_ajoutee", { source: "formulaire" });
  const sansCompte = window.Account && window.Account.guest && !window.Account.user;
  toast(message + (sansCompte && !modif && nouvelles.length ? " sur ce téléphone. Crée ton compte (dans Réglages) pour le garder partout." : ""));
  if (canPublish()) setTimeout(() => (modif ? [p, ...extra] : nouvelles).forEach((b, i) => setTimeout(() => publishPlace(b.id), 400 * i)), 1200);
  // Nouvelle adresse : on cherche tout seul ce qui manque (numéro, site, Insta, résa, photo…), un lieu après l'autre.
  if (!modif) (async () => { for (const g of [...(connu ? [] : [[id, ...extra.map((b) => b.id)]]), ...plus.groupes]) await completePlace(g); })();
  const cible = connu ? plus.fiches[0] : p;
  if (!cible) { const vers = envies.length ? "envies" : "ajouter"; location.hash = vers; show(vers); return; }
  // On ouvre l'accueil sur la ville de l'adresse : elle y apparaît tout de suite.
  gfRevenirFiche(cible);
});

// ---------- Compléter une nouvelle fiche ----------
// Après un ajout, l'IA cherche sur le web ce qui manque ; chaque info est vérifiée avant d'être gardée
// (un lien doit être un vrai lien). Rien n'est jamais écrasé. Pas de photo : seules les photos des membres s'ajoutent.
const FILL_KEYS = ["address", "phone", "website", "instagram", "booking", "summary"]; // pas de photo : on ne reprend pas celles des sites (13/12/2026)
async function completePlace(ids) {
  if (!aiServer() || !store.get("aiOk", false)) return; // jamais sans l'accord de la personne
  const all = () => store.get("custom", []);
  const p = all().find((x) => x.id === ids[0]);
  if (!p) return;
  const want = FILL_KEYS.filter((k) => !p[k] && !(k === "website" && /^https?:/.test(p.menu || "") && !/\.pdf/i.test(p.menu)));
  if (!want.length && (p.booking || p.resa)) return;
  const lieu = p.list === "villes" ? p.city || "" : p.arr ? `Paris ${+p.arr === 1 ? "1er" : p.arr + "e"}` : "Paris / Île-de-France";
  const prompt = `Tu complètes la fiche d'un lieu (resto, bar, sortie) dans un carnet d'adresses. Cherche sur le web les infos officielles de CE lieu :
${JSON.stringify({ nom: p.name, type: p.cat || "", lieu, adresse: p.address || "", site: p.website || (/^https?:/.test(p.menu || "") ? p.menu : ""), instagram: p.instagram || "", a_trouver: want }, null, 1)}
Règles strictes :
- Vérifie que c'est bien CE lieu (même nom, même ville ou arrondissement). Au moindre doute sur une info, laisse-la vide. N'invente jamais.
- "address" : adresse postale complète avec code postal et ville.
- "phone" : numéro du lieu, format « 01 23 45 67 89 » pour la France.
- "website" : site officiel (pas TripAdvisor, Google, TheFork, Instagram).
- "instagram" : compte officiel du lieu, sans @.
- "booking" : lien direct de réservation (TheFork, Zenchef, SevenRooms, page Réserver du site…).
- "resa" : "en_ligne" si on peut réserver en ligne, "telephone" si seulement par téléphone, "sans" si pas de réservation, "" si tu ne sais pas.
- "summary" : 1 à 2 phrases en français, ce qu'il faut y goûter et l'ambiance.
Réponds uniquement avec un objet JSON : {"address": "", "phone": "", "website": "", "instagram": "", "booking": "", "resa": "", "summary": ""}`;
  let r;
  try { r = aiParse(await aiAsk(prompt, [], true)); } catch { return; }
  const url = (u) => /^https?:\/\/[^\s"]+\.[a-z]{2,}/i.test(u || "");
  const BAD = /google\.|instagram\.|facebook\.|tiktok\.|tripadvisor|yelp|restaurantguru|sluurpy|pagesjaunes|thefork|lafourchette/i;
  const add = {};
  if (want.includes("address") && String(r.address || "").length > 8) {
    const zip = r.address.match(/\b750(\d\d)\b/);
    if (p.list !== "paris" || (zip && (!p.arr || +zip[1] === +p.arr))) add.address = r.address.trim();
  }
  if (want.includes("phone") && (String(r.phone || "").match(/\d/g) || []).length >= 9) add.phone = r.phone.trim();
  if (want.includes("website") && url(r.website) && !BAD.test(r.website)) add.website = r.website.trim();
  const ig = String(r.instagram || "").replace(/^@|https?:\/\/(www\.)?instagram\.com\//g, "").replace(/[/?].*$/, "").trim();
  if (want.includes("instagram") && /^[a-z0-9._]{2,30}$/i.test(ig)) add.instagram = ig;
  if (!p.booking && url(r.booking)) add.booking = r.booking.trim();
  if (!p.booking && !add.booking && ["telephone", "sans"].includes(r.resa)) add.resa = r.resa;
  if (want.includes("summary") && String(r.summary || "").length > 20 && r.summary.length < 400) add.summary = r.summary.trim();
  // Rien trouvé : on l'écrit sur la fiche (« pas de numéro », « pas d'Instagram »…).
  const got = Object.keys(add).filter((k) => k !== "resa");
  const custom = all();
  let changed = false;
  for (const x of custom) {
    if (!ids.includes(x.id)) continue;
    for (const [k, v] of Object.entries(add)) if (!x[k] && !(k === "address" && x.id !== ids[0])) { x[k] = v; changed = true; }
    if (!x.phone) x.noPhone = 1;
    if (!x.instagram && !/instagram\.com/.test(x.source || "")) x.noInsta = 1;
    if (!x.menu && !x.website) x.noMenu = 1;
    x.aiFill = 1; changed = true; // non daté : ce que la personne écrit (daté) passe toujours devant
  }
  if (!changed) return;
  store.set("custom", custom);
  rebuild(); renderAll();
  if (current && ids.includes(current.id)) openSheet(current.id, true);
  const names = { address: "adresse", phone: "numéro", website: "site", instagram: "Instagram", booking: "réservation", summary: "résumé" };
  if (got.length) toast(`${p.name} : ${got.map((k) => names[k]).join(", ")} trouvés`);
  if (canPublish()) ids.forEach((id, i) => setTimeout(() => publishPlace(id, 0, true), 400 * i));
}

// ---------- Démarrage ----------
// La liste gardée sur le téléphone s'affiche tout de suite ; la version en ligne arrive ensuite, sans bloquer l'ouverture.
async function freshBase() {
  try {
    const r = await fetch("data/places.json", { cache: "no-cache" });
    if (!r.ok) return null;
    const txt = await r.text();
    const list = JSON.parse(txt);
    const same = txt === localStorage.getItem("gfl.baseCache");
    if (!same) try { localStorage.setItem("gfl.baseCache", txt); } catch { /* stockage plein */ }
    return { list, same };
  } catch { return null; }
}
async function boot() {
  if (window.GF_FENETRE) {
    // Fenêtre « Partager » : rien que la liste livrée (pour repérer un doublon), sans photos ni accueil.
    try { S.base = await (await fetch(new URL("data/places.json", location.href).href)).json(); } catch { S.base = []; }
    mergeShared([]); rebuild(); renderAll(); start();
    return;
  }
  loadConsent(); loadGoogleIds();
  const cached = store.get("baseCache", []);
  let shown = false;
  if (cached.length) {
    S.base = cached; mergeShared(store.get("sharedCache", []));
    rebuild(); renderAll(); start(); shown = true;
  } else if (window.GF_NATIVE) {
    // Tout premier lancement de l'appli : on affiche tout de suite la liste livrée dans l'appli (adresse complète,
    // que native.js ne détourne pas vers le site), puis la version à jour du site la remplace dès qu'elle arrive.
    try {
      const local = await (await fetch(new URL("data/places.json", location.href).href)).json();
      if (Array.isArray(local) && local.length) { S.base = local; mergeShared([]); rebuild(); renderAll(); start(); shown = true; }
    } catch { /* pas de copie lisible : on attend le site */ }
  }
  if (!shown && window.renderHome) renderHome(); // blocs gris en attendant, pas un écran vide
  // Site, toute première visite : la liste du site s'affiche dès qu'elle arrive, sans attendre les ajouts partagés.
  // (Pas pour un lien direct « ?… » : l'adresse demandée peut être un ajout partagé.)
  const arrivee = freshBase();
  if (!shown && !location.search) {
    const f = await arrivee;
    if (f) { S.base = f.list; mergeShared([]); rebuild(); renderAll(); start(); shown = true; f.same = true; }
  }
  const fresh = await arrivee;
  loadGallery(); // photos des lieux (~gros fichier) : après la liste, pour qu'elle arrive en premier
  if (fresh) S.base = fresh.list; else if (!shown) S.base = [];
  S.charge = true;
  const before = localStorage.getItem("gfl.sharedCache") + localStorage.getItem("gfl.masques");
  await loadShared();
  const changed = !shown || (fresh && !fresh.same) || before !== localStorage.getItem("gfl.sharedCache") + localStorage.getItem("gfl.masques");
  if (!changed) return;
  rebuild(); renderAll();
  if (!shown) start();
  else if (current && !$("#sheet").hidden && S.places.some((p) => p.id === current.id)) openSheet(current.id, true);
}
// « Réessayer » quand la liste des adresses n'est pas arrivée.
async function gfRecharger() {
  S.charge = false; renderHome();
  const f = await freshBase();
  if (f) S.base = f.list;
  S.charge = true; mergeShared(store.get("sharedCache", [])); rebuild(); renderAll();
  if (f) { await loadShared(); rebuild(); renderAll(); }
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-gf-retry]")) gfRecharger(); });
// Partage en attente (lien reçu depuis Instagram, TikTok, Facebook…), valable 3 minutes dans cet onglet.
function pendingShare(v) {
  try {
    if (v === null) { sessionStorage.removeItem("gfl.share"); return; }
    if (v) { sessionStorage.setItem("gfl.share", JSON.stringify({ v, at: Date.now() })); return; }
    const p = JSON.parse(sessionStorage.getItem("gfl.share") || "null");
    return p && Date.now() - p.at < 180000 ? p.v : (sessionStorage.removeItem("gfl.share"), "");
  } catch { return ""; }
}
window.gfShareBusy = () => !!pendingShare() || !!$("#aiGo")?.classList.contains("busy");
// Appli fermée par le téléphone pendant qu'on écrivait un avis (moins d'une heure) : on rouvre la fiche.
function reprendreAvis() {
  let v = null; try { v = JSON.parse(localStorage.getItem("gfl.avisEnCours") || "null"); localStorage.removeItem("gfl.avisEnCours"); } catch (e) {}
  if (v && Date.now() - v.at < 3600000 && $("#sheet").hidden && S.places.some((p) => p.id === v.id)) {
    openSheet(v.id); try { localStorage.setItem("gfl.avisEnCours", JSON.stringify(v)); } catch (e) {}
    setTimeout(() => $("#comment")?.scrollIntoView({ block: "center" }), 100);
  }
}
// Lien Cozy Spots (adresse, collection, ville ou ami à suivre) dans un texte partagé ou collé : ses paramètres, sinon null.
function gfLienCozy(texte) {
  for (const u of String(texte || "").match(/(?:https?|cozyspots):\/\/[^\s<>"]+/g) || []) {
    let x; try { x = new URL(u); } catch { continue; }
    const app = x.protocol === "cozyspots:";
    if (!app && x.origin !== location.origin && !(x.hostname === "tulliodisegni-art.github.io" && /^\/The-good-food-list(\/|$)/.test(x.pathname))) continue;
    const q = x.searchParams;
    if (app && q.get("id") && !q.get("lieu")) q.set("lieu", q.get("id"));
    if (q.get("lieu") || q.get("collection") || q.get("ville") || q.get("suivre")) return q;
  }
  return null;
}
// L'ouvrir directement, sans lecture par l'IA. La fenêtre « Partager » de l'iPhone ne peut que le laisser à l'appli.
function gfOuvrirCozy(q) {
  pendingShare(null);
  if (window.GF_FENETRE) {
    gfFenetre.cozy(`${window.GATE_CFG?.link || "https://tulliodisegni-art.github.io/The-good-food-list/"}?${q}`);
    const s = $("#aiStatus"); s.hidden = false; s.className = "ai-status ok"; s.textContent = "Ouvre Cozy Spots pour voir ce lien.";
    setTimeout(() => s.scrollIntoView({ block: "center" }), 100);
    return;
  }
  if (collFromLink(q) || (typeof gfVilleFromLink === "function" && gfVilleFromLink(q))) return;
  // Lien d'un ami : « Mes amis » avec son pseudo rempli.
  if (q.get("suivre") && !q.get("lieu")) {
    history.replaceState(null, "", location.pathname);
    show("accueil");
    if (window.Social?.suivreLien) window.Social.suivreLien(q.get("suivre"));
    return;
  }
  const id = q.get("lieu"), recues = q.get("x") ? gfVilleRecues(q.get("x"), null) : [];
  history.replaceState(null, "", location.pathname);
  show("accueil");
  // Adresse ajoutée à la main par un ami : tout est dans le lien, on la montre avec « Garder » (ou la mienne si je l'ai).
  if (recues.length) {
    const mienne = S.places.find((p) => p.id === id) || dejaLa(recues[0]);
    if (mienne && mienne.id) openSheet(mienne.id);
    else gfOpen({ villeRecue: { id: "", nom: "Une adresse pour toi", places: recues.slice(0, 1), base: false } });
    return;
  }
  if (recues.illisible) { toast(GF_LIEN_COUPE); return; }
  let essais = 0;
  const t = setInterval(() => { // la liste à jour peut arriver un peu après
    if (S.places.some((p) => p.id === id)) { clearInterval(t); openSheet(id); }
    else if (++essais > 40) { clearInterval(t); toast("Cette adresse n'est pas dans Cozy Spots"); }
  }, 250);
}
function start() {
  // L'appli s'ouvre toujours sur l'accueil, sauf lien direct vers la carte ou l'ajout.
  const h0 = location.hash.slice(1);
  // (on laisse l'adresse intacte au retour de « Continuer avec Google / Apple » : account.js la lit)
  if (!["carte", "ajouter", "precieuses", "envies"].includes(h0) && !/access_token=|error_description=/.test(h0)) history.replaceState(null, "", location.pathname + location.search);
  // Partagé depuis Instagram (menu Partager ou raccourci iPhone) : ?lien=…&texte=… → lecture par l'IA.
  const qs = new URLSearchParams(location.search);
  let shared = [qs.get("lien"), qs.get("texte"), qs.get("titre")].filter(Boolean).join(" ").trim();
  // Le lien partagé est aussi gardé dans l'onglet : si la page se recharge juste après l'ouverture
  // (synchro du compte au premier lancement), on le reprend au lieu de le perdre.
  // « dehors » (native.js) : lien cozyspots:// ouvert par une page web sur iPhone. On pré-remplit, sans lancer la lecture.
  let dehors = false;
  try {
    if (qs.has("dehors")) sessionStorage.setItem("gfl.dehors", "1"); else if (shared) sessionStorage.removeItem("gfl.dehors");
    dehors = sessionStorage.getItem("gfl.dehors") === "1";
  } catch { dehors = qs.has("dehors"); }
  if (shared) pendingShare(shared);
  else if (!qs.toString()) shared = pendingShare() || "";
  if (qs.get("lieu") && qs.get("x")) gfOuvrirCozy(qs); // adresse ajoutée à la main par un ami
  else if (collFromLink(qs)) { /* collection reçue par lien */ }
  else if (typeof gfVilleFromLink === "function" && gfVilleFromLink(qs)) { /* ville reçue par lien */ }
  else if (shared && gfLienCozy(shared)) {
    if (window.GF_FENETRE) { location.hash = "ajouter"; show("ajouter"); }
    gfOuvrirCozy(gfLienCozy(shared));
  }
  else if (shared) {
    history.replaceState(null, "", location.pathname + "#ajouter");
    const url = (shared.match(/https?:\/\/\S+/) || [""])[0];
    const rest = shared.replace(url, "").trim();
    location.hash = "ajouter"; show("ajouter");
    if (aiReste() <= 0) {
      // Plus de lecture gratuite ce mois-ci : le lien partagé va dans la fiche à la main au lieu d'une lecture refusée.
      pendingShare(null);
      if (url) { $("#fSource").value = url; $("#linkUrl").value = url; }
      setTimeout(() => { $("#formTitle").scrollIntoView({ block: "start" }); $("#fName").focus({ preventScroll: true }); }, 300);
      $("#aiText").value = rest;
      const garde = !dehors && aiGarde(url, rest);
      toast(`${aiPlus() || aiAccueil() ? aiFini() : "Lectures gratuites du mois utilisées"}. ${garde === "deja" ? "Ce lien est déjà dans tes adresses." : `${garde ? `${url ? "Lien" : "Texte"} gardé dans « À compléter ». ` : ""}Tu peux remplir la fiche à la main, puis toucher Ajouter.`}`);
    } else {
      $("#linkUrl").value = url; $("#aiText").value = rest;
      if (dehors) toast("Vérifie le lien, puis touche « Lire avec l'IA »");
      else if (url || rest) setTimeout(() => $("#aiForm").requestSubmit(), 300);
    }
  } else {
    const enCours = localStorage.getItem("gfl.avisEnCours"); // « show » ferme la fiche et l'oublierait
    show(["carte", "ajouter", "precieuses", "envies"].includes(h0) ? h0 : "accueil");
    if (enCours) { localStorage.setItem("gfl.avisEnCours", enCours); reprendreAvis(); }
    aiResume();
  }
  aiBouton();
  aiDebutServeur();
  gfHeadH(); addEventListener("resize", gfHeadH);
  // L'en-tête est absent sur l'accueil (0 px) et change de hauteur selon l'écran : on le remesure dès qu'il change.
  if (window.ResizeObserver) new ResizeObserver(gfHeadH).observe($(".top"));
}
// Tous les fichiers de l'appli sont lus avant le premier affichage.
document.addEventListener("DOMContentLoaded", boot);
// La carte (marqueurs) n'est créée qu'à la première ouverture de l'onglet Carte : voir initMap().
// Mais pour qu'elle s'ouvre tout de suite, une fois l'accueil affiché et le téléphone au repos, on charge ses outils
// et on prépare les images du plan telles qu'elles apparaîtront. Rien si le téléphone est hors ligne ou en économie de
// données, sauf dans l'appli installée, où tout est déjà sur le téléphone.
function gfPrechaufferCarte(essai = 0) {
  if (map || (!window.GF_NATIVE && (navigator.onLine === false || (navigator.connection && navigator.connection.saveData)))) return;
  const outils = loadMapLibs(); // sans attendre la position
  // Position autorisée mais pas encore reçue : on l'attend un peu (jusqu'à 3 s), la carte s'ouvrira autour d'elle.
  const geo = typeof geoOk === "function" && geoOk() && !geoOff();
  if (geo && !(S.me && isFresh(S.me)) && essai < 6) { outils.catch(() => {}); setTimeout(() => gfPrechaufferCarte(essai + 1), 500); return; }
  outils.then(() => {
    if (map || !window.L || gfMapVille() !== "paris") return;
    const me = geo && S.me && isFresh(S.me) ? S.me : null;
    const w = innerWidth, h = innerHeight - 150; // la carte commence sous le bandeau du haut
    const vue = (me && gfVueMoi(me, gfPtsCarte(), w, h)) || { c: L.latLng(48.8606, 2.3425), z: 13 };
    const z = vue.z, c = L.CRS.EPSG3857.latLngToPoint(L.latLng(vue.c), z);
    // Les cases qui couvrent l'écran, plus une demi-case de marge (la hauteur du bandeau n'est qu'estimée ici).
    const mx = w / 2 + 128, my = h / 2 + 128;
    for (let x = Math.floor((c.x - mx) / 256); x <= Math.ceil((c.x + mx) / 256) - 1; x++)
      for (let y = Math.floor((c.y - my) / 256); y <= Math.ceil((c.y + my) / 256) - 1; y++)
        if (gfDansImages(GF_PLANS.paris, { x, y, z })) new Image().src = gfImgUrl("paris", z, x, y);
  }).catch(() => {});
}
addEventListener("load", () => setTimeout(() => (window.requestIdleCallback || ((f) => f()))(gfPrechaufferCarte, { timeout: 4000 }), 1500));

// (Pas de service worker dans l'appli iPhone / Android : les fichiers sont déjà dans l'appli.)
if ("serviceWorker" in navigator && !window.GF_NATIVE) {
  // Inscrit 3 s après l'ouverture : le premier affichage passe avant la copie des fichiers.
  window.addEventListener("load", () => setTimeout(() => navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => {}), 3000));
  // Nouvelle version en ligne : on recharge une fois, mais seulement quand la page n'est plus à l'écran
  // (jamais en pleine recherche ou en pleine saisie) ; sinon elle sert à l'ouverture suivante.
  if (navigator.serviceWorker.controller) {
    let reloaded = false, due = false;
    const go = () => { if (due && !reloaded && document.hidden) { reloaded = true; location.reload(); } };
    navigator.serviceWorker.addEventListener("controllerchange", () => { due = true; go(); });
    document.addEventListener("visibilitychange", go);
  }
}
