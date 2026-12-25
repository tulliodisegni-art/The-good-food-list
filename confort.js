/* Cozy Spots : confort de lecture et de saisie.
   - Fenêtres (fiche, Réglages, villes, compte) : le lecteur d'écran et le clavier y entrent, y restent, puis reviennent au
     bouton d'origine.
   - Onglet actif, champ de recherche et nombre de résultats annoncés.
   - Petit compteur sous les champs limités.
   - iPhone : le texte suit la taille choisie dans les réglages du téléphone (jusqu'à 135 %).
   Chargé après les autres scripts ; il observe l'écran sans toucher aux données. */
(function () {
  "use strict";
  const $ = (s, d = document) => d.querySelector(s);
  const sheet = $("#sheet"), note = $("#noteView");
  if (!sheet) return;

  /* ---------- fenêtres ---------- */
  // Celle du dessus : « Mon compte », la connexion, la fiche (ou un panneau), la note de la carte.
  const dessus = () => $(".cpt-ov") || $(".ac-ov") || (!sheet.hidden ? sheet : null) || (note && !note.hidden ? note : null);
  const dansFenetre = (el) => !!(el && el.closest && el.closest(".cpt-ov,.ac-ov,#sheet,#noteView"));
  let courante = null, cle = "", retour = null, dedans = null, auDoigt = false;
  const quitte = new WeakMap(); // fenêtre recouverte par une autre → le bouton d'où l'on est parti

  // De quoi retrouver un bouton après un redessin (le même, mais tout neuf).
  function repere(el) {
    if (!el || !el.tagName) return "";
    const tag = el.tagName.toLowerCase();
    if (el.id) return "#" + CSS.escape(el.id);
    const pli = tag === "summary" && el.parentElement.dataset.fold;
    if (pli) return `details[data-fold="${CSS.escape(pli)}"]>summary`;
    const a = [...el.attributes].filter((x) => x.name.startsWith("data-") && !/^data-(bg|confirm)/.test(x.name) || x.name === "name" || x.name === "href" || x.name === "aria-label");
    return a.length ? tag + a.map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join("") : "";
  }
  const garder = (el) => ({ el, sel: repere(el) });
  const visible = (el) => !!(el && el.isConnected && el.getClientRects().length && !el.closest("[inert]"));
  function viser(el, opts) {
    if (!el) return;
    if (el.tabIndex < 0 && !el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    // Après un toucher du doigt, pas de cadre de focus à l'écran.
    try { el.focus(Object.assign(auDoigt ? { focusVisible: false } : {}, opts)); } catch (e) {}
  }
  const titreDe = (f) => f.querySelector("#sheetName, .panel-title, h1, h2");

  function nommer(f) {
    const t = titreDe(f);
    if (f === sheet) { if (t && t.id !== "sheetName" && !f.querySelector("#sheetName")) t.id = "sheetName"; return; }
    if (!t || f === note) return;
    if (!t.id) t.id = f.classList.contains("ac-ov") ? "ac-titre" : "cpt-titre";
    if (f.getAttribute("aria-labelledby") !== t.id) { f.setAttribute("aria-labelledby", t.id); f.removeAttribute("aria-label"); }
  }

  // Le reste de la page ne se touche plus et n'est plus lu tant qu'une fenêtre est ouverte.
  function figer(f) {
    for (const el of document.querySelectorAll("body > header.top, body > main, body > nav.tabs, #sheet, #noteView, body > .ac-ov")) {
      const non = !!f && el !== f;
      if (!!el.inert !== non) el.inert = non;
    }
  }

  function suivre() {
    const f = dessus();
    figer(f);
    if (!f) {
      if (!courante) return;
      courante = null; cle = ""; dedans = null;
      const a = document.activeElement;
      if (a && a !== document.body && a.isConnected && !sheet.contains(a)) return; // l'appli a déjà placé le focus
      let cible = retour && (visible(retour.el) ? retour.el : retour.sel && [...document.querySelectorAll(retour.sel)].find(visible));
      if (!cible) cible = [...document.querySelectorAll("main h1, main h2")].find(visible) || $("main");
      viser(cible, { preventScroll: true });
      return;
    }
    nommer(f);
    const t = titreDe(f), nouvelle = f !== courante, k = t ? t.textContent : "";
    const actif = document.activeElement, dehors = !actif || actif === document.body || !f.contains(actif);
    if (nouvelle && courante && courante.isConnected && !courante.hidden) quitte.set(courante, dedans);
    const avant = nouvelle && quitte.get(f);
    if (nouvelle || k !== cle) {
      courante = f; cle = k; dedans = avant || null; quitte.delete(f);
      // On revient d'une fenêtre posée par-dessus : on retrouve le bouton d'où l'on venait.
      const ancien = avant && avant.sel && f.querySelector(avant.sel);
      if (t && (dehors || nouvelle)) viser(ancien || t, { preventScroll: true });
    } else if (dehors) {
      // Redessinée (Envie, Déjà testé, thème…) : le focus revient sur le même bouton.
      let cible = dedans && dedans.sel && f.querySelector(dedans.sel);
      if (cible && /^(INPUT|TEXTAREA|SELECT)$/.test(cible.tagName)) cible = null; // le clavier s'ouvrirait tout seul
      // Les panneaux repartent en haut quand ils se redessinent : on redescend jusqu'au bouton.
      viser(cible || t, { preventScroll: !(cible && f.querySelector(".panel")) });
    }
  }

  const noter = (e) => {
    const el = e.target.closest && e.target.closest("button, a, input, textarea, select, summary, [tabindex]");
    if (!el) return;
    if (!dansFenetre(el)) retour = garder(el);
    else if (el.getAttribute("tabindex") !== "-1") dedans = garder(el);
  };
  document.addEventListener("focusin", noter, true);
  document.addEventListener("click", noter, true);
  document.addEventListener("pointerdown", () => { auDoigt = true; }, true);
  document.addEventListener("keydown", (e) => {
    auDoigt = false;
    if (e.key !== "Escape") return;
    // Fenêtre de connexion : Échap fait comme la croix, sans fermer la fiche restée derrière.
    const f = dessus();
    if (f && f.classList.contains("ac-ov")) { e.stopImmediatePropagation(); const x = f.querySelector("#ac-x"); if (x) x.click(); }
  }, true);

  /* ---------- onglet actif, recherche, nombre de résultats ---------- */
  function onglets() {
    for (const a of document.querySelectorAll(".tabs a")) {
      if (a.classList.contains("on")) { if (a.getAttribute("aria-current") !== "page") a.setAttribute("aria-current", "page"); }
      else if (a.hasAttribute("aria-current")) a.removeAttribute("aria-current");
    }
  }
  function recherche() {
    const q = $("#gfQ");
    if (!q || q.getAttribute("aria-label")) return;
    q.setAttribute("aria-label", "Rechercher");
    const i = q.parentElement.querySelector("svg"); if (i) i.setAttribute("aria-hidden", "true");
  }
  let dit = "", tAnnonce = null;
  function resultats() {
    clearTimeout(tAnnonce);
    tAnnonce = setTimeout(() => {
      const zone = $("#annonce"); if (!zone) return;
      const q = [...document.querySelectorAll("main .qnote")].find((x) => x.getClientRects().length);
      const txt = q ? q.textContent.trim() : "";
      if (txt !== dit) { dit = txt; zone.textContent = txt; }
    }, 800);
  }

  /* ---------- compteurs ---------- */
  const CHAMPS = "#comment, #fSummary, #fName, #fCat, #c-cat, #fMenu, #fSource, #e-booking, #e-menu, #e-website, #e-source";
  function compteur(c) {
    const max = +c.getAttribute("maxlength"); if (!max) return;
    let n = c.nextElementSibling;
    if (!n || !n.classList.contains("nb-car")) n = null;
    const l = c.value.length;
    const montrer = !c.hidden && (c.tagName === "TEXTAREA" ? l > 0 : l >= max * 0.8);
    if (!montrer) { if (n) n.remove(); return; }
    if (!n) { n = document.createElement("small"); n.className = "nb-car"; n.id = c.id + "-nb"; c.after(n); if (!c.hasAttribute("aria-describedby")) c.setAttribute("aria-describedby", n.id); }
    const txt = l > max ? `${l} / ${max} : ${c.id === "comment" ? "tes amis ne voient que" : "garde"} les ${max} premiers caractères` : `${l} / ${max}`;
    if (n.textContent !== txt) n.textContent = txt;
  }
  const compteurs = () => document.querySelectorAll(CHAMPS).forEach(compteur);
  for (const ev of ["input", "focusin"]) document.addEventListener(ev, (e) => { if (e.target.matches && e.target.matches(CHAMPS)) compteur(e.target); }, true);
  document.addEventListener("reset", () => setTimeout(compteurs, 0), true);

  /* ---------- taille du texte (iPhone) ----------
     Android suit déjà tout seul la taille de police du téléphone. Sur iPhone, l'appli (tailles en px) l'ignorait :
     on lit la taille « corps de texte » du système (17 px au réglage normal) et on agrandit le texte d'autant. */
  function tailleTexte() {
    const C = window.Capacitor;
    if (!C || !C.getPlatform || C.getPlatform() !== "ios" || !window.CSS || !CSS.supports("font", "-apple-system-body")) return;
    const s = document.createElement("span");
    s.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden";
    document.body.appendChild(s);
    const px = parseFloat(getComputedStyle(s).fontSize);
    s.remove();
    const pct = Math.round(Math.min(1.35, Math.max(1, px / 17)) * 100);
    document.documentElement.style.webkitTextSizeAdjust = pct > 100 ? pct + "%" : "";
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") tailleTexte(); });

  /* ---------- on observe ---------- */
  new MutationObserver((l) => {
    let zone = false, page = false;
    for (const m of l) {
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!t) continue;
      if (m.type === "attributes") { if (m.attributeName === "class") { if (t.closest(".tabs")) onglets(); } else if (t === sheet || t === note) zone = true; continue; }
      if (t === document.body || dansFenetre(t)) zone = true; else if (t.closest("main")) page = true;
    }
    if (zone) { suivre(); compteurs(); }
    if (page) { recherche(); resultats(); compteurs(); }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
  onglets(); recherche(); tailleTexte(); suivre();
})();
