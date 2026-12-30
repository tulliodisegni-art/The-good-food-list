/* Appli iPhone / Android (Capacitor) : ce fichier ne fait rien dans Safari ou Chrome.
   Dans l'appli installée depuis l'App Store ou Google Play, il :
   - va chercher la liste à jour (data/…) et le plan de Paris (tiles/…) sur le site, avec la copie livrée dans l'appli en secours ;
   - active les notifications (demandes d'abonnement, nouvelles adresses des amis) ;
   - gère le bouton retour d'Android, le partage et la barre d'état.
   Chargé en premier, avant gate.js. */
(function () {
  const Cap = window.Capacitor;
  // Fenêtre « Partager » de l'iPhone (fenetre.js) : la même page dans l'extension, sans Capacitor. Elle garde les réglages
  // de l'appli des stores (comptes, liste à jour) mais rien d'autre de ce fichier (notifications, widgets, position…).
  const fenetre = !!window.GF_FENETRE;
  const native = fenetre || !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  window.GF_NATIVE = native;
  if (!native) return;
  // Comptes de l'appli des stores : projet Supabase « Good Food », réservé à Cozy Spots (supabase/comptes-appli.sql).
  // Le site web garde les comptes communs avec Repz, Mijonote et Jobello.
  window.GF_STORE_ACCT = { url: "https://lgccirvrgrghlczdabch.supabase.co", key: "sb_publishable_3Kki5YC0p_5aShv3ISVG3Q_EYlGiD-0", storageKey: "cs.auth" };

  const platform = fenetre ? "ios" : Cap.getPlatform(); // "ios" ou "android"
  const SITE = "https://tulliodisegni-art.github.io/The-good-food-list/";
  const CFG = window.GF_NATIVE_CFG || {}; // écrit par scripts/build_www.mjs (ex. { fcm: true } quand Firebase est configuré)
  const plugin = (n) => (fenetre || !Cap ? null : (Cap.Plugins && Cap.Plugins[n]) || (Cap.registerPlugin ? Cap.registerPlugin(n) : null));
  document.documentElement.classList.add("native", "native-" + platform);

  /* ---------- liste et plan à jour depuis le site, copie de l'appli en secours ---------- */
  const realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input && input.url;
    const rel = url && /^(\.\/)?(data|tiles)\//.test(url) ? url.replace(/^\.\//, "") : null;
    if (!rel) return realFetch(input, init);
    const opts = Object.assign({}, init); delete opts.cache; // « no-cache » gêne certaines WebView
    // La liste (data/…) : si le site ne répond pas vite, on prend la copie livrée dans l'appli. Au tout premier lancement
    // (pas encore de liste gardée sur le téléphone), l'accueil restait sinon vide (écran bleu) le temps de tout télécharger.
    let stop = null;
    if (rel.startsWith("data/") && !opts.signal && typeof AbortController === "function") {
      const ctl = new AbortController(); opts.signal = ctl.signal; stop = setTimeout(() => ctl.abort(), 5000);
    }
    // Sans « ?t= » : le cache HTTP (ETag) évite de retélécharger toute la liste (~430 Ko) à chaque lancement.
    return realFetch(SITE + rel, opts)
      .then((r) => { clearTimeout(stop); return r.ok || r.status === 206 ? r : Promise.reject(new Error("HTTP " + r.status)); }) // réponse arrivée : on laisse finir le téléchargement
      .catch(() => { clearTimeout(stop); return realFetch(input, init); });
  };

  if (fenetre) return;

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

  /* ---------- position : celle du téléphone, demandée UNE seule fois ----------
     Dans la WebView, navigator.geolocation repose sur la page (capacitor://localhost) : l'iPhone affichait
     « Autoriser la localisation ? » à chaque ouverture de l'appli, même après « Autoriser » (signalé le 21/12/2026).
     On passe par le plugin Geolocation : c'est l'iPhone (ou Android) qui demande une fois pour toutes,
     et le choix se change dans les Réglages du téléphone ou dans Réglages › Ma position de l'appli.
     extras.js garde les mêmes appels (watchPosition, clearWatch, permissions.query). */
  const Geo = plugin("Geolocation");
  if (Geo) {
    const geoErr = (e) => {
      const m = String(((e && e.code) || "") + " " + ((e && e.message) || e || ""));
      const code = /0003|0007|0008|denied|restricted|not enabled/i.test(m) ? 1 : /0010|timeout|in time/i.test(m) ? 3 : 2;
      return { code, message: m, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
    };
    const geoState = (s) => (s && s.location === "granted" ? "granted" : s && s.location === "denied" ? "denied" : "prompt");
    // Pas encore de réponse : on pose la question du téléphone (une seule fois, il retient la réponse).
    const geoReady = () => Geo.checkPermissions().then((s) => (geoState(s) === "prompt" ? Geo.requestPermissions({ permissions: ["location"] }) : s)).then(geoState);
    const opts = (o) => ({ enableHighAccuracy: !!(o && o.enableHighAccuracy), timeout: (o && o.timeout) || 60000, maximumAge: (o && o.maximumAge) || 0 });
    const toPos = (p) => ({ coords: p.coords, timestamp: p.timestamp });
    const watches = {}; let n = 0;
    const geo = {
      watchPosition(ok, ko, o) {
        const id = ++n; watches[id] = null;
        geoReady().then((st) => {
          if (!(id in watches)) return;
          if (st === "denied") { if (ko) ko(geoErr("denied")); return; }
          return Geo.watchPosition(opts(o), (p, e) => {
            if (!(id in watches)) return;
            if (e) { if (ko) ko(geoErr(e)); } else if (p) ok(toPos(p));
          }).then((cid) => { if (id in watches) watches[id] = cid; else Geo.clearWatch({ id: cid }).catch(() => {}); });
        }).catch((e) => { if (id in watches && ko) ko(geoErr(e)); });
        return id;
      },
      clearWatch(id) {
        const cid = watches[id]; delete watches[id];
        if (cid) Geo.clearWatch({ id: cid }).catch(() => {});
      },
      getCurrentPosition(ok, ko, o) {
        geoReady().then((st) => (st === "denied" ? Promise.reject(geoErr("denied")) : Geo.getCurrentPosition(opts(o))))
          .then((p) => ok(toPos(p)), (e) => { if (ko) ko(e && e.PERMISSION_DENIED ? e : geoErr(e)); });
      },
    };
    try { Object.defineProperty(navigator, "geolocation", { value: geo, configurable: true }); } catch (e) {}
    // permissions.query({ name: "geolocation" }) : l'état du téléphone, mis à jour au retour dans l'appli
    // (si on a changé l'autorisation dans les Réglages de l'iPhone entre-temps).
    const perms = navigator.permissions || {};
    const realQuery = perms.query ? perms.query.bind(perms) : null;
    const statuses = [];
    const query = (d) => {
      if (!d || d.name !== "geolocation") return realQuery ? realQuery(d) : Promise.reject(new Error("indisponible"));
      return Geo.checkPermissions().then((s) => { const st = { state: geoState(s), onchange: null }; statuses.push(st); return st; });
    };
    try { Object.defineProperty(perms, "query", { value: query, configurable: true }); } catch (e) {}
    if (!navigator.permissions) { try { Object.defineProperty(navigator, "permissions", { value: perms, configurable: true }); } catch (e) {} }
    const AppGeo = plugin("App");
    if (AppGeo) AppGeo.addListener("resume", () => {
      if (!statuses.length) return;
      Geo.checkPermissions().then((s) => {
        const now = geoState(s);
        statuses.forEach((st) => { if (st.state !== now) { st.state = now; if (typeof st.onchange === "function") st.onchange(); } });
      }).catch(() => {});
    });
  }

  /* ---------- retour (bouton d'Android, glissement depuis le bord sur iPhone) : ferme d'abord la fiche ou le panneau ouvert ---------- */
  const App = plugin("App");
  // Du dessus vers le dessous : fenêtres (compte, offre, photo), fiche ou panneau, carte (bulle, itinéraire),
  // puis (Android) sous-écran de l'accueil et onglet. On ne quitte l'appli que depuis l'accueil nu.
  const touche = (el) => { if (el) el.click(); return !!el; };
  const retour = (android) => { // vrai si quelque chose a été fermé
    const toastEl = document.getElementById("toast");
    if (toastEl) toastEl.hidden = true; // un message passager ne « consomme » pas le retour
    const ov = document.querySelector(".gt-ov.light"); // fenêtre du propriétaire (pas l'écran du code d'invitation)
    if (ov) { ov.remove(); return true; }
    if (touche(document.querySelector(".cpt-ov"))) return true; // toucher le fond ferme (compte.js)
    const ac = document.querySelector(".ac-ov"); // connexion : « Retour » (écran du code), la croix ou « Plus tard »
    if (ac) return touche(ac.querySelector("#ac-back") || ac.querySelector("#ac-x") || ac.querySelector("#ac-skip"));
    const offre = document.querySelector(".offre-ecran");
    if (offre) return touche(offre.querySelector("button[data-offre-fermer]"));
    if (document.documentElement.classList.contains("gfull-on")) return touche(document.querySelector(".gslide.gfull .gframe-close"));
    const sheet = document.getElementById("sheet");
    if (sheet && !sheet.hidden) {
      // « Adresses masquées » revient aux Réglages ; une fiche ouverte depuis « Juste à côté » revient à la précédente.
      if (touche(sheet.querySelector(".panel > [data-open-settings]"))) return true;
      if (typeof ficheAvant === "function" && ficheAvant()) return true;
      (document.getElementById("backdrop") || sheet).click(); return true;
    }
    const vue = typeof S !== "undefined" ? S.view : "";
    if (vue === "carte") {
      if (typeof map !== "undefined" && map && document.querySelector("#map .leaflet-popup")) { map.closePopup(); return true; }
      const carte = document.getElementById("routeCard");
      if (carte && !carte.hidden && typeof closeRoute === "function") { closeRoute(); return true; }
    }
    if (!android) return vue === "accueil" && touche(document.querySelector("#home [data-gf-back]"));
    if (vue === "accueil") {
      if (touche(document.querySelector("#home [data-gf-back]"))) return true; // recherche, puces, listes, « Tout voir »…
      if (typeof GF === "undefined" || !GF.prec) return false; // accueil nu : on quitte
    }
    if (!vue) return false;
    if (location.hash === "#accueil") show("accueil"); else location.hash = "accueil";
    return true;
  };
  if (App && platform === "android") {
    App.addListener("backButton", () => { if (!retour(true)) App.exitApp(); });
  }

  /* ---------- iPhone : glisser depuis le bord gauche ferme ce qui est ouvert (comme la croix),
     et toucher l'heure en haut de l'écran remonte aussi dans une fiche ouverte (l'iPhone ne le fait que pour la page) ---------- */
  if (platform === "ios") {
    let bord = null;
    document.addEventListener("touchstart", (e) => {
      const t = e.touches.length === 1 && e.touches[0];
      // sur la carte ou une rangée déjà défilée, ce glissement sert à faire défiler, pas à revenir
      const defile = e.target.closest && (e.target.closest("#map") || [".rail", ".zrail", ".qf", ".cities", ".gal-track"].some((c) => { const r = e.target.closest(c); return r && r.scrollLeft > 0; }));
      bord = t && t.clientX <= 24 && !defile ? { x: t.clientX, y: t.clientY, t: Date.now() } : null;
    }, { capture: true, passive: true });
    document.addEventListener("touchend", (e) => {
      const s = bord; bord = null;
      const t = s && e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - s.x, dy = Math.abs(t.clientY - s.y);
      if (dx > 70 && dy < dx * 0.6 && Date.now() - s.t < 800) retour(false);
    }, { capture: true, passive: true });
    window.addEventListener("statusTap", () => {
      // la première zone qui défile sous le milieu de l'écran (une petite bulle par-dessus ne compte pas)
      for (const haut of document.elementsFromPoint(innerWidth / 2, innerHeight / 2)) {
        for (let el = haut; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
          const o = getComputedStyle(el).overflowY;
          if ((o === "auto" || o === "scroll") && el.scrollTop > 0) { el.scrollTo({ top: 0, behavior: "smooth" }); return; }
        }
      }
    });
  }

  /* ---------- « Partager › Cozy Spots » depuis Instagram, TikTok, Safari… ----------
     iPhone : extension « Partage » (ios/App/Partage) ; Android : menu Partager (MainActivity.java).
     Les deux ouvrent l'appli avec cozyspots://partage?texte=… : on recharge la page avec ?texte=…, lu comme le partage du site.
     L'adresse déjà lue est notée : après le rechargement, l'adresse de lancement est encore la même, il ne faut pas la relire. */
  if (App) {
    const recevoir = (u, auLancement) => {
      let x; try { x = new URL(u); } catch (e) { return; }
      if (x.protocol !== "cozyspots:") return;
      if (x.host === "connexion") return; // retour de « Continuer avec Google » : lu par account.js
      // widget de l'écran d'accueil : cozyspots://lieu?id=… ouvre la fiche, cozyspots://ouvrir ouvre juste l'appli
      // cozyspots://lieu?collection=…, ?ville=… ou ?suivre=… (rejoindre.html) : rechargée avec ces paramètres, comme un lien du site.
      const recu = x.searchParams.has("collection") || x.searchParams.has("ville") || x.searchParams.has("suivre");
      const hote = x.host || x.pathname.replace(/^\/+/, "").split("/")[0]; // anciens Android : l'hôte reste dans le chemin
      // cozyspots://lieu?lieu=…&x=… : adresse ajoutée à la main par un ami, tout est dans le lien.
      if (!recu && hote === "lieu" && x.searchParams.get("x")) {
        const q = new URLSearchParams({ lieu: x.searchParams.get("lieu") || x.searchParams.get("id") || "u", x: x.searchParams.get("x") });
        try { if (auLancement && sessionStorage.getItem("partage.lu") === u) return; sessionStorage.setItem("partage.lu", u); } catch (e) {}
        location.replace(location.pathname + "?" + q); return;
      }
      if (!recu && (hote === "lieu" || hote === "ouvrir")) { if (hote === "lieu") ouvrirLieu(x.searchParams.get("id")); return; }
      if (!x.search) return;
      try { if (auLancement && sessionStorage.getItem("partage.lu") === u) return; sessionStorage.setItem("partage.lu", u); } catch (e) {}
      // iPhone : l'extension n'ouvre pas l'appli, ce lien vient donc d'ailleurs (page web…) : pas de lecture toute seule.
      // Android : c'est le menu Partager (MainActivity.java), le seul à pouvoir ouvrir « partage ».
      if (recu) { // seulement ces paramètres : un lien piégé ne doit pas lancer de lecture IA
        const q = new URLSearchParams();
        for (const k of ["collection", "ville", "x", "suivre"]) if (x.searchParams.get(k)) q.set(k, x.searchParams.get(k));
        location.replace(location.pathname + "?" + q); return;
      }
      location.replace(location.pathname + x.search + (platform === "ios" ? "&dehors=1" : ""));
    };
    App.getLaunchUrl().then((r) => r && r.url && recevoir(r.url, true)).catch(() => {});
    App.addListener("appUrlOpen", (e) => e && e.url && recevoir(e.url, false));
  }

  /* iPhone : l'extension « Partage » n'ouvre plus l'appli (Apple ne le permet pas) : elle range le lien dans le trousseau
     partagé (WidgetPont.swift › partages). À chaque ouverture ou retour dans l'appli, on prend le plus ancien, on l'efface
     et on recharge la page avec ?texte=…, comme avant. Un seul à la fois : un rechargement pendant la lecture d'un
     partage le perdrait, donc le suivant attend la prochaine ouverture. */
  const Pont = plugin("Widget");
  if (Pont && platform === "ios") {
    let pris = false, enCours = false, oublie = false; // oublie : après gfViderPartages, jusqu'au rechargement
    // Ce que la fenêtre Partager a déjà préparé (fiche finie, lecture comptée, accord IA, lecture en cours : fenetre.js) :
    // ajouté sans recharger la page, dès que la liste est prête (20 s au plus).
    const special = (t) => /^(fiche|lecture|accord|job):/.test(String(t || ""));
    const recevoirFenetre = async (liste) => {
      const a = liste.filter((x) => x && x.id && special(x.texte));
      if (!a.length) return;
      for (let i = 0; i < 80 && !(window.gfPartagePret && window.gfPartagePret()); i++) await new Promise((r) => setTimeout(r, 250));
      if (!(window.gfPartagePret && window.gfPartagePret())) return; // pas prête : on réessaie à la prochaine ouverture
      const lot = (window.gfPartageLot = []); // les noms ajoutés par toutes ces fiches
      for (const x of a) {
        let ok = false; try { ok = window.gfRecevoirPartage(x.texte); } catch (e) {}
        if (ok) try { await Pont.partageFait({ id: x.id }); } catch (e) {}
      }
      window.gfPartageLot = null;
      // Plusieurs partages : un seul message pour le tout (sinon seul le dernier reste à l'écran).
      if (lot.length > 1 && a.filter((x) => x.texte.startsWith("fiche:")).length > 1) toast(`${lot.length} adresses ajoutées depuis le partage`);
      else if (lot.length === 1 && a.length > 1) toast(`${lot[0]} ajouté depuis le partage`);
    };
    const lireGardes = async () => {
      if (pris || enCours) return;
      let liste = [];
      try { liste = ((await Pont.partages()) || {}).liste || []; } catch (e) { return; }
      enCours = true;
      try { await recevoirFenetre(liste); } finally { enCours = false; }
      if (pris || new URLSearchParams(location.search).has("texte")) return;
      const p = liste.find((x) => x && x.id && x.texte && !special(x.texte));
      if (!p || pris) return;
      pris = true;
      try { await Pont.partageFait({ id: p.id }); } catch (e) {}
      location.replace(location.pathname + "?texte=" + encodeURIComponent(String(p.texte).slice(0, 6000)));
    };
    lireGardes();
    if (App) App.addListener("appStateChange", (e) => { if (e && e.isActive) lireGardes(); });

    // Ce dont la fenêtre a besoin pour ressembler à l'appli : l'accord pour l'IA, les lectures du mois, le thème.
    // Rangé dans le trousseau partagé (WidgetPont.swift › contexte) à l'ouverture et quand on quitte l'appli.
    const contexte = () => {
      if (!Pont.contexte) return Promise.resolve();
      const o = {};
      for (const k of ["gfl.aiOk", "gfl.aiLectures", "gfl.aiLuAccueil", "gfl.aiLuPlus", "gfl.theme", "gfl.owner", "gfl.plus", "gfl.cozyCles", "gfl.aiDebut"]) { try { const v = localStorage.getItem(k); if (v != null) o[k] = v; } catch (e) {} }
      // Toujours dit, « non » par défaut : un accord retiré (ou un compte supprimé) ne reste pas dans la fenêtre.
      if (!("gfl.aiOk" in o) || oublie) o["gfl.aiOk"] = "false";
      // Propriétaire (lectures IA sans limite, choix de Tullio 25/12) : seulement s'il est reconnu dans l'appli.
      if (o["gfl.owner"] !== "true" || oublie) o["gfl.owner"] = "false";
      // Cozy+ (cozyplus.js) : pareil, « oui » seulement quand l'appli le sait.
      if (o["gfl.plus"] !== "true" || oublie) o["gfl.plus"] = "false";
      if (!o["gfl.cozyCles"]) o["gfl.cozyCles"] = "{}"; // Cozy+ refermé : la fenêtre ne garde pas l'ancienne réponse
      return Pont.contexte({ texte: JSON.stringify(o) }).catch(() => {});
    };
    // Déconnexion ou suppression du compte (account.js) : ce qui attend dans le trousseau ne doit pas aller au compte suivant.
    window.gfViderPartages = async () => {
      try {
        const liste = ((await Pont.partages()) || {}).liste || [];
        for (const x of liste) if (x && x.id) await Pont.partageFait({ id: x.id });
      } catch (e) {}
      oublie = true;
      await contexte();
    };
    window.gfContexte = contexte; // appelé aussi quand l'abonnement Cozy+ change
    addEventListener("load", () => setTimeout(contexte, 1500));
    if (App) App.addListener("appStateChange", (e) => { if (e && !e.isActive) contexte(); });
  }

  /* ---------- widgets de l'écran d'accueil (ios/App/WidgetAccueil, android …/WidgetAccueil.java) ----------
     On donne au widget les adresses proches de ta dernière position connue, avec leurs horaires : c'est le widget qui
     calcule, au fil des heures, lesquelles sont ouvertes. Plus tes envies (le cœur), pour le petit widget.
     Photos : seulement celles que l'appli a le droit de montrer (photosOf), sinon une photo d'illustration du type. */
  const Widget = plugin("Widget");
  const ouvertConnu = (p) => p && p.lat && Array.isArray(p.oh) && p.oh.length === 7 && !p.hours && !p.closed && !p.removed;
  function donneesWidget() {
    if (typeof S === "undefined" || !S.places || !S.places.length || typeof distM !== "function") return null;
    if (S.me && S.me.lat) try { localStorage.setItem("widget.pos", JSON.stringify({ lat: S.me.lat, lng: S.me.lng })); } catch (e) {}
    let pos = null; try { pos = JSON.parse(localStorage.getItem("widget.pos") || "null"); } catch (e) {}
    const env = (p) => (typeof GF_ENVIES !== "undefined" ? GF_ENVIES.filter((f) => { try { return f.test(p) > 0; } catch (e) { return false; } }).map((f) => f.id.slice(2)) : []);
    const fiche = (p) => ({ id: p.id, nom: p.name, genre: p.cat || "", oh: p.oh, env: env(p), dist: pos ? distM(pos, p) : null, photo: null, _p: p });
    const proches = pos ? S.places.filter(ouvertConnu).map((p) => [p, distM(pos, p)]).filter(([, m]) => m != null && m < 3000)
      .sort((a, b) => a[1] - b[1]).slice(0, 40).map(([p]) => fiche(p)) : [];
    const envies = S.places.filter((p) => p.want && !p.removed && !p.closed).slice(0, 16).map(fiche);
    return { maj: Date.now(), position: !!pos, proches, envies };
  }
  async function photoWidget(p) {
    let u = "";
    try { u = (typeof photosOf === "function" && photosOf(p)[0]) || (typeof stockFill === "function" && stockFill(p, 0, 1)[0]) || ""; } catch (e) {}
    if (!u) return null;
    try {
      const r = await realFetch(u, { referrerPolicy: "no-referrer" }); if (!r.ok) return null;
      const img = await createImageBitmap(await r.blob());
      const k = Math.min(1, 420 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.8).split(",")[1];
    } catch (e) { return null; }
  }
  if (Widget) {
    // Gardé d'un lancement à l'autre : on ne redessine pas les 18 photos du widget si rien n'a changé.
    let dernier = ""; try { dernier = localStorage.getItem("gfl.widgetCle") || ""; } catch (e) {}
    const envoyer = async () => {
      let d = null; try { d = donneesWidget(); } catch (e) {}
      if (!d) return;
      const cle = JSON.stringify([d.proches.map((x) => x.id), d.envies.map((x) => x.id), d.position]);
      if (cle === dernier) return;
      // photos : les 6 plus proches et les envies (les seules qui peuvent s'afficher en grand)
      const images = [];
      for (const x of [...d.proches.slice(0, 6), ...d.envies]) {
        if (images.length >= 18) break;
        const b64 = await photoWidget(x._p);
        if (b64) { x.photo = "l" + images.length + ".jpg"; images.push({ nom: x.photo, b64 }); }
      }
      [...d.proches, ...d.envies].forEach((x) => { delete x._p; });
      await Widget.maj({ donnees: JSON.stringify(d), images });
      dernier = cle; try { localStorage.setItem("gfl.widgetCle", cle); } catch (e) {}
    };
    const plusTard = () => envoyer().catch(() => {});
    addEventListener("load", () => setTimeout(plusTard, 8000));
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") plusTard(); });
    if (App) App.addListener("appStateChange", (e) => { if (e && !e.isActive) plusTard(); });
  }
  function ouvrirLieu(id) {
    if (!id) return;
    let essais = 0;
    const t = setInterval(() => {
      essais++;
      let ok = false;
      try { ok = typeof S !== "undefined" && S.places.some((p) => p.id === id); } catch (e) {}
      if (ok && typeof openSheet === "function") { clearInterval(t); openSheet(id); }
      else if (essais > 60) clearInterval(t);
    }, 250);
  }

  /* ---------- achats Cozy+ (abonnement Apple / Google, via RevenueCat) ----------
     cozyplus.js décide quand s'en servir (seulement si une clé est posée) et appelle
     window.gfAchats.{ preparer, info, ecouter, produits, acheter, restaurer }. Le droit ouvert s'appelle « cozyplus ». */
  const Purchases = plugin("Purchases");
  window.gfAchats = Purchases && {
    // cle : la clé PUBLIQUE de la plateforme ; uid : le compte connecté, sinon rien (identifiant anonyme de RevenueCat).
    // La page est rechargée à la connexion et à la déconnexion, RevenueCat reste configuré : on change juste de personne.
    async preparer(cle, uid) {
      const deja = ((await Purchases.isConfigured()) || {}).isConfigured;
      if (!deja) return Purchases.configure(uid ? { apiKey: cle, appUserID: uid } : { apiKey: cle });
      const actuel = String(((await Purchases.getAppUserID()) || {}).appUserID || "");
      if (uid && actuel !== uid) await Purchases.logIn({ appUserID: uid });
      else if (!uid && actuel && !actuel.startsWith("$RCAnonymousID:")) await Purchases.logOut();
    },
    async info() { return (await Purchases.getCustomerInfo()).customerInfo; },
    ecouter(fn) {
      try { Promise.resolve(Purchases.addCustomerInfoUpdateListener((x) => x && fn(x.customerInfo || x))).catch(() => {}); } catch (e) {}
    },
    // [{ id, prix (texte du store, ex. « 1,99 € »), essai (jours, 0 sans essai), essaiSur (la personne y a droit) }]
    async produits(ids) {
      const { products } = await Purchases.getProducts({ productIdentifiers: ids, type: "SUBSCRIPTION" });
      let droit = {};
      // Apple : un essai par personne. Google ne renvoie que les offres auxquelles elle a droit.
      if (platform === "ios") try { droit = (await Purchases.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: ids })) || {}; } catch (e) {}
      const jours = (n, unite) => (+n || 0) * ({ DAY: 1, WEEK: 7, MONTH: 30 }[unite] || 0);
      return (products || []).map((p) => {
        const id = String(p.identifier).split(":")[0]; // Google Play : « cozyplus_mensuel:base »
        let essai = 0, essaiSur = false;
        if (platform === "ios") {
          const i = p.introPrice, s = (droit[p.identifier] || {}).status; // 1 : pas droit, 2 : droit, 3 : pas d'essai, 0 : inconnu
          if (i && i.price === 0 && s !== 1 && s !== 3) { essai = jours(i.periodNumberOfUnits, i.periodUnit); essaiSur = s === 2; }
        } else {
          const f = p.defaultOption && p.defaultOption.freePhase;
          if (f && f.billingPeriod) { essai = jours(f.billingPeriod.value, f.billingPeriod.unit); essaiSur = true; }
        }
        return { id, prix: p.priceString, essai, essaiSur, brut: p };
      });
    },
    async acheter(produit) { return (await Purchases.purchaseStoreProduct({ product: produit.brut })).customerInfo; },
    async restaurer() { return (await Purchases.restorePurchases()).customerInfo; },
  };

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
      if (d.kind === "social") setTimeout(() => { if (window.Social && window.Social.openFriends) window.Social.openFriends(); else if (typeof window.openSettings === "function") window.openSettings(); }, 400);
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
})();
