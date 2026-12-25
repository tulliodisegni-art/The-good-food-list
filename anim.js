/* Cozy Spots : quatre petites animations (styles dans anim.css).
   Chargé après les autres scripts ; il ne touche ni aux données ni aux actions des boutons.
   Si le téléphone demande de réduire les animations, rien ne change par rapport à avant. */
(function () {
  "use strict";
  const calme = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- 1. Maintenir pour supprimer ----------
     Au doigt (ou à la souris) : il faut garder appuyé 0,8 s. Avec VoiceOver / TalkBack ou au clavier (clic sans
     pointeur), le bouton garde son ancien fonctionnement, confirmations comprises. */
  const SUPPR = "[data-remove], [data-del], [data-coll-del], [data-delete-account], #cpt-del";
  const AIDE = "Maintenir pour supprimer", DUREE = 800;
  // « Masquer » n'efface rien : on le laisse tel quel.
  const aTenir = (el) => {
    if (!el) return false;
    if (el.gfTenir === undefined) el.gfTenir = !(el.hasAttribute("data-remove") && el.textContent.trim() === "Masquer");
    return el.gfTenir;
  };
  const cible = (e) => { const el = e.target.closest && e.target.closest(SUPPR); return aTenir(el) ? el : null; };

  let appui = null, touche = null, avaler = 0;
  function lacher() {
    if (avaler === Infinity) avaler = Date.now() + 500; // le « clic » qui suit le doigt levé ne doit rien faire
    if (!appui) return;
    clearTimeout(appui.minuteur);
    appui.el.classList.remove("plein");
    appui = null;
  }
  function accompli() {
    const el = appui.el;
    avaler = Infinity;
    appui = null;
    el.classList.remove("plein");
    if (!el.isConnected || !el.getClientRects().length) return;
    // Le maintien vaut le deuxième toucher de « Touche encore pour confirmer ». Les autres questions restent posées.
    if (el.hasAttribute("data-remove") || el.hasAttribute("data-coll-del")) el.dataset.confirm = "1";
    el.click();
  }
  document.addEventListener("pointerdown", (e) => {
    avaler = 0; touche = null;
    lacher();
    if (calme.matches || !e.isPrimary || e.button > 0) return;
    const el = cible(e);
    if (!el || el.disabled) return;
    touche = el;
    el.classList.add("maintien");
    void el.offsetWidth; // la jauge part de zéro
    el.classList.add("plein");
    appui = { el, x: e.clientX, y: e.clientY, minuteur: setTimeout(accompli, DUREE) };
  }, true);
  document.addEventListener("pointermove", (e) => {
    if (appui && Math.hypot(e.clientX - appui.x, e.clientY - appui.y) > 12) lacher();
  }, true);
  for (const t of ["pointerup", "pointercancel", "scroll"]) document.addEventListener(t, lacher, { capture: true, passive: true });
  window.addEventListener("blur", lacher);
  document.addEventListener("contextmenu", (e) => { if (!calme.matches && cible(e)) e.preventDefault(); }, true);
  window.addEventListener("click", (e) => {
    // Clic sans pointeur (lecteur d'écran, clavier, programme) : rien ne change.
    if (calme.matches || e.detail === 0 || e.pointerType === "") return;
    const el = cible(e);
    if (Date.now() < avaler || (el && el === touche)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  function aider() {
    if (calme.matches) return;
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
