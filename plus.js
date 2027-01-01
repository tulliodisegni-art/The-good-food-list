/* Cozy Spots : horaires (« Ouvert · ferme à 23h »), lieux fermés définitivement, collections perso partageables
   et « À commander » sur les fiches. Chargé avant app.js : les fonctions ci-dessous n'utilisent les outils de l'appli
   (store, esc, S, openSheet…) qu'au moment où elles sont appelées. */
"use strict";

/* ---------- Textes et liens saisis ---------- */
// Un emoji compte pour deux « cases » : couper avec .slice() pouvait n'en garder qu'une moitié, que la base refuse.
const gfSansDemi = (s) => { const t = String(s ?? ""); return /[\ud800-\udfff\u0000]/.test(t) ? Array.from(t).filter((c) => c !== "\u0000" && !(c.length === 1 && c >= "\ud800" && c <= "\udfff")).join("") : t; };
const gfCoupe = (s, n) => Array.from(gfSansDemi(s)).slice(0, n).join("");
// Nom raccourci dans les messages passagers (un nom énorme couvrait tout l'écran).
const gfNomCourt = (s) => (Array.from(String(s ?? "")).length > 40 ? gfCoupe(s, 40).trim() + "…" : String(s ?? ""));
// Numéro à composer : le premier seulement s'il y en a plusieurs, sans le « (0) » après un indicatif (+33).
function gfTel(v) {
  const bouts = String(v || "").split(/[\/;,|]|\s(?:ou|et)\s|\s[-–—]\s/i);
  let t = bouts.find((x) => x.replace(/\D/g, "").length >= 7) || String(v || "");
  if (/^\D*\+/.test(t)) t = t.replace(/\(\s*0\s*\)/, "");
  return t.replace(/[^\d+]/g, "");
}
// 40 caractères au plus, coupés entre deux mots (et jamais au milieu d'un emoji).
function gfNomColl(v) {
  const t = gfSansDemi(v);
  if (Array.from(t).length <= 40) return t;
  const lettres = window.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter("fr").segment(t), (x) => x.segment) : Array.from(t);
  let s = "", i = 0;
  while (i < lettres.length && Array.from(s + lettres[i]).length <= 40) s += lettres[i++];
  const coupeMot = lettres[i] !== " " && s.lastIndexOf(" ") > 0;
  return (coupeMot ? s.slice(0, s.lastIndexOf(" ")) : s).trim();
}
// Lien tapé à la main : « www.x.fr » devient https://www.x.fr ; tout ce qui n'est pas http(s) est refusé (null).
function gfLien(v) {
  let t = gfSansDemi(v).trim();
  if (!t) return "";
  if (!/^https?:\/\//i.test(t)) {
    t = t.replace(/^\/\//, "");
    if (!/^[^\s\/:?#@]+\.[a-z\u00c0-\u024f]{2,}(:\d+)?([\/?#]|$)/i.test(t)) return null;
    t = "https://" + t;
  }
  if (/[\s"<>]/.test(t)) t = t.replace(/\s/g, "%20").replace(/"/g, "%22").replace(/</g, "%3C").replace(/>/g, "%3E");
  try { return /^https?:$/.test(new URL(t).protocol) ? t : null; } catch (e) { return null; }
}

/* ---------- Horaires ---------- */
// p.oh = 7 jours, du lundi au dimanche : "12:00-14:30,19:00-22:30" ou "" (fermé). Rempli par OpenStreetMap ou le web.
const OH_DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const ohMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const ohSpans = (s) => String(s || "").split(",").map((x) => x.trim().split("-")).filter((x) => x.length === 2 && x[0] && x[1])
  .map(([a, b]) => { const s0 = ohMin(a); let e = ohMin(b); if (e <= s0) e += 1440; return [s0, e]; });
// fin = heure de fermeture : « minuit » plutôt que « 0h ».
const ohFmt = (m, fin) => { m = ((m % 1440) + 1440) % 1440; if (fin && m === 0) return "minuit"; const h = Math.floor(m / 60), mm = m % 60; return `${h}h${mm ? String(mm).padStart(2, "0") : ""}`; };
const ohDayTxt = (s) => (s ? ohSpans(s).map(([a, b]) => (a === 0 && b === 1440 ? "24h/24" : `${ohFmt(a)}–${ohFmt(b, 1)}`)).join(", ") : "Fermé");
const hasOh = (p) => Array.isArray(p.oh) && p.oh.length === 7 && !p.hours;

// Les horaires se lisent à l'heure de la ville du lieu, pas à celle du téléphone (jugement du 23/12/2026 : un téléphone
// réglé sur New York voyait 345 lieux « ouverts » à Paris au lieu de 115). Villes inconnues : l'heure du téléphone.
const OH_TZ = { paris: "Europe/Paris", ny: "America/New_York", tlv: "Asia/Jerusalem", jer: "Asia/Jerusalem" };
const ohTzOf = (p) => (typeof gfCityOf === "function" ? OH_TZ[gfCityOf(p)] : null) || null;
const OH_WD = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }, ohFmts = {}, ohMemo = new Map();
// Jour (0 = lundi) et minute de la journée, dans le fuseau tz.
function ohWall(d, tz) {
  if (!tz) return { day: (d.getDay() + 6) % 7, m: d.getHours() * 60 + d.getMinutes() };
  const k = tz + "|" + Math.floor(d.getTime() / 60000);
  let w = ohMemo.get(k);
  if (!w) {
    try {
      const f = ohFmts[tz] || (ohFmts[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
      const o = {}; for (const x of f.formatToParts(d)) o[x.type] = x.value;
      w = { day: OH_WD[o.weekday], m: (+o.hour % 24) * 60 + +o.minute };
    } catch (e) { w = { day: (d.getDay() + 6) % 7, m: d.getHours() * 60 + d.getMinutes() }; }
    if (ohMemo.size > 50) ohMemo.clear();
    ohMemo.set(k, w);
  }
  return w;
}
// Ouvert en ce moment ? { open, txt } ou null si on ne connaît pas les horaires.
// d : une date (lue à l'heure de la ville du lieu) ou directement { day, m } dans cette ville.
function openState(p, d = new Date()) {
  if (!hasOh(p)) return null;
  if (p.oh.every((x) => x === "00:00-24:00")) return { open: true, txt: "24h/24" };
  const { day, m } = d instanceof Date ? ohWall(d, ohTzOf(p)) : d;
  // Créneaux du jour, plus ceux de la veille qui finissent après minuit.
  const cur = [...ohSpans(p.oh[day]), ...ohSpans(p.oh[(day + 6) % 7]).filter(([, b]) => b > 1440).map(([a, b]) => [a - 1440, b - 1440])];
  const now = cur.find(([a, b]) => m >= a && m < b);
  if (now) return { open: true, soon: now[1] - m <= 45, txt: `${now[1] - m <= 45 ? "ferme bientôt" : "ferme"} à ${ohFmt(now[1], 1)}` };
  const later = ohSpans(p.oh[day]).filter(([a]) => a > m).sort((x, y) => x[0] - y[0])[0];
  if (later) return { open: false, txt: `ouvre à ${ohFmt(later[0])}` };
  for (let i = 1; i <= 7; i++) {
    const s = ohSpans(p.oh[(day + i) % 7]).sort((x, y) => x[0] - y[0])[0];
    // Après midi, une ouverture de demain avant 6h, c'est cette nuit.
    if (s) return { open: false, txt: `ouvre ${i === 1 ? (m >= 720 && s[0] < 360 ? "cette nuit" : "demain") : OH_DAYS[(day + i) % 7]} à ${ohFmt(s[0])}` };
  }
  return { open: false, txt: "" };
}
// Ligne d'état en haut de la fiche.
// Jours de fête où beaucoup de lieux changent d'horaires, à la date de la ville du lieu : on le dit sous « Ouvert » / « Fermé ».
function gfFete(p, quand = new Date()) {
  let j; try { j = new Intl.DateTimeFormat("en-CA", { timeZone: ohTzOf(p) || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(quand); } catch { return false; }
  const [a, m, d] = j.split("-").map(Number), ny = ohTzOf(p) === OH_TZ.ny;
  if ((ny ? ["1/1", "4/7", "24/12", "25/12", "31/12"] : ["1/1", "1/5", "8/5", "14/7", "15/8", "1/11", "11/11", "24/12", "25/12", "31/12"]).includes(`${d}/${m}`)) return true;
  if (ny) return false;
  // Pâques (calcul grégorien) : lundi de Pâques, Ascension, lundi de Pentecôte.
  const g = a % 19, c = Math.floor(a / 100), h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * g + 15) % 30, i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - g) / 11));
  const l = i - ((a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7), mp = 3 + Math.floor((l + 40) / 44), jp = l + 28 - 31 * Math.floor(mp / 4);
  const ecart = Math.round((Date.UTC(a, m - 1, d) - Date.UTC(a, mp - 1, jp)) / 864e5);
  return [1, 39, 50].includes(ecart);
}
function ohLine(p) {
  if (p.closed) return `<div class="oh-line gone"><i></i><b>Fermé définitivement</b></div>`;
  const st = openState(p);
  if (!st) return p.hours || p.list === "pending" ? "" : `<div class="oh-line averif"><i></i><b>Horaires à vérifier</b></div>`;
  return `<div class="oh-line ${st.open ? (st.soon ? "soon" : "open") : "shut"}"><i></i><b>${st.open ? "Ouvert" : "Fermé"}</b>${st.txt ? ` · ${esc(st.txt)}` : ""}</div>${gfFete(p) ? '<p class="oh-fete">Jour de fête : les horaires changent souvent, vérifie avant d\'y aller.</p>' : ""}`;
}
// Ligne « Horaires » des infos : aujourd'hui, et la semaine en touchant.
function ohRow(p) {
  if (!hasOh(p)) return infoRow("clock", "Horaires", p.hours, "");
  const day = ohWall(new Date(), ohTzOf(p)).day;
  const src = p.ohSrc === "osm" ? "OpenStreetMap" : "recherche web";
  const when = p.ohAt ? ` le ${new Date(p.ohAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}` : "";
  return `<div class="info-row oh-row">${icon("clock")}<span class="info-label">Horaires</span>
    <details class="oh-week"><summary>Aujourd'hui : ${esc(ohDayTxt(p.oh[day]))}</summary>
    <ul>${OH_DAYS.map((d, i) => `<li class="${i === day ? "today" : ""}"><span>${d}</span><span>${esc(ohDayTxt(p.oh[i]))}</span></li>`).join("")}</ul>
    <small>D'après ${src}${when}. Les horaires peuvent changer (fériés, vacances).</small></details></div>`;
}
// Petite étiquette sur les cartes : « Ouvert », « Fermé · ouvre à … » (discret) ou « Fermé définitivement ».
function ohTag(p) {
  if (p.closed) return '<span class="tag gone">Fermé définitivement</span>';
  const st = openState(p);
  return !st ? "" : st.open ? '<span class="tag open">Ouvert</span>' : `<span class="tag shut">Fermé${st.txt ? ` · ${esc(st.txt)}` : ""}</span>`;
}

/* ---------- Fermé définitivement ---------- */
function closedBanner(p) {
  if (!p.closed) return "";
  const src = /^https?:/.test(p.closedSrc || "") ? ` <a href="${esc(p.closedSrc)}" target="_blank" rel="noopener">Voir la source</a>` : "";
  return `<div class="closed-banner"><b>Ce lieu semble fermé définitivement.</b>${src}
    <button class="link-btn" data-notclosed>Ce n'est pas fermé</button></div>`;
}

/* ---------- Collections perso ---------- */
// store « colls » : [{ id, name, ids: [...] }], suivies par le compte comme les envies.
const colls = () => store.get("colls", []);
// À chaque enregistrement on date ce qui change (collection, adresse ajoutée « in » ou retirée « out ») et on garde les
// collections supprimées (« collsDel »), pour pouvoir fusionner avec un autre téléphone sans rien perdre ni faire revenir.
function saveColls(next) {
  const prev = new Map(colls().map((c) => [c.id, c])), t = Date.now();
  for (const c of next) {
    const p = prev.get(c.id);
    if (!p) { c.updatedAt = t; continue; }
    const add = c.ids.filter((x) => !p.ids.includes(x)), rm = p.ids.filter((x) => !c.ids.includes(x));
    for (const x of add) { c.in = { ...c.in, [x]: t }; if (c.out) delete c.out[x]; }
    for (const x of rm) { c.out = { ...c.out, [x]: t }; if (c.in) delete c.in[x]; }
    if (add.length || rm.length || c.name !== p.name) c.updatedAt = t;
  }
  const ids = new Set(next.map((c) => c.id)), gone = [...prev.keys()].filter((id) => !ids.has(id));
  if (gone.length) { store.set("collsDel", [...new Set([...store.get("collsDel", []), ...gone])].slice(-500)); gfNoterSuppr("collsDel", gone, 1); }
  store.set("colls", next);
}

/* ---------- Fusion entre le téléphone et le compte ---------- */
const gfUnion = (a, b) => [...new Set([...(a || []), ...(b || [])])].slice(-500);
// { clé : date } : on garde la date la plus récente (le signe est gardé, voir « gfHideAt »).
function gfRecent(a, b) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) if (!out[k] || Math.abs(v) >= Math.abs(out[k])) out[k] = v;
  return out;
}
// Collections : une par une (par id), les adresses des deux côtés réunies, sauf celles retirées depuis.
function gfMergeColls(local, remote, del) {
  const out = new Map();
  for (const c of [...(remote || []), ...(local || [])]) {
    if (!c || !c.id || del.has(c.id)) continue;
    const q = out.get(c.id);
    if (!q) { out.set(c.id, c); continue; }
    const m = { ...((c.updatedAt || 0) >= (q.updatedAt || 0) ? c : q) };
    const inn = gfRecent(q.in, c.in), outt = gfRecent(q.out, c.out);
    m.ids = gfUnion(q.ids, c.ids).filter((x) => !(outt[x] && outt[x] > (inn[x] || 0)));
    if (Object.keys(inn).length) m.in = inn;
    if (Object.keys(outt).length) m.out = outt;
    out.set(c.id, m);
  }
  return [...out.values()];
}
// Villes masquées : pour chaque ville, le dernier geste gagne (date positive = masquée, négative = réaffichée).
function gfMergeHide(local, localAt, remote, remoteAt) {
  const at = gfRecent(remoteAt, localAt), on = new Set(gfUnion(remote, local));
  for (const [id, v] of Object.entries(at)) if (v > 0) on.add(id); else on.delete(id);
  return [...on];
}
// Ids supprimés (« customDel », « collsDel ») : réunion des deux côtés, moins ceux restaurés depuis (voir gfNoterSuppr).
const gfSuppr = async (cle, v, lire) => gfMergeHide(v, store.get(cle + "At", {}), await lire("ls/" + cle), await lire("ls/" + cle + "At")).slice(-500);
// Avant d'envoyer, le compte est relu et fusionné (voir flush dans account.js) : le dernier envoi n'écrase plus l'autre téléphone.
window.GF_FUSION = {
  "ls/edits": async (v, lire) => mergeEdits(v, await lire("ls/edits")),
  "ls/custom": async (v, lire) => mergeCustom(v, await lire("ls/custom"), new Set(await gfSuppr("customDel", store.get("customDel", []), lire))),
  "ls/customDel": (v, lire) => gfSuppr("customDel", v, lire),
  "ls/customDelAt": async (v, lire) => gfRecent(await lire("ls/customDelAt"), v),
  "ls/colls": async (v, lire) => gfMergeColls(v, await lire("ls/colls"), new Set(await gfSuppr("collsDel", store.get("collsDel", []), lire))),
  "ls/collsDel": (v, lire) => gfSuppr("collsDel", v, lire),
  "ls/collsDelAt": async (v, lire) => gfRecent(await lire("ls/collsDelAt"), v),
  "ls/gfHide": async (v, lire) => gfMergeHide(v, store.get("gfHideAt", {}), await lire("ls/gfHide"), await lire("ls/gfHideAt")),
  "ls/gfHideAt": async (v, lire) => gfRecent(await lire("ls/gfHideAt"), v),
};
const collOf = (id) => colls().find((c) => c.id === id);
// Une adresse supprimée reste dans c.ids (elle peut revenir) : on ne compte que celles qui existent encore.
const collNb = (c) => { const la = new Set(S.places.map((p) => p.id)); return c.ids.filter((x) => la.has(x)).length; };
// Nom reçu par lien : filtré avant d'être affiché ou enregistré.
const collNom = (n) => (window.Moderation && !window.Moderation.propre(n) ? "Collection" : n);
function collLine(p) {
  const mine = colls().filter((c) => c.ids.includes(p.id));
  return `<div class="coll-line">${mine.map((c) => `<button class="coll-chip" data-coll-open="${esc(c.id)}">${esc(c.name)}</button>`).join("")}
    <button class="link-btn" data-coll-pick>${mine.length ? "Collections" : "＋ Ajouter à une collection"}</button>
    ${store.get("custom", []).some((c) => c.id === p.id) ? `<button class="link-btn" data-edit>${icon("pencil")}Modifier</button>` : ""}
    <button class="link-btn coll-envie${p.want ? " on" : ""}" data-want aria-pressed="${!!p.want}">${HEART}<span>${p.want ? "Envie notée" : "Envie"}</span></button></div>
    <div class="coll-pick" id="collPick" hidden></div>`;
}
function collPickHtml(p) {
  const all = colls();
  return `${all.length ? `<div class="coll-opts">${all.map((c) => `<button class="coll-opt ${c.ids.includes(p.id) ? "on" : ""}" data-coll-toggle="${esc(c.id)}" aria-pressed="${c.ids.includes(p.id)}">${esc(c.name)}<small>${collNb(c)}</small></button>`).join("")}</div>` : ""}
    <form class="coll-new" id="collNew"><input name="n" placeholder="Nouvelle collection" aria-label="Nom de la nouvelle collection" autocomplete="off" enterkeyhint="done"><button class="btn" type="submit">Créer</button></form>`;
}
// Collections, dans l'onglet « Mes listes ».
function collRail(grid) {
  const all = colls();
  return `<div class="coll-rail${grid ? " grid" : ""}">${all.map((c) => `<button class="coll-card" data-coll-open="${esc(c.id)}"><b>${esc(c.name)}</b><small>${collNb(c)} adresse${collNb(c) > 1 ? "s" : ""}</small></button>`).join("")}
    </div>${all.length ? "" : listeVide("Range tes adresses en collections (Date, Anniversaire, Avec les parents…) depuis une fiche, puis envoie-les à un ami.")}`;
}
// État vide d'un onglet de « Mes listes » : même présentation partout, avec de quoi démarrer.
const listeVide = (texte) => `<div class="list-vide"><p>${texte}</p><button class="btn primary" data-lists-go>Explorer les adresses</button></div>`;
// Onglet « Mes listes » : envies (cœurs), collections, et mon classement (adresses testées, par note).
const LISTS_TABS = [["envies", "Envies"], ["colls", "Collections"], ["top", "Classement"]];
// Mon classement, dans l'ordre affiché (et envoyé) : la note, puis le nom.
const topTri = () => S.places.filter((p) => p.tested && p.rating).sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
function listsBody(L, head) {
  // Rien en envies mais une collection remplie : on ouvre celle-ci, sinon l'adresse gardée paraît perdue.
  const tab = L.tab || (!S.places.some((p) => p.want) && colls().some((c) => (c.ids || []).length) ? "colls" : "envies");
  const seg = `<div class="lists-seg" role="tablist">${LISTS_TABS.map(([k, t]) => `<button role="tab" class="${k === tab ? "on" : ""}" aria-selected="${k === tab}" data-lists-tab="${k}">${t}</button>`).join("")}</div>`;
  let body = "";
  if (tab === "envies") {
    const items = S.places.filter((p) => p.want);
    body = items.length ? gfGrouped(items) : listeVide("Touche le cœur d'une fiche pour la garder ici.");
  } else if (tab === "colls") {
    body = collRail(true);
  } else {
    const rated = topTri();
    const unrated = S.places.filter((p) => p.tested && !p.rating).length;
    body = rated.length
      ? `<div class="top-acts"><button class="btn" data-top-share>${icon("share")}Envoyer mon top</button></div>
        <div class="cards top-list">${rated.map((p, i) => `<div class="top-item" style="--n:${p.rating}"><span class="top-n">${i + 1}</span><span class="top-s">${"★".repeat(p.rating)}</span>${gfCard(p)}</div>`).join("")}</div>
        ${unrated ? `<p class="none">${unrated} adresse${unrated > 1 ? "s" : ""} testée${unrated > 1 ? "s" : ""} sans note : ouvre leur fiche pour leur donner des étoiles.</p>` : ""}`
      : listeVide("Note tes adresses testées avec les étoiles de leur fiche&nbsp;: ton classement se construit ici.");
  }
  return head("Mes listes", seg) + body;
}

// Page d'une collection (la mienne, ou reçue par lien).
function collBody(L, head) {
  if (L.sharedColl) {
    const sc = L.sharedColl, items = sc.i.map((id) => S.places.find((p) => p.id === id)).filter(Boolean);
    const x = sc.places || [], n = items.length + x.length;
    return head(esc(collNom(sc.n)), `<p class="coll-sub">Collection reçue · ${n} adresse${n > 1 ? "s" : ""}</p>
      <div class="coll-acts"><button class="btn primary" data-coll-save>Enregistrer dans mes collections</button>${x.length ? gfRecuesBouton(sc, "btn", x.length > 1 ? `Garder ses ${x.length} adresses` : `Garder l'adresse de ton ami (${esc(x[0].name)})`) : ""}</div>`)
      + (x.length ? `<p class="ville-note">Les adresses de ton ami (${x.length}) :</p>${gfRecuesListe(x)}` : "")
      + (items.length ? `${x.length ? `<p class="ville-note">Et dans Cozy Spots :</p>` : ""}<div class="cards" style="margin-top:14px">${items.map((p) => gfCard(p)).join("")}</div>` : x.length ? "" : `<p class="none">Ces adresses ne sont pas dans ta liste.</p>`);
  }
  const c = collOf(L.coll);
  if (!c) return head("Collection") + `<p class="none">Cette collection n'existe plus.</p>`;
  const items = c.ids.map((id) => S.places.find((p) => p.id === id)).filter(Boolean);
  const m = collEnvoi(c).miennes.length;
  return head(esc(c.name), `<div class="coll-acts"><button class="btn" data-coll-share="${esc(c.id)}">${icon("share")}Envoyer</button>
      <button class="btn ghost" data-coll-rename="${esc(c.id)}">Renommer</button><button class="btn ghost danger" data-coll-del="${esc(c.id)}">Supprimer</button></div>${m ? `<p class="ville-note">En l'envoyant, ${m > 1 ? `tes ${m} adresses ajoutées partent` : "ton adresse ajoutée part"} avec : nom, adresse, type, site et Instagram, sans tes notes.</p>` : ""}`)
    + `<div class="cards" style="margin-top:14px">${items.map((p) => gfCard(p)).join("") || `<p class="none">Ajoute des adresses depuis leur fiche (bouton « Ajouter à une collection »).</p>`}</div>`;
}
// Lien de partage : le nom et la liste des adresses, lisibles par n'importe qui ayant l'appli.
const b64e = (s) => btoa(unescape(encodeURIComponent(gfSansDemi(s)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64d = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));
// Ce qui part d'une collection : les adresses de Cozy Spots (leur identifiant) et les miennes, comme pour une ville
// (nom et adresse, jamais les notes, 50 au plus). Celles reçues d'un ami ne repartent pas.
function collEnvoi(c) {
  const base = new Set(S.base.map((p) => p.id)), la = S.places.filter((p) => c.ids.includes(p.id));
  // Jamais une adresse masquée (pour mes amis, ou retirée de chez moi) : seulement celles visibles ici.
  const visibles = new Set(la.filter((p) => !p.hidden).map((p) => p.id));
  const ids = c.ids.filter((id) => base.has(id) && visibles.has(id));
  const miennes = la.filter((p) => !base.has(p.id) && !p.fromFriend && !p.hidden && p.list !== "pending").slice(-GF_VILLE_X);
  return { ids, miennes, restent: c.ids.length - ids.length - miennes.length };
}
// Envoie, sauf si des adresses doivent rester : on le dit d'abord, et un 2e toucher envoie
// (un deuxième toucher plutôt qu'une question : la fenêtre de partage de l'iPhone exige un toucher direct).
function envoyerColl(bouton, c, horsListe = 0) {
  const e = collEnvoi(c), n = e.ids.length + e.miennes.length, restent = e.restent + horsListe;
  if (!n) { toast(restent ? "Rien à envoyer : ces adresses sont masquées ou reçues d'un ami" : "Aucune adresse à envoyer"); return; }
  if (restent && !bouton.dataset.confirm) {
    bouton.dataset.confirm = "1";
    bouton.textContent = `Envoyer les ${n} autres`;
    toast(`${restent} adresse${restent > 1 ? "s" : ""} (masquée${restent > 1 ? "s" : ""} ou reçue${restent > 1 ? "s" : ""} d'un ami) ne ${restent > 1 ? "peuvent" : "peut"} pas être envoyée${restent > 1 ? "s" : ""}. Touche encore pour envoyer le reste.`);
    return;
  }
  shareColl(c);
}
async function shareColl(c) {
  const { ids, miennes } = collEnvoi(c), n = ids.length + miennes.length;
  const url = `${window.GF_NATIVE && window.GATE_CFG ? window.GATE_CFG.link : location.origin + location.pathname}?collection=${b64e(JSON.stringify({ n: c.name, i: ids }))}${miennes.length ? `&x=${b64e(JSON.stringify(miennes.map(gfVilleX)))}` : ""}`;
  const text = `${c.name} : ${n} adresse${n > 1 ? "s" : ""} sur Cozy Spots`;
  try {
    if (navigator.share) await navigator.share({ title: c.name, text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); toast("Lien copié"); }
  } catch { /* partage annulé */ }
}
// Ouverture d'un lien ?collection=… : appelé au démarrage. Renvoie true si le lien a été pris en charge.
function collFromLink(qs) {
  const raw = qs.get("collection");
  if (!raw) return false;
  history.replaceState(null, "", location.pathname);
  try {
    const o = JSON.parse(b64d(raw));
    if (!o || typeof o.n !== "string" || !Array.isArray(o.i)) throw new Error();
    show("accueil");
    const places = gfVilleRecues(qs.get("x"), null);
    gfOpen({ sharedColl: { n: gfCoupe(o.n, 40), i: o.i.filter((x) => typeof x === "string").slice(0, 300), places } });
    if (places.illisible) toast(GF_LIEN_COUPE);
  } catch { show("accueil"); toast("Lien de collection illisible"); }
  return true;
}

/* ---------- Événements ---------- */
let orderTimer;
document.addEventListener("input", (e) => {
  if (e.target.id !== "toOrder" || !current) return;
  const id = current.id, v = e.target.value;
  clearTimeout(orderTimer);
  orderTimer = setTimeout(() => { setEdit(id, { toOrder: v.trim() }); if (current && current.id === id) current = S.places.find((x) => x.id === id) || current; }, 400);
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "collNew" || !current) return;
  e.preventDefault();
  const tape = e.target.n.value.trim(), name = gfNomColl(tape);
  if (!name || (window.Moderation && window.Moderation.refus(tape))) return;
  const all = colls(), id = current.id;
  let c = all.find((x) => norm(x.name) === norm(name));
  if (!c) { c = { id: "c-" + Date.now().toString(36), name, ids: [] }; all.push(c); }
  if (!c.ids.includes(id)) c.ids.push(id);
  saveColls(all); openSheet(id, true); toast(`${name !== gfSansDemi(tape) ? "Nom raccourci. " : ""}Ajouté à « ${gfNomCourt(c.name)} »`);
});
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("button");
  if (!b) return;
  if (b.hasAttribute("data-coll-pick") && current) {
    const box = $("#collPick"); box.innerHTML = collPickHtml(current); box.hidden = !box.hidden;
    if (!box.hidden && !colls().length) box.querySelector("input").focus();
    return;
  }
  if (b.dataset.collToggle && current) {
    const all = colls(), c = all.find((x) => x.id === b.dataset.collToggle), id = current.id;
    if (!c) return;
    c.ids = c.ids.includes(id) ? c.ids.filter((x) => x !== id) : [...c.ids, id];
    saveColls(all); openSheet(id, true);
    const box = $("#collPick"); box.innerHTML = collPickHtml(current); box.hidden = false;
    return;
  }
  if (b.hasAttribute("data-notclosed") && current) { const id = current.id; setEdit(id, { closed: 0 }); renderAll(); openSheet(id, true); toast("Badge retiré"); return; }
  if (b.dataset.collOpen) { closeSheet(); if (S.view !== "accueil") location.hash = "accueil"; setTimeout(() => gfOpen({ coll: b.dataset.collOpen }), 0); return; }
  if (b.dataset.collShare) {
    const c = collOf(b.dataset.collShare);
    if (c) envoyerColl(b, c);
    return;
  }
  if (b.dataset.collRename) {
    const all = colls(), c = all.find((x) => x.id === b.dataset.collRename);
    const n = c && prompt("Nouveau nom de la collection", c.name);
    if (n && n.trim() && !(window.Moderation && window.Moderation.refus(n))) { const court = gfNomColl(n.trim()); c.name = court; saveColls(all); renderHome(); if (court !== gfSansDemi(n.trim())) toast("Nom raccourci"); }
    return;
  }
  if (b.dataset.collDel) {
    if (b.dataset.confirm) { saveColls(colls().filter((x) => x.id !== b.dataset.collDel)); gfOpen({ want: 1, tab: "colls" }); toast("Collection supprimée"); }
    else { b.dataset.confirm = "1"; b.textContent = "Touche encore pour confirmer"; }
    return;
  }
  if (b.hasAttribute("data-lists-go")) { GF.list = null; if (location.hash === "#accueil") show("accueil"); else location.hash = "accueil"; window.scrollTo({ top: 0 }); return; }
  if (b.dataset.listsTab) { gfOpen({ want: 1, tab: b.dataset.listsTab }, true); return; }
  if (b.hasAttribute("data-top-share")) {
    // Celles qui ne peuvent pas partir (reçues d'un ami) sont retirées avant de prendre les 20 premières.
    const base = new Set(S.base.map((p) => p.id)), tout = topTri(), ok = tout.filter((p) => !p.hidden && (base.has(p.id) || (!p.fromFriend && p.list !== "pending"))), top = ok.slice(0, 20);
    envoyerColl(b, { name: `Mon top ${top.length}`, ids: top.map((p) => p.id) }, tout.length - ok.length);
    return;
  }
  if (b.hasAttribute("data-coll-save") && GF.list?.sharedColl) {
    const sc = GF.list.sharedColl, all = colls(), nom = collNom(sc.n);
    const adresses = () => [...new Set([...sc.i, ...(sc.places || []).map((p) => dejaLa(p)?.id || p.id)])].filter((id) => S.places.some((p) => p.id === id));
    // La même (même nom d'origine, mêmes adresses) est déjà là : on l'ouvre au lieu d'en faire une copie « (reçue) ».
    const la = adresses(), complet = la.length >= new Set([...sc.i, ...(sc.places || []).map((p) => p.id)]).size;
    const deja = complet && all.find((x) => (x.name === nom || x.name === `${nom} (reçue)`) && x.ids.length === la.length && la.every((id) => x.ids.includes(id)));
    if (deja) { gfOpen({ coll: deja.id }); toast("Déjà dans tes collections"); return; }
    gfVilleGarder(); // les adresses de l'ami doivent être chez moi pour entrer dans la collection
    const c = { id: "c-" + Date.now().toString(36), name: all.some((x) => x.name === nom) ? `${nom} (reçue)` : nom, ids: adresses() };
    all.push(c); saveColls(all); gfOpen({ coll: c.id }); toast("Collection enregistrée");
  }
});
// L'état « ouvert / fermé » change avec l'heure : on rafraîchit l'écran quand on revient dans l'appli.
let ohHiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { ohHiddenAt = Date.now(); return; }
  if (!S.places.length || Date.now() - ohHiddenAt < 120000) return;
  if (S.view === "accueil" && typeof renderHome === "function") renderHome();
  if (current && !$("#sheet").hidden) openSheet(current.id, true);
});
