/* Cozy Spots : signaler un contenu, bloquer un membre, aide et confidentialité.
   Exigé par l'App Store (règle 1.2, contenus entre membres) et par Google Play. Tables : supabase/moderation.sql.
   Les contenus signalés sont masqués tout de suite sur ce téléphone ; le propriétaire est prévenu par notification. */
(function () {
  const SITE = (window.GATE_CFG && window.GATE_CFG.link) || "https://tulliodisegni-art.github.io/The-good-food-list/";
  const CONTACT = "contact@officinadisegni.fr";
  const PAGES = { confidentialite: SITE + "confidentialite.html", cgu: SITE + "cgu.html", suppression: SITE + "supprimer-compte.html", mentions: SITE + "mentions-legales.html" };
  const KEY = "gfl.signales";
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const say = (m) => (typeof toast === "function" ? toast(m) : alert(m));
  const acc = () => (window.Account && window.Account.user ? window.Account : null);
  const redraw = () => { try { rebuild(); renderAll(); if (current && !document.getElementById("sheet").hidden) openSheet(current.id, true); } catch (e) {} };

  /* ---------- mots refusés avant publication (règle 1.2) ----------
     Petite liste d'insultes et de mots haineux évidents, en français et en anglais, comparée mot entier, sans
     accents ni majuscules (« canard », « dispute », « bâtard » le pain passent). Un filtre côté base suivra. */
  const REFUS = ["connard", "connards", "connar", "connars", "konnard", "konnards", "konnar", "connasse", "connasses", "conasse", "salope", "salopes", "salopard", "salaud", "salauds", "pute", "putes", "putain de ta", "fils de pute", "filsdepute", "fils2pute", "tagueule", "fdp", "ntm", "nique ta", "nique ton", "nique sa", "encule", "encules", "enculee", "enfoire", "trou du cul", "ta gueule", "pede", "pedes", "gouine", "gouines", "negre", "negres", "negresse", "bougnoule", "bougnoules", "youpin", "youpins", "youtre", "chinetoque", "chinetoques", "sale arabe", "sale juif", "sale juive", "sale noir", "sale noire",
    "fuck you", "fucker", "motherfucker", "asshole", "assholes", "bitch", "bitches", "cunt", "cunts", "whore", "slut", "nigger", "niggers", "nigga", "faggot", "faggots", "kike", "heil hitler"];
  const REFUS_RE = new RegExp(`(^|[^a-z])(${REFUS.map((x) => x.replace(/ /g, "[^a-z]+")).join("|")})(?![a-z])`);
  // 2e passage sur une version « tassée » : chiffres lus comme des lettres (c0nn4rd) et lettres répétées réduites (connaaard).
  const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s" };
  const tasse = (s) => s.replace(/[013457@$]/g, (c) => LEET[c]).replace(/([a-z])\1+/g, "$1");
  const REFUS_TASSE = new RegExp(`(^|[^a-z])(${REFUS.map((x) => tasse(x).replace(/ /g, "[^a-z]+")).join("|")})(?![a-z])`);
  // Lettres isolées recollées (« p.u.t.e », « f u c k »), seulement à partir de 3 à la suite.
  const recolle = (s) => s.replace(/(^|[^a-z0-9])([a-z](?:[\s.\-_*]+[a-z](?![a-z0-9])){2,})/g, (m, avant, suite) => avant + suite.replace(/[^a-z]/g, ""));
  // Mot coupé ou masqué (« conn.ard », « co nnard », « c*nnard ») : seulement les mots d'au moins 6 lettres, en mot entier.
  const COUPE = new RegExp(`(^|[^a-z])(${REFUS.filter((x) => x.length >= 6 && !x.includes(" ") && !x.startsWith("enfoir")) /* « en foire » est français */.map((x) => {
    const l = [...tasse(x)];
    return l.map((c, i) => (i === 0 || i === l.length - 1 ? `${c}+` : `(?:${c}|\\*)+`)).join("[.\\-_·•|+]*");
  }).join("|")})(?![a-z])`);
  // Insultes sans ambiguïté : refusées même collées à autre chose (« grosconnard »).
  const COLLE = /connar|konnar|conasse|connasse|konnasse|filsdepute|niquetamere|encule(?:dta|tamere)/;
  // Lettres cyrilliques et grecques qui ressemblent aux latines.
  const SOSIES = { а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", і: "i", ј: "j", ѕ: "s", ԁ: "d", ո: "n", α: "a", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x" };
  const normal = (texte) => String(texte || "").normalize("NFKD")
    .replace(/[\u0300-\u036f\u00ad\u034f\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufe00-\ufe0f\ufeff]/g, "")
    .toLowerCase().replace(/[^\x00-\x7f]/g, (c) => SOSIES[c] || c).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const propre = (texte) => {
    const t = normal(texte);
    // Espaces glissés dans le mot (« co nnard ») : seulement pour les insultes sans ambiguïté, sinon « ne gres » ou « youpi n oubliez » seraient refusés.
    if (COLLE.test(t) || COLLE.test(t.replace(/(^|[^a-z])([a-z]{1,3})[\s.\-_*·•|+]+(?=[a-z])/g, "$1$2"))) return false;
    // Le chiffre 1 se lit « i » ou « l » (encu1é) : on essaie les deux.
    return [t, recolle(t)].every((v) => !REFUS_RE.test(v) && !COUPE.test(v.replace(/[013457@$]/g, (c) => LEET[c])) && !REFUS_TASSE.test(tasse(v)) && !REFUS_TASSE.test(tasse(v.replace(/1/g, "l"))));
  };
  const MESSAGE_REFUS = "Ce texte contient un mot qui n'est pas accepté";
  // Vrai (et prévient) si l'un des textes est refusé.
  const refus = (...textes) => { if (textes.every(propre)) return false; say(MESSAGE_REFUS); return true; };

  /* ---------- signaler ---------- */
  const isHidden = (kind, id) => get(KEY, []).includes(kind + ":" + id);
  async function report(kind, target, label, targetUser, hide, bouton) {
    const a = acc();
    const masquer = () => { if (!hide) return; const l = get(KEY, []); l.push(kind + ":" + target); set(KEY, l);
      // Le profil signalé était ouvert : on le referme.
      if (kind === "membre" && document.querySelector(`[data-inf-panel="${target}"]`) && typeof closeSheet === "function") closeSheet();
      redraw(); };
    if (!a) { sansCompte(label || target, hide, masquer, bouton); return; }
    const reason = prompt(`Pourquoi signales-tu ${label ? "« " + label + " »" : "ce contenu"} ?\n(choquant, faux, spam, harcèlement, erreur sur la fiche…)`, "");
    if (reason === null) return;
    const { error } = await a.sb.from("gf_reports").insert({ kind, target: gfCoupe(target, 200), target_user: targetUser || null, label: gfCoupe(label, 200), reason: gfCoupe(reason.trim(), 1000) });
    if (error) { say(navigator.onLine ? `Signalement non envoyé : écris-nous à ${CONTACT}` : PAS_CONNEXION); return; }
    masquer();
    say(hide ? "Merci, c'est signalé. Nous regardons sous 24 h, et ce contenu est masqué pour toi." : "Merci, c'est signalé. Nous regardons sous 24 h.");
  }

  // Sans compte : un e-mail prêt à partir. Comme pour « Corriger ou retirer », l'adresse reste affichée et le texte est
  // copié, sinon sans appli d'e-mail le bouton semblait mort.
  async function sansCompte(quoi, hide, masquer, bouton) {
    const sujet = "Signalement Cozy Spots", corps = `Contenu signalé : ${quoi}\nRaison : `;
    let copie = false;
    try { await navigator.clipboard.writeText(`À : ${CONTACT}\nObjet : ${sujet}\n\n${corps}`); copie = true; } catch (e) {}
    masquer();
    if (hide) say("Masqué chez toi. Envoie l'e-mail pour qu'on le retire pour tous.");
    const note = document.createElement("span");
    note.className = "note mail-note sig-note"; note.setAttribute("role", "status"); note.style.display = "block";
    note.textContent = copie ? `Aucun e-mail ne s'ouvre ? Le texte est copié : colle-le dans un message à ${CONTACT}.` : `Aucun e-mail ne s'ouvre ? Écris à ${CONTACT} avec le nom du contenu.`;
    // Le contenu masqué a disparu avec son bouton : le message va en bas de la fiche ou de la page.
    const ou = bouton && bouton.isConnected ? bouton.parentNode : document.querySelector("#sheet:not([hidden])") || document.querySelector("#home");
    if (ou) { ou.querySelector(".sig-note")?.remove(); ou.appendChild(note); note.scrollIntoView({ block: "nearest" }); }
    location.href = `mailto:${CONTACT}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
  }

  /* ---------- bloquer ---------- */
  // Membres que j'ai bloqués, gardés en mémoire pour les écarter de « Trouver un ami » et des influenceurs (social.js).
  const bloques = new Set();
  const isBlocked = (uid) => bloques.has(uid);
  (async () => {
    try {
      if (!window.Account) return; await window.Account.ready; const a = acc(); if (!a) return;
      const { data } = await a.sb.from("gf_blocks").select("blocked"); (data || []).forEach((r) => bloques.add(r.blocked));
    } catch (e) {}
  })();
  async function block(uid, name) {
    const a = acc(); if (!a || !uid) return;
    if (!confirm(`Bloquer ${name} ?\n\nVous ne vous suivrez plus : ${name} ne verra plus tes adresses, tu ne verras plus les siennes, et il ou elle ne pourra plus te demander de te suivre. Tu pourras le débloquer dans les Réglages.`)) return;
    const { error } = await a.sb.rpc("gf_block", { p_user: uid });
    if (error) { say(/liste de base/.test(error.message) ? "La liste de base ne peut pas être bloquée." : navigator.onLine ? "Blocage impossible. Réessaie dans un moment." : PAS_CONNEXION); return; }
    bloques.add(uid);
    say(`${gfNomCourt(name)} est bloqué`);
    if (window.Social && window.Social.reload) window.Social.reload();
    if (document.querySelector("[data-help]")) fillBlocked();
  }
  async function fillBlocked() {
    const box = document.querySelector("[data-blocked-list]"), a = acc(); if (!box || !a) return;
    const { data: rows, error } = await a.sb.from("gf_blocks").select("blocked");
    if (error) { box.innerHTML = ""; return; }
    if (!rows || !rows.length) { box.innerHTML = `<li><span class="muted small">Aucun membre bloqué.</span></li>`; return; }
    const ids = rows.map((r) => r.blocked);
    const { data: profs } = await a.sb.from("gf_profiles").select("user_id,handle,name").in("user_id", ids);
    const nom = (id) => { const p = (profs || []).find((x) => x.user_id === id); return p ? p.name || "@" + p.handle : "Membre"; };
    box.innerHTML = ids.map((id) => `<li><span>${h(nom(id))}</span><button class="btn ghost small" data-mod-unblock="${h(id)}">Débloquer</button></li>`).join("");
  }

  /* ---------- Réglages : aide, documents, IA, membres bloqués ---------- */
  const sansMesure = () => { try { return localStorage.getItem("gfl.sansMesure") === "1"; } catch (e) { return false; } };
  function helpHtml() {
    const ai = get("gfl.aiOk", false);
    setTimeout(fillBlocked, 0);
    return `<section class="block" data-help><h3>Aide et confidentialité</h3>
      <p class="muted small">Une question, un problème, un contenu à signaler : <a href="mailto:${CONTACT}">${CONTACT}</a></p>
      <div class="row-actions"><a class="btn ghost small" href="${PAGES.confidentialite}" target="_blank" rel="noopener">Confidentialité</a>
        <a class="btn ghost small" href="${PAGES.cgu}" target="_blank" rel="noopener">Conditions d'utilisation</a>
        <a class="btn ghost small" href="${PAGES.mentions}" target="_blank" rel="noopener">Mentions légales</a></div>
      <h4>Lecture par l'IA</h4>
      <p class="muted small">${ai ? "Autorisée" : "Pas autorisée"} : pour lire une capture, réécrire ton avis ou compléter une fiche, Cozy Spots envoie ce que tu lui confies (captures d'écran, lien, texte de ton avis, et le nom et l'adresse des lieux que tu ajoutes, pour compléter leur fiche) à un service d'IA (Google Gemini ou Anthropic Claude). Rien ne part sans ton accord.</p>
      <div class="row-actions"><button class="btn small" data-mod-ai="${ai ? "0" : "1"}">${ai ? "Retirer mon accord" : "Autoriser"}</button></div>
      <h4>Mesure d'audience</h4>
      <p class="muted small">${sansMesure() ? "Coupée : rien n'est compté sur ce téléphone." : "Anonyme : elle sert à voir quelles parties de l'appli servent et à repérer les pannes. Ni nom, ni e-mail, ni publicité."}</p>
      <div class="row-actions"><button class="btn small" data-mod-mesure="${sansMesure() ? "1" : "0"}">${sansMesure() ? "Réactiver" : "Couper la mesure d'audience"}</button></div>
      ${acc() ? `<h4>Membres bloqués</h4><ul class="social-list" data-blocked-list><li><span class="muted small">Chargement…</span></li></ul>` : ""}
    </section>`;
  }

  // Petits boutons « Signaler » et « Bloquer » glissés dans les fiches et les listes d'amis.
  const reportBtn = (kind, target, label, uid, hide) =>
    `<button class="linkish small mod-report" data-mod-report="${h(kind)}" data-target="${h(target)}" data-label="${h(label)}"${uid ? ` data-uid="${h(uid)}"` : ""}${hide ? " data-hide" : ""}>Signaler</button>`;
  const blockBtn = (uid, name) => `<button class="linkish small mod-block" data-mod-block="${h(uid)}" data-name="${h(name)}">Bloquer</button>`;

  const st = document.createElement("style");
  st.textContent = `.mod-report,.mod-block{opacity:.7;margin-left:6px}.mod-report:hover,.mod-block:hover{opacity:1}
.sheet-report{display:block;margin:14px auto 0;text-align:center}[data-help] h4{margin:12px 0 4px;font-size:.9375rem}`;
  document.head.appendChild(st);

  document.addEventListener("click", (e) => {
    // « Enregistrer mon avis » : on arrête avant app.js si le commentaire est refusé (social.js ne l'envoie pas non plus).
    if (e.target.closest("[data-avis-save]") && refus((document.getElementById("comment") || {}).value)) { e.preventDefault(); e.stopPropagation(); return; }
    const r = e.target.closest("[data-mod-report]");
    if (r) { e.preventDefault(); e.stopPropagation(); report(r.dataset.modReport, r.dataset.target, r.dataset.label, r.dataset.uid, r.hasAttribute("data-hide"), r); return; }
    const b = e.target.closest("[data-mod-block]");
    if (b) { e.preventDefault(); e.stopPropagation(); block(b.dataset.modBlock, b.dataset.name || "ce membre"); return; }
    const u = e.target.closest("[data-mod-unblock]");
    if (u && acc()) { acc().sb.from("gf_blocks").delete().eq("blocker", acc().user.id).eq("blocked", u.dataset.modUnblock).then(() => { bloques.delete(u.dataset.modUnblock); say("Membre débloqué"); fillBlocked(); }); return; }
    const me = e.target.closest("[data-mod-mesure]");
    if (me) {
      const oui = me.dataset.modMesure === "1";
      try { if (oui) localStorage.removeItem("gfl.sansMesure"); else localStorage.setItem("gfl.sansMesure", "1"); } catch (x) {}
      // Coupée tout de suite ; réactivée, elle repart à la prochaine ouverture.
      if (!oui) { window.mesure = function () {}; try { window.posthog && window.posthog.opt_out_capturing && window.posthog.opt_out_capturing(); } catch (x) {} }
      say(oui ? "Mesure d'audience réactivée à la prochaine ouverture" : "Mesure d'audience coupée");
      if (typeof openSettings === "function") openSettings();
      return;
    }
    const ai = e.target.closest("[data-mod-ai]");
    if (ai) { set("gfl.aiOk", ai.dataset.modAi === "1"); say(ai.dataset.modAi === "1" ? "Lecture par l'IA autorisée" : "Accord retiré : plus rien n'est envoyé à l'IA"); if (typeof openSettings === "function") openSettings(); }
  }, true);

  window.Moderation = { CONTACT, PAGES, propre, refus, MESSAGE_REFUS, isHidden, isBlocked, report, block, reportBtn, blockBtn, helpHtml };
})();
