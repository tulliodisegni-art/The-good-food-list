/* Appli iPhone / Android (Capacitor) : ce fichier ne fait rien dans Safari ou Chrome.
   Dans l'appli installée depuis l'App Store ou Google Play, il :
   - va chercher la liste à jour (data/…) et le plan de Paris (tiles/…) sur le site, avec la copie livrée dans l'appli en secours ;
   - active les notifications (demandes d'abonnement, nouvelles adresses des amis) ;
   - gère le bouton retour d'Android, le partage et la barre d'état ;
   - prend en silence le nouveau code publié avec le site (mise à jour express, voir APPLI-MOBILE.md).
   Chargé en premier, avant gate.js. */
(function () {
  const Cap = window.Capacitor;
  const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  window.GF_NATIVE = native;
  if (!native) return;
  // Comptes de l'appli des stores : projet Supabase « Good Food », réservé à Cozy Spots (supabase/comptes-appli.sql).
  // Le site web garde les comptes communs avec Repz, Mijonote et Jobello.
  window.GF_STORE_ACCT = { url: "https://lgccirvrgrghlczdabch.supabase.co", key: "sb_publishable_3Kki5YC0p_5aShv3ISVG3Q_EYlGiD-0", storageKey: "cs.auth" };

  const platform = Cap.getPlatform(); // "ios" ou "android"
  const SITE = "https://tulliodisegni-art.github.io/The-good-food-list/";
  // Réglages écrits par scripts/build_www.mjs (ex. { fcm: true } quand Firebase est configuré). Le paquet de la
  // mise à jour express ne les connaît pas ({ express: true }) : il reprend ceux qu'a gardés le code d'origine de l'appli.
  const CFG0 = window.GF_NATIVE_CFG || {};
  let CFG = CFG0;
  try {
    if (CFG0.express) CFG = JSON.parse(localStorage.getItem("gf.native.cfg") || "{}") || {};
    else localStorage.setItem("gf.native.cfg", JSON.stringify(CFG0));
  } catch (e) {}
  const plugin = (n) => (Cap.Plugins && Cap.Plugins[n]) || (Cap.registerPlugin ? Cap.registerPlugin(n) : null);
  document.documentElement.classList.add("native", "native-" + platform);

  /* ---------- liste et plan à jour depuis le site, copie de l'appli en secours ---------- */
  const realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input && input.url;
    const rel = url && /^(\.\/)?(data|tiles)\//.test(url) ? url.replace(/^\.\//, "") : null;
    if (!rel) return realFetch(input, init);
    const opts = Object.assign({}, init); delete opts.cache; // « no-cache » gêne certaines WebView
    return realFetch(SITE + rel + (rel.startsWith("data/") ? (rel.includes("?") ? "&" : "?") + "t=" + Date.now() : ""), opts)
      .then((r) => (r.ok || r.status === 206 ? r : Promise.reject(new Error("HTTP " + r.status))))
      .catch(() => realFetch(input, init));
  };

  /* ---------- partage : Android n'a pas navigator.share dans la WebView ---------- */
  const Share = plugin("Share");
  if (Share) {
    navigator.share = (d) => Share.share({ title: d && d.title, text: d && d.text, url: d && d.url, dialogTitle: "Partager" })
      .catch((e) => { const err = new Error(String((e && e.message) || e)); if (/cancel/i.test(err.message)) err.name = "AbortError"; throw err; });
  }

  // Partager une image (la carte d'une adresse) : on l'écrit dans le cache de l'appli, puis on la partage.
  const Files = plugin("Filesystem");
  if (Share && Files) {
    window.GFShareFile = async (blob, name, title, text) => {
      const data = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = ko; r.readAsDataURL(blob); });
      const w = await Files.writeFile({ path: name, data, directory: "CACHE" });
      try {
        await Share.share({ title, text, files: [w.uri], dialogTitle: "Partager" });
      } catch (e) { const err = new Error(String((e && e.message) || e)); if (/cancel/i.test(err.message)) err.name = "AbortError"; throw err; }
    };
  }

  /* ---------- bouton retour d'Android : ferme d'abord la fiche ou le panneau ouvert ---------- */
  const App = plugin("App");
  if (App && platform === "android") {
    App.addListener("backButton", (ev) => {
      const ov = document.querySelector(".gt-ov.light"); // fenêtre du propriétaire (pas l'écran du code d'invitation)
      if (ov) { ov.remove(); return; }
      const sheet = document.getElementById("sheet");
      if (sheet && !sheet.hidden) { (document.getElementById("backdrop") || sheet).click(); return; }
      if (ev && ev.canGoBack) history.back(); else App.exitApp();
    });
  }

  /* ---------- barre d'état assortie au thème ---------- */
  const Bar = plugin("StatusBar");
  const syncBar = () => {
    if (!Bar) return;
    const dark = document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
    Bar.setStyle({ style: dark ? "DARK" : "LIGHT" }).catch(() => {});
  };
  syncBar(); matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", syncBar);
  new MutationObserver(syncBar).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  /* ---------- notifications ---------- */
  const Push = plugin("PushNotifications");
  const pushReady = Push && (platform === "ios" || CFG.fcm === true); // Android : il faut le fichier google-services.json (Firebase)
  const LSK = "gfl.push";
  const pushState = () => { try { return JSON.parse(localStorage.getItem(LSK) || "{}"); } catch (e) { return {}; } };
  const savePush = (o) => { try { localStorage.setItem(LSK, JSON.stringify(Object.assign(pushState(), o))); } catch (e) {} };

  async function sendToken(token) {
    const acc = window.Account;
    if (!acc || !acc.user || !acc.sb) return;
    const { error } = await acc.sb.rpc("push_register", {
      p_app: "goodfood", p_endpoint: platform + ":" + token,
      p_sub: { type: platform === "ios" ? "apns" : "fcm", token }, p_prefs: {}, p_appareil: platform === "ios" ? "iPhone" : "Android",
    });
    if (!error) savePush({ token, user: acc.user.id });
  }
  if (pushReady) {
    Push.addListener("registration", (t) => { sendToken(t.value).catch(() => {}); });
    Push.addListener("registrationError", (e) => { console.log("notifications indisponibles", e && e.error); });
    // Touché une notification : on ouvre l'endroit indiqué (ex. « #envies »)
    Push.addListener("pushNotificationActionPerformed", (a) => {
      const d = (a && a.notification && a.notification.data) || {};
      const url = d.url || "";
      if (url.startsWith("#")) location.hash = url.slice(1);
      else if (/^\.?\/?\?/.test(url)) location.href = "index.html" + url.replace(/^\.?\/?/, "");
      if (d.kind === "social" && typeof window.openSettings === "function") setTimeout(() => window.openSettings(), 400);
    });
  }

  async function enablePush(ask) {
    if (!pushReady) return "indisponible";
    let p = await Push.checkPermissions();
    if (p.receive === "prompt" || p.receive === "prompt-with-rationale") { if (!ask) return "a-demander"; p = await Push.requestPermissions(); }
    if (p.receive !== "granted") return "refusee";
    await Push.register();
    return "ok";
  }
  window.GFPush = {
    available: !!pushReady,
    enable: () => enablePush(true),
    status: async () => (pushReady ? (await Push.checkPermissions()).receive : "indisponible"),
    test: async () => { const acc = window.Account; if (acc && acc.sb) await acc.sb.rpc("push_test", { p_app: "goodfood", p_title: "Cozy Spots", p_body: "Les notifications marchent." }); },
    forget: async () => { const s = pushState(); if (s.token && window.Account && window.Account.sb) { try { await window.Account.sb.from("push_subs").delete().eq("endpoint", platform + ":" + s.token); } catch (e) {} } savePush({ token: null }); },
  };

  // Une fois connecté : on réenregistre le téléphone (le jeton peut changer), et on propose les notifications une seule fois.
  const afterLogin = () => {
    const acc = window.Account;
    if (!acc || !acc.ready) return;
    acc.ready.then((u) => {
      if (!u || !pushReady) return;
      setTimeout(() => {
        const s = pushState();
        enablePush(!s.asked).then(() => savePush({ asked: true })).catch(() => {});
      }, 2500);
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", afterLogin); else afterLogin();

  /* ---------- mesure d'audience : distinguer l'appli des stores du site ---------- */
  addEventListener("load", () => {
    try {
      if (!window.posthog) return;
      window.posthog.register({ appli: "store", plateforme: platform });
      // 1er lancement après installation : compté une seule fois par appareil (suivi « installations » dans QG Business).
      // Seul un repère « déjà compté » est gardé, aucun identifiant.
      if (!localStorage.getItem("appli.installee")) {
        localStorage.setItem("appli.installee", "1");
        window.mesure && window.mesure("appli_installee", { plateforme: platform });
      }
    } catch (e) {}
  });

  /* ---------- nouveau code de l'appli sans repasser par les stores (« mise à jour express ») ----------
     À chaque mise en ligne, le site publie le code web de l'appli (appli/maj.json, fait par scripts/paquet_appli.mjs).
     L'appli le télécharge en silence et le prend au démarrage suivant. Seuls les numéros d'appli listés dans
     appli-natifs.json le reçoivent : une version en cours de vérification chez Apple ou Google garde son code d'origine.
     Rien ne s'affiche à l'écran. Si un nouveau code ne démarre pas, le module revient seul au précédent. */
  const Maj = plugin("CapacitorUpdater");
  if (Maj) {
    Maj.notifyAppReady().catch(() => {}); // ce code-ci a bien démarré
    const MOI = window.APPLI_VERSION || "";
    const lire = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
    const garder = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    const PRET = "appli.maj.pret", ESSAI = "appli.maj.essai";
    const pret = lire(PRET);
    if (pret && pret.version === MOI) garder(PRET, null); // le nouveau code tourne
    else if (pret && lire(ESSAI) !== pret.version) {
      garder(ESSAI, pret.version); // un seul essai par version : si elle ne démarre pas, on attend la suivante
      Maj.set({ id: pret.id }).catch(() => { garder(PRET, null); garder(ESSAI, null); }); // relance l'appli sur le nouveau code
    } else if (pret) garder(PRET, null);
    let occupe = false;
    const verifier = async () => {
      if (occupe || !MOI) return;
      occupe = true;
      try {
        const r = await fetch(SITE + "appli/maj.json?t=" + Date.now(), { cache: "no-store" });
        const m = r.ok ? await r.json() : null;
        if (!m || !m.version || m.version === MOI || m.version === lire(ESSAI) || !/^https:\/\//.test(m.url || "")) return;
        if ((lire(PRET) || {}).version === m.version) return; // déjà téléchargé, pris au prochain démarrage
        const nat = await Maj.getBuiltinVersion();
        if (!Array.isArray(m.natifs) || !m.natifs.includes(nat && nat.version)) return;
        const b = await Maj.download({ url: m.url, version: m.version, checksum: m.checksum });
        if (b && b.id) garder(PRET, { id: b.id, version: m.version });
      } catch (e) {} finally { occupe = false; }
    };
    setTimeout(verifier, 4000);
    const AppMaj = plugin("App");
    if (AppMaj) AppMaj.addListener("appStateChange", (s) => { if (s && s.isActive) verifier(); });
  }
})();
