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
  window.gfFenetre = {
    poster,
    // fiche : { places: [...] } (nouvelle adresse ou lien à compléter) ou { envie: id } (déjà dans Cozy Spots)
    envoyer(fiche, message) { poster({ type: "fiche", fiche: JSON.stringify(fiche), message: message || "" }); },
  };

  if (window.GF_FENETRE) {
    document.documentElement.classList.add("fenetre");
    // Swift le demande quand on ferme pendant une lecture : l'appli la reprendra à sa prochaine ouverture.
    window.gfFenetreEtat = () => { try { const j = store.get("aiJob", null); return j && j.job ? JSON.stringify(j) : ""; } catch (e) { return ""; } };
    // Pas de liens qui partent ailleurs dans la fenêtre (Réglages, fiches, onglets) : seul l'écran Ajouter compte.
    window.addEventListener("hashchange", () => { if (location.hash !== "#ajouter") { history.replaceState(null, "", location.pathname + location.search + "#ajouter"); if (typeof show === "function") show("ajouter"); } });
    return;
  }

  // ---------- côté appli : ce que la fenêtre a rangé ----------
  const prete = () => typeof S !== "undefined" && S.shown && Array.isArray(S.places) && typeof rebuild === "function";
  window.gfPartagePret = prete;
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
        if (j && typeof j.job === "string" && !store.get("aiJob", null) && Date.now() - (+j.at || 0) < 180000) {
          store.set("aiJob", { job: j.job.slice(0, 80), link: String(j.link || "").slice(0, 2000), at: +j.at, rate: !!j.rate });
          setTimeout(() => aiResume(), 300);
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
      const places = (Array.isArray(f.places) ? f.places : []).filter((p) => p && typeof p.id === "string" && p.id.length < 80 && LISTES.includes(p.list) && typeof p.name === "string").slice(0, 30);
      if (!places.length) return true;
      const ids = places.map((p) => p.id);
      const custom = store.get("custom", []).filter((x) => !ids.includes(x.id));
      store.set("custom", [...places, ...custom]);
      rebuild(); renderAll();
      if (map) geocodeMissing();
      const vraies = places.filter((p) => p.list !== "pending");
      if (places.some((p) => p.list === "pending")) { renderPending(); window.mesure && mesure("adresse_ajoutee", { source: "partage_lien" }); }
      if (vraies.length) {
        if (!f.modif) { window.mesure && mesure("adresse_ajoutee", { source: "partage" }); completePlace(vraies.map((p) => p.id)); }
        if (canPublish()) vraies.forEach((p, i) => setTimeout(() => publishPlace(p.id), 1200 + 400 * i));
        toast(`${vraies[0].name} ajouté depuis le partage`);
      } else toast("Lien gardé dans « À compléter »");
      return true;
    } catch (e) { return t.startsWith("fiche:") || t.startsWith("job:"); } // illisible : on ne le garde pas indéfiniment
  };
})();
