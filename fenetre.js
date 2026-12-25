/* « Partager › Cozy Spots » sur iPhone : la fenêtre qui s'ouvre par-dessus Instagram, TikTok, Safari…
   (demande de Tullio du 24/12/2026 : « pareil que Mijonote », la vraie page Ajouter avec la lecture par l'IA, qu'on peut modifier).

   1. Dans la fenêtre (extension ios/App/Partage) : la page de l'appli est chargée en mode fenêtre (window.GF_FENETRE, posé
      par ShareViewController.swift avant tout le reste). Seul l'écran Ajouter est montré, la lecture IA se lance toute seule.
      « Ajouter » n'écrit pas dans cette page (son stockage n'est pas celui de l'appli) : la fiche est donnée à Swift,
      qui la range dans le trousseau partagé avec l'appli (service « partage », texte « fiche:{…} »).
   2. Dans l'appli : native.js lit ces fiches à l'ouverture et appelle gfRecevoirPartage, qui les ajoute comme le formulaire
      (Mes listes, recherche de ce qui manque, synchro du compte). Pareil pour les lectures IA comptées, l'accord pour l'IA
      et une lecture laissée en cours quand on ferme la fenêtre (reprise par aiResume). */
(function () {
  const poster = (m) => { try { window.webkit.messageHandlers.cozy.postMessage(m); } catch (e) { /* pas dans la fenêtre */ } };
  // Le lien partagé (lu avant qu'app.js n'efface « ?texte= ») et s'il est déjà parti vers l'appli.
  const lien = window.GF_FENETRE ? ((new URLSearchParams(location.search).get("texte") || "").match(/https?:\/\/\S+/) || [""])[0].slice(0, 2000) : "";
  let parti = false;
  const aCompleter = (url) => ({ places: [{ id: uid(), list: "pending", name: "Lien à compléter", source: url, createdAt: Date.now() }] });
  window.gfFenetre = {
    poster,
    // fiche : { places: [...] } (nouvelle adresse ou lien à compléter) ou { envie: id } (déjà dans Cozy Spots)
    envoyer(fiche, message) { parti = true; poster({ type: "fiche", fiche: JSON.stringify(fiche), message: message || "" }); },
    // Garder le lien « à compléter » sans fermer la fenêtre : on peut encore remplir la fiche à la main.
    garder(url) { parti = true; poster({ type: "garder", fiche: JSON.stringify(aCompleter(url)) }); },
  };

  if (window.GF_FENETRE) {
    document.documentElement.classList.add("fenetre");
    store.set("aiJob", null); // reste d'une fenêtre précédente : ne pas le renvoyer
    // Swift le demande quand on touche « Fermer ». Lecture en cours : « job:{…} », l'appli la reprendra. Sinon, rien
    // d'ajouté : le lien part « à compléter » (« fiche:{…} »). Swift range le texte tel quel dans le trousseau.
    window.gfFenetreEtat = () => {
      try {
        const j = store.get("aiJob", null);
        store.set("aiJob", null);
        if (j && j.job) return "job:" + JSON.stringify(j);
        return !parti && lien ? "fiche:" + JSON.stringify(aCompleter(lien)) : "";
      } catch (e) { return ""; }
    };
    // Pas de liens qui partent ailleurs dans la fenêtre (Réglages, fiches, onglets) : seul l'écran Ajouter compte.
    window.addEventListener("hashchange", () => { if (location.hash !== "#ajouter") { history.replaceState(null, "", location.pathname + location.search + "#ajouter"); if (typeof show === "function") show("ajouter"); } });
    return;
  }

  // ---------- côté appli : ce que la fenêtre a rangé ----------
  const prete = () => typeof S !== "undefined" && S.shown && Array.isArray(S.places) && typeof rebuild === "function";
  window.gfPartagePret = prete;
  // Même nom au même arrondissement (ou même ville) ; ou même lien et noms proches (un reel peut citer plusieurs lieux).
  const nk = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const memeLieu = (p, x) => {
    const l = gfCleLien(p.source), memeLien = !!l && l === gfCleLien(x.source);
    if (p.list === "pending") return memeLien;
    const n = nk(p.name), m = nk(x.name);
    if (x.list === "pending" || !n || !m) return false;
    if (n === m && (p.arr ? +x.arr === +p.arr : nk(x.city) === nk(p.city))) return true;
    const ailleurs = (p.arr && x.arr && +p.arr !== +x.arr) || (p.city && x.city && nk(p.city) !== nk(x.city));
    return memeLien && !ailleurs && (n.includes(m) || m.includes(n));
  };
  // texte : ce que la fenêtre a rangé (« fiche:{…} », « lecture:2026-12 », « accord:1 », « job:{…} »). Rend vrai si c'est traité.
  window.gfRecevoirPartage = (texte) => {
    const t = String(texte || "");
    try {
      if (t.startsWith("lecture:")) {
        const m = t.slice(8, 15);
        if (m === aiMois()) store.set("aiLectures", { [m]: (((store.get("aiLectures", {}) || {})[m]) || 0) + 1 });
        aiBouton();
        return true;
      }
      if (t.startsWith("accord:")) { store.set("aiOk", t.slice(7) === "1"); return true; }
      if (t.startsWith("job:")) {
        const j = JSON.parse(t.slice(4));
        if (j && typeof j.job === "string") {
          const job = j.job.slice(0, 80), lien = String(j.link || "").slice(0, 2000), cours = store.get("aiJob", null);
          if (cours && cours.job === job) return true;
          const vieux = (x) => !(Date.now() - (+x.at || 0) < 180000);
          if (!vieux(j) && (!cours || vieux(cours))) {
            if (cours) aiGarde(cours.link);
            store.set("aiJob", { job, link: lien, at: +j.at, rate: !!j.rate });
            setTimeout(() => aiResume(), 300);
          } else if (!aiGarde(lien)) toast("Une lecture n'a pas abouti : partage à nouveau le lieu"); // trop vieille, ou une autre en cours
        }
        return true;
      }
      if (!t.startsWith("fiche:")) return false;
      const f = JSON.parse(t.slice(6)) || {};
      if (typeof f.envie === "string") {
        const p = S.places.find((x) => x.id === f.envie);
        setEdit(f.envie, { want: true }); renderAll();
        if (p) toast(`${p.name} gardée dans Mes listes`);
        return true;
      }
      const LISTES = ["paris", "precieuses", "sorties", "villes", "pending"];
      const recues = (Array.isArray(f.places) ? f.places : []).filter((p) => p && typeof p.id === "string" && p.id.length < 80 && LISTES.includes(p.list) && typeof p.name === "string")
        .slice(0, 30).map((p) => {
          const c = window.gfCleanPlace(p);
          // « À compléter » peut garder autre chose qu'un lien web entier (texte collé) : jamais un « xxx: ».
          if (c && c.list === "pending" && !c.source && typeof p.source === "string" && !/^\s*[a-z]+:/i.test(p.source)) c.source = p.source.slice(0, 2000);
          return c;
        }).filter(Boolean);
      if (!recues.length) return true;
      for (const p of recues) {
        for (const k of ["name", "address", "city", "summary", "mark", "instagram"]) if (k in p && typeof p[k] !== "string") p[k] = String(p[k]);
        if ("cat" in p && typeof p.cat !== "string") p.cat = "Restaurant";
      }
      // Déjà là (même reel repartagé, adresse déjà ajoutée) : pas de 2e fiche, on la garde dans les envies.
      const ids = recues.map((p) => p.id);
      const connues = [...store.get("custom", []), ...S.places].filter((x) => !ids.includes(x.id) && !x.removed && !x.fromFriend);
      const doublons = [], places = [];
      for (const p of recues) {
        const d = f.modif ? null : connues.find((x) => memeLieu(p, x));
        if (d) doublons.push({ p, d }); else places.push(p);
      }
      doublons.forEach(({ p, d }) => { if (p.list !== "pending" && d.list !== "pending") setEdit(d.id, { want: true }); });
      // La vraie fiche remplace le même lien resté « à compléter ».
      const liens = recues.filter((p) => p.list !== "pending").map((p) => gfCleLien(p.source)).filter(Boolean);
      const restes = store.get("custom", []).filter((x) => x.list === "pending" && !ids.includes(x.id) && liens.includes(gfCleLien(x.source))).map((x) => x.id);
      const custom = store.get("custom", []).filter((x) => !ids.includes(x.id) && !restes.includes(x.id));
      store.set("custom", [...places, ...custom]);
      if (restes.length) forgetCustom(restes);
      rebuild(); renderAll();
      if (map) geocodeMissing();
      const vraies = places.filter((p) => p.list !== "pending");
      if (places.some((p) => p.list === "pending")) { renderPending(); window.mesure && mesure("adresse_ajoutee", { source: "partage_lien" }); }
      if (vraies.length) {
        if (!f.modif) { window.mesure && mesure("adresse_ajoutee", { source: "partage" }); completePlace(vraies.map((p) => p.id)); }
        if (canPublish()) vraies.forEach((p, i) => setTimeout(() => publishPlace(p.id), 1200 + 400 * i));
        toast(`${vraies[0].name} ajouté depuis le partage`);
      } else if (places.length) toast("Lien gardé dans « À compléter »");
      else toast(doublons.every((x) => x.d.list === "pending") ? "Ce lien est déjà dans « À compléter »" : "Déjà dans tes adresses");
      return true;
    } catch (e) { return t.startsWith("fiche:") || t.startsWith("job:"); } // illisible : on ne le garde pas indéfiniment
  };
})();
