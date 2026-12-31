"use strict";
// Accueil, position, « au hasard », listes rapides et réglages.
// Chargé après app.js : il en reprend les outils ($, S, store, rowHtml, openSheet…).

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? "Bonne nuit" : h < 12 ? "Bonjour" : h < 18 ? "Bon après-midi" : "Bonsoir";
};

// ---------- Thème ----------
const applyTheme = (t) => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
applyTheme(store.get("theme", ""));

// ---------- Position ----------
// Une position n'est gardée que si elle est récente : au-delà, on ne l'affiche plus comme « ma position »
// (sinon l'appli peut te placer là où tu étais il y a des heures).
const FRESH = 5 * 60 * 1000;
// Précision (en mètres) en dessous de laquelle un point est fiable (GPS). Au-dessus : Wi-Fi ou réseau, approximatif.
const GOOD_ACC = 100;
const isFresh = (m, age) => !!m && Date.now() - m.t < (age || FRESH);
{ const last = store.get("me", null); if (isFresh(last)) S.me = last; else store.set("me", null); }
let locating = null, watching = null, geoRatee = false, geoDenied = false, geoGranted = false;
// Position autorisée une fois → on s'en souvient (geoOk) : ensuite on la suit en continu (watchPosition)
// dès l'ouverture de la carte, sans attendre un bouton, et on ne la redemande jamais pendant que l'appli est ouverte.
const geoOk = () => !!store.get("geoOk", 0);
// Interrupteur « Utiliser ma position » (Réglages › Ma position) : coupé, l'appli ne demande ni ne suit plus la position.
const geoOff = () => !!store.get("geoOff", 0);
// Où réautoriser la position quand elle a été refusée : dans l'appli des stores, ce sont les réglages du téléphone.
const geoFix = () => (window.GF_NATIVE
  ? (document.documentElement.classList.contains("native-android") ? "Paramètres du téléphone › Applis › Cozy Spots › Autorisations › Position" : "Réglages de l'iPhone › Cozy Spots › Position")
  : "Réglages › Safari › Position › Autoriser");
const savePos = (pos) => {
  const c = pos.coords, acc = c.accuracy || 9999;
  // Un point approximatif (Wi-Fi, antenne) ne remplace jamais un point GPS précis obtenu il y a moins de 2 min.
  if (S.me && acc > GOOD_ACC && (S.me.acc || 9999) < acc && isFresh(S.me, 120000)) return S.me;
  S.me = { lat: c.latitude, lng: c.longitude, acc: Math.round(acc), t: Date.now() };
  // En marchant, le GPS donne aussi la direction : elle sert quand la boussole n'est pas disponible.
  if (typeof setGpsHeading === "function") setGpsHeading(c.heading != null && !isNaN(c.heading) && c.speed != null && c.speed > 0.6 ? c.heading : null);
  store.set("me", S.me); store.set("geoOk", 1);
  if (typeof showMe === "function") showMe();
  return S.me;
};
// Le GPS précis en continu vide la batterie : on ne le suit que sur la Carte, et jamais appli en arrière-plan.
// Ailleurs (« Près de moi », distances), un point neuf suffit (freshFix).
function startWatch() {
  if (watching != null || geoDenied || geoOff() || !navigator.geolocation) return;
  if (S.view !== "carte" || document.hidden) return;
  watching = navigator.geolocation.watchPosition(savePos, (err) => {
    if (err.code === 1) { geoDenied = true; store.set("geoOk", 0); navigator.geolocation.clearWatch(watching); watching = null; }
  }, { enableHighAccuracy: true, maximumAge: 0 });
}
// Demande une position neuve au GPS (jamais une position gardée en cache par le téléphone).
// Si le premier point est approximatif, on attend quelques secondes un point plus précis.
function freshFix() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error("indisponible")); return; }
    let best = null, done = false, id = null;
    const finish = () => {
      if (done) return; done = true;
      if (id != null) navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      if (best) resolve(savePos(best)); else reject(new Error("délai"));
    };
    const timer = setTimeout(finish, 12000);
    id = navigator.geolocation.watchPosition((pos) => {
      if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
      if (pos.coords.accuracy <= GOOD_ACC) finish();
      else if (!S.me || !isFresh(S.me)) { savePos(pos); setTimeout(finish, 6000); } // affiche déjà l'approximatif, affine ensuite
    }, (err) => {
      if (done) return;
      // Raté passager (GPS qui démarre, signal faible) : on continue d'attendre un point jusqu'au délai.
      // Seul un refus arrête tout de suite.
      if (!err || err.code !== 1) return;
      done = true; clearTimeout(timer);
      if (id != null) navigator.geolocation.clearWatch(id);
      if (best) { resolve(savePos(best)); return; }
      reject(err);
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
  });
}
// quiet : appel automatique (ouverture de l'appli, de la carte) → aucun message en bas de l'écran.
// Les messages ne s'affichent que quand on a touché un bouton de position.
function locateMe(force, quiet) {
  // Position GPS récente et précise : pas de nouvelle demande.
  if (!force && isFresh(S.me, 120000) && (S.me.acc || 9999) <= GOOD_ACC) { if (geoGranted) startWatch(); return Promise.resolve(S.me); }
  // Position suivie en continu et précise : elle est déjà à jour.
  if (watching != null && isFresh(S.me, 30000) && (S.me.acc || 9999) <= GOOD_ACC) return Promise.resolve(S.me);
  if (geoOff()) { if (!quiet) toast("Position coupée : réactive-la dans Réglages › Ma position"); return Promise.reject(new Error("coupée")); }
  if (geoDenied) { if (!quiet) toast("Position refusée : " + geoFix()); return Promise.reject(new Error("refusé")); }
  if (locating) return locating;
  locating = freshFix().then((me) => { geoRatee = false; startWatch(); return me; }, (err) => {
    geoRatee = !(err && err.code === 1);
    if (err && err.code === 1) { geoDenied = true; store.set("geoOk", 0); }
    // Le suivi continu a déjà une position récente : la position marche, pas de message.
    if (err && err.code !== 1 && isFresh(S.me, 60000)) return S.me;
    if (!quiet) toast(err && err.code === 1 ? "Position refusée : " + geoFix() : "Position introuvable pour l'instant, réessaie dehors ou près d'une fenêtre");
    throw err;
  }).finally(() => { locating = null; });
  return locating;
}
function stopWatch() {
  if (watching != null) { navigator.geolocation.clearWatch(watching); watching = null; }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) stopWatch(); else if (S.view === "carte" && geoOk()) startWatch(); });
// Couper la position (interrupteur des Réglages) : on arrête de la suivre et on oublie la dernière.
function stopGeo() {
  if (watching != null) { navigator.geolocation.clearWatch(watching); watching = null; }
  S.me = null; store.set("me", null); mapCentered = false;
  if (meMarker) { meMarker.remove(); meMarker = null; }
}
// Carte ouverte : si la position a déjà été autorisée une fois, on se localise tout seul.
// Une position vieille de plus de 5 min n'est pas affichée : on en redemande une neuve.
let mapCentered = false;
function autoLocateOnMap() {
  if (!geoOk() || geoDenied || geoOff()) return;
  if (S.me && !isFresh(S.me)) { S.me = null; if (meMarker) { meMarker.remove(); meMarker = null; } }
  if (typeof showMe === "function") showMe();
  // Carte d'une autre ville (New York…) et position loin d'elle : on reste sur la ville choisie.
  const loin = (me) => typeof gfMapVille === "function" && gfMapVille() !== "paris" && gfMapCentre()?.distanceTo([me.lat, me.lng]) > 100000;
  const center = (me) => { if (!mapCentered && typeof map !== "undefined" && map && me && !loin(me)) { mapCentered = true; const s = map.getSize(), vue = typeof gfVueMoi === "function" ? gfVueMoi(me, gfPtsCarte(), s.x, s.y) : { c: [me.lat, me.lng], z: 15 }; if (vue) map.setView(vue.c, vue.z); } };
  if (watching != null && isFresh(S.me, 30000)) { center(S.me); return; }
  locateMe(true, true).then(center).catch(() => {});
}
// Si la position est déjà autorisée, on la suit sans rien demander.
navigator.permissions?.query({ name: "geolocation" }).then((st) => {
  geoGranted = st.state === "granted";
  if (st.state === "granted" && !geoOff()) { store.set("geoOk", 1); startWatch(); locateMe(true, true).then(() => renderAll()).catch(() => {}); }
  if (st.state === "denied") { geoDenied = true; store.set("geoOk", 0); }
  st.onchange = () => { geoDenied = st.state === "denied"; geoGranted = st.state === "granted"; if (st.state === "granted" && !geoOff()) { store.set("geoOk", 1); startWatch(); } };
}).catch(() => {});

// ---------- Partager ----------
// Partager une adresse : une belle carte (image) avec la photo, le nom, le quartier et le résumé, plus un lien
// qui présente l'adresse et l'appli (rejoindre.html?lieu=…). On montre la carte d'abord : le partage part au toucher
// (Safari n'accepte un partage que juste après un geste).
const SITE_URL = "https://tulliodisegni-art.github.io/The-good-food-list/";
// Une adresse ajoutée à la main n'existe pas chez l'ami : son nom, son adresse… partent dans le lien (paramètre x, comme
// une ville ou une collection ; jamais les notes ni les avis).
const placeLink = (p) => `${SITE_URL}rejoindre.html?lieu=${enc(p.id)}${(S.base || []).some((b) => b.id === p.id) ? "" : `&x=${b64e(JSON.stringify([gfVilleX(p)]))}`}`;
const placeWhere = (p) => (p.list !== "villes" && p.arr ? `Paris ${p.arr === 1 ? "1er" : p.arr + "e"}` : p.city || (typeof gfCityOf === "function" && gfCityOf(p) === "ny" ? "New York" : "Paris"));
function shareText(p) {
  return `${p.name} · ${[p.cuisine || p.cat, placeWhere(p)].filter(Boolean).join(" · ")}${p.address ? "\n" + p.address : ""}\nTrouvé sur Cozy Spots : ${placeLink(p)}`;
}
function cardImg(src) {
  return new Promise((ok) => {
    if (!src) return ok(null);
    const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async";
    const t = setTimeout(() => ok(null), 5000);
    im.onload = () => { clearTimeout(t); ok(im); }; im.onerror = () => { clearTimeout(t); ok(null); };
    im.src = src;
  });
}
function cardLines(ctx, text, maxW, maxLines) {
  const words = String(text || "").split(/\s+/).filter(Boolean), lines = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (ctx.measureText(t).width <= maxW) { cur = t; continue; }
    if (cur) lines.push(cur); cur = w;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    let l = lines[maxLines - 1]; while (l && ctx.measureText(l + "…").width > maxW) l = l.replace(/\s*\S+$/, "");
    lines[maxLines - 1] = l + "…";
  }
  return lines;
}
async function placeCard(p) {
  const W = 1080, H = 1350, PH = 700, M = 72;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  try { await Promise.all([document.fonts.load('400 80px "Gloock"'), document.fonts.load('600 34px "Manrope"'), document.fonts.load('800 26px "Manrope"')]); } catch (e) {}
  const [photo, logo] = await Promise.all([cardImg(p.photo), cardImg("icons/icon-192.png")]);
  const accent = "#1d3b78";
  ctx.fillStyle = "#f6f2ea"; ctx.fillRect(0, 0, W, H);
  // Photo (ou grand monogramme sur fond de couleur)
  if (photo) {
    const r = Math.max(W / photo.width, PH / photo.height), w = photo.width * r, h = photo.height * r;
    ctx.drawImage(photo, (W - w) / 2, (PH - h) / 2, w, h);
  } else {
    ctx.fillStyle = accent; ctx.fillRect(0, 0, W, PH);
    ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.font = '400 520px "Gloock", Georgia, serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText((p.name || "?")[0].toUpperCase(), W / 2, PH / 2 + 30); ctx.textAlign = "left";
  }
  // Étiquette du quartier, comme une plaque de rue
  const where = placeWhere(p);
  ctx.font = '800 30px "Manrope", system-ui, sans-serif'; ctx.textBaseline = "middle";
  const tw = ctx.measureText(where).width;
  ctx.fillStyle = accent; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(M, PH - 36, tw + 48, 72, 14) : ctx.rect(M, PH - 36, tw + 48, 72); ctx.fill();
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(M + 6, PH - 30, tw + 36, 60, 10) : ctx.rect(M + 6, PH - 30, tw + 36, 60); ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.fillText(where, M + 24, PH + 1);
  // Nom, type, résumé
  let y = PH + 110;
  ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#14182a"; ctx.font = '400 84px "Gloock", Georgia, serif';
  for (const l of cardLines(ctx, p.name, W - 2 * M, 2)) { ctx.fillText(l, M, y); y += 92; }
  const sub = [p.cuisine || p.cat, p.price ? "€".repeat(p.price) : "", p.address ? String(p.address).replace(/,?\s*\d{5}\s*Paris$/i, "") : ""].filter(Boolean).join("  ·  ");
  ctx.fillStyle = accent; ctx.font = '700 32px "Manrope", system-ui, sans-serif';
  ctx.fillText(cardLines(ctx, sub, W - 2 * M, 1)[0] || "", M, y - 20); y += 46;
  ctx.fillStyle = "#3b4053"; ctx.font = '500 34px "Manrope", system-ui, sans-serif';
  for (const l of cardLines(ctx, p.summary || "", W - 2 * M, Math.max(1, Math.floor((H - 150 - y) / 48)))) { ctx.fillText(l, M, y); y += 48; }
  // Pied : logo et nom de l'appli
  ctx.fillStyle = "#e6dfd2"; ctx.fillRect(M, H - 130, W - 2 * M, 2);
  if (logo) ctx.drawImage(logo, M, H - 102, 64, 64);
  ctx.fillStyle = "#14182a"; ctx.font = '400 40px "Gloock", Georgia, serif'; ctx.fillText("Cozy Spots", M + (logo ? 84 : 0), H - 56);
  ctx.fillStyle = "#7a7f90"; ctx.font = '600 26px "Manrope", system-ui, sans-serif'; ctx.textAlign = "right";
  ctx.fillText("Les bonnes adresses, choisies une à une", W - M, H - 58); ctx.textAlign = "left";
  return new Promise((ok) => cv.toBlob((b) => ok(b), "image/jpeg", 0.9));
}
let SHARE_CARD = null;
async function sharePlace(p) {
  window.mesure && mesure("adresse_partagee");
  // Ouvert depuis sa fiche : la croix y ramène (voir fermerFiche).
  const retour = !$("#sheet").hidden && current && current.id === p.id ? { id: p.id, y: $("#sheet").scrollTop } : null;
  openPanel(`<h2 class="panel-title">Partager ${esc(p.name)}</h2><p class="panel-sub">Une jolie carte à envoyer, avec le lien de l'adresse.</p>
    <div class="share-card" id="shareCard"><span class="spin">Je prépare la carte…</span></div>
    <div class="share-acts"><button class="btn primary" data-share-card disabled>Envoyer la carte</button><button class="btn" data-share-link>Envoyer juste le lien</button></div>`, "share-panel");
  SHARE_CARD = { p, blob: null, retour };
  let blob = null;
  try { blob = await placeCard(p); } catch (e) { blob = null; }
  if (!SHARE_CARD || SHARE_CARD.p !== p) return;
  SHARE_CARD.blob = blob;
  const box = $("#shareCard"), btn = document.querySelector("[data-share-card]");
  if (!box) return;
  if (!blob) { box.innerHTML = `<p class="none">La carte n'a pas pu être préparée. Tu peux envoyer le lien.</p>`; return; }
  box.innerHTML = `<img alt="Carte de ${esc(p.name)}" src="${URL.createObjectURL(blob)}">`;
  if (btn) btn.disabled = false;
}
async function shareLinkOnly(p) {
  const text = shareText(p);
  try {
    if (navigator.share) await navigator.share({ title: p.name, text });
    else { await navigator.clipboard.writeText(text); toast("Lien copié"); }
  } catch (e) { /* partage annulé */ }
}
async function shareCardNow() {
  const c = SHARE_CARD; if (!c || !c.blob) return;
  const p = c.p, text = shareText(p), name = (norm(p.name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "adresse") + ".jpg";
  try {
    if (window.GFShareFile) { await window.GFShareFile(c.blob, name, p.name, text); return; } // appli iPhone / Android
    const file = new File([c.blob], name, { type: "image/jpeg" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: p.name, text }); return; }
    // Ordinateur : on télécharge la carte et on copie le texte.
    const a = document.createElement("a"); a.href = URL.createObjectURL(c.blob); a.download = name; a.click();
    try { await navigator.clipboard.writeText(text); toast("Carte enregistrée, lien copié"); } catch (e) { toast("Carte enregistrée"); }
  } catch (e) { if (!e || e.name !== "AbortError") shareLinkOnly(p); }
}
document.addEventListener("click", (e) => {
  if (!e.target.closest) return;
  if (e.target.closest("[data-share-card]")) { shareCardNow(); return; }
  if (e.target.closest("[data-share-link]") && SHARE_CARD) shareLinkOnly(SHARE_CARD.p);
});

// ---------- Petites cartes ----------
function cardHtml(p, sub) {
  const d = distLabel(p);
  return `<button class="pcard" data-open-place="${esc(p.id)}">
    ${thumbHtml(p, "pc-img")}
    ${p.tested ? `<span class="pc-badge" aria-label="Déjà testé">${CHECK_SVG}</span>` : p.want ? `<span class="pc-badge want">${HEART}</span>` : ""}
    <span class="pc-name">${esc(p.name)}</span>
    <span class="pc-sub">${esc(sub ?? p.cat ?? "")}${p.price ? ` · ${euros(p.price)}` : ""}${d ? ` · ${d}` : ""}</span>
  </button>`;
}
const carousel = (items, sub) => `<div class="carousel">${items.map((p) => cardHtml(p, sub ? sub(p) : undefined)).join("")}</div>`;
const placeSub = (p) => (p.list === "paris" ? `${p.cat} · ${p.arr ? arrLabel(p.arr) : "Paris"}` : p.list === "villes" ? `${p.cat} · ${p.city}` : p.cat);

// Tirage du jour : le même toute la journée, différent le lendemain.
function dailyPick(items, n) {
  const day = new Date().toISOString().slice(0, 10);
  const h = (s) => { let x = 0; for (const c of day + s) x = (x * 31 + c.charCodeAt(0)) | 0; return x; };
  return [...items].sort((a, b) => h(a.id) - h(b.id)).slice(0, n);
}

const QUICK_ICONS = {
  near: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/>',
  random: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1.3"/><circle cx="16" cy="16" r="1.3"/><circle cx="16" cy="8" r="1.3"/><circle cx="8" cy="16" r="1.3"/><circle cx="12" cy="12" r="1.3"/>',
  want: '<path d="M12 20.5s-7.5-4.6-9.2-9.4C1.7 7.8 3.9 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.7 1.1-1.6 2.7-2.7 4.7-2.7 3.4 0 5.6 3.3 4.5 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/>',
  add: '<rect x="3" y="5" width="18" height="15" rx="3"/><circle cx="9" cy="11" r="2"/><path d="m21 17-5-5-9 8"/>',
};
const qi = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${QUICK_ICONS[k]}</svg>`;

// ---------- Accueil ----------
function renderHome() {
  const home = $("#home"), res = $("#homeResults");
  if (!home) return;
  // Appelé avant les données (avis chargés au démarrage) : rien à montrer, surtout pas des « 0 ».
  if (!S.base?.length && !S.charge) { home.innerHTML = `<p class="none">Chargement des adresses…</p>`; return; }
  const q = norm(S.q).trim();
  res.hidden = !q; home.hidden = !!q;
  if (q) { renderSearch(q); return; }

  const all = S.places.filter((p) => p.list !== "pending");
  const paris = all.filter((p) => p.list === "paris"), prec = all.filter((p) => p.list === "precieuses");
  const wants = all.filter((p) => p.want);
  const best = all.filter((p) => p.rating >= 4).sort((a, b) => b.rating - a.rating);
  const recent = store.get("custom", []).filter((p) => p.list !== "pending").sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map((c) => S.places.find((p) => p.id === c.id)).filter(Boolean).slice(0, 10);
  const near = S.me ? all.filter((p) => p.lat).map((p) => [p, distM(S.me, p)]).sort((a, b) => a[1] - b[1]).slice(0, 12).map(([p]) => p) : [];
  const tested = paris.filter((p) => p.tested).length;
  const pct = paris.length ? Math.round((tested / paris.length) * 100) : 0;

  // Envies : les types les plus présents dans ta liste de Paris, et trois univers des Précieuses.
  const cats = [...groupBy(paris, (p) => p.cat).entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 10).map(([c]) => c);
  const moods = [
    ...cats.map((c) => `<button class="mood" data-mood="${esc(c)}" style="--mc:${catVar(c)}">${esc(c)}</button>`),
    `<button class="mood" data-price-go="1" style="--mc:var(--c-cafe)">Petit budget</button>`,
    `<button class="mood" data-diet-go="kasher" style="--mc:var(--c-jp)">Kasher</button>`,
    `<button class="mood" data-diet-go="halal" style="--mc:var(--c-it)">Halal</button>`,
    `<button class="mood" data-price-go="4" style="--mc:var(--c-fun)">Grande occasion</button>`,
    `<button class="mood" data-univ-go="verre" style="--mc:var(--c-bar)">Un rooftop</button>`,
    `<button class="mood" data-univ-go="sortir" style="--mc:var(--c-orient)">Sortir ce soir</button>`,
    `<button class="mood" data-univ-go="activites" style="--mc:var(--c-fun)">Une activité</button>`,
  ].join("");

  const byArr = groupBy(paris, (p) => p.arr);
  const heat = Array.from({ length: 20 }, (_, i) => {
    const ps = byArr.get(i + 1) || [], t = ps.filter((p) => p.tested).length, f = ps.length ? t / ps.length : 0;
    return `<button class="heat" data-arr-go="${i + 1}" style="--f:${Math.round(f * 100)}%" aria-label="${arrLabel(i + 1)} : ${t} sur ${ps.length} testés">
      <span class="h-n">${arrHtml(i + 1)}</span><span class="h-c">${t}/${ps.length}</span></button>`;
  }).join("");

  const discover = dailyPick(prec.filter((p) => !p.tested && p.photo), 8);
  const discoverMore = discover.length < 8 ? dailyPick(prec.filter((p) => !p.tested && !p.photo), 8 - discover.length) : [];
  const parisPick = dailyPick(paris.filter((p) => !p.tested && p.photo), 8);

  const section = (title, sub, body, more = "") => `<section class="hsec"><div class="hsec-head"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div>${more}</div>${body}</section>`;

  home.innerHTML = `
    <div class="quick-grid">
      <button class="qtile" data-home="near">${qi("near")}<b>Près de moi</b><span>${S.me ? "Autour de toi" : "Active ta position"}</span></button>
      <button class="qtile" data-home="random">${qi("random")}<b>Au hasard</b><span>Laisse-toi surprendre</span></button>
      <button class="qtile" data-home="want">${qi("want")}<b>Mes envies</b><span>${wants.length ? `${wants.length} adresse${wants.length > 1 ? "s" : ""}` : "Touche le cœur d'une fiche"}</span></button>
      <a class="qtile" href="#ajouter">${qi("add")}<b>Ajouter</b><span>Capture, lien ou à la main</span></a>
    </div>

    ${section("Une envie de…", "", `<div class="moods">${moods}</div>`)}

    ${near.length ? section("Près de toi", "Les adresses les plus proches", carousel(near, placeSub), `<button class="more" data-home="near">Tout voir</button>`)
      : `<button class="locate-cta" data-home="locate">${qi("near")}<span><b>Voir ce qu'il y a autour de toi</b><small>Autorise ta position pour les distances et les adresses proches</small></span></button>`}

    ${wants.length ? section("Mes envies", "Les adresses où tu veux aller", carousel(wants, placeSub), `<button class="more" data-home="want">Tout voir</button>`) : ""}

    ${best.length ? section("Mes meilleures adresses", "Celles que tu as notées 4 ou 5 étoiles", carousel(best, placeSub)) : ""}

    ${parisPick.length ? section("À tester dans Paris", "Une sélection du jour parmi tes adresses pas encore testées", carousel(parisPick, placeSub)) : ""}

    ${section("Ton Paris", `${tested} adresse${tested > 1 ? "s testées" : " testée"} sur ${paris.length}`, `
      <div class="progress"><div class="bar"><span style="width:${pct}%"></span></div><b>${pct} %</b></div>
      <div class="heat-grid">${heat}</div>
      <p class="hint">Touche un arrondissement pour voir ses adresses.</p>`)}

    ${section("Les Précieuses du jour", "Adresses d'exception pas encore testées", carousel([...discover, ...discoverMore]))}

    ${recent.length ? section("Ajoutés récemment", "", carousel(recent, placeSub)) : ""}
    ${AVIS.list.length ? section("Les avis des amis", "Ce que les autres ont pensé de tes adresses", `<div class="rows">${AVIS.list.slice(0, 6).map((a) => {
      const p = S.places.find((x) => x.id === a.place_id);
      return p ? `<div class="row"><button class="row-main" data-open-place="${esc(p.id)}">${thumbHtml(p)}<span class="rtext"><span class="row-name">${esc(p.name)} <span class="row-rating">${a.rating ? STAR + a.rating : ""}</span></span>
        <span class="row-meta">${esc(a.author)}${a.comment ? ` : « ${esc(a.comment.slice(0, 80))}${a.comment.length > 80 ? "…" : ""} »` : ""}</span></span></button></div>` : "";
    }).join("")}</div>`) : ""}

    ${section("Ailleurs", "", `<div class="city-cards">${CITIES.map((c) => {
      const n = all.filter((p) => p.city === c.name).length;
      return `<button class="city-card" data-city-go="${esc(c.name)}" style="--uc:${c.color}"><b>${esc(c.name)}</b><span>${n ? `${n} adresse${n > 1 ? "s" : ""}` : "Bientôt"}</span></button>`;
    }).join("")}</div>`)}
  `;
}

// Recherche depuis l'accueil : dans toutes les listes à la fois.
function renderSearch(q) {
  const match = (p) => norm(`${p.name} ${p.address} ${p.cat} ${p.city || ""} ${p.arr ? arrLabel(p.arr) : ""} ${p.summary || ""} ${p.comment || ""}`).includes(q);
  const groups = [["paris", "Paris"], ["precieuses", "Précieuses"], ["sorties", "Sorties & activités"], ["villes", "Autres villes"]].map(([list, title]) => [title, S.places.filter((p) => p.list === list && match(p))]);
  const total = groups.reduce((n, [, ps]) => n + ps.length, 0);
  $("#homeResults").innerHTML = total ? groups.filter(([, ps]) => ps.length).map(([title, ps]) => `<section class="group"><div class="subhead">${title} <span class="sub-n">${ps.length}</span></div>
    <div class="rows">${ps.slice(0, 40).map((p) => rowHtml(p, esc(placeSub(p)))).join("")}</div></section>`).join("")
    : `<p class="none">Rien trouvé pour « ${esc(S.q)} ».</p>`;
}

// ---------- Panneaux (dans la fiche) ----------
function openPanel(html, cls = "") {
  const sheet = $("#sheet");
  current = null;
  localStorage.removeItem("gfl.avisEnCours");
  sheet.innerHTML = `<div class="sheet-top"><span class="grab"></span><button class="close" data-close aria-label="Fermer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="panel ${cls}">${html}</div>`;
  // En faisant défiler, le titre du panneau reste affiché dans le bandeau (comme le nom sur une fiche).
  const titre = sheet.querySelector(".panel-title");
  if (titre) { titre.id = "sheetName"; const t = document.createElement("div"); t.className = "top-nom"; t.setAttribute("aria-hidden", "true"); t.textContent = titre.textContent; sheet.querySelector(".sheet-top").appendChild(t); }
  sheet.hidden = false; $("#backdrop").hidden = false; sheet.scrollTop = 0;
}
function openListPanel(title, sub, items, meta) {
  openPanel(`<h2 class="panel-title">${title}</h2>${sub ? `<p class="panel-sub">${sub}</p>` : ""}
    ${items.length ? `<div class="rows">${items.map((p) => rowHtml(p, esc(meta ? meta(p) : placeSub(p)))).join("")}</div>` : `<p class="none">Rien pour l'instant.</p>`}`);
}
async function openNear() {
  try { await locateMe(); } catch { return; }
  renderAll();
  const items = S.places.filter((p) => p.lat && p.list !== "pending" && !gfFerme(p)).map((p) => [p, distM(S.me, p)]).sort((a, b) => a[1] - b[1]).slice(0, 40).map(([p]) => p);
  openListPanel("Près de toi", "Les 40 adresses les plus proches, toutes listes confondues", items);
}

// ---------- Au hasard ----------
const PICK = store.get("pick", { list: "paris", todo: true, near: false, want: false, cat: "" });
let lastPick = null;
function pickPool() {
  return S.places.filter((p) => {
    if (p.list === "pending" || gfFerme(p)) return false;
    if (PICK.list !== "all" && p.list !== PICK.list) return false;
    if (PICK.todo && p.tested) return false;
    if (PICK.want && !p.want) return false;
    if (PICK.cat && p.cat !== PICK.cat) return false;
    if (PICK.near && !(S.me && p.lat && distM(S.me, p) < 1500)) return false;
    return true;
  });
}
function openPicker() {
  const cats = [...new Set(S.places.filter((p) => PICK.list === "all" || p.list === PICK.list).map((p) => p.cat))].sort((a, b) => a.localeCompare(b, "fr"));
  if (!cats.includes(PICK.cat)) PICK.cat = "";
  const toggle = (k, label) => `<button class="pill-toggle" data-pick-t="${k}" aria-pressed="${!!PICK[k]}">${label}</button>`;
  openPanel(`<h2 class="panel-title">Au hasard</h2><p class="panel-sub">Choisis tes envies, l'appli tire une adresse pour toi.</p>
    <div class="seg pick-seg">${[["paris", "Paris"], ["precieuses", "Précieuses"], ["all", "Tout"]].map(([k, l]) => `<button class="${PICK.list === k ? "on" : ""}" data-pick-list="${k}">${l}</button>`).join("")}</div>
    <div class="pick-opts">${toggle("todo", "Pas encore testé")}${toggle("near", "À moins de 1,5 km")}${toggle("want", "Mes envies")}</div>
    <select id="pickCat" class="pick-cat" aria-label="Type"><option value="">Tous les types</option>${cats.map((c) => `<option ${c === PICK.cat ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
    <div class="pick-result" id="pickResult"></div>
    <div class="pick-actions"><button class="btn primary" data-pick-go>Tirer une adresse</button></div>`, "picker");
  drawPick(false);
}
function drawPick(animate = true) {
  const pool = pickPool(), box = $("#pickResult");
  if (!box) return;
  if (!pool.length) { box.innerHTML = `<p class="none">Aucune adresse avec ces critères.</p>`; return; }
  const choose = () => { const c = pool.filter((p) => p !== lastPick); return (c.length ? c : pool)[Math.floor(Math.random() * (c.length || pool.length))]; };
  const show = (p, final) => {
    const d = S.me && p.lat ? `${fmtDist(distM(S.me, p))} de toi` : "";
    box.innerHTML = `<button class="pick-card ${final ? "final" : ""}" ${final ? `data-open-place="${esc(p.id)}"` : ""}>${thumbHtml(p, "pk-img")}
      <span class="pk-text"><span class="pk-name">${esc(p.name)}</span><span class="pk-sub">${esc(placeSub(p))}${d ? ` · ${d}` : ""}</span>
      ${final ? `<span class="pk-open">Voir la fiche →</span>` : ""}</span></button>`;
  };
  if (!animate) { box.innerHTML = `<p class="pick-count">${pool.length} adresse${pool.length > 1 ? "s" : ""} possible${pool.length > 1 ? "s" : ""}</p>`; return; }
  let i = 0;
  const spin = setInterval(() => {
    show(pool[Math.floor(Math.random() * pool.length)], false);
    if (++i >= 7) { clearInterval(spin); lastPick = choose(); show(lastPick, true); try { navigator.vibrate?.(15); } catch { /* */ } }
  }, 70);
}

// ---------- Réglages ----------
function openSettings() {
  const all = S.places.filter((p) => p.list !== "pending");
  const theme = store.get("theme", "");
  const stats = [
    [all.length, all.length > 1 ? "adresses au total" : "adresse au total"], [all.filter((p) => p.tested).length, all.filter((p) => p.tested).length > 1 ? "testées" : "testée"],
    [all.filter((p) => p.rating).length, all.filter((p) => p.rating).length > 1 ? "notées" : "notée"], [all.filter((p) => p.want).length, all.filter((p) => p.want).length > 1 ? "envies" : "envie"],
  ];
  openPanel(`<h2 class="panel-title">Réglages</h2>
    <div class="stats">${stats.map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join("")}</div>

    ${window.Account && window.Account.user ? `<section class="block"><h3>Mon compte</h3>
      <p class="muted small">Compte : <b>${esc(window.Account.user.email)}</b>. Tes adresses ajoutées, coches et notes sont sauvegardées et se retrouvent sur tes autres appareils.</p>
      <div class="row-actions"><button class="btn primary" data-compte>Gérer mon compte</button><button class="btn" data-signout>Se déconnecter</button></div>
      <p class="muted small">Mot de passe, adresse e-mail, changer de compte ou le supprimer : tout est dans « Gérer mon compte ».</p></section>`
      : window.Account && window.Account.guest ? `<section class="block"><h3>Mon compte</h3>
      <p class="muted small">Tu utilises Cozy Spots sans compte : tes coches, notes et envies restent sur ce téléphone. Avec un compte gratuit, tu suis tes amis, tu partages tes adresses avec eux et tu retrouves tout sur tes autres appareils.</p>
      <div class="row-actions"><button class="btn primary" data-signin>Me connecter ou créer mon compte</button></div></section>` : ""}

    ${window.gfCozy ? window.gfCozy.reglages() : ""}

    <section class="block"><h3>Apparence</h3>
      <div class="seg">${[["", "Auto"], ["light", "Clair"], ["dark", "Sombre"]].map(([k, l]) => `<button class="${theme === k ? "on" : ""}" data-theme-set="${k}" aria-pressed="${theme === k}">${l}</button>`).join("")}</div>
    </section>

    <section class="block"><h3>Mes villes</h3>
      <p class="muted small">Choisis les villes affichées sur l'accueil. Une ville masquée n'est pas effacée.</p>
      <button class="btn" data-gf-cities-set>Choisir mes villes</button>
    </section>

    ${gfMasquees().length ? `<section class="block"><button class="btn wide" data-masquees>Adresses masquées (${gfMasquees().length})</button></section>` : ""}

    <section class="block"><h3>Ma position</h3>
      <p class="muted small">Sert aux distances, aux adresses proches et au tri « Près de moi ». Elle reste sur ce téléphone.
        Autorisée une fois, elle n'est plus redemandée. Décoche pour que l'appli ne s'en serve plus.</p>
      <div class="row-actions"><button class="pill-toggle" data-geo-set aria-pressed="${!geoOff()}">${geoOff() ? "Utiliser ma position : non" : "✓ Utiliser ma position"}</button>
        ${geoOff() ? "" : `<button class="btn ghost" data-home="locate">${S.me ? "Mettre à jour" : "Me localiser"}</button>`}</div>
      ${geoDenied && !geoOff() ? `<p class="muted small">Le téléphone la refuse pour l'instant : ${esc(geoFix())}.</p>` : ""}
    </section>

    ${window.GFPush && window.GFPush.available && window.Account && window.Account.user ? `<section class="block" data-push-block><h3>Notifications</h3>
      <p class="muted small">Quand quelqu'un veut te suivre, accepte ta demande ou ajoute une adresse.</p>
      <p class="small" data-push-etat role="status">…</p>
      <div class="row-actions"><button class="btn" data-push-on hidden>Activer les notifications</button><button class="btn ghost" data-push-off hidden>Couper les notifications</button><button class="btn ghost" data-push-test hidden>M'envoyer un essai</button></div></section>` : ""}
    ${window.Social ? window.Social.settingsHtml() : ""}
    <section class="block"><h3>Sauvegarde</h3>
      <p class="muted small">L'export contient tes adresses ajoutées, coches, notes, commentaires, envies, pense-bêtes, collections, villes masquées, ton nom et ton pseudo. Il ne contient ni tes photos, ni tes amis, ni vos échanges (ils sont liés à ton compte). « Restaurer » ajoute le fichier à ce qu'il y a déjà.</p>
      <div class="row-actions"><button class="btn primary" data-backup>Exporter mes notes</button>
        <label class="btn" for="restoreFile">Restaurer</label><input id="restoreFile" type="file" accept="application/json,.json" hidden></div>
    </section>

    ${isOwner() ? `<section class="block"><h3>Liste partagée</h3>
      <p class="muted small">Envoie le lien de l'appli à qui tu veux : chacun voit toutes les adresses et garde ses propres coches et notes. Ce que tu ajoutes arrive chez eux tout de suite. Toi seul peux partager l'appli.</p>
      <div class="row-actions"><button class="btn primary" data-share-app>Partager l'appli</button>
        ${store.get("ghToken", "") ? `<button class="btn ghost" data-gh-forget>Oublier la clé</button>` : ""}</div>
    </section>` : ""}

    <section class="block web-only"><h3>Lecture des captures par l'IA</h3>
      <p class="muted small">Clé ${store.get("aiKey", "") ? "enregistrée" : "pas encore ajoutée"}. Elle se règle dans l'onglet Ajouter.</p>
      <a class="btn" href="#ajouter" data-close-panel>Ouvrir Ajouter</a>
    </section>

    ${window.Moderation ? window.Moderation.helpHtml() : ""}

    ${isOwner() || (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) ? "" : `<button class="btn ghost small" data-owner-code style="opacity:.6;border:0">Propriétaire ?</button>`}
    <p class="muted small credits">Cartes © OpenStreetMap, Protomaps, CARTO. Infos complétées depuis les sites des restaurants, OpenStreetMap et Google.</p>`, "settings");
  etatNotifs();
}
// Les adresses qu'on a masquées soi-même (marque « removed » de ses modifications), une par adresse : les jumelles
// (version Précieuses) vont ensemble.
function gfMasquees() {
  const edits = store.get("edits", {}), custom = new Map(store.get("custom", []).map((p) => [p.id, p])), by = new Map();
  for (const p of S.removed || []) {
    if (!(custom.get(p.id) || edits[p.id] || {}).removed) continue;
    const k = gfCle(p) + "|" + gfCityOf(p);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(p);
  }
  return [...by.values()];
}
function openMasquees() {
  const L = gfMasquees();
  openPanel(`<h2 class="panel-title">Adresses masquées</h2>
    <p class="panel-sub">Elles n'apparaissent plus dans tes listes ni dans la recherche.</p>
    ${L.length ? `<div class="masquees">${L.map(([p]) => `<div><span><b>${esc(p.name)}</b><small>${esc([p.cat, p.arr ? arrLabel(p.arr) : p.city].filter(Boolean).join(" · "))}</small></span><button class="btn" data-reafficher="${esc(p.id)}" aria-label="Réafficher ${esc(p.name)}">Réafficher</button></div>`).join("")}</div>` : `<p class="none">Aucune adresse masquée.</p>`}
    <button class="link-btn" data-open-settings>‹ Réglages</button>`);
}
function reafficher(id) {
  const groupe = gfMasquees().find((g) => g.some((p) => p.id === id));
  if (!groupe) return;
  for (const p of groupe) {
    setEdit(p.id, { removed: false });
    // Supprimée pour tous avec la clé de publication : on la rétablit de même.
    const mine = store.get("custom", []).find((c) => c.id === p.id);
    if (store.get("ghToken", "") && (!mine || mine.published)) publishFix(p.id, { removed: false });
  }
  renderAll(); openMasquees(); toast(`${gfNomCourt(groupe[0].name)} réaffichée`);
}
// Activées, refusées par le téléphone, ou pas activées (jamais demandées, ou coupées ici).
async function etatNotifs() {
  const bloc = $("#sheet [data-push-block]"); if (!bloc) return;
  let droit = "indisponible", jeton = null;
  try { droit = await window.GFPush.status(); } catch (e) {}
  try { jeton = JSON.parse(localStorage.getItem("gfl.push") || "{}").token; } catch (e) {}
  const coupe = !!localStorage.getItem("gfl.pushCoupe"), oui = droit === "granted" && !!jeton && !coupe, refus = droit === "denied";
  bloc.querySelector("[data-push-etat]").textContent = refus ? "Refusées par le téléphone : autorise-les dans les Réglages du téléphone."
    : oui ? "✓ Activées sur ce téléphone." : "Non activées sur ce téléphone.";
  bloc.querySelector("[data-push-on]").hidden = oui || refus;
  bloc.querySelector("[data-push-off]").hidden = !oui;
  bloc.querySelector("[data-push-test]").hidden = !oui;
}
async function activerNotifs() {
  localStorage.removeItem("gfl.pushCoupe");
  try {
    const r = await window.GFPush.enable();
    toast(r === "ok" ? "Notifications activées" : r === "refusee" ? "Notifications refusées : active-les dans les Réglages du téléphone" : "Notifications indisponibles sur ce téléphone");
  } catch (e) { toast(gfSansReseau(e) ? PAS_CONNEXION : "Les notifications n'ont pas pu être activées. Réessaie dans un moment.", { retry: activerNotifs }); }
  setTimeout(etatNotifs, 1500); // le jeton du téléphone arrive un instant après
  etatNotifs();
}
async function couperNotifs() {
  if (!navigator.onLine) { toast(PAS_CONNEXION, { retry: couperNotifs }); return; }
  localStorage.setItem("gfl.pushCoupe", "1");
  try { await window.GFPush.forget(); } catch (e) {}
  toast("Notifications coupées"); etatNotifs();
}

function gfCarnet() {
  const moi = window.Social && window.Social.state && window.Social.state.me;
  return { app: "good-food-list", v: 2, date: new Date().toISOString(), custom: store.get("custom", []), edits: store.get("edits", {}),
    colls: store.get("colls", []), gfHide: store.get("gfHide", []), gfHideAt: store.get("gfHideAt", {}),
    name: store.get("name", ""), pseudo: (moi && moi.handle) || "", handles: store.get("handles", {}) };
}
// Carnet laissé par un compte dont la session est perdue (account.js) : mis de côté tel quel, suppressions comprises, puis
// rendu avec les règles de la synchro (rien de ce qui a été supprimé, ici ou sur un autre téléphone, ne revient).
const GF_COTE = ["custom", "customDel", "customDelAt", "edits", "colls", "collsDel", "collsDelAt", "gfHide", "gfHideAt", "name", "handles"];
window.GF_CARNET = () => {
  const d = {}; for (const k of GF_COTE) { const v = store.get(k, null); if (v != null) d[k] = v; }
  const plein = (v) => (Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : 0);
  return ["custom", "customDel", "edits", "colls", "collsDel"].some((k) => plein(d[k])) ? JSON.stringify(d) : "";
};
window.GF_RENDRE = (v) => {
  const d = JSON.parse(v), g = (k, x) => store.get(k, x);
  for (const k of ["customDel", "collsDel", "gfHide"]) {
    const at = g(k + "At", {}), dat = d[k + "At"] || {}, L = gfMergeHide(g(k, []), at, d[k] || [], dat).slice(-500);
    if (L.length || d[k]) store.set(k, L);
    if (Object.keys(dat).length) store.set(k + "At", gfRecent(at, dat));
  }
  if (d.custom) store.set("custom", mergeCustom(g("custom", []), d.custom, new Set(g("customDel", []))));
  if (d.edits) store.set("edits", mergeEdits(g("edits", {}), d.edits));
  if (d.colls) store.set("colls", gfMergeColls(g("colls", []), d.colls, new Set(g("collsDel", []))));
  if (d.name && !g("name", "")) store.set("name", d.name);
  if (d.handles) store.set("handles", { ...d.handles, ...g("handles", {}) });
  rebuild(); renderAll(); toast("Tes adresses mises de côté sur ce téléphone sont de retour");
  return true;
};
async function backup() {
  const data = gfCarnet();
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
  // Appli iPhone / Android : le téléchargement par lien n'y fait rien, on passe par la feuille de partage.
  if (window.GF_NATIVE) {
    try { await window.GFShareFile(blob, `cozy-spots-${data.date.slice(0, 10)}.json`, "Mes notes Cozy Spots"); }
    catch (e) { if (!e || e.name !== "AbortError") toast("Export impossible sur ce téléphone"); }
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `cozy-spots-${data.date.slice(0, 10)}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast("Sauvegarde téléchargée");
}
async function restore(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
    if (data.app !== "good-food-list") throw new Error("format");
  } catch { toast("Ce fichier n'est pas une sauvegarde de l'appli"); return; }
  gfRestaurer(data);
  openSettings(); toast("Sauvegarde restaurée");
}
function gfRestaurer(data) {
  // La sauvegarde s'ajoute à ce qu'il y a déjà (même règle qu'entre deux téléphones) : un vieux fichier n'efface rien.
  const bon = (p) => p && typeof p.id === "string" && typeof p.name === "string";
  const custom = (Array.isArray(data.custom) ? data.custom : []).filter(bon).map((p) => Object.fromEntries(Object.entries(p).filter(([k, v]) => !TEXT_KEYS.has(k) || typeof v === "string" || v === null)));
  const obj = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
  // Ce qu'on restaure n'est plus « supprimé », ici et sur le compte (sinon la synchro suivante l'effaçait à nouveau).
  const restaurer = (cle, ids) => {
    store.set(cle, store.get(cle, []).filter((id) => !ids.includes(id)));
    gfNoterSuppr(cle, ids, -1);
  };
  restaurer("customDel", custom.map((p) => p.id));
  store.set("custom", mergeCustom(store.get("custom", []), custom, new Set()));
  store.set("edits", mergeEdits(store.get("edits", {}), obj(data.edits)));
  const colls2 = (Array.isArray(data.colls) ? data.colls : []).filter((c) => c && typeof c.id === "string" && typeof c.name === "string" && Array.isArray(c.ids));
  restaurer("collsDel", colls2.map((c) => c.id));
  if (colls2.length) store.set("colls", gfMergeColls(store.get("colls", []), colls2, new Set()));
  if (Array.isArray(data.gfHide)) {
    const at = store.get("gfHideAt", {}), rat = obj(data.gfHideAt);
    store.set("gfHide", gfMergeHide(store.get("gfHide", []), at, data.gfHide, rat)); store.set("gfHideAt", gfRecent(rat, at));
  }
  if (typeof data.name === "string" && !store.get("name", "")) store.set("name", data.name.slice(0, 30));
  if (data.handles) store.set("handles", { ...obj(data.handles), ...store.get("handles", {}) });
  rebuild(); renderAll();
}

// Ce qui appartient au compte sur ce téléphone, à effacer quand on le quitte.
function gfNettoyer() {
  for (const k of [...GSYNC, "gfCity", "pick", "me", "avisCache", "aiOk", "aiJob", "suivre", "avisEnCours", "owner", "plus"]) localStorage.removeItem("gfl." + k);
  for (const k of Object.keys(localStorage)) if (/^(acct\.goodfood|gfl\.social|gfl\.reponsesVues|gfl\.handle)/.test(k)) localStorage.removeItem(k);
  localStorage.removeItem("widget.pos");
  // Coordonnées gardées pour les adresses ajoutées par ce compte : on ne garde que celles de la liste commune.
  try {
    const g = JSON.parse(localStorage.getItem("gfl.geo") || "{}"), communes = new Set((S.base || []).map((p) => p.address).filter(Boolean));
    for (const a of Object.keys(g)) if (!communes.has(a)) delete g[a];
    localStorage.setItem("gfl.geo", JSON.stringify(g)); if (S.geo) for (const a of Object.keys(S.geo)) if (!communes.has(a)) delete S.geo[a];
  } catch (e) {}
}
window.GF_NETTOYER = gfNettoyer;
// Message laissé avant un rechargement (compte supprimé, session refusée).
addEventListener("load", () => setTimeout(() => {
  let m = ""; try { m = sessionStorage.getItem("cs.message") || ""; sessionStorage.removeItem("cs.message"); } catch (e) {}
  if (m) alert(m);
}, 300));

// Suppression du compte depuis l'appli (obligatoire sur l'App Store et Google Play).
async function deleteAccount() {
  const A = window.Account;
  if (!A || !A.user) return;
  if (!confirm(`Supprimer définitivement ton compte ${A.user.email} ?\n\nTes notes, envies, adresses ajoutées, abonnés et abonnements seront effacés. ${A.shared === false ? "" : "Ce compte sert aussi pour Repz, Mijonote et Jobello : leurs données seront effacées aussi.\n\n"}${store.get("plus", false) === true ? "Ton abonnement Cozy+ ne s'arrête pas tout seul : résilie-le aussi dans les abonnements de ton téléphone (Apple ou Google).\n\n" : ""}C'est irréversible.`)) return;
  if ((prompt("Pour confirmer, écris SUPPRIMER") || "").trim().toUpperCase() !== "SUPPRIMER") { toast("Suppression annulée"); return; }
  toast("Suppression en cours…", "attente");
  try {
    await A.deleteAccount(async () => {
      // L'accusé de rétractation (gfl.retract.*) reste aussi : l'écran promet qu'on le retrouve ici.
      // Les 7 jours de bienvenue et les lectures du mois restent au téléphone : supprimer son compte ne les remet pas à zéro.
      const gardes = ["gfl.sansMesure", "gfl.aiDebut", "gfl.aiLectures", "gfl.aiLuAccueil", "gfl.aiLuPlus"];
      for (const k of Object.keys(localStorage)) if ((k.startsWith("gfl.") || k.startsWith("acct.")) && !gardes.includes(k) && !k.startsWith("gfl.retract.")) localStorage.removeItem(k);
      localStorage.removeItem("widget.pos");
    });
  } catch (e) { $("#toast").hidden = true; alert(gfSansReseau(e) ? PAS_CONNEXION : e.message || "Ton compte n'est pas encore supprimé. Réessaie dans un moment."); }
}

// Déconnexion : on efface de ce téléphone les notes du compte (elles restent en ligne), puis l'écran de connexion revient.
function gfSignOut() {
  return window.Account.signOut(async () => gfNettoyer()).then((ok) => {
    if (ok === "notifications") alert("Tu es hors ligne : reconnecte-toi à internet pour que ce téléphone ne reçoive plus les notifications de ton compte, puis réessaie");
    else if (ok === false) alert(window.Account.horsLigne() ? "Tu es hors ligne : reconnecte-toi à internet pour ne rien perdre, puis réessaie"
      : "Tes dernières modifications n'ont pas pu être enregistrées sur ton compte. Pour ne rien perdre, réessaie dans un moment.");
  });
}
// « Mon compte » (compte.js, le même écran dans Jobello, Mijonote et Repz)
function openCompte() {
  const A = window.Account;
  if (!A || !A.user) { if (A && A.guest) A.signIn(); return; }
  const acc = getComputedStyle(document.documentElement).getPropertyValue("--plaque").trim();
  if (!A.manage({ signOut: gfSignOut, deleteAccount, accent: acc || undefined, onAccent: acc ? "#fff" : undefined })) toast("Recharge l'appli pour ouvrir ton compte");
}
window.openCompte = openCompte;

// ---------- Clics ----------
document.addEventListener("click", (e) => {
  const t = e.target;
  const place = t.closest("[data-open-place]");
  if (place) { openSheet(place.dataset.openPlace); return; }
  if (t.closest("[data-geo-set]")) {
    if (geoOff()) {
      store.set("geoOff", 0);
      locateMe(true).then(() => { renderAll(); toast("Position activée"); }).catch(() => {}).finally(() => { if (!$("#sheet").hidden && !current) openSettings(); });
    } else {
      store.set("geoOff", 1); stopGeo(); renderAll(); toast("Position coupée : l'appli ne la demandera plus");
    }
    openSettings();
    return;
  }
  const h = t.closest("[data-home]");
  if (h) {
    const k = h.dataset.home;
    if (k === "near") openNear();
    if (k === "random") openPicker();
    if (k === "want") openListPanel("Mes envies", "Les adresses où tu veux aller", S.places.filter((p) => p.want));
    if (k === "locate") locateMe(true).then(() => { renderAll(); toast("Position mise à jour"); if (!$("#sheet").hidden && !current) openSettings(); }).catch(() => {});
    return;
  }
  const mood = t.closest("[data-mood]");
  if (mood) { S.cat.paris = mood.dataset.mood; S.arr = null; location.hash = "paris"; renderParis(); return; }
  const dg = t.closest("[data-diet-go]");
  if (dg) { S.cat.paris = null; S.arr = null; location.hash = "paris"; setDiet("paris", dg.dataset.dietGo); return; }
  const pr = t.closest("[data-price-go]");
  if (pr) {
    // Petit budget : la liste de Paris ; grande occasion : les Précieuses.
    const n = +pr.dataset.priceGo, list = n >= 4 ? "precieuses" : "paris";
    if (list === "paris") { S.cat.paris = null; S.arr = null; }
    location.hash = list; setPrice(list, n); return;
  }
  const univ = t.closest("[data-univ-go]");
  if (univ) { S.univ = univ.dataset.univGo; store.set("univ", S.univ); location.hash = "precieuses"; renderPrec(); return; }
  const arr = t.closest("[data-arr-go]");
  if (arr) { S.arr = +arr.dataset.arrGo; S.cat.paris = null; location.hash = "paris"; renderParis(); return; }
  const city = t.closest("[data-city-go]");
  if (city) { S.city = city.dataset.cityGo; location.hash = "villes"; renderVilles(); return; }
  if (t.closest("#openSettings,[data-open-settings]")) { openSettings(); return; }
  if (t.closest("[data-gf-cities-set]") && window.gfCitiesPanel) { gfCitiesPanel(); return; }
  if (t.closest("[data-close-panel]")) { closeSheet(); return; }
  if (t.closest("[data-masquees]")) { openMasquees(); return; }
  if (t.closest("[data-reafficher]")) { reafficher(t.closest("[data-reafficher]").dataset.reafficher); return; }
  const th = t.closest("[data-theme-set]");
  if (th) { store.set("theme", th.dataset.themeSet); applyTheme(th.dataset.themeSet); openSettings(); return; }
  if (t.closest("[data-backup]")) { backup(); return; }
  if (t.closest("[data-gh-save]")) {
    const k = $("#ghToken").value.trim();
    if (!/^(github_pat_|ghp_)\w{20,}$/.test(k)) { toast("Cette clé ne ressemble pas à une clé GitHub"); return; }
    checkToken(k); return;
  }
  if (t.closest("[data-gh-forget]")) { store.set("ghToken", ""); toast("Clé oubliée sur ce téléphone"); openSettings(); return; }
  if (t.closest("[data-share-app]")) { shareApp(); return; }
  if (t.closest("[data-delete-account]")) { deleteAccount(); return; }
  if (t.closest("[data-push-on]")) { activerNotifs(); return; }
  if (t.closest("[data-push-off]")) { couperNotifs(); return; }
  if (t.closest("[data-push-test]")) { window.GFPush.test().then(() => toast("Essai envoyé : il arrive dans la minute")).catch((e) => toast(gfSansReseau(e) ? PAS_CONNEXION : "Essai non envoyé. Réessaie dans un moment.")); return; }
  if (t.closest("[data-signout]")) { if (confirm("Te déconnecter ? Tes notes restent sauvegardées sur ton compte.")) gfSignOut(); return; }
  if (t.closest("[data-compte]")) { openCompte(); return; }
  if (t.closest("[data-owner-code]") && window.Gate) { window.Gate.ownerLogin().then((ok) => { if (ok) { toast("Mode propriétaire activé"); openSettings(); } }); return; }
  if (t.closest("[data-owner-code]")) { const c = prompt("Code propriétaire"); if (c) ownerCode(c).then((ok) => { toast(ok ? "Mode propriétaire activé" : "Code incorrect"); if (ok) openSettings(); }); return; }
  const pl = t.closest("[data-pick-list]");
  if (pl) { PICK.list = pl.dataset.pickList; store.set("pick", PICK); openPicker(); return; }
  const pt = t.closest("[data-pick-t]");
  if (pt) {
    const k = pt.dataset.pickT; PICK[k] = !PICK[k]; store.set("pick", PICK);
    if (k === "near" && PICK.near && !S.me) locateMe().then(() => drawPick(false)).catch(() => { PICK.near = false; openPicker(); });
    pt.setAttribute("aria-pressed", PICK[k]); drawPick(false); return;
  }
  if (t.closest("[data-pick-go]")) { drawPick(true); return; }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "pickCat") { PICK.cat = e.target.value; store.set("pick", PICK); drawPick(false); }
  if (e.target.id === "restoreFile" && e.target.files[0]) restore(e.target.files[0]);
});

// ---------- Liste partagée ----------
const SB = () => (typeof AVIS !== "undefined" ? AVIS : {});
const sbHead = () => ({ apikey: SB().key, ...(SB().key && !SB().key.startsWith("sb_") ? { authorization: `Bearer ${SB().key}` } : {}) });
// Les adresses publiées vont dans data/ajouts.json du dépôt GitHub ; la mise en ligne
// les fusionne à la liste commune, que tout le monde reçoit au prochain chargement.
const REPO = "tulliodisegni-art/The-good-food-list";
const AJOUTS = `https://api.github.com/repos/${REPO}/contents/data/ajouts.json`;
const ghHead = (k) => ({ authorization: `Bearer ${k}`, accept: "application/vnd.github+json" });
const b64 = (txt) => { let s = ""; for (const b of new TextEncoder().encode(txt)) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (data) => new TextDecoder().decode(Uint8Array.from(atob(data.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

async function checkToken(k) {
  try {
    const r = await fetch(AJOUTS, { headers: ghHead(k) });
    if (r.status === 401) throw new Error("Clé refusée par GitHub");
    if (!r.ok && r.status !== 404) throw new Error(`GitHub répond ${r.status}`);
    store.set("ghToken", k); toast("Clé enregistrée : tes ajouts seront publiés pour tous"); openSettings();
  } catch (e) { toast(gfSansReseau(e) ? PAS_CONNEXION : e.name === "Error" && e.message ? e.message : "La clé n'a pas pu être vérifiée. Réessaie dans un moment."); }
}

/* Partage de l'appli réservé au propriétaire : reconnu par sa clé GitHub de publication, ou par le code propriétaire. */
const OWNER_H = "63fda2eab9893320e9e13b672e032351a66650386c54f3f430a19d37165aaffd";
function isOwner() { return !!store.get("ghToken", "") || store.get("owner", false) === true || !!(window.Gate && window.Gate.isOwner()); }
// La clé d'IA personnelle ne sert qu'au propriétaire : les membres passent par le serveur, sans rien coller.
{ const kb = document.getElementById("aiKeyBox"); if (kb && !isOwner() && !store.get("aiKey", "")) kb.hidden = true; }
// Appli des stores : pas de lecture par l'IA pour les membres (carte « Depuis un réseau social » cachée).
// (La lecture par l'IA est ouverte à tous depuis le 22/12/2026, avec des lectures gratuites par mois : voir aiReste dans app.js.)
async function ownerCode(code) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("owner:" + String(code || "").trim()));
  const h = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (h !== OWNER_H) return false; store.set("owner", true); return true;
}
// Pas dans l'appli des stores (règle 2.3.1 d'Apple : pas de fonction cachée).
{ const q = !window.GF_NATIVE && new URLSearchParams(location.search).get("proprio"); if (q) ownerCode(q).finally(() => { try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {} }); }
async function shareApp() {
  if (window.GF_NATIVE) {
    // appli des stores, ouverte à tous : chacun peut la faire connaître (page « Rejoindre » du site, avec les liens des stores)
    const url = ((window.GATE_CFG && window.GATE_CFG.link) || "https://tulliodisegni-art.github.io/The-good-food-list/") + "rejoindre.html";
    const text = "Cozy Spots : les bonnes adresses où sortir, par quartier et par envie, avec celles de tes amis.";
    try { if (navigator.share) { await navigator.share({ title: "Cozy Spots", text, url }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(text + " " + url); toast("Lien copié"); } catch { prompt("Lien de l'appli", url); }
    return;
  }
  if (!isOwner()) { toast("Le site est sur invitation : demande à la personne qui t'a invité."); return; }
  if (window.Gate) { window.Gate.invite(); return; } // une invitation à usage unique par personne
  const url = location.origin + location.pathname;
  const text = "Ma liste de bonnes adresses : ouvre le lien, puis Partager › Sur l'écran d'accueil.";
  try { if (navigator.share) { await navigator.share({ title: "Cozy Spots", text, url }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(url); toast("Lien copié"); } catch { prompt("Lien de l'appli", url); }
}

// Seules les infos de l'adresse partent : coches, notes, envies et commentaires restent sur ce téléphone.
// Une correction faite par le propriétaire (classement, infos) part aussi pour tous.
const MODIFS = `https://api.github.com/repos/${REPO}/contents/data/modifs.json`;
function shareFix(id, patch) {
  if (!store.get("ghToken", "")) return;
  if (store.get("custom", []).some((p) => p.id === id)) { publishPlace(id); return; }
  const fix = Object.fromEntries(Object.entries(patch).filter(([k]) => !PERSONAL.includes(k)));
  if (Object.keys(fix).length) publishFix(id, fix);
}
async function publishFix(id, fix, attempt = 0, quiet = false) {
  const k = store.get("ghToken", "");
  try {
    const r = await fetch(`${MODIFS}?ref=main&t=${Date.now()}`, { headers: ghHead(k), cache: "no-store" });
    if (r.status === 401) throw new Error("Clé de publication refusée : remets-en une dans Réglages");
    if (!r.ok && r.status !== 404) throw new Error(`GitHub répond ${r.status}`);
    const cur = r.ok ? await r.json() : null;
    const all = cur ? JSON.parse(unb64(cur.content)) : {};
    all[id] = { ...(all[id] || {}), ...fix };
    const put = await fetch(MODIFS, {
      method: "PUT", headers: { ...ghHead(k), "content-type": "application/json" },
      body: JSON.stringify({ message: `Correction partagée : ${S.places.find((p) => p.id === id)?.name || id}`, content: b64(JSON.stringify(all, null, 1) + "\n"), branch: "main", ...(cur ? { sha: cur.sha } : {}) }),
    });
    if ((put.status === 409 || put.status === 422) && attempt < 2) return publishFix(id, fix, attempt + 1, quiet);
    if (!put.ok) throw new Error(`Publication refusée (${put.status})`);
    if (!quiet) toast("Modification publiée pour tous");
  } catch (e) { toast(gfSansReseau(e) ? "Pas de connexion : modification gardée sur ce téléphone seulement" : e.name === "Error" && e.message ? e.message : "Modification gardée sur ce téléphone seulement", gfSansReseau(e) ? { retry: () => publishFix(id, fix, 0, quiet) } : undefined); }
}

const PERSONAL = ["tested", "rating", "comment", "commentDraft", "commentAvant", "toOrder", "ft", "want", "published", "createdAt", "mark"];
// Publier ne demande plus de clé : l'adresse part dans la base Supabase (table « ajouts »),
// tout le monde la voit au prochain chargement, et la mise en ligne l'enrichit (carte, photo…).
// Publier pour tout le monde passe par la fonction « publier », qui vérifie que la personne est connectée
// (les tables « avis » et « ajouts » n'acceptent plus d'écriture directe). Renvoie la ligne enregistrée.
async function publierConnecte(table, row) {
  const A = window.Account;
  const ses = A && A.sb ? (await A.sb.auth.getSession()).data.session : null;
  if (!ses && A && A.guest) { A.signIn(); throw new Error("Crée ton compte pour publier"); }
  if (!ses) throw new Error("Connecte-toi à ton compte pour publier");
  const r = await fetch(`${SB().url}/functions/v1/publier`, { method: "POST", headers: { apikey: SB().key, authorization: `Bearer ${ses.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ table, row }, (k, v) => (typeof v === "string" ? gfSansDemi(v) : v)) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || (r.status === 401 ? "Connecte-toi à ton compte pour publier" : "Publication impossible, vérifie ta connexion"));
  return j.saved;
}
const canPublish = () => !(window.gfStoreMember && window.gfStoreMember()) && !!(SB().url || store.get("ghToken", ""));
async function publishPlace(id, attempt = 0, quiet = false) {
  const k = store.get("ghToken", "");
  const local = store.get("custom", []).find((p) => p.id === id);
  if (!local || local.list === "pending") return;
  const place = Object.fromEntries(Object.entries(local).filter(([key, v]) => !PERSONAL.includes(key) && v !== "" && v != null));
  place.addedAt = new Date().toISOString().slice(0, 10);
  if (SB().url) {
    try {
      await publierConnecte("ajouts", { place, author: store.get("name", "") || null });
      setEdit(id, { published: true });
      // Le propriétaire valide d'office ses propres adresses pour l'appli des stores.
      if (store.get("ghToken", "")) publishFix(id, { valide: true }, 0, true);
      if (!quiet) toast(`${gfNomCourt(place.name)} publié pour tous`);
      if (current?.id === id) openSheet(id, true);
    } catch (x) {
      if (/Connecte-toi|Crée ton compte|Beaucoup/.test(x.message)) toast(x.message);
      else toast(gfSansReseau(x) ? PAS_CONNEXION : "Publication impossible. Réessaie dans un moment.", { retry: () => publishPlace(id) });
    }
    return;
  }
  if (!k) return;
  try {
    const r = await fetch(`${AJOUTS}?ref=main&t=${Date.now()}`, { headers: ghHead(k), cache: "no-store" });
    if (r.status === 401) throw new Error("Clé de publication refusée : remets-en une dans Réglages");
    if (!r.ok && r.status !== 404) throw new Error(`GitHub répond ${r.status}`);
    const cur = r.ok ? await r.json() : null;
    const list = cur ? JSON.parse(unb64(cur.content)) : [];
    const i = list.findIndex((p) => p.id === id);
    if (i >= 0) list[i] = place; else list.push(place);
    const put = await fetch(AJOUTS, {
      method: "PUT", headers: { ...ghHead(k), "content-type": "application/json" },
      body: JSON.stringify({ message: `Ajout partagé : ${place.name}`, content: b64(JSON.stringify(list, null, 1) + "\n"), branch: "main", ...(cur ? { sha: cur.sha } : {}) }),
    });
    // Deux publications en même temps : on relit et on réessaie.
    if ((put.status === 409 || put.status === 422) && attempt < 2) return publishPlace(id, attempt + 1);
    if (!put.ok) throw new Error(`Publication refusée (${put.status})`);
    setEdit(id, { published: true });
    toast(`${gfNomCourt(place.name)} publié pour tous`);
    if (current?.id === id) openSheet(id, true);
  } catch (e) { toast(gfSansReseau(e) ? PAS_CONNEXION : e.name === "Error" && e.message ? e.message : "Publication impossible. Réessaie dans un moment.", /refusée/.test(e && e.message || "") ? undefined : { retry: () => publishPlace(id) }); }
}

// ---------- Avis des amis ----------
// Stockés dans une petite base Supabase (table « avis ») : tout le monde les lit, il faut un compte pour en écrire.
const AVIS = { url: "", key: "", list: [], loaded: false };
// Promesse tenue dès que data/config.json est lu (ou a échoué) : la reprise d'une lecture IA l'attend.
let avisConfigLue; AVIS.pret = new Promise((r) => { avisConfigLue = r; });
const avisHead = () => ({ apikey: AVIS.key, ...(AVIS.key.startsWith("sb_") ? {} : { authorization: `Bearer ${AVIS.key}` }) });
async function loadAvis() {
  try {
    const cfg = await (await fetch("data/config.json", { cache: "no-cache" })).json();
    Object.assign(AVIS, cfg.avis || {});
    avisConfigLue();
    window.GF_AFFIL = cfg.affiliation || {};
    if (!AVIS.url || !AVIS.key) return;
    const r = await fetch(`${AVIS.url}/rest/v1/avis?select=*&order=created_at.desc&limit=2000`, { headers: avisHead() });
    if (!r.ok) throw new Error(r.status);
    AVIS.list = await r.json(); AVIS.loaded = true;
    store.set("avisCache", AVIS.list);
  } catch { avisConfigLue(); AVIS.list = store.get("avisCache", []); AVIS.loaded = !!AVIS.list.length; }
  renderAll();
  if (current && !$("#sheet").hidden) openSheet(current.id, true);
}
const avisFor = (id) => AVIS.list.filter((a) => a.place_id === id && !(window.Moderation && a.id && window.Moderation.isHidden("avis", a.id)));
const ago = (d) => {
  // Une date sans heure est un jour du calendrier d'ici : lue en heure universelle, elle reculait d'un jour à New York.
  const jour = new Date(/^\d{4}-\d\d-\d\d$/.test(d) ? `${d}T00:00` : d), minuit = (x) => new Date(x).setHours(0, 0, 0, 0);
  const j = Math.round((minuit(Date.now()) - minuit(jour)) / 864e5);
  return j < 1 ? "aujourd'hui" : j < 2 ? "hier" : j < 30 ? `il y a ${j} jours` : jour.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
};
// « 30 déc. 2026, modifié hier ». Avis d'avant le 30/12/2026 : seule la dernière mise à jour chez les amis est connue.
const avisDate = (f) => {
  const ok = (d) => d && !isNaN(new Date(d)), maj = ok(f.avisMaj) ? `modifié ${ago(f.avisMaj)}` : "";
  if (ok(f.avisLe)) return ago(f.avisLe) + (maj && f.avisMaj !== f.avisLe ? `, ${maj}` : "");
  return maj || ((f.rating || f.comment || f.tested) && ok(f.vu) ? `mis à jour ${ago(f.vu)}` : "");
};
// Mon avis d'avant le 30/12/2026 : la date de ma dernière note ou de mon dernier commentaire.
const gfDateAvis = (e) => { const ft = e.ft || {}, t = Math.max(0, ...["rating", "comment", "tested"].map((k) => +(e[k] ? ft[k] ?? ft._ : 0) || 0)) || +(e.at || e.updatedAt) || 0; return t ? new Date(t).toISOString() : ""; };
// Un seul endroit pour les avis des autres : mes amis (leurs étoiles, « a testé » et leur commentaire,
// partagés depuis « Mon avis ») et les anciens avis publiés dans la table « avis ».
// On ne donne plus son avis ici : c'est « Mon avis », plus haut, avec la case « Mes amis voient mon commentaire ».
function avisBlock(p) {
  let fr = window.Social && window.Social.friendReviews ? window.Social.friendReviews(p) : [];
  // Mon propre avis apparaît aussi dans la liste (« Toi ») : on voit tout de suite qu'il est bien parti chez les amis.
  const acc = window.Account && window.Account.user;
  const e = store.get("custom", []).find((c) => c.id === p.id) || store.get("edits", {})[p.id] || {};
  // « Toi » dès que quelque chose est partagé avec les amis (un commentaire seul aussi) : sinon leurs réponses
  // et leurs cœurs restaient invisibles pour l'auteur (jugement du 23/12/2026).
  if (acc && !p.fromFriend && !p.hidden && (p.tested || p.rating || (e.shareComment && p.comment))) {
    fr = [{ author: "Toi", me: true, rating: p.rating, tested: p.tested, comment: e.shareComment ? p.comment : "", collab: e.collab, avisLe: e.avisLe, avisMaj: e.avisMaj, vu: gfDateAvis(e), video: window.Social && window.Social.videoUrl ? window.Social.videoUrl(e.video) : "" }, ...fr];
  }
  const old = AVIS.url ? avisFor(p.id) : [];
  if (!fr.length && !old.length && !(window.Social && window.Account && window.Account.user)) return "";
  const rated = [...fr, ...old].filter((a) => a.rating);
  const avg = rated.reduce((s, a) => s + a.rating / rated.length, 0);
  const n = fr.length + old.length;
  const stars = (r) => `<span class="avis-stars">${"★".repeat(r || 0)}<i>${"★".repeat(5 - (r || 0))}</i></span>`;
  const friendLi = (f) => `<li${f.me ? ' class="avis-me"' : ""}><div class="avis-top"><b>${esc(f.author)}</b>${f.rating ? stars(f.rating) : ""}<span class="muted small">${[f.added ? "l'a ajoutée" : "", f.tested ? "a testé" : "", f.influenceur ? "influenceur" : "", avisDate(f)].filter(Boolean).join(" · ")}</span>${window.Moderation && !f.me && f.uid ? window.Moderation.reportBtn("avis", `ami:${f.uid}:${p.id}`, `Avis de ${f.author} sur ${p.name}`, f.uid, true) : ""}${f.collab ? `<span class="collab">Collaboration commerciale</span>` : ""}</div>
      ${f.comment ? (window.AvisVocal ? window.AvisVocal.friendHtml(f.comment) : `<p>${esc(f.comment)}</p>`) : ""}${f.video ? `<a class="avis-video" href="${esc(f.video)}" target="_blank" rel="noopener">Voir ${f.me ? "ma" : "sa"} vidéo</a>` : ""}${window.Social && window.Social.echangesHtml ? window.Social.echangesHtml(p, f.uid) : ""}</li>`;
  const oldLi = (a) => `<li><div class="avis-top"><b>${esc(a.author)}</b>${stars(a.rating)}<span class="muted small">${ago(a.created_at)}</span>${window.Moderation && a.id ? window.Moderation.reportBtn("avis", a.id, `Avis de ${a.author} sur ${p.name}`, "", true) : ""}</div>
      ${a.comment ? `<p>${esc(a.comment)}</p>` : ""}</li>`;
  return `<section class="block avis">
    <div class="block-head"><h3>${fr.some((f) => f.me) ? "Avis (toi et tes amis)" : "Avis des amis"}</h3>${n ? `<span class="rating-label">${rated.length ? `<span class="avis-stars">★</span> ${avg.toFixed(1).replace(".", ",")} · ` : ""}${n} avis</span>` : ""}</div>
    ${n ? `<p class="muted small">Avis personnels, non vérifiés par Cozy Spots. <a style="color:inherit" href="${esc((window.GATE_CFG && window.GATE_CFG.link) || "")}cgu.html#avis" target="_blank" rel="noopener">En savoir plus</a></p>` : ""}
    ${n ? `<ul class="avis-list">${fr.map(friendLi).join("")}${old.map(oldLi).join("")}</ul>` : `<p class="muted small">Aucun de tes amis n'a encore donné son avis ici.</p>`}
  </section>`;
}
let avisRate = 0;
document.addEventListener("click", (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.hasAttribute("data-avis-open")) { avisRate = 0; $("#avisForm").hidden = false; t.hidden = true; ($("#avisName").value ? $("#avisText") : $("#avisName")).focus(); }
  if (t.hasAttribute("data-avis-cancel")) { $("#avisForm").hidden = true; $("[data-avis-open]").hidden = false; }
  if (t.dataset.frate) { avisRate = +t.dataset.frate; $("#avisForm").querySelectorAll(".star").forEach((s, i) => s.classList.toggle("on", i < avisRate)); }
});
document.addEventListener("submit", async (e) => {
  if (e.target.id !== "avisForm" || !current) return;
  e.preventDefault();
  const author = $("#avisName").value.trim(), comment = $("#avisText").value.trim();
  if (!author) { toast("Indique ton prénom"); return; }
  if (!avisRate && !comment) { toast("Mets une note ou un petit mot"); return; }
  if (window.Moderation && window.Moderation.refus(author, comment)) return;
  store.set("name", author);
  const row = { place_id: current.id, place_name: current.name, author, rating: avisRate || null, comment };
  try {
    const saved = await publierConnecte("avis", row);
    AVIS.list.unshift(saved || { ...row, created_at: new Date().toISOString() });
    store.set("avisCache", AVIS.list);
    openSheet(current.id, true); toast("Merci pour ton avis !");
  } catch (x) { toast(/Connecte-toi|Beaucoup|amis/.test(x.message) ? x.message : "Avis non envoyé, vérifie ta connexion"); }
});
loadAvis();

// ---------- Liens manquants : les ajouter soi-même ----------
// Instagram : on ouvre le profil directement dans l'appli, sinon sur le site.
function openInstagram(h) {
  const web = `https://www.instagram.com/${h}/`;
  if (!/iPhone|iPad|Android/i.test(navigator.userAgent)) { window.open(web, "_blank", "noopener"); return; }
  let left = false;
  const onHide = () => { left = true; };
  document.addEventListener("visibilitychange", onHide, { once: true });
  location.href = `instagram://user?username=${h}`;
  setTimeout(() => { document.removeEventListener("visibilitychange", onHide); if (!left && document.visibilityState === "visible") window.open(web, "_blank", "noopener"); }, 1400);
}
const NEED = {
  phone: { title: "Numéro de téléphone", ph: "01 23 45 67 89", type: "tel", help: "Le numéro est souvent sur la fiche Google Maps du lieu.",
    find: (p) => [["Fiche Google Maps", linkFor(p).call], ["Chercher sur Google", `https://www.google.com/search?q=${enc(`${p.name} ${p.city || "Paris"} téléphone`)}`]] },
  booking: { title: "Lien de réservation", ph: "https://…", type: "text", help: "Ouvre la page où on réserve une table (TheFork, Zenchef, site du resto…), copie son adresse et colle-la ici.",
    find: (p) => [["Chercher sur TheFork", `https://www.google.com/search?q=${enc(`site:thefork.fr ${p.name} ${p.city || "Paris"}`)}`],
      ["Chercher sur Google", `https://www.google.com/search?q=${enc(`${p.name} ${p.city || "Paris"} réserver une table`)}`], ["Fiche Google Maps", linkFor(p).call]] },
  instagram: { title: "Compte Instagram", ph: "@nomducompte ou lien du profil", type: "text", help: "Dans Instagram, ouvre le profil du resto, touche ••• puis Copier l'URL du profil, et colle-la ici.",
    find: (p) => [["Chercher le compte", `https://www.google.com/search?q=${enc(`site:instagram.com ${p.name} ${p.city || "Paris"}`)}`]] },
};
let needFor = null;
function openNeed(kind, id) {
  const p = S.places.find((x) => x.id === id), n = NEED[kind];
  if (!p) return;
  needFor = { kind, id };
  openPanel(`<h2 class="panel-title">${n.title}</h2><p class="panel-sub">${esc(p.name)} n'en a pas encore. ${n.help}</p>
    <form class="need-form" id="needForm"><input id="needVal" type="${n.type}" maxlength="1000"${kind === "booking" ? ' inputmode="url" autocapitalize="off"' : ""} placeholder="${esc(n.ph)}" autocomplete="off" required>
      <div class="row-actions"><button class="btn primary" type="submit">Enregistrer</button><button class="btn ghost" type="button" data-need-back>Retour à la fiche</button></div></form>
    <div class="need-find">${n.find(p).map(([l, u]) => `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">${l}</a>`).join("")}</div>
    `, "need");
  setTimeout(() => $("#needVal")?.focus(), 250);
}
function cleanNeed(kind, v) {
  v = v.trim();
  if (kind === "instagram") { const h = igHandle({ instagram: v }); return h || null; }
  if (kind === "phone") { const d = v.replace(/[^\d+]/g, ""); return d.length >= 8 ? v : null; }
  if (kind === "booking") { const m = v.match(/https?:\/\/\S+/); return gfLien(m ? m[0] : v) || null; }
  return v;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-need],[data-ig],[data-need-back]");
  if (!b) return;
  if (b.dataset.ig) { openInstagram(b.dataset.ig); return; }
  if (b.hasAttribute("data-need-back")) { const id = needFor?.id; needFor = null; if (id) openSheet(id); return; }
  if (b.dataset.need && current) openNeed(b.dataset.need, current.id);
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "needForm" || !needFor) return;
  e.preventDefault();
  const { kind, id } = needFor;
  const v = cleanNeed(kind, $("#needVal").value);
  if (!v) { toast(kind === "booking" ? "Ce lien n'est pas valable : colle une adresse web (https://…)" : kind === "instagram" ? "Compte Instagram non reconnu" : "Numéro non reconnu"); return; }
  const patch = { [kind]: v };
  setEdit(id, patch); renderAll(); needFor = null; openSheet(id);
  const envoi = $("#sheet .envoi-corr");
  if (envoi) { envoi.closest("details").open = true; envoi.scrollIntoView({ block: "center" }); }
  toast(envoi ? "Ajouté sur ton téléphone" : "Ajouté à la fiche");
  shareFix(id, patch);
});

// ---------- Ma position et itinéraire sur la carte ----------
let meMarker = null;
function showMe() {
  if (!map || !S.me) return;
  const ll = [S.me.lat, S.me.lng];
  if (!meMarker) {
    // Pane à part, au-dessus des points et de leurs noms : le point bleu et sa flèche restent toujours visibles.
    if (!map.getPane("moi")) map.createPane("moi").style.zIndex = 650;
    meMarker = L.marker(ll, { interactive: false, pane: "moi",
      icon: L.divIcon({ className: "", html: '<div class="me-dot"><i class="me-cone"></i><span></span></div>', iconSize: [22, 22], iconAnchor: [11, 11] }) }).addTo(map);
  } else meMarker.setLatLng(ll);
  paintHeading();
  // Mode « Me guider » : la carte suit la position, la distance restante se met à jour.
  if (RT.follow && RT.id) { renderRouteCard(); followView(); }
}
// Centre la carte sur moi, dans la partie visible au-dessus de la carte d'itinéraire.
function followView(zoom) {
  if (!map || !S.me) return;
  const z = zoom || map.getZoom(), h = ($("#routeCard").offsetHeight || 0) + 20;
  const c = map.unproject(map.project([S.me.lat, S.me.lng], z).add([0, h / 2]), z);
  map.setView(c, z, { animate: true });
}
function distTo(p) {
  if (!S.me) return null;
  const R = 6371000, r = Math.PI / 180, dLa = (p.lat - S.me.lat) * r, dLo = (p.lng - S.me.lng) * r;
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(S.me.lat * r) * Math.cos(p.lat * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
// ---------- Boussole : cône bleu qui montre dans quelle direction on regarde (comme Plans) ----------
// iPhone : la permission « Mouvement et orientation » se demande au toucher d'un bouton (startCompass doit
// être appelé directement dans le clic). Android : deviceorientationabsolute, sans permission.
// Sans boussole (ordinateur, refus), on prend la direction de marche donnée par le GPS.
let compassOn = false, compassHeading = null, compassT = 0, gpsHeading = null, headingRaf = 0;
function screenAngle() { return (screen.orientation && screen.orientation.angle) || window.orientation || 0; }
function onOrient(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === "number" && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading;
  else if ((e.absolute || e.type === "deviceorientationabsolute") && e.alpha != null) h = 360 - e.alpha;
  if (h == null) return;
  compassHeading = (h + screenAngle() + 360) % 360; compassT = Date.now();
  if (!headingRaf) headingRaf = requestAnimationFrame(() => { headingRaf = 0; paintHeading(); });
}
function startCompass() {
  if (compassOn || typeof DeviceOrientationEvent === "undefined") return;
  const listen = () => {
    compassOn = true;
    // iPhone : deviceorientation + webkitCompassHeading. Android : deviceorientationabsolute (l'autre est relatif, ignoré).
    addEventListener("deviceorientation", onOrient);
    if ("ondeviceorientationabsolute" in window) addEventListener("deviceorientationabsolute", onOrient);
  };
  if (typeof DeviceOrientationEvent.requestPermission === "function") {
    DeviceOrientationEvent.requestPermission().then((r) => {
      if (r === "granted") listen(); else toast("Boussole refusée : la flèche suivra ta direction de marche");
    }).catch(() => {});
  } else listen();
}
function setGpsHeading(h) { gpsHeading = h; paintHeading(); }
let lastHeading = null;
function paintHeading() {
  const el = meMarker && meMarker.getElement && meMarker.getElement();
  const cone = el && el.querySelector(".me-cone");
  if (!cone) return;
  const h = compassHeading != null && Date.now() - compassT < 5000 ? compassHeading : gpsHeading;
  if (h == null) { cone.classList.remove("on"); return; }
  // Rotation la plus courte (pas de tour complet en passant de 359° à 1°).
  let d = h;
  if (lastHeading != null) { d = lastHeading + ((((h - lastHeading) % 360) + 540) % 360) - 180; }
  lastHeading = d;
  cone.style.transform = `rotate(${d}deg)`;
  cone.classList.add("on");
}
// Itinéraires calculés par OSRM sur les données OpenStreetMap (gratuit, sans clé).
const ROUTERS = {
  car: ["https://routing.openstreetmap.de/routed-car/route/v1/driving/", "https://router.project-osrm.org/route/v1/driving/"],
  foot: ["https://routing.openstreetmap.de/routed-foot/route/v1/foot/"],
  bike: ["https://routing.openstreetmap.de/routed-bike/route/v1/bike/"],
};
const MODES = [
  ["car", "Voiture", '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>'], ["transit", "Transports", '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="16" rx="2"/><path d="M4 11h16"/><path d="M12 3v8"/><path d="m8 19-2 3"/><path d="m18 22-2-3"/><path d="M8 15h.01"/><path d="M16 15h.01"/></svg>'], ["foot", "À pied", '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="4" r="2"/><path d="m9 20 3-6 3 3v4"/><path d="m6 12 3-4 4 1 3 3"/><path d="M12 14 10 9"/></svg>'], ["bike", "Vélo", '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>'],
];
async function osrm(mode, a, b) {
  for (const base of ROUTERS[mode]) {
    try {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 9000);
      const r = await fetch(`${base}${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`, { signal: ctrl.signal });
      clearTimeout(t);
      const j = r.ok ? await r.json() : null;
      const route = j?.routes?.[0];
      if (route) return { min: route.duration / 60, km: route.distance / 1000, geo: route.geometry };
    } catch {}
  }
  return null;
}
// Trafic en direct (fonction « trafic » + TomTom). Renvoie null si indisponible : on garde alors l'estimation.
async function trafic(a, b) {
  if (!AVIS.url) return null;
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 9000);
    const r = await fetch(`${AVIS.url}/functions/v1/trafic`, { method: "POST", signal: ctrl.signal, headers: { ...sbHead(), "content-type": "application/json" }, body: JSON.stringify({ from: { lat: a.lat, lng: a.lng }, to: { lat: b.lat, lng: b.lng } }) });
    clearTimeout(t);
    const j = r.ok ? await r.json() : null;
    const [main, alt] = j?.routes || [];
    return main ? { ...main, live: true, alt: alt || null } : null;
  } catch { return null; }
}
const fmtMin = (m) => (m < 60 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, "0")}`);
const RT = { id: null, mode: "car", res: {}, line: null, follow: false };
function goLinks(p, mode) {
  const dest = `${p.lat},${p.lng}`, name = enc(`${p.name}, ${p.address || "Paris"}`);
  const g = (tm) => `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=${tm}`;
  const apple = (f) => `https://maps.apple.com/?daddr=${dest}&q=${name}&dirflg=${f}`;
  const L2 = linkFor(p);
  return {
    car: [["Waze", L2.waze, "waze"], ["Plans", apple("d"), "apple"], ["Google Maps", g("driving"), "google"]],
    transit: [["Citymapper", L2.citymapper, "citymapper"], ["Plans", apple("r"), "apple"], ["Google Maps", g("transit"), "google"]],
    foot: [["Plans", apple("w"), "apple"], ["Google Maps", g("walking"), "google"], ["Citymapper", L2.citymapper, "citymapper"]],
    bike: [["Google Maps", g("bicycling"), "google"], ["Citymapper", L2.citymapper, "citymapper"]],
  }[mode];
}
// Le repère du lieu où l'on va (par-dessus les grappes de repères).
const repereArrivee = (p) => L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "pin-wrap", html: `<div class="pin" style="--pc:${catVar(p.cat)}"></div>`, iconSize: [20, 20], iconAnchor: [10, 10] }), title: p.name, zIndexOffset: 1000 });
function drawRoute() {
  const p = S.places.find((x) => x.id === RT.id);
  if (!p || !map) return;
  if (RT.line) { map.removeLayer(RT.line); RT.line = null; }
  map.invalidateSize();
  const r = RT.mode === "car" && RT.alt && RT.res.car?.alt ? RT.res.car.alt : RT.res[RT.mode];
  // Le tracé dans ce qui reste visible : sous les filtres (ou tout en haut s'ils sont masqués), au-dessus de la carte.
  const m = $("#map").getBoundingClientRect(), ui = $("#view-carte .map-ui").getBoundingClientRect();
  const haut = $("#view-carte").classList.contains("rt-serre") ? 24 : Math.max(24, ui.bottom - m.top + 16);
  const bas = Math.max(24, m.bottom - $("#routeCard").getBoundingClientRect().top + 16);
  const serre = Math.min(1, Math.max(0, m.height - 60) / (haut + bas)); // jamais plus de marge que de carte
  const pad = { paddingTopLeft: [30, Math.round(haut * serre)], paddingBottomRight: [30, Math.round(bas * serre)] };
  if (r && r.geo) {
    RT.line = L.layerGroup([
      L.geoJSON(r.geo, { style: { color: "#fff", weight: 9, opacity: 0.9 } }),
      L.geoJSON(r.geo, { style: { color: RT.mode === "car" ? "#1d3b78" : RT.mode === "bike" ? "#2c7a4b" : "#2f6fed", weight: 5, opacity: 1, dashArray: RT.mode === "foot" ? "2 9" : null, lineCap: "round" } }),
      repereArrivee(p),
    ]).addTo(map);
    if (RT.follow && S.me) followView(Math.max(map.getZoom(), 17)); else map.fitBounds(L.geoJSON(r.geo).getBounds(), pad);
  } else if (S.me) {
    // Transports : pas de tracé disponible, on relie simplement les deux points.
    RT.line = L.polyline([[S.me.lat, S.me.lng], [p.lat, p.lng]], { color: "#2f6fed", weight: 4, dashArray: "6 10", opacity: 0.8 }).addTo(map);
    map.fitBounds(RT.line.getBounds(), pad);
  }
}
// Pas de trafic en direct ici : le temps affiché est « route libre ». Aux heures de pointe on prévient,
// et Waze / Plans prennent le relais (bouchons en direct, itinéraire plus rapide proposé).
function rushNote(r) {
  if (r && r.live) {
    const d = Math.round(Math.max(r.delay || 0, (r.min - (r.free || r.min)))), alt = r.alt;
    const state = d >= 10 ? `<b class="jam">Bouchons : +${d} min</b> sur le trajet` : d >= 3 ? `<b class="slow">Ça ralentit : +${d} min</b>` : `<b class="fluid">Ça roule bien</b>`;
    const bis = alt ? ` · <button class="linkish" data-route-alt>${RT.alt ? "Revenir au trajet principal" : `Itinéraire bis : ${fmtMin(alt.min)}${alt.delay >= 1 ? ` (+${Math.round(alt.delay)} min de bouchons)` : ""}`}</button>` : "";
    return `<p class="rt-note">Trafic en direct : ${state}${bis}. Waze et Plans te guident en suivant le trafic.</p>`;
  }
  const d = new Date(), h = d.getHours() + d.getMinutes() / 60, wk = d.getDay() >= 1 && d.getDay() <= 5;
  const rush = wk && ((h >= 7.5 && h < 9.75) || (h >= 16.5 && h < 20));
  const more = r && !r.est ? ` : compte plutôt ≈ ${fmtMin(r.min * 1.6)} avec le trafic habituel` : "";
  return `<p class="rt-note">${rush ? `<b>Heure de pointe${more}.</b> ` : ""}Temps calculé sans bouchons. Pour le trafic en direct et un itinéraire qui les évite, ouvre <b>Waze</b> ou <b>Plans</b>.</p>`;
}
function renderRouteCard() {
  const p = S.places.find((x) => x.id === RT.id);
  const card = $("#routeCard");
  if (!p) { card.hidden = true; return; }
  if (RT.sansPos) {
    card.classList.remove("guiding");
    card.innerHTML = `<div class="rt-head"><div><b>${esc(p.name)}</b><span>Sans ta position, choisis une appli pour y aller</span></div>
      <button class="rt-close" data-route-close aria-label="Fermer l'itinéraire"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <div class="rt-go seul"><span>Y aller avec</span>${goLinks(p, "car").map(([l, u, c]) => `<a class="nav-app ${c}" href="${esc(u)}" target="_blank" rel="noopener"><span class="app-dot"></span>${l}</a>`).join("")}</div>`;
    card.hidden = false; return;
  }
  const r = RT.res[RT.mode];
  const time = (m) => {
    const x = RT.res[m];
    if (x === undefined) return '<i class="rt-wait"></i>';
    if (!x) return "—";
    return `${x.est ? "≈ " : ""}${fmtMin(x.min)}`;
  };
  if (RT.follow) {
    // Guidage : carte réduite pour laisser la place au plan.
    const d = distTo(p), dTxt = d == null ? "" : d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1).replace(".", ",")} km`;
    card.innerHTML = `<div class="rt-head"><div><b>${esc(p.name)}</b><span>${d != null && d < 30 ? "Tu es arrivé" : `Encore ${dTxt} à vol d'oiseau`}${r ? ` · trajet ${fmtMin(r.min)} ${MODES.find((m) => m[0] === RT.mode)[1].toLowerCase()}` : ""}</span></div>
      <button class="rt-close" data-route-close aria-label="Fermer l'itinéraire"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <button class="rt-guide on" data-route-guide>Arrêter le guidage</button>`;
    card.classList.remove("rt-mini"); card.classList.add("guiding"); card.hidden = false; return;
  }
  card.classList.remove("guiding");
  card.classList.toggle("rt-mini", !!RT.mini);
  card.innerHTML = `<div class="rt-head"><div><b>${esc(p.name)}</b><span>${r ? `${r.km.toFixed(1).replace(".", ",")} km${RT.mini ? ` · ${fmtMin(r.min)} ${MODES.find((m) => m[0] === RT.mode)[1].toLowerCase()}` : ""}${r.est && !RT.mini ? " · estimation, horaires exacts dans Citymapper" : ""}` : r === null ? "Trajet indisponible pour l'instant" : "Calcul du trajet…"}</span></div>
      <button class="rt-close rt-fold" data-route-fold aria-expanded="${!RT.mini}" aria-label="${RT.mini ? "Agrandir" : "Réduire"} l'itinéraire"><svg viewBox="0 0 24 24"><path d="${RT.mini ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"}"/></svg></button>
      <button class="rt-close" data-route-close aria-label="Fermer l'itinéraire"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="rt-modes">${MODES.map(([k, l, e]) => `<button class="${k === RT.mode ? "on" : ""}" data-route-mode="${k}"><span>${e}</span><b>${time(k)}</b><small>${l}</small></button>`).join("")}</div>
    ${RT.mode === "car" && r !== null ? rushNote(r) : ""}
    ${S.me && r !== null ? `<button class="rt-guide" data-route-guide><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 19 21 12 17 5 21Z"/></svg>${RT.mini ? "Me guider" : "Me guider sur la carte"}</button>` : ""}
    <div class="rt-go${r === null ? " seul" : ""}"><span>Y aller avec</span>${goLinks(p, RT.mode).map(([l, u, c]) => `<a class="nav-app ${c}" href="${esc(u)}" target="_blank" rel="noopener"><span class="app-dot"></span>${l}</a>`).join("")}</div>
    <button class="rt-plus" data-route-fold>Autres trajets</button>`;
  card.hidden = false;
  // La carte d'itinéraire ne doit pas cacher le tracé : les filtres s'effacent s'il reste peu de place sous eux, et sur
  // petit écran ou grand texte elle s'ouvre repliée (on la déplie avec la flèche).
  const m = $("#map").getBoundingClientRect(), ui = $("#view-carte .map-ui").getBoundingClientRect(), dessus = card.getBoundingClientRect().top;
  if (dessus - Math.max(m.top, ui.bottom) < 120) $("#view-carte").classList.add("rt-serre");
  if (RT.mini === undefined && dessus - m.top < 130) { RT.mini = true; $("#view-carte").classList.add("rt-serre"); renderRouteCard(); }
}
async function showRoute(id) {
  startCompass(); // dans le toucher sur « Itinéraire » : permission boussole sur iPhone
  const p = S.places.find((x) => x.id === id);
  if (!p || !p.lat) { toast("Ce lieu n'est pas encore placé sur la carte"); return; }
  // On attend que l'onglet Carte soit affiché : une carte cachée n'a pas de taille.
  if (location.hash !== "#carte") { location.hash = "carte"; await new Promise((r) => setTimeout(r, 150)); }
  if (!map) await initMap();
  if (!map) return;
  map.invalidateSize();
  mapCentered = true; // sinon le centrage sur moi (ouverture de la carte) arrive après et sort le tracé de l'écran
  RT.id = id; RT.res = {}; RT.follow = false; RT.sansPos = false; RT.mini = undefined; $("#view-carte").classList.remove("rt-serre");
  if (RT.line) { map.removeLayer(RT.line); RT.line = null; }
  renderRouteCard();
  // Au bout de 12 s (position comprise) sans réponse, on le dit (une réponse plus tardive s'affiche quand même).
  const res = RT.res;
  const trop = setTimeout(() => {
    if (RT.res !== res || RT.id !== id) return;
    for (const m of ["car", "transit", "foot", "bike"]) if (res[m] === undefined) res[m] = null;
    renderRouteCard();
  }, 12000);
  try { await locateMe(true, true); } catch {
    clearTimeout(trop);
    if (RT.res !== res || RT.id !== id) return;
    // Sans position : la carte se centre sur le lieu et les applis de trajet restent proposées.
    RT.sansPos = true; renderRouteCard();
    if (RT.line) map.removeLayer(RT.line);
    RT.line = repereArrivee(p).addTo(map);
    // Le lieu au milieu de la partie visible, au-dessus de la carte d'itinéraire.
    map.setView([p.lat, p.lng], 16, { animate: false });
    const m = $("#map").getBoundingClientRect(), bas = $("#routeCard").getBoundingClientRect().top, vue = $("#view-carte");
    let haut = Math.max(m.top, $("#view-carte .map-ui").getBoundingClientRect().bottom);
    // Petit écran ou grand texte : plus de place entre les filtres et la carte du bas, les filtres s'effacent.
    if (bas - haut < 48) { vue.classList.add("rt-serre"); haut = m.top; }
    map.panBy([0, Math.round(m.top + m.height / 2 - (haut + bas) / 2)], { animate: false });
    return;
  }
  if (RT.id !== id) return;
  showMe();
  const a = S.me;
  renderRouteCard();
  RT.alt = false;
  await Promise.all(["car", "foot", "bike"].map(async (m) => {
    const trajet = (m === "car" && await trafic(a, p)) || await osrm(m, a, p);
    if (RT.res !== res) return; // un autre itinéraire a été demandé entre-temps
    RT.res[m] = trajet;
    // OSRM ne connaît pas la circulation : en ville, on ajoute 30 % au temps en voiture.
    if (m === "car" && RT.res.car && !RT.res.car.live) RT.res.car.min *= 1.3;
    // Transports en commun : estimation à partir du trajet à pied (marche + attente + métro).
    if (m === "foot" && RT.res.foot) {
      const km = RT.res.foot.km;
      RT.res.transit = km < 1.2 ? { ...RT.res.foot, est: true } : { min: 8 + km * 3.2, km, geo: null, est: true };
    }
    if (RT.id !== id) return;
    renderRouteCard();
    if (m === RT.mode || (RT.mode === "transit" && m === "foot")) drawRoute();
  }));
  clearTimeout(trop);
  if (RT.res !== res) return;
  if (!RT.res.transit && !RT.res.foot) RT.res.transit = null;
  renderRouteCard();
}
function closeRoute() {
  RT.id = null; RT.follow = false; $("#routeCard").hidden = true; $("#view-carte").classList.remove("rt-serre");
  if (RT.line && map) { map.removeLayer(RT.line); RT.line = null; }
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-route-alt]")) { RT.alt = !RT.alt; renderRouteCard(); drawRoute(); return; }
  if (e.target.closest("[data-route-guide]")) {
    startCompass();
    RT.follow = !RT.follow;
    // À côté (moins de 2 km), on guide à pied.
    if (RT.follow && RT.mode === "car" && RT.res.foot && RT.res.foot.km < 2) { RT.mode = "foot"; drawRoute(); }
    renderRouteCard();
    if (RT.follow && S.me && map) { followView(Math.max(map.getZoom(), 17)); startWatch(); }
    else drawRoute();
    return;
  }
  if (e.target.closest("[data-route-fold]")) { RT.mini = !RT.mini; renderRouteCard(); drawRoute(); return; }
  const t = e.target.closest("[data-route-mode],[data-route-close],[data-route-sheet]");
  if (!t) return;
  if (t.hasAttribute("data-route-sheet")) { startCompass(); const id = current?.id; closeSheet(); if (id) setTimeout(() => showRoute(id), 80); return; }
  if (t.hasAttribute("data-route-close")) { closeRoute(); return; }
  RT.mode = t.dataset.routeMode; renderRouteCard(); drawRoute();
});
addEventListener("hashchange", () => { if (location.hash !== "#carte" && RT.id) closeRoute(); });

// ---------- Adresses publiées depuis l'appli (base Supabase) ----------
// Elles s'ajoutent tout de suite à la liste commune, avant même la prochaine mise en ligne.
async function loadShared() {
  // Appli des stores : seules les adresses partagées que le propriétaire a validées (voir mergeShared).
  if (window.gfStoreMember && window.gfStoreMember()) { mergeShared([]); return; }
  try {
    const conf = await (await fetch("data/config.json", { cache: "no-cache" })).json().catch(() => ({}));
    if (!AVIS.url) Object.assign(AVIS, conf.avis || {});
    // Fiches partagées retirées après coup (erreur de lecture…).
    if (Array.isArray(conf.masques)) store.set("masques", conf.masques);
    if (!AVIS.url) return;
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(`${AVIS.url}/rest/v1/ajouts?select=place,created_at&order=created_at.asc&limit=5000`, { headers: sbHead(), signal: ctl.signal });
    if (!r.ok) throw new Error(r.status);
    const rows = (await r.json()).map((x) => cleanPlace(x.place)).filter(Boolean);
    store.set("sharedCache", rows);
    mergeShared(rows);
  } catch { mergeShared(store.get("sharedCache", [])); }
}
function mergeShared(rows) {
  // Les adresses publiées par les membres arrivent aussi dans data/places.json : on les repasse au même filtre que
  // les autres (cleanPlace), pour qu'un champ piégé (« arr » avec du HTML…) ne s'affiche jamais. Et un arrondissement
  // n'est jamais qu'un nombre de 1 à 20, quelle que soit la source.
  S.base = S.base.map((p) => {
    if (!p || typeof p !== "object") return null;
    if (p.shared) { const c = cleanPlace(p); return c && { ...c, shared: true, valide: p.valide === true }; }
    if (p.arr != null && !(Number.isInteger(p.arr) && p.arr >= 1 && p.arr <= 20)) { const n = Math.round(Number(p.arr)); const q = { ...p }; if (n >= 1 && n <= 20) q.arr = n; else delete q.arr; return q; }
    return p;
  }).filter(Boolean);
  // Adresses publiées par les membres : seulement celles validées par le propriétaire, sauf pour le propriétaire
  // lui-même (clé GitHub sur le site), qui doit les voir pour les valider. Avant, le site les montrait toutes à tous.
  // (Les photos sont triées partout dans rebuild : voir photoOk.)
  const proprio = !window.GF_NATIVE && !!store.get("ghToken", "");
  if ((window.gfStoreMember && window.gfStoreMember()) || (!window.GF_NATIVE && !proprio)) { S.base = S.base.filter((p) => !p.shared || p.valide); rows = []; }
  const hide = new Set(store.get("masques", []));
  S.base = S.base.filter((p) => !hide.has(p.id));
  const have = new Map(S.base.map((p) => [p.id, p]));
  for (const raw of rows) {
    const p = cleanPlace(raw); // le cache peut dater d'avant ce contrôle
    if (!p || hide.has(p.id)) continue;
    // La version enrichie par la mise en ligne garde la priorité.
    if (!have.has(p.id)) { const q = { ...p, shared: true }; S.base.push(q); have.set(p.id, q); }
  }
}

// ---------- Compte : récupère ce qui a été fait sur un autre appareil ----------
// gfCity et pick sont des états d'écran : chaque téléphone garde les siens. On ajoute les dates et suppressions de la fusion.
for (const k of ["gfCity", "pick"]) if (GSYNC.includes(k)) GSYNC.splice(GSYNC.indexOf(k), 1);
GSYNC.push("collsDel", "gfHideAt", "customDelAt", "collsDelAt");
// Texte identique quel que soit l'ordre des champs (la base les range autrement).
const gfStable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
// Range une valeur fusionnée : renvoyée au compte seulement si elle diffère de la sienne. Vrai si le téléphone a changé.
function gfPose(k, merged, remote, vide) {
  const avant = gfStable(store.get(k, vide)), apres = gfStable(merged);
  if (gfStable(remote === undefined ? vide : remote) !== apres) store.set(k, merged); else localStorage.setItem("gfl." + k, JSON.stringify(merged));
  return avant !== apres;
}
let gfSyncing = null;
function gfSync() {
  const Acc = window.Account; if (!Acc || gfSyncing) return gfSyncing;
  gfSyncing = (async () => {
    if (!(await Acc.ready)) return; // sans compte : rien à récupérer
    await Acc.flush();
    const remote = await Acc.pullAll(), rmap = new Map(remote.map((r) => [r.key, r.data])), pend = new Set(Acc.pending());
    // Ce que le téléphone a et que le compte n'a pas du tout : envoyé à chaque fois (pas seulement à la première), pour rattraper
    // ce qui a été fait pendant une panne. Une valeur vide n'apprend rien au compte : elle ne part qu'à la première synchro.
    let envoi = false;
    for (const k of GSYNC) {
      const v = localStorage.getItem("gfl." + k);
      if (v == null || rmap.has("ls/" + k) || (!Acc.isFirstSync() && /^(null|""|\[\]|\{\})$/.test(v))) continue;
      try { Acc.push("ls/" + k, JSON.parse(v)); envoi = true; } catch (e) {}
    }
    if (envoi) await Acc.flush();
    let lists = false;
    // Adresses ajoutées : fusion adresse par adresse. Avant, la liste du compte remplaçait celle du téléphone,
    // et un ajout fait juste avant (ou dans l'autre appli : Safari / écran d'accueil) pouvait disparaître.
    if (rmap.has("ls/custom") || rmap.has("ls/customDel")) {
      const at = store.get("customDelAt", {}), rat = rmap.get("ls/customDelAt");
      const del = new Set(gfMergeHide(store.get("customDel", []), at, rmap.get("ls/customDel"), rat));
      gfPose("customDelAt", gfRecent(rat, at), rat, {});
      const local = store.get("custom", []), merged = mergeCustom(local, rmap.get("ls/custom") || [], del);
      const mj = JSON.stringify(merged), dl = [...del].slice(-500);
      if (JSON.stringify(rmap.get("ls/custom") || []) !== mj) store.set("custom", merged); else localStorage.setItem("gfl.custom", mj);
      if (JSON.stringify(rmap.get("ls/customDel") || []) !== JSON.stringify(dl)) store.set("customDel", dl); else localStorage.setItem("gfl.customDel", JSON.stringify(dl));
      if (JSON.stringify(local) !== mj) lists = true;
    }
    if (rmap.has("ls/edits") && !pend.has("ls/edits")) {
      const local = store.get("edits", {}), remoteE = rmap.get("ls/edits") || {}, merged = mergeEdits(local, remoteE), mj = JSON.stringify(merged);
      if (JSON.stringify(remoteE) !== mj) store.set("edits", merged); else localStorage.setItem("gfl.edits", mj); // renvoyé au compte s'il a changé
      if (JSON.stringify(local) !== mj) lists = true;
    }
    // Collections et villes masquées : fusion aussi (voir plus.js).
    if (rmap.has("ls/colls") || rmap.has("ls/collsDel")) {
      const at = store.get("collsDelAt", {}), rat = rmap.get("ls/collsDelAt");
      const del = gfMergeHide(store.get("collsDel", []), at, rmap.get("ls/collsDel"), rat).slice(-500);
      gfPose("collsDelAt", gfRecent(rat, at), rat, {});
      if (gfPose("colls", gfMergeColls(store.get("colls", []), rmap.get("ls/colls"), new Set(del)), rmap.get("ls/colls"), [])) lists = true;
      gfPose("collsDel", del, rmap.get("ls/collsDel"), []);
    }
    if (rmap.has("ls/gfHide") || rmap.has("ls/gfHideAt")) {
      const at = store.get("gfHideAt", {}), rat = rmap.get("ls/gfHideAt");
      if (gfPose("gfHide", gfMergeHide(store.get("gfHide", []), at, rmap.get("ls/gfHide"), rat), rmap.get("ls/gfHide"), [])) lists = true;
      gfPose("gfHideAt", gfRecent(rat, at), rat, {});
    }
    const fusionnes = ["custom", "customDel", "customDelAt", "edits", "colls", "collsDel", "collsDelAt", "gfHide", "gfHideAt"];
    for (const [k, v] of rmap) {
      const n = k.slice(3);
      if (!k.startsWith("ls/") || !GSYNC.includes(n) || fusionnes.includes(n) || pend.has(k)) continue;
      const nv = JSON.stringify(v);
      if (localStorage.getItem("gfl." + n) !== nv) { localStorage.setItem("gfl." + n, nv); lists = true; }
    }
    Acc.markSynced();
    // Tout se met à jour sans recharger la page : une fiche ouverte ou en cours de remplissage n'est pas perdue.
    if (lists) {
      const ouverte = current && !$("#sheet").hidden ? current : null;
      rebuild(); renderAll();
      // Fiche ouverte dont le vieux brouillon vient d'être remplacé : on la redessine (sauf si on est en train d'y taper),
      // pour que « Enregistrer » ne renvoie pas le texte resté à l'écran.
      const neuve = ouverte && ouverte.commentDraft != null && S.places.find((x) => x.id === ouverte.id);
      if (neuve && neuve.commentDraft == null && !(document.activeElement && document.activeElement.closest("#sheet input, #sheet textarea"))) openSheet(neuve.id, true);
    }
  })().catch(() => {}).finally(() => { gfSyncing = null; });
  return gfSyncing;
}
if (window.Account) { gfSync(); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") gfSync(); }); }
