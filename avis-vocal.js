// Cozy Spots : dicter son avis à voix haute, puis le faire ranger par l'IA.
// - Le micro utilise la dictée gratuite du téléphone (Web Speech API de Safari / Chrome). Si elle n'existe pas
//   (appli des stores, vieux navigateur), on ouvre le clavier : son bouton micro fait la même chose.
// - Ensuite l'IA de l'appli (fonction « ia » de Supabase, gratuite) range l'avis en rubriques :
//   plats à prendre, ambiance, service, à savoir. Le texte rangé reste un simple commentaire, avec une rubrique
//   par ligne : il se partage avec les amis comme avant, et s'affiche en carte bien rangée.
(function () {
  const RUBS = [
    ["plats", "Plats à prendre", "🍽️"],
    ["ambiance", "Ambiance", "✨"],
    ["service", "Service", "🤝"],
    ["autre", "À savoir", "📝"],
  ];
  const LABELS = RUBS.map((r) => r[1]);
  const RE = new RegExp(`^\\s*(${LABELS.join("|")})\\s*:\\s*(.*)$`, "i");
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Sur iPhone / iPad, la reconnaissance vocale de Safari est lente, coupe en plein milieu et répète des mots
  // (surtout depuis l'écran d'accueil). La dictée du clavier d'Apple, elle, est rapide et fiable : on l'utilise.
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const SR = IOS ? null : (window.SpeechRecognition || window.webkitSpeechRecognition);
  const canTidy = () => !(window.gfStoreMember && window.gfStoreMember()) && typeof AVIS !== "undefined" && !!AVIS.url && typeof aiAsk === "function";
  const prev = {}; // texte d'avant le rangement, pour « Revenir à mon texte »
  let rec = null, recBase = "", recText = "", recId = null, editing = null;

  // Un avis est « rangé » si au moins deux lignes commencent par une rubrique.
  function parse(text) {
    if (!text) return null;
    const out = [];
    for (const line of String(text).split(/\n+/)) {
      const m = line.match(RE);
      if (m && m[2].trim()) { const i = LABELS.findIndex((l) => l.toLowerCase() === m[1].toLowerCase()); out.push([RUBS[i], m[2].trim()]); }
      else if (line.trim() && out.length) out[out.length - 1][1] += " " + line.trim();
      else if (line.trim()) return null;
    }
    return out.length >= 2 ? out : null;
  }
  function cardHtml(text, max) {
    const rows = parse(text);
    if (!rows) return "";
    return `<div class="av-card">${rows.map(([[k, l, ic], t]) => `<div class="av-row av-${k}"><span class="av-ic" aria-hidden="true">${ic}</span><div><b>${h(l)}</b><p>${h(max ? t.slice(0, max) : t)}</p></div></div>`).join("")}</div>`;
  }
  // Pour la ligne d'un ami (fiche) : carte rangée si l'avis l'est, sinon la citation habituelle.
  function friendHtml(text) { return cardHtml(text, 280) || (text ? `<q>${h(String(text).slice(0, 280))}</q>` : ""); }
  // Pour le fil d'accueil : une seule ligne courte.
  function oneLine(text) { const rows = parse(text); return rows ? rows.map(([[, , ic], t]) => `${ic} ${t}`).join(" · ") : String(text || ""); }

  // Dans « Mon avis » de la fiche : la carte rangée (si l'avis l'est) et les boutons.
  function sheetHtml(p) {
    const rows = parse(p.comment);
    const tidy = canTidy();
    return `${rows && editing !== p.id ? `${cardHtml(p.comment)}` : ""}
      <div class="av-tools">
        <button type="button" class="av-btn av-mic" data-av-mic><span class="av-dot" aria-hidden="true"></span><span class="av-lbl">🎙️ Dicter mon avis</span></button>
        ${tidy && p.comment && !rows ? `<button type="button" class="av-btn" data-av-tidy>✨ Ranger mon avis</button>` : ""}
        ${rows && editing !== p.id ? `<button type="button" class="av-btn" data-av-edit>Modifier</button>` : ""}
        ${prev[p.id] != null ? `<button type="button" class="av-btn ghost" data-av-undo>Revenir à mon texte</button>` : ""}
      </div>
      <p class="av-hint muted small" id="avHint" hidden></p>`;
  }
  // Le champ texte est caché quand l'avis est rangé (on le rouvre avec « Modifier »).
  const hideField = (p) => !!parse(p.comment) && editing !== p.id;

  const field = () => document.getElementById("comment");
  const hint = (t) => { const el = document.getElementById("avHint"); if (el) { el.hidden = !t; el.textContent = t || ""; } };
  function saveNow(id, patch) { setEdit(id, patch); current = S.places.find((x) => x.id === id) || current; }
  const reopen = (id) => { if (current && current.id === id) openSheet(id, true); };

  function stopRec() { if (rec) { try { rec.stop(); } catch (e) { /* déjà arrêté */ } } }
  function micUi(on) {
    const b = document.querySelector("[data-av-mic]");
    if (!b) return;
    b.classList.toggle("on", on);
    b.querySelector(".av-lbl").textContent = on ? "Arrêter la dictée" : "🎙️ Dicter mon avis";
  }
  function keyboardFallback(msg) {
    const f = field();
    if (f) {
      f.hidden = false;
      if (f.value.trim() && !/\n$/.test(f.value)) f.value += "\n";
      f.focus(); try { f.setSelectionRange(f.value.length, f.value.length); } catch (e) { /* rien */ }
      f.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    hint(msg || `Touche le micro 🎤 en bas du clavier et parle : le texte s'écrit tout seul.${canTidy() ? " Ensuite, « ✨ Ranger mon avis » le met au propre." : ""}`);
  }
  function startRec() {
    if (!current) return;
    if (!SR) { keyboardFallback(); return; }
    const id = current.id, f = field();
    if (f) f.hidden = false;
    recId = id; recBase = (f ? f.value : current.comment || "").trim(); recText = "";
    rec = new SR();
    rec.lang = "fr-FR"; rec.continuous = true; rec.interimResults = true;
    let failed = false;
    rec.onresult = (ev) => {
      // On relit tous les résultats à chaque fois (au lieu de les additionner) : pas de mots répétés.
      const parts = [];
      for (let i = 0; i < ev.results.length; i++) { const t = ev.results[i][0].transcript.trim(); if (t) parts.push(t); }
      recText = parts.join(" ").replace(/\s+/g, " ").trim();
      const el = field();
      if (el && current && current.id === id) el.value = (recBase ? recBase + "\n" : "") + recText;
    };
    rec.onerror = (ev) => {
      failed = true;
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") keyboardFallback("Le micro n'est pas autorisé ici. Touche le micro 🎤 du clavier pour dicter.");
      else if (ev.error === "no-speech") hint("Je n'ai rien entendu, réessaie en parlant près du téléphone.");
      else if (ev.error !== "aborted") hint("La dictée s'est arrêtée (" + ev.error + "). Tu peux aussi utiliser le micro 🎤 du clavier.");
    };
    rec.onend = () => {
      rec = null; micUi(false);
      const said = recText.trim();
      if (!said) { if (!failed) hint(""); return; }
      const text = ((recBase ? recBase + "\n" : "") + said).slice(0, 2000);
      saveNow(id, { comment: text });
      if (canTidy() && text.length >= 25) tidy(id, text);
      else { hint(canTidy() ? "" : "Avis enregistré."); reopen(id); }
    };
    try { rec.start(); micUi(true); hint("Je t'écoute… dis ce que tu as pris, l'ambiance, le service. Touche « Arrêter » quand tu as fini."); }
    catch (e) { rec = null; keyboardFallback(); }
  }

  function prompt(text) {
    return `Voici l'avis d'une personne sur un restaurant ou un lieu, dicté à voix haute (transcription automatique, il peut y avoir des fautes de reconnaissance vocale).
Range-le en un résumé propre, en français, à la première personne, fidèle à ce qu'elle dit : n'invente rien, ne rajoute aucun plat ni aucune opinion. Corrige les mots mal reconnus seulement si c'est évident (noms de plats).
Réponds UNIQUEMENT avec ce JSON, sans texte autour :
{"plats": "les plats à prendre (ou à éviter), en une ou deux phrases courtes", "ambiance": "l'ambiance, le cadre, avec qui y aller", "service": "le service, l'accueil, l'attente", "autre": "le reste utile : prix, réservation, conseils ; sinon vide", "commander": "liste très courte des plats recommandés, séparés par des virgules, sinon vide"}
Laisse une rubrique vide ("") si la personne n'en parle pas. Chaque rubrique fait au plus 200 caractères.

Avis :
"""${text.slice(0, 2000)}"""`;
  }
  async function tidy(id, text) {
    if (!canTidy() || !text) return;
    if (typeof aiConsent === "function" && !aiConsent()) { reopen(id); return; }
    hint("✨ Je range ton avis… (ton texte est déjà enregistré)");
    document.querySelectorAll("[data-av-tidy],[data-av-mic]").forEach((b) => (b.disabled = true));
    try {
      // L'IA gratuite répond parfois lentement : au-delà de 20 s, on garde le texte tel quel.
      const out = await Promise.race([aiAsk(prompt(text), [], false), new Promise((_, no) => setTimeout(() => no(Object.assign(new Error("lent"), { slow: true })), 20000))]);
      const m = String(out).match(/\{[\s\S]*\}/);
      const j = m ? JSON.parse(m[0]) : null;
      if (!j) throw new Error("réponse illisible");
      const clean = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 300);
      const lines = RUBS.map(([k, l]) => (clean(j[k]) ? `${l} : ${clean(j[k])}` : "")).filter(Boolean);
      if (lines.length < 2) { hint("Ton avis est déjà court : je le laisse tel quel."); reopen(id); return; }
      prev[id] = text;
      const p = S.places.find((x) => x.id === id) || {};
      const patch = { comment: lines.join("\n").slice(0, 1000) };
      if (!p.toOrder && clean(j.commander)) patch.toOrder = clean(j.commander).slice(0, 120);
      editing = null;
      saveNow(id, patch);
      reopen(id);
      toast("Avis rangé ✨");
    } catch (e) {
      hint(e && e.slow ? "Le rangement prend trop de temps : ton avis est enregistré tel quel. Tu pourras réessayer plus tard."
        : typeof aiError === "function" ? aiError(e).replace("La lecture", "Le rangement") : "Le rangement a échoué, réessaie.");
      document.querySelectorAll("[data-av-tidy],[data-av-mic]").forEach((b) => (b.disabled = false));
    }
  }

  document.getElementById("sheet").addEventListener("click", (e) => {
    const t = e.target.closest("[data-av-mic],[data-av-tidy],[data-av-edit],[data-av-undo]");
    if (!t || !current) return;
    const id = current.id;
    if (t.hasAttribute("data-av-mic")) { if (rec) stopRec(); else startRec(); return; }
    if (t.hasAttribute("data-av-tidy")) { const f = field(); tidy(id, (f ? f.value : current.comment || "").trim()); return; }
    if (t.hasAttribute("data-av-edit")) { editing = id; reopen(id); setTimeout(() => { const f = field(); if (f) f.focus(); }, 50); return; }
    if (t.hasAttribute("data-av-undo")) { const old = prev[id]; delete prev[id]; editing = null; saveNow(id, { comment: old }); reopen(id); }
  });
  // Fermer la fiche ou en ouvrir une autre arrête la dictée en cours.
  const sheetEl = document.getElementById("sheet");
  new MutationObserver(() => { if (rec && (!current || current.id !== recId || !field())) { try { rec.abort(); } catch (e) { /* rien */ } rec = null; } })
    .observe(sheetEl, { childList: true, subtree: false });

  window.AvisVocal = { sheetHtml, hideField, cardHtml, friendHtml, oneLine, parse };
})();
