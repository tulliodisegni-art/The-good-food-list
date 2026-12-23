/* Cozy Spots : profiter de l'offre d'un resto.
   - « Réserver avec l'offre » : rappelle la phrase à dire, puis ouvre la réservation du lieu (son site, TheFork) ou l'appel.
   - « Utiliser l'offre » : sur place, un écran à montrer à la caisse (pseudo, offre, heure qui défile : une capture se repère).
     Il faut un compte.
   Sert aux offres de l'Espace resto (social.js) et à celles des partenaires : OffreMembre.boutons(lieu, { text, until, id }). */
(function () {
  const Acc = window.Account;
  if (!Acc) return;
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const SO = () => (window.Social && window.Social.state) || {};
  const vues = new Map(); // boutons affichés : clé → { p, o }
  const valable = (o) => !o.until || String(o.until) >= new Date().toLocaleDateString("sv-SE");
  const frDate = (d) => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  const lienResa = (p) => {
    if (p.resa === "sans") return null;
    if (/^https?:\/\//i.test(p.booking || "")) return { href: bookUrl(p.booking), tel: false };
    return p.phone ? { href: linkFor(p).call, tel: true } : null;
  };

  function boutons(p, o) {
    if (!p || !o || !o.text || !valable(o)) return "";
    const cle = `${p.id}|${o.id ?? ""}`;
    vues.set(cle, { p, o });
    return `<div class="offre-actions">${lienResa(p) ? `<button class="btn" data-offre-resa="${h(cle)}">Réserver avec l'offre</button>` : ""}<button class="btn primary" data-offre-utiliser="${h(cle)}">Utiliser l'offre</button></div>`;
  }

  // Un total par lieu et par jour, sans nom ni pseudo (fonction gf_compte du projet Jobello, lieux partenaires seulement),
  // une seule fois par jour et par téléphone. Sans réseau, l'écran s'affiche quand même.
  async function compter(cle, p, type) {
    const jour = new Date().toLocaleDateString("sv-SE"), k = `${type}|${cle}`, C = window.GATE_CFG;
    const faits = store.get("offresComptees", {});
    if (!C || faits[k] === jour || (SO().me && SO().me.is_owner)) return;
    try {
      const r = await fetch(`${C.url}/rest/v1/rpc/gf_compte`, { method: "POST", keepalive: true, headers: { "content-type": "application/json", apikey: C.key }, body: JSON.stringify({ p_place: p.id, p_type: type }) });
      if (r.ok) store.set("offresComptees", { ...Object.fromEntries(Object.entries(faits).filter(([, j]) => j === jour)), [k]: jour });
    } catch (e) {}
  }

  let horloge = null, retour = null;
  function fermer() {
    clearInterval(horloge); horloge = null;
    document.getElementById("offreMembre")?.remove();
    if (retour && retour.isConnected) retour.focus();
    retour = null;
  }
  function ouvrir(html, titre) {
    const avant = retour || document.activeElement;
    fermer(); retour = avant;
    const d = document.createElement("div");
    d.id = "offreMembre"; d.className = "offre-ecran";
    d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", titre);
    d.innerHTML = `<div class="offre-carte">${html}</div>`;
    document.body.appendChild(d);
    d.querySelector("button, a")?.focus();
    return d;
  }

  function avantUtiliser(cle, p, o) {
    if (!Acc.user) {
      ouvrir(`<h2>Il te faut un compte</h2><p>Les offres sont pour les membres Cozy Spots. Le compte est gratuit.</p>
        <button class="btn primary wide" data-signin data-offre-fermer>Créer mon compte gratuit</button>
        <button class="btn ghost wide" data-offre-fermer>Plus tard</button>`, "Créer un compte");
      return;
    }
    ouvrir(`<h2>Tu es sur place ?</h2><p>Affiche cet écran au moment de payer et montre-le à la caisse de <b>${h(p.name)}</b>.</p>
      <button class="btn primary wide" data-offre-montrer="${h(cle)}">Montrer à la caisse</button>
      <button class="btn ghost wide" data-offre-fermer>Plus tard</button>`, "Utiliser l'offre");
  }
  function montrer(cle, p, o) {
    const me = SO().me;
    const d = ouvrir(`<div class="offre-bande" aria-hidden="true"></div>
      <p class="offre-titre">Membre Cozy Spots</p>
      ${me && me.handle ? `<p class="offre-pseudo">@${h(me.handle)}</p>` : ""}
      <div class="offre-texte"><b>${h(p.name)}</b><p>${h(o.text)}</p>${o.until ? `<small>Valable jusqu'au ${h(frDate(o.until))}</small>` : ""}</div>
      <p class="offre-heure"></p><p class="offre-jour"></p>
      <button class="btn wide" data-offre-fermer>Fermer</button>`, "Offre à montrer à la caisse");
    const tic = () => {
      const n = new Date();
      d.querySelector(".offre-heure").textContent = n.toLocaleTimeString("fr-FR");
      d.querySelector(".offre-jour").textContent = n.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    };
    tic(); horloge = setInterval(tic, 1000);
    compter(cle, p, "offre_utilisee");
  }
  function reserver(cle, p, o) {
    const r = lienResa(p); if (!r) return;
    ouvrir(`<h2>Réserver avec l'offre</h2><p>${r.tel ? "Au téléphone, dis simplement :" : "En réservant, ajoute ce message si une case le permet :"}</p>
      <p class="offre-phrase">${h(phrase(o))}</p>
      ${r.tel ? "" : `<button class="btn wide" data-offre-copier="${h(cle)}">Copier le message</button>`}
      <a class="btn primary wide" data-offre-partir="${h(cle)}" href="${h(r.href)}"${r.tel ? "" : ` target="_blank" rel="noopener"`}>${r.tel ? "Appeler" : "Continuer vers la réservation"}</a>
      <p class="muted small">Sur place, touche « Utiliser l'offre » au moment de payer.</p>
      <button class="btn ghost wide" data-offre-fermer>Annuler</button>`, "Réserver avec l'offre");
  }
  const phrase = (o) => `Je viens avec l'offre Cozy Spots : ${o.text}`;

  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-offre-resa],[data-offre-utiliser],[data-offre-montrer],[data-offre-copier],[data-offre-partir],[data-offre-fermer]");
    if (!t) return;
    if (t.hasAttribute("data-offre-fermer")) { fermer(); return; }
    const id = t.dataset.offreResa || t.dataset.offreUtiliser || t.dataset.offreMontrer || t.dataset.offreCopier || t.dataset.offrePartir;
    const { p, o } = vues.get(id) || {};
    if (!o || !valable(o)) { e.preventDefault(); fermer(); toast("Cette offre n'est plus disponible"); return; }
    if (t.dataset.offreResa) reserver(id, p, o);
    else if (t.dataset.offreUtiliser) avantUtiliser(id, p, o);
    else if (t.dataset.offreMontrer) montrer(id, p, o);
    else if (t.dataset.offrePartir) compter(id, p, "offre_reservee");
    else { try { await navigator.clipboard.writeText(phrase(o)); toast("Message copié"); } catch (x) { toast("Copie impossible : recopie le message à la main"); } }
  });
  // Échap ferme cet écran, pas la fiche en dessous.
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.getElementById("offreMembre")) { e.stopImmediatePropagation(); fermer(); } }, true);

  window.OffreMembre = { boutons };
})();
