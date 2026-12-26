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
  const recu = window.GF_FENETRE ? (new URLSearchParams(location.search).get("texte") || "") : "";
  const lien = (recu.match(/https?:\/\/\S+/) || [""])[0].slice(0, 2000);
  let parti = false;
  let brouillon = null; // ce qui est déjà rangé « à compléter » pendant cette fenêtre : la fiche lue…
  const gardes = []; // … et les liens ou textes pas encore lus
  // Deux liens différents = deux partages ; sans lien d'un côté, c'est celui de la fenêtre.
  const memePartage = (a, b) => { const x = gfCleLien(a), y = gfCleLien(b); return !x || !y || x === y; };
  window.gfFenetre = {
    poster,
    // fiche : { places: [...] } (nouvelles adresses ou lien à compléter), avec « envies: [ids] » si certaines étaient déjà là,
    // ou { envie: id } (le seul lieu est déjà dans Cozy Spots)
    envoyer(fiche, message) {
      parti = true;
      // La vraie fiche remplace ce qui a été rangé en attendant (le brouillon a le même numéro qu'elle).
      const reelle = fiche.envie || fiche.envies || (fiche.places || []).some((p) => p.list !== "pending");
      const source = (fiche.places && fiche.places[0] && fiche.places[0].source) || (brouillon && brouillon.source);
      const remplace = reelle ? [...gardes.filter((g, i) => i === gardes.length - 1 || memePartage(g.source, source)).map((g) => g.id), brouillon && (fiche.envie || (fiche.envies && !(fiche.places || []).some((p) => p.id === brouillon.id))) && brouillon.id].filter(Boolean) : [];
      poster({ type: "fiche", fiche: JSON.stringify(remplace.length ? { ...fiche, remplace } : fiche), message: message || "" });
    },
    // Lien Cozy Spots : rangé tel quel pour l'appli, qui l'ouvrira (gfRecevoirPartage), sans lecture ni adresse ajoutée.
    cozy(url) { parti = true; poster({ type: "garder", fiche: JSON.stringify({ cozy: String(url).slice(0, 60000) }) }); },
    // Garder le lien « à compléter » sans fermer la fenêtre : on peut encore remplir la fiche à la main.
    garder(url, texte) {
      parti = true;
      if (brouillon && memePartage(url, brouillon.source)) return; // relecture ratée : la fiche déjà lue reste gardée
      const p = aiAttente({ link: url, texte }); gardes.push(p);
      poster({ type: "garder", fiche: JSON.stringify({ places: [p] }) });
    },
    // Relecture dans la même fenêtre : le lien partagé reste avec la fiche, et la fiche précédente est remplacée.
    suite(link, texte) {
      const d = brouillon && document.getElementById("fId").value === brouillon.id && memePartage(link, brouillon.source) ? brouillon : null;
      return { link: link || (brouillon && brouillon.source) || lien, texte: texte || (d && d.texteRecu) || "", ancien: d ? d.id : "" };
    },
    // Fiche lue : rangée tout de suite, sans attendre « Fermer » (l'iPhone peut fermer la fenêtre sans prévenir).
    brouillon(r, link, texte, ancien) {
      parti = true;
      const meme = brouillon && brouillon.name === String(r.name).slice(0, 120) && brouillon.source === link;
      brouillon = aiAttente({ link, texte, r, ...(meme ? { id: brouillon.id } : {}) });
      const remplace = gardes.filter((g) => memePartage(g.source, link)).map((g) => g.id);
      if (ancien && ancien !== brouillon.id) remplace.push(ancien);
      poster({ type: "garder", fiche: JSON.stringify({ places: [brouillon], remplace }) });
      return brouillon;
    },
  };

  if (window.GF_FENETRE) {
    document.documentElement.classList.add("fenetre");
    // L'extension iPhone n'a accès ni à l'appareil photo ni aux photos : pas de captures ici (zone cachée en CSS).
    document.getElementById("aiFiles").disabled = true;
    const intro = document.getElementById("aiForm").parentElement.querySelector("p.muted:not(.app-only)");
    if (intro) intro.textContent = "L'IA lit le lien et remplit la fiche « Ajouter à la main » : tu n'as plus qu'à vérifier.";
    store.set("aiJob", null); // reste d'une fenêtre précédente : ne pas le renvoyer
    // Swift le demande quand on touche « Fermer ». Lecture en cours : « job:{…} », l'appli la reprendra. Sinon, rien
    // d'ajouté : le lien ou le texte part « à compléter » (« fiche:{…} »). Swift range le texte tel quel dans le trousseau.
    window.gfFenetreEtat = () => {
      try {
        const j = store.get("aiJob", null);
        store.set("aiJob", null);
        if (j && j.job) return "job:" + JSON.stringify(j);
        if (parti) return "";
        const saisi = (document.getElementById("linkUrl").value.match(/https?:\/\/\S+/) || [""])[0].slice(0, 2000);
        const link = lien || saisi, texte = document.getElementById("aiText").value.trim() || recu.replace(lien, "").trim();
        return link || texte ? "fiche:" + JSON.stringify({ places: [aiAttente({ link, texte })] }) : "";
      } catch (e) { return ""; }
    };
    // Pas de liens qui partent ailleurs dans la fenêtre (Réglages, fiches, onglets) : seul l'écran Ajouter compte.
    window.addEventListener("hashchange", () => { if (location.hash !== "#ajouter") { history.replaceState(null, "", location.pathname + location.search + "#ajouter"); if (typeof show === "function") show("ajouter"); } });
    return;
  }

  // ---------- côté appli : ce que la fenêtre a rangé ----------
  const prete = () => typeof S !== "undefined" && S.shown && Array.isArray(S.places) && typeof rebuild === "function";
  window.gfPartagePret = prete;
  // Deux adresses clairement différentes (2e établissement, homonyme d'une autre ville) : autre code postal, autre numéro,
  // ou autre rue. Au moindre doute, non (une écriture différente de la même adresse ne fait pas un 2e lieu).
  const VOIES = /^(rue|r|avenue|av|boulevard|bd|bld|place|pl|passage|impasse|allee|quai|cours|chemin|route|square|villa|cite|faubourg|fbg|saint|st|sainte|ste|de|du|des|d|la|le|les|l|aux|au|bis|ter|paris|france)$/;
  const lireAdresse = (a) => {
    const t = String(a || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const voie = t.split(",").find((s) => /^\s*\d{1,4}(?!\d)/.test(s)) || t.split(",")[0];
    return { cp: ((t.match(/\b\d{5}\b/) || [""])[0]).replace(/^75116$/, "75016"), num: (voie.match(/^\s*(\d{1,4})(?!\d)/) || [])[1] || "",
      mots: voie.split(/[^a-z0-9]+/).filter((m) => m && !/^\d+$/.test(m) && !VOIES.test(m)) };
  };
  const autreAdresse = (p, x) => {
    if (!p.address || !x.address) return false;
    const a = lireAdresse(p.address), b = lireAdresse(x.address);
    if (a.cp && b.cp && a.cp !== b.cp) return true;
    if (a.num && b.num && a.num !== b.num) return true;
    // Autre rue : seulement avec un numéro des deux côtés, ou quand rien d'autre ne situe le lieu (ni arrondissement ni ville).
    const rueComparable = (a.num && b.num) || (!p.arr && !p.city);
    return !!(rueComparable && a.mots.length && b.mots.length && !a.mots.some((m) => b.mots.includes(m)));
  };
  // Même nom au même arrondissement (ou même ville) ; ou même lien et noms proches (un reel peut citer plusieurs lieux).
  const nk = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const memeLieu = (p, x) => {
    const l = gfCleLien(p.source), memeLien = !!l && l === gfCleLien(x.source);
    // Fiche lue en attente : le simple lien resté « à compléter » ne compte pas, elle le remplacera.
    if (p.list === "pending" && !p.lu) return memeLien || (!p.source && !x.source && !!p.texteRecu && p.texteRecu === x.texteRecu);
    if (p.list === "pending") return memeLien && x.list !== "pending" && nk(p.name) === nk(x.name);
    const n = nk(p.name), m = nk(x.name);
    if (x.list === "pending" || !n || !m || autreAdresse(p, x)) return false;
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
        if (m === aiMois()) { store.set("aiLectures", { [m]: (((store.get("aiLectures", {}) || {})[m]) || 0) + 1 }); if (window.gfAiCompteAccueil) window.gfAiCompteAccueil(m); }
        aiBouton();
        return true;
      }
      if (t.startsWith("accord:")) { store.set("aiOk", t.slice(7) === "1"); return true; }
      if (t.startsWith("job:")) {
        const j = JSON.parse(t.slice(4));
        if (j && typeof j.job === "string") {
          const job = j.job.slice(0, 80), lien = String(j.link || "").slice(0, 2000), cours = store.get("aiJob", null);
          if (cours && cours.job === job) return true;
          const vieux = (x) => !(Date.now() - (+x.at || 0) < AI_REPRISE);
          const texteJob = String(j.texte || "").slice(0, 6000);
          if (!vieux(j) && (!cours || vieux(cours))) {
            if (cours) aiGarde(cours.link, cours.texte);
            store.set("aiJob", { job, link: lien, texte: texteJob, at: +j.at, rate: !!j.rate });
            setTimeout(() => aiResume(), 300);
          } else if (!aiGarde(lien, texteJob)) toast("Une lecture n'a pas abouti : partage à nouveau le lieu"); // trop vieille, ou une autre en cours
        }
        return true;
      }
      if (!t.startsWith("fiche:")) return false;
      const f = JSON.parse(t.slice(6)) || {};
      // Lien Cozy Spots partagé vers la fenêtre : on l'ouvre.
      if (typeof f.cozy === "string") { const q = gfLienCozy(f.cozy); if (q) gfOuvrirCozy(q); return true; }
      // Ce que la fenêtre avait rangé en attendant et que cette fiche remplace.
      const remplace = (Array.isArray(f.remplace) ? f.remplace : []).filter((i) => typeof i === "string");
      const retirer = (ids) => {
        const la = store.get("custom", []).filter((x) => x.list === "pending" && ids.includes(x.id)).map((x) => x.id);
        if (!la.length) return;
        store.set("custom", store.get("custom", []).filter((x) => !la.includes(x.id))); forgetCustom(la);
      };
      if (typeof f.envie === "string") {
        retirer(remplace); rebuild();
        const p = S.places.find((x) => x.id === f.envie);
        setEdit(f.envie, { want: true }); renderAll();
        if (p) toast(`${p.name} gardée dans Mes listes`);
        return true;
      }
      const LISTES = ["paris", "precieuses", "sorties", "villes", "pending"];
      const recues = (Array.isArray(f.places) ? f.places : []).filter((p) => p && typeof p.id === "string" && p.id.length < 80 && LISTES.includes(p.list) && typeof p.name === "string")
        .slice(0, 350).map((p) => { // jusqu'à 11 lieux par reel, avec toutes les adresses des chaînes
          const c = window.gfCleanPlace(p);
          // « À compléter » peut garder autre chose qu'un lien web entier (texte collé) : jamais un « xxx: ».
          if (c && c.list === "pending" && !c.source && typeof p.source === "string" && !/^\s*[a-z]+:/i.test(p.source)) c.source = p.source.slice(0, 2000);
          return c;
        }).filter(Boolean);
      // Plusieurs lieux d'un même reel : ceux qui étaient déjà là vont dans Mes listes.
      const envies = (Array.isArray(f.envies) ? f.envies : []).filter((i) => typeof i === "string").slice(0, 350);
      if (!recues.length) {
        if (envies.length) { retirer(remplace); envies.forEach((i) => setEdit(i, { want: true })); rebuild(); renderAll(); toast("Gardé dans Mes listes"); }
        return true;
      }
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
      // Doublon écarté : son brouillon (même numéro) ne reste pas en attente.
      retirer([...remplace, ...doublons.filter((x) => x.p.list !== "pending").map((x) => x.p.id)]);
      // Brouillon supprimé entre-temps dans l'appli, puis ajouté depuis la fenêtre : le numéro redevient valable.
      const revenus = places.map((p) => p.id).filter((i) => store.get("customDel", []).includes(i));
      if (revenus.length) { store.set("customDel", store.get("customDel", []).filter((i) => !revenus.includes(i))); gfNoterSuppr("customDel", revenus, -1); }
      doublons.forEach(({ p, d }) => { if (p.list !== "pending" && d.list !== "pending") setEdit(d.id, { want: true }); });
      // La vraie fiche remplace le même lien resté « à compléter ».
      const remplacants = recues.filter((p) => p.list !== "pending" || (p.lu && places.includes(p)));
      const restes = store.get("custom", []).filter((x) => x.list === "pending" && !ids.includes(x.id)
        && remplacants.some((p) => gfCleLien(p.source) && gfCleLien(p.source) === gfCleLien(x.source) && (!x.lu || x.name === p.name))).map((x) => x.id);
      const custom = store.get("custom", []).filter((x) => !ids.includes(x.id) && !restes.includes(x.id));
      store.set("custom", [...places, ...custom]);
      if (restes.length) forgetCustom(restes);
      envies.forEach((i) => setEdit(i, { want: true }));
      rebuild(); renderAll();
      if (map) geocodeMissing();
      const vraies = places.filter((p) => p.list !== "pending");
      if (places.some((p) => p.list === "pending")) { renderPending(); window.mesure && mesure("adresse_ajoutee", { source: "partage_lien" }); }
      if (vraies.length) {
        // Un lieu à la fois : les infos trouvées pour l'un ne vont jamais sur la fiche d'un autre.
        const noms = [...new Set(vraies.map((p) => p.name))];
        if (!f.modif) { window.mesure && mesure("adresse_ajoutee", { source: "partage" }); (async () => { for (const n of noms) await completePlace(vraies.filter((p) => p.name === n).map((p) => p.id)); })(); }
        if (canPublish()) vraies.forEach((p, i) => setTimeout(() => publishPlace(p.id), 1200 + 400 * i));
        toast(`${vraies[0].name} ajouté depuis le partage${noms.length > 1 ? ` + ${gfAutres(noms.length - 1)}` : ""}`);
        if (window.gfPartageLot) window.gfPartageLot.push(...noms);
      } else if (places.length) toast(`${places[0].lu ? "Fiche lue" : places[0].source ? "Lien" : "Texte"} gardé${places[0].lu ? "e" : ""} dans « À compléter »`);
      else toast(doublons.every((x) => x.d.list === "pending") ? "Déjà gardé dans « À compléter »" : "Déjà dans tes adresses");
      return true;
    } catch (e) { return t.startsWith("fiche:") || t.startsWith("job:"); } // illisible : on ne le garde pas indéfiniment
  };
})();
