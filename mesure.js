/* Mesure d'audience anonyme (PostHog, serveurs en Europe).
   Sert à voir où les gens décrochent dans l'appli (inscription, premiers pas...).
   - Rien n'est gardé sur l'appareil (ni cookie ni stockage local) : pas de bandeau de consentement à afficher.
   - Pas d'enregistrement d'écran, pas de nom ni d'e-mail envoyés, pas de suivi entre sites.
   - Le propriétaire de l'appli n'est pas compté.
   - Si l'appli plante chez quelqu'un, l'erreur est envoyée (événement « plantage ») : Tullio reçoit une alerte sur QG.
   - Si l'ouverture ou une requête dépasse 3 s, un signal « chargement_lent » est envoyé (durée, type de réseau, serveur).
   Tant que POSTHOG_KEY est vide, ce fichier ne fait rien. */
(function () {
  var POSTHOG_KEY = "phc_y5cWoGTcpHRKDv9aSehcBT9c93CXSmsN2TqcGBN4W3wj";
  var APP = "goodfood";
  window.mesure = function () {};
  if (!POSTHOG_KEY) return;
  // Fenêtre « Partager » de l'iPhone (fenetre.js) : rien n'est compté, sinon chaque partage passerait pour une nouvelle installation.
  if (window.GF_FENETRE) return;
  try { if (window.GATE_CFG && window.GATE_CFG.isOwner && window.GATE_CFG.isOwner()) return; } catch (e) {}
  // Refus dans Réglages › Aide et confidentialité (moderation.js), valable aussi après une déconnexion.
  try { if (localStorage.getItem("gfl.sansMesure") === "1") return; } catch (e) {}
  if (navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl) return;
  /* Le lien reçu par e-mail ou le retour « Continuer avec Google / Apple » porte un jeton dans l'adresse : PostHog
     ne démarre qu'une fois l'adresse nettoyée. En attendant, les événements sont gardés ici. */
  var pret = false, attente = [];
  window.mesure = function (nom, infos) {
    try {
      var props = Object.assign({ app: APP }, infos || {});
      if (pret) posthog.capture(nom, props); else if (attente.length < 20) attente.push([nom, props]);
    } catch (e) {}
  };
  var JETON = /access_token|refresh_token/;
  var SENSIBLE = /access_token|refresh_token|code=|type=recovery/;
  /* Dans tout texte envoyé : on coupe ce qui suit « ? » ou « # » quand on y trouve un jeton, et on efface sa valeur. */
  function nettoie(v, cle) {
    if (typeof v === "string") {
      // Adresses des pages : sans ce qui suit « ? » (invitation, pseudo, identifiant), ni le « # » qui porte des valeurs.
      if (/url|referrer|pathname/i.test(cle)) { var u = v.split("?")[0], h = u.indexOf("#"); v = h >= 0 && /[=&]/.test(u.slice(h)) ? u.slice(0, h) : u; }
      if (SENSIBLE.test(v)) v = v.replace(/[?#][^\s"'<>()]*(?:access_token|refresh_token|code=|type=recovery)[^\s"'<>()]*/g, "")
        .replace(/(access_token|refresh_token|code)=[^&\s"'<>()]+/g, "$1=…");
      return v;
    }
    if (v && typeof v === "object" && !(v instanceof Date)) Object.keys(v).forEach(function (k) { v[k] = nettoie(v[k], k); });
    return v;
  }
  function lancer() {
  /* chargeur officiel PostHog */
  !function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="capture identify alias people.set people.set_once set_config register register_once unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled onFeatureFlags getFeatureFlag getFeatureFlagPayload reloadFeatureFlags group updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures getActiveMatchingSurveys getSurveys onSessionId".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
  posthog.init(POSTHOG_KEY, {
    api_host: "https://eu.i.posthog.com",
    persistence: "memory",
    disable_session_recording: true,
    disable_surveys: true,
    capture_pageview: "history_change",
    capture_pageleave: true,
    // Pas de capture automatique des clics : elle relevait le texte des boutons (pseudos, noms d'amis).
    // On ne garde que les étapes nommées (mesure("...")) et les plantages.
    autocapture: false,
    // Toutes les propriétés sont nettoyées, dont celles de la visite ($session_entry_url…) : voir nettoie().
    before_send: function (ev) {
      try { if (ev) ["properties", "$set", "$set_once"].forEach(function (k) { if (ev[k]) nettoie(ev[k], k); }); } catch (e) { return null; }
      return ev;
    },
    person_profiles: "never",
    capture_exceptions: true,
    loaded: function (ph) {
      // Mesure coupée puis réactivée dans les Réglages : PostHog garde son refus, on le lève (on n'arrive ici que si elle est permise).
      if (ph.has_opted_out_capturing && ph.has_opted_out_capturing()) ph.opt_in_capturing({ captureEventName: false });
      ph.register({ app: APP });
    }
  });
  posthog.register({ app: APP });
  pret = true;
  attente.splice(0).forEach(function (e) { try { posthog.capture(e[0], e[1]); } catch (x) {} });
  }
  (function demarrer() {
    if (JETON.test(location.hash)) return setTimeout(demarrer, 300);
    lancer();
  })();
  /* Pour marquer une étape importante : mesure("recette_ajoutee") */
  /* Plantages : erreurs JavaScript non rattrapées (5 au plus par ouverture de l'appli) */
  var plantages = 0;
  function plantage(message, source, ligne, pile) {
    message = String(message || "").slice(0, 300);
    if (!message || /^Script error\.?$|ResizeObserver loop|AbortError|NetworkError when attempting|Load failed$/i.test(message)) return;
    if (++plantages > 5) return;
    window.mesure("plantage", { message: message, source: String(source || "").slice(0, 200), ligne: ligne || 0,
      pile: String(pile || "").slice(0, 1500), page: location.pathname + location.hash.slice(0, 40) });
  }
  window.addEventListener("error", function (e) {
    if (e && e.message) plantage(e.message, e.filename, e.lineno, e.error && e.error.stack);
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    plantage(r && r.message ? r.message : r, "promesse", 0, r && r.stack);
  });
  /* Chargements trop longs (événement « chargement_lent ») : l'ouverture de l'appli ou une requête qui dépasse 3 s.
     Les gens partent sans que rien ne plante : ce signal montre où ça traîne (vieux téléphone, réseau lent).
     Seulement le nom du serveur (et, pour Supabase, le début du chemin), jamais le contenu. 5 au plus par ouverture. */
  var lents = 0, SEUIL = 3000;
  function reseau() { try { var c = navigator.connection; return c ? (c.effectiveType || "") : ""; } catch (e) { return ""; } }
  function lent(type, ms, adresse) {
    if (++lents > 5) return;
    var infos = { type: type, ms: Math.round(ms), reseau: reseau(), page: location.pathname };
    if (adresse) try {
      var u = new URL(adresse, location.href);
      infos.hote = u.hostname;
      // Chemin gardé seulement pour les serveurs de l'appli (Supabase), et seulement ses 3 premiers morceaux
      // (ex. /functions/v1/ia, /rest/v1/recettes) : jamais un nom de fichier ni ce que la personne regarde.
      if (/\.supabase\.co$/.test(u.hostname)) infos.chemin = "/" + u.pathname.split("/").filter(Boolean).slice(0, 3).join("/");
    } catch (e) {}
    window.mesure("chargement_lent", infos);
  }
  window.addEventListener("load", function () {
    setTimeout(function () {
      try {
        var n = performance.getEntriesByType("navigation")[0];
        var ms = n ? n.loadEventEnd || n.domContentLoadedEventEnd : 0;
        if (ms > SEUIL) lent("ouverture", ms);
      } catch (e) {}
    }, 0);
  });
  try {
    new PerformanceObserver(function (liste) {
      liste.getEntries().forEach(function (r) {
        if (r.duration > SEUIL && (r.initiatorType === "fetch" || r.initiatorType === "xmlhttprequest") &&
            !/posthog\.com/.test(r.name)) lent("requete", r.duration, r.name);
      });
    }).observe({ type: "resource", buffered: true });
  } catch (e) {}
})();
