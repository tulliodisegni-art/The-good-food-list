/* Cozy+ : abonnement par achat intégré Apple / Google (RevenueCat), dans l'appli des stores seulement.
   1,99 € par mois (cozyplus_mensuel) ou 19,99 € par an (cozyplus_annuel), 7 jours d'essai, droit RevenueCat « cozyplus ».
   Il débloque UNE chose : 80 lectures par l'IA par mois au lieu de 15 (app.js › aiReste). Tout le reste est gratuit,
   sans limite (choix de Tullio du 30/12/2026). Le propriétaire a tout sans payer.

   INTERRUPTEUR : dans la base (supabase/cozy-plus.sql), avec les clés PUBLIQUES RevenueCat (« appl_… », « goog_… »). L'appli
   les demande à l'ouverture et garde la réponse (« gfl.cozyCles »), avec les lectures par mois, sans Cozy+ (« gratuites ») et avec (« abonnes ») :
   donnés même quand Cozy+ est fermé, ils se changent dans la base, sans nouvelle version. Pas de clé pour la plateforme : Cozy+ est invisible et
   les lectures gratuites du mois restent. */
(function () {
  const cles = () => store.get("cozyCles", null) || {};
  // Refermé à la vente : la dernière clé reçue sert encore à relire l'abonnement de ceux qui en ont un (« gfl.cozyCle »).
  const cle = () => cles()[plateforme()] || store.get("cozyCle", "");
  const PRODUITS = [
    { id: "cozyplus_mensuel", repli: "1,99 €", par: "par mois" },
    { id: "cozyplus_annuel", repli: "19,99 €", par: "par an" },
  ];
  // La fenêtre « Partager » (fenetre.js) n'existe que sur iPhone : on n'y achète pas, on lit seulement l'état.
  const plateforme = () => (window.GF_FENETRE ? "ios" : window.GF_NATIVE && window.Capacitor ? window.Capacitor.getPlatform() : "");
  const ouvert = () => !!(window.GF_NATIVE && cles()[plateforme()]);
  const proprio = () => typeof isOwner === "function" && isOwner();
  // Dernier état connu, gardé sur le téléphone (« gfl.plus ») pour le hors-ligne. Vaut même si Cozy+ est refermé à la vente.
  const abonne = () => !!window.GF_NATIVE && store.get("plus", false) === true;

  window.gfPlusActif = () => proprio() || abonne();

  // Une ligne et le bouton « Découvrir Cozy+ » (dans la fenêtre Partager, on ne peut pas acheter : on dit où aller).
  const invite = (texte) => `<div class="cozy-invite"><p>${texte}</p>${window.GF_FENETRE
    ? `<p class="muted small">Pour en profiter, ouvre Cozy+ dans les Réglages de Cozy Spots.</p>`
    : `<button type="button" class="btn small" data-cozy>Découvrir Cozy+</button>`}</div>`;

  /* ---------- état de l'abonnement ---------- */
  let pret = null; // configuration de RevenueCat
  let produits = []; // prix lus dans le store

  function appliquer(info) {
    const actifs = info && info.entitlements && info.entitlements.active;
    if (!actifs) return false; // réponse illisible : on garde le dernier état connu
    if (window.Retractation) window.Retractation.noter(info); // date d'achat, pour « Renoncer au contrat ici »
    const actif = !!actifs.cozyplus;
    if (actif !== (store.get("plus", false) === true)) {
      store.set("plus", actif);
      if (window.gfContexte) window.gfContexte(); // la fenêtre Partager doit le savoir aussi
      redessiner();
    }
    return actif;
  }

  // Après un changement d'état : ce qui est à l'écran suit tout de suite.
  function redessiner() {
    if (typeof aiBouton === "function") aiBouton();
    const sheet = document.getElementById("sheet");
    if (!sheet || sheet.hidden) return;
    if (sheet.querySelector(".cozy")) dessiner();
    else if (sheet.querySelector("[data-cozy-ligne]")) openSettings();
  }

  // Compte connecté : l'abonnement suit son identifiant ; sinon un identifiant anonyme de RevenueCat.
  function preparer() {
    if (!window.gfAchats || !cle()) return Promise.reject(new Error("indisponible"));
    if (!pret) pret = (async () => {
      const acc = window.Account;
      const u = acc && acc.ready ? await Promise.race([acc.ready, new Promise((r) => setTimeout(() => r(acc.user), 5000))]) : null;
      await window.gfAchats.preparer(cle(), u && u.id);
      window.gfAchats.ecouter(appliquer);
    })().catch((e) => { pret = null; throw e; });
    return pret;
  }
  const relire = () => preparer().then(() => window.gfAchats.info()).then(appliquer).catch(() => {}); // hors ligne : dernier état

  // Cozy+ est-il ouvert ? Hors ligne ou serveur muet : on garde la dernière réponse.
  async function lireCles() {
    const acc = window.Account;
    if (!acc || !acc.sb) return;
    try {
      if (acc.ready) await Promise.race([acc.ready, new Promise((r) => setTimeout(r, 5000))]); // le compte d'essai doit être reconnu
      const { data, error } = await acc.sb.rpc("gf_cozyplus_cles");
      if (error) return;
      const avant = JSON.stringify(cles()), neuf = data && (data.ios || data.android) ? { ios: String(data.ios || ""), android: String(data.android || "") } : {};
      for (const k of ["gratuites", "abonnes"]) if (data && Number.isInteger(data[k]) && data[k] > 0) neuf[k] = data[k];
      if (JSON.stringify(neuf) === avant) return;
      store.set("cozyCles", neuf);
      if (neuf[plateforme()]) store.set("cozyCle", neuf[plateforme()]);
      if (window.gfContexte) window.gfContexte(); // la fenêtre Partager doit le savoir aussi
      redessiner();
    } catch (e) {}
  }

  async function lirePrix() {
    await preparer();
    produits = await window.gfAchats.produits(PRODUITS.map((p) => p.id));
  }

  /* ---------- écran Cozy+ ---------- */
  // Droit de rétractation (retractation.js) : vide sans achat récent.
  const renoncer = () => (window.Retractation && !window.GF_FENETRE ? window.Retractation.html("btn ghost small") : "");
  document.addEventListener("retractation", () => redessiner());
  let raison = "", message = "", erreur = false, occupe = false;
  const PAGE = (n) => (window.Moderation && window.Moderation.PAGES[n]) || `https://tulliodisegni-art.github.io/The-good-food-list/${n}.html`;

  function offre(p) {
    const s = produits.find((x) => x.id === p.id);
    const prix = `${esc(s ? s.prix : p.repli)} ${p.par}`;
    // L'essai n'est annoncé que si le store le propose (ou, store pas encore lu, pour les nouveaux abonnés).
    const essai = !s ? `7 jours gratuits pour les nouveaux abonnés, puis ${prix}`
      : !s.essai ? `${prix}, sans essai gratuit`
        : `${s.essai} jours gratuits${s.essaiSur ? "" : " pour les nouveaux abonnés"}, puis ${prix}`;
    return `<button type="button" class="btn${p.id === "cozyplus_annuel" ? " primary" : ""}" data-cozy-acheter="${p.id}"${occupe ? " disabled" : ""}><b>${prix}</b><small>${essai}</small></button>`;
  }

  function dessiner() {
    const actif = window.gfPlusActif(), ios = plateforme() === "ios", boutique = ios ? "l'App Store" : "Google Play";
    const gerer = ios ? "https://apps.apple.com/account/subscriptions" : "https://play.google.com/store/account/subscriptions?package=fr.officinadisegni.goodfood";
    // Redessiné après un message ou un achat : on reste au même endroit.
    const sheet = document.getElementById("sheet"), haut = !sheet.hidden && sheet.querySelector(".cozy") ? sheet.scrollTop : 0;
    openPanel(`<h2 class="panel-title">Cozy+</h2>
      ${raison && !actif ? `<p class="panel-sub">${esc(raison)}</p>` : ""}
      <ul class="cozy-liste">
        <li>${aiPlusMax()} lectures de reels ou de captures par l'IA chaque mois, au lieu de ${aiGratuit()}</li>
      </ul>
      ${actif ? `<p class="cozy-actif">${proprio() && !abonne() ? "Tu es propriétaire : tout est débloqué, sans payer." : "Cozy+ est actif. Merci !"}</p>`
        : `<div class="cozy-offres">${PRODUITS.map(offre).join("")}</div>`}
      <p class="ai-status${erreur ? " err" : ""}" data-cozy-etat role="status"${message ? "" : " hidden"}>${esc(message)}</p>
      <div class="row-actions cozy-actions"><button type="button" class="btn ghost small" data-cozy-restaurer${occupe ? " disabled" : ""}>Restaurer mes achats</button>
        ${abonne() ? `<a class="btn ghost small" href="${gerer}" target="_blank" rel="noopener">Résilier ou gérer mon abonnement</a>` : ""}${renoncer()}</div>
      <p class="muted small">Si tu arrêtes Cozy+, tu gardes toutes tes adresses, et tu retrouves ${aiGratuit()} lectures gratuites par mois. Le reste de Cozy Spots est gratuit : ajouter à la main, collections, partage.</p>
      <p class="muted small">Cozy+ est un abonnement d'un mois ou d'un an, à renouvellement automatique. Le paiement est pris sur ton compte ${ios ? "Apple" : "Google"} à la fin de l'essai gratuit, ou tout de suite s'il n'y a pas d'essai. L'abonnement se renouvelle au même prix tant que tu ne l'as pas annulé au moins 24 heures avant la fin de la période en cours. Tu peux l'annuler à tout moment dans les réglages de ${boutique}.</p>
      <p class="small"><a href="${PAGE("cgu")}" target="_blank" rel="noopener">Conditions d'utilisation</a> · <a href="${PAGE("confidentialite")}" target="_blank" rel="noopener">Confidentialité</a></p>`, "cozy");
    sheet.scrollTop = haut;
  }

  function dire(texte, rate) {
    message = texte; erreur = !!rate;
    const sheet = document.getElementById("sheet");
    if (sheet && !sheet.hidden && sheet.querySelector(".cozy")) dessiner();
    else if (texte) toast(texte); // écran refermé entre-temps
  }

  function ouvrir(pourquoi) {
    if (!ouvert() || window.GF_FENETRE) return;
    raison = pourquoi || ""; message = ""; erreur = false;
    dessiner();
    window.mesure && mesure("cozyplus_vu");
    if (!produits.length) lirePrix().then(() => {
      const sheet = document.getElementById("sheet");
      if (!sheet.hidden && sheet.querySelector(".cozy")) dessiner();
    }).catch(() => {}); // les prix de repli restent affichés
    relire();
  }

  const INDISPONIBLE = "La boutique ne répond pas pour l'instant. Réessaie plus tard.";
  // Message vrai selon le code d'erreur de RevenueCat.
  function pourquoiRate(e) {
    const code = String((e && e.code) || "");
    if ((e && (e.userCancelled || (e.data && e.data.userCancelled))) || code === "1") return "Achat annulé. Rien n'a été débité.";
    if (code === "20") return "Ton achat attend une validation. Cozy+ s'activera dès qu'il sera confirmé.";
    if (code === "10" || code === "35" || navigator.onLine === false) return HORS_LIGNE;
    if (code === "3") return "Les achats ne sont pas autorisés sur ce téléphone.";
    if (code === "6") return "Tu as déjà cet abonnement. Touche « Restaurer mes achats ».";
    if (code === "2" || code === "5") return INDISPONIBLE;
    return "L'achat n'a pas abouti. Réessaie dans un moment.";
  }

  async function acheter(id) {
    if (occupe) return;
    if (navigator.onLine === false) return dire(HORS_LIGNE, true);
    occupe = true; dire("Ouverture de la boutique…");
    let texte, rate = true;
    try {
      let p = produits.find((x) => x.id === id);
      if (!p) { try { await lirePrix(); } catch (e) {} p = produits.find((x) => x.id === id); }
      if (!p) texte = INDISPONIBLE;
      else if (appliquer(await window.gfAchats.acheter(p))) { texte = "C'est fait : Cozy+ est actif."; rate = false; window.mesure && mesure("cozyplus_achat"); }
      else texte = "Ton achat est enregistré, mais Cozy+ n'est pas encore activé. Touche « Restaurer mes achats » dans un moment.";
    } catch (e) { texte = pourquoiRate(e); }
    occupe = false; dire(texte, rate);
  }

  async function restaurer() {
    if (occupe) return;
    if (navigator.onLine === false) return dire(HORS_LIGNE, true);
    occupe = true; dire("Recherche de tes achats…");
    let texte, rate = true;
    try {
      await preparer();
      if (appliquer(await window.gfAchats.restaurer())) { texte = "Cozy+ est restauré."; rate = false; }
      else texte = `Aucun abonnement Cozy+ trouvé sur ton compte ${plateforme() === "ios" ? "Apple" : "Google"}.`;
    } catch (e) { texte = navigator.onLine === false ? HORS_LIGNE : INDISPONIBLE; }
    occupe = false; dire(texte, rate);
  }

  window.gfCozy = {
    ouvert, abonne, ouvrir, invite,
    // Fin de phrase ajoutée aux messages « lectures du mois utilisées ».
    propose: () => (ouvert() && !window.gfPlusActif() ? ` Avec Cozy+, tu as ${aiPlusMax()} lectures par mois.` : ""),
    // Ligne des Réglages.
    reglages: () => (ouvert() ? `<section class="block" data-cozy-ligne><h3>Cozy+</h3>
      <p class="muted small">${aiPlusMax()} lectures de reels ou de captures par l'IA chaque mois, au lieu de ${aiGratuit()}. Tout le reste est gratuit.</p>
      <div class="row-actions"><button type="button" class="btn${window.gfPlusActif() ? "" : " primary"}" data-cozy>${window.gfPlusActif() ? "Actif" : "Découvrir"}</button>${renoncer()}</div></section>`
      // vente refermée : le bouton de rétractation reste à portée pendant tout le délai
      : renoncer() ? `<section class="block" data-cozy-ligne><h3>Cozy+</h3><div class="row-actions">${renoncer()}</div></section>` : ""),
  };

  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-cozy],[data-cozy-acheter],[data-cozy-restaurer]");
    if (!b) return;
    e.preventDefault();
    if (b.dataset.cozyAcheter) acheter(b.dataset.cozyAcheter);
    else if (b.hasAttribute("data-cozy-restaurer")) restaurer();
    else ouvrir();
  });

  // Au démarrage et à chaque retour dans l'appli : on relit l'interrupteur, puis le droit (renouvellement, résiliation…).
  if (!window.GF_FENETRE) document.addEventListener("DOMContentLoaded", () => {
    if (!window.GF_NATIVE || !window.gfAchats) return;
    const tout = () => lireCles().then(() => { if (ouvert() || abonne()) return relire(); });
    tout();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") tout(); });
  });
})();
