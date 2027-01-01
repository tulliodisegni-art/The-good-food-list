/* Cozy Spots : les lieux partenaires.
   La liste et l'offre en cours viennent du projet Jobello (fonction gf_public_partners), pour le site comme pour l'appli
   des stores : une seule liste, gérée par Tullio dans QG. Chaque lieu change son offre dans partenaire.html.
   Un partenaire est toujours signalé « Partenaire » (la loi le demande pour une mise en avant payée), et ça ne change
   ni les avis ni l'ordre des autres listes. */
// Une offre qui parle d'alcool porte la mention obligatoire (Code de la santé publique, L3323-4). Mots entiers seulement.
window.gfAlcool = function (texte) {
  const t = String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/(cocktails?|bieres?|vins?|aperos?|aperitifs?) sans alcool|sans alcool/g, "");
  return /(^|[^a-z])(alcools?|bieres?|pintes?|vins?|cocktails?|champagnes?|prosecco|cidres?|aperos?|aperitifs?|digestifs?|liqueurs?|happy[\s-]*hours?|spritz|whisk(y|ys|ey|eys|ies)|rhums?|vodkas?|gins?|tequilas?|mojitos?|sangrias?|pastis|sake)(?![a-z])/.test(t)
    ? `<small class="muted small" style="display:block">L'abus d'alcool est dangereux pour la santé, à consommer avec modération.</small>` : "";
};
(function () {
  const C = window.GATE_CFG;
  if (!C) return;
  const K = "gfl.partenaires";
  let liste = [];
  try { liste = JSON.parse(localStorage.getItem(K) || "[]"); } catch (e) {}
  if (!Array.isArray(liste)) liste = [];
  const jour = () => new Date().toLocaleDateString("sv-SE");
  const rpc = (fn, corps) => fetch(`${C.url}/rest/v1/rpc/${fn}`, { method: "POST", keepalive: true, headers: { "content-type": "application/json", apikey: C.key }, body: JSON.stringify(corps || {}) });

  const de = (p) => liste.find((x) => x.place_id === p.id);
  const offre = (p) => { const x = de(p); return x && x.offre && (!x.offre_jusqu || x.offre_jusqu >= jour()) ? { text: x.offre, until: x.offre_jusqu, id: "partenaire" } : null; };

  // Compteurs anonymes : un total par lieu et par jour, une seule fois par jour et par téléphone. Rien sur la personne.
  const proprio = () => { try { return !!(C.isOwner && C.isOwner()) || !!(window.Gate && window.Gate.isOwner()) || !!(window.Social && window.Social.state && window.Social.state.me && window.Social.state.me.is_owner); } catch (e) { return false; } };
  async function compter(p, type) {
    if (!p || !de(p) || proprio()) return;
    try { if (localStorage.getItem("gfl.sansMesure") === "1") return; } catch (e) {} // « Couper la mesure d'audience » vaut aussi ici
    const k = `${type}|${p.id}`, faits = store.get("partenairesComptes", {});
    if (faits[k] === jour()) return;
    store.set("partenairesComptes", { ...Object.fromEntries(Object.entries(faits).filter(([, j]) => j === jour())), [k]: jour() });
    try { await rpc("gf_compte", { p_place: p.id, p_type: type }); } catch (e) {}
  }
  // Une offre compte comme vue quand elle passe vraiment à l'écran.
  const oeil = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    oeil.unobserve(e.target);
    compter(S.places.find((p) => p.id === e.target.dataset.offreVue), "offre");
  }), { threshold: .6 }) : null;
  const guetter = () => oeil && setTimeout(() => document.querySelectorAll("[data-offre-vue]:not([data-guet])").forEach((n) => { n.dataset.guet = "1"; oeil.observe(n); }), 80);

  const badge = (p) => (de(p) ? `<span class="part-badge">Partenaire</span>` : "");
  function bloc(p) {
    const o = offre(p);
    if (!o) return "";
    guetter();
    return `<section class="part-offre" data-offre-vue="${esc(p.id)}"><div class="po-h"><span>Offre Cozy Spots</span>${o.until ? `<small>jusqu'au ${esc(gfFrDate(o.until))}</small>` : ""}</div>
      <p>${esc(o.text)}</p>${window.gfAlcool(o.text)}${window.OffreMembre ? window.OffreMembre.boutons(p, o) : `<small>Montre cet écran sur place.</small>`}</section>`;
  }
  // Pour la page « Bons plans » et la rangée de l'accueil.
  const offres = () => liste.map((x) => S.places.find((p) => p.id === x.place_id)).filter((p) => p && offre(p))
    .map((p) => ({ p, kind: "partenaire", text: offre(p).text, until: offre(p).until }));
  const mention = `<p class="part-mention">Ces lieux sont partenaires de Cozy Spots. Ça ne change ni les avis ni le reste des listes.</p>`;
  function rangee() {
    const L = gfDeals().filter((d) => d.kind === "partenaire" && gfCityOf(d.p) === GF.city);
    if (!L.length) return "";
    guetter();
    return `<section class="sec part-sec"><div class="sec-h"><h2>Offres des partenaires</h2>${L.length > 1 ? `<button class="all" data-gf-deals>Tout voir ›</button>` : ""}</div>
      <div class="rail">${L.slice(0, 10).map(gfDealCard).join("")}</div>${mention}</section>`;
  }

  // Appels, réservations, Instagram et itinéraires partis depuis la fiche d'un partenaire.
  document.addEventListener("click", (e) => {
    const t = e.target.closest && e.target.closest("#sheet a, #sheet button");
    if (!t || !current || !de(current)) return;
    const h = t.getAttribute("href") || "";
    if (t.matches("[data-ig]") || /instagram\.com/.test(h)) compter(current, "insta");
    else if (t.matches(".nav-app, [data-route-sheet]")) compter(current, "trajet");
    else if (current.booking && h && h === bookUrl(current.booking)) compter(current, "resa");
    else if (h.startsWith("tel:")) compter(current, "appel");
  }, true);

  async function lire() {
    try {
      const r = await rpc("gf_public_partners"), d = r.ok ? await r.json() : null;
      if (!Array.isArray(d)) return;
      const avant = JSON.stringify(liste);
      liste = d;
      try { localStorage.setItem(K, JSON.stringify(d)); } catch (e) {}
      if (JSON.stringify(d) !== avant && typeof renderHome === "function" && S.view === "accueil") renderHome();
    } catch (e) {} // sans réseau : la dernière liste connue
  }
  window.Partenaires = { badge, bloc, offres, rangee, mention, guetter, fiche: (p) => compter(p, "fiche"), lire };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", lire); else lire();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) lire(); });
})();
