/* Cozy Spots : quatre petites animations (styles dans anim.css).
   Chargé après les autres scripts ; il ne touche ni aux données ni aux actions des boutons.
   Si le téléphone demande de réduire les animations, rien ne change par rapport à avant. */
(function () {
  "use strict";
  const calme = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- 1. Maintenir pour supprimer ----------
     Au doigt seulement : garder appuyé 0,8 s remplit la jauge puis fait le même clic qu'un toucher (confirmations gardées). Un toucher plus court fait exactement comme avant
     (confirmations comprises), donc rien n'est jamais bloqué. Souris, clavier et lecteur d'écran : rien ne change.
     La suppression du compte n'est pas concernée. */
  const SUPPR = "[data-remove], [data-del], [data-coll-del]";
  const AIDE = "ou maintiens pour supprimer", DUREE = 800;
  // « Masquer » n'efface rien : on le laisse tel quel.
  const aTenir = (el) => {
    if (!el) return false;
    if (el.gfTenir === undefined) el.gfTenir = !(el.hasAttribute("data-remove") && el.textContent.trim() === "Masquer");
    return el.gfTenir;
  };
  const cible = (e) => { const el = e.target.closest && e.target.closest(SUPPR); return aTenir(el) ? el : null; };

  let appui = null;
  const vider = (a) => { clearTimeout(a.minuteur); a.el.classList.remove("plein"); };
  function annuler() { if (appui) { appui.annule = true; vider(appui); } }
  function accompli() {
    const el = appui.el;
    appui.fait = true;
    el.classList.remove("plein");
    if (!el.isConnected || !el.getClientRects().length) return;
    // Le maintien ne remplace jamais une confirmation : il fait le même clic qu'un toucher, donc
    // « Touche encore pour confirmer » s'affiche comme avant (défaut trouvé au tour 9 de Jobolino).
    el.click();
  }
  function bouge(e) {
    const d = e.touches[0];
    if (appui && !appui.fait && (e.touches.length > 1 || Math.hypot(d.clientX - appui.x, d.clientY - appui.y) > 10)) annuler();
  }
  // Doigt levé : le « clic » du téléphone est toujours retenu (après un appui d'environ 0,5 s il n'arrive pas, avant il
  // arriverait en double) et, pour un toucher court, c'est nous qui le faisons, une seule fois.
  function leve(e) {
    const a = appui;
    if (!a) return;
    finir();
    const retenu = e.cancelable;
    if (retenu) e.preventDefault();
    if (e.type === "touchend" && retenu && !a.annule && !a.fait && a.el.isConnected) a.el.click();
  }
  // Écouté sur le bouton lui-même : la fin du toucher lui arrive même s'il a été retiré de la page entre-temps.
  const ECOUTES = [["touchmove", bouge], ["touchend", leve], ["touchcancel", leve]];
  function finir() {
    if (!appui) return;
    vider(appui);
    for (const [t, f] of ECOUTES) appui.el.removeEventListener(t, f);
    appui = null;
  }
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length > 1) return annuler();
    finir();
    if (calme.matches) return;
    const el = cible(e);
    if (!el || el.disabled) return;
    el.classList.add("maintien");
    void el.offsetWidth; // la jauge part de zéro
    el.classList.add("plein");
    const d = e.touches[0];
    appui = { el, x: d.clientX, y: d.clientY, minuteur: setTimeout(accompli, DUREE) };
    for (const [t, f] of ECOUTES) el.addEventListener(t, f, { passive: false });
  }, { capture: true, passive: true });
  // La page (ou la liste autour du bouton) défile : ce n'est pas un appui.
  document.addEventListener("scroll", (e) => { if (appui && !appui.fait && e.target.contains(appui.el)) annuler(); }, { capture: true, passive: true });
  window.addEventListener("blur", annuler);
  // Pas de menu « appui long » pendant qu'on maintient (le clic droit à la souris reste normal).
  document.addEventListener("contextmenu", (e) => { if (appui) e.preventDefault(); }, true);

  function aider() {
    if (calme.matches || !window.matchMedia("(pointer: coarse)").matches) return;
    for (const el of document.querySelectorAll(SUPPR)) {
      if (el.title === AIDE || !aTenir(el)) continue;
      el.title = AIDE;
      el.setAttribute("aria-description", AIDE); // sans remplacer le nom du bouton, qui change à la confirmation
      el.classList.add("maintien");
    }
  }
  new MutationObserver(aider).observe(document.body, { childList: true, subtree: true });
  aider();

  /* ---------- 2. Le cœur « Envie » se remplit comme un verre ---------- */
  const VAGUE = '<svg viewBox="0 0 48 28" aria-hidden="true"><path d="M0 3Q6 0 12 3T24 3T36 3T48 3V28H0Z"/></svg>';
  // Écouté sur le document : la fiche a déjà été redessinée par app.js, le nouveau bouton est là.
  document.addEventListener("click", (e) => {
    const avant = e.target.closest && e.target.closest("[data-want]");
    if (!avant || calme.matches) return;
    const btn = document.querySelector("#sheet .want-btn");
    if (!btn || btn === avant) return;
    const coeur = btn.querySelector("svg");
    const plein = btn.classList.contains("on");
    const c = coeur.getBoundingClientRect(), b = btn.getBoundingClientRect();
    const verre = document.createElement("span");
    verre.className = "coeur-verre " + (plein ? "monte" : "vide");
    verre.setAttribute("aria-hidden", "true");
    verre.innerHTML = VAGUE;
    btn.classList.remove("pop");
    btn.classList.add("verre");
    verre.style.left = `${(c.left + c.right) / 2 - b.left - btn.clientLeft - 12}px`;
    verre.style.top = `${(c.top + c.bottom) / 2 - b.top - btn.clientTop - 12}px`;
    btn.appendChild(verre);
    const finir = () => { verre.remove(); btn.classList.remove("verre"); };
    verre.firstChild.addEventListener("animationend", finir, { once: true });
    setTimeout(finir, 900);
  });

  /* ---------- 4. La pastille de l'onglet actif glisse ----------
     (3, la barre de progression, est entièrement dans anim.css.) */
  const nav = document.querySelector(".tabs");
  if (!nav) return;
  const pastille = document.createElement("span");
  pastille.className = "pastille";
  pastille.setAttribute("aria-hidden", "true");
  pastille.innerHTML = "<i></i><i></i><i></i>";
  const [gauche, milieu, droite] = pastille.children;
  let pos = null, image = 0;

  // Deux bouts ronds et un milieu étiré : des arrondis qui ne se déforment pas, avec seulement transform.
  function dessiner(g, d, haut, h) {
    const r = h / 2;
    for (const [el, w, rayon] of [[gauche, r, `${r}px 0 0 ${r}px`], [milieu, 100, "0"], [droite, r, `0 ${r}px ${r}px 0`]]) {
      el.style.width = `${w}px`; el.style.height = `${h}px`; el.style.borderRadius = rayon;
    }
    gauche.style.transform = `translate(${g}px, ${haut}px)`;
    droite.style.transform = `translate(${d - r}px, ${haut}px)`;
    milieu.style.transform = `translate(${g + r - 0.5}px, ${haut}px) scaleX(${Math.max(0, d - g - h + 1) / 100})`;
    pos = { g, d };
  }
  // Arrivée avec un léger dépassement.
  const elastique = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2);
  function placer(glisse) {
    const a = nav.querySelector("a.on");
    pastille.hidden = !a || calme.matches;
    if (pastille.hidden || !a.offsetWidth) { pos = null; return; }
    const g = a.offsetLeft + 3, d = a.offsetLeft + a.offsetWidth - 3, h = a.offsetHeight - 8, haut = a.offsetTop + 4;
    cancelAnimationFrame(image);
    if (!glisse || !pos) return dessiner(g, d, haut, h);
    const de = pos, versDroite = g > de.g;
    let t0 = 0;
    const pas = (t) => {
      if (!t0) t0 = t;
      const p = (t - t0) / 460;
      // Le bord avant part tout de suite, le bord arrière le rattrape.
      const avant = elastique(p / 0.75), arriere = elastique((p - 0.2) / 0.8);
      dessiner(de.g + (g - de.g) * (versDroite ? arriere : avant), de.d + (d - de.d) * (versDroite ? avant : arriere), haut, h);
      if (p < 1) image = requestAnimationFrame(pas);
    };
    image = requestAnimationFrame(pas);
  }
  nav.prepend(pastille);
  nav.classList.add("a-pastille");
  let actif = nav.querySelector("a.on");
  new MutationObserver(() => {
    const a = nav.querySelector("a.on");
    if (a === actif) return;
    actif = a;
    placer(true);
  }).observe(nav, { subtree: true, attributes: true, attributeFilter: ["class"] });
  if (window.ResizeObserver) new ResizeObserver(() => placer(false)).observe(nav);
  else window.addEventListener("resize", () => placer(false));
  calme.addEventListener && calme.addEventListener("change", () => placer(false));
  placer(false);
})();
