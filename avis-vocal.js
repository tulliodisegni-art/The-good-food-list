// Cozy Spots : dicter son avis à voix haute, puis le faire ranger par l'IA.
// - Android / ordinateur : la dictée du navigateur (Web Speech API). iPhone : on enregistre la voix et l'IA l'écrit.
//   Sans IA (membres de l'appli des stores) ou sans micro, on ouvre le clavier : son bouton micro fait la même chose.
// - Ensuite l'IA de l'appli (fonction « ia » de Supabase, gratuite) range l'avis en rubriques :
//   plats à prendre, ambiance, service, à savoir. Le texte rangé reste un simple commentaire, avec une rubrique
//   par ligne : il se partage avec les amis comme avant, et s'affiche en carte bien rangée.
(function () {
  const RUBS = [
    ["plats", "Plats à prendre", "🍽️"],
    ["ambiance", "Ambiance", "🕯️"],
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
  // Sur iPhone (et partout où la reconnaissance du navigateur manque), le bouton enregistre vraiment la voix :
  // l'enregistrement part à l'IA de l'appli, qui l'écrit et le range en une fois. Il faut l'IA (pas pour les membres de l'appli des stores).
  const CAN_REC = !window.GF_NATIVE && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && (window.AudioContext || window.webkitAudioContext));
  const MAX_S = 90;
  let mr = null, mrStream = null, mrTimer = 0, mrT0 = 0, mrId = null, mrChunks = [], mrCancel = false;
  // « Réécrire » : pour tout le monde, appli des stores comprise (compte Gemini payant depuis le 16/12/2026 :
  // les textes ne servent pas à entraîner l'IA). La lecture d'une capture, elle, reste réservée au propriétaire dans l'appli.
  const canTidy = () => typeof AVIS !== "undefined" && !!AVIS.url && typeof aiAsk === "function";
  // Texte d'avant le rangement (« commentAvant », gardé avec le brouillon), pour « Revenir à mon texte » même après
  // avoir fermé la fiche. Il ne sert que tant que le brouillon n'est pas enregistré.
  const avant = (id) => { const p = S.places.find((x) => x.id === id); return p && p.commentDraft != null ? p.commentAvant ?? null : null; };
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
    const rows = parse(avisTexte(p));
    const tidy = canTidy();
    return `${rows && editing !== p.id ? `${cardHtml(avisTexte(p))}` : ""}
      <div class="av-tools">
        ${tidy ? `<button type="button" class="av-btn av-rewrite" data-av-tidy${avisTexte(p).trim().length >= 8 ? "" : " hidden"}>Réécrire</button>` : ""}
        ${rows && editing !== p.id ? `<button type="button" class="av-btn" data-av-edit>Modifier</button>` : ""}
        ${avant(p.id) != null ? `<button type="button" class="av-btn ghost" data-av-undo>Revenir à mon texte</button>` : ""}
      </div>
      <p class="av-hint muted small" id="avHint" hidden></p>`;
  }
  // Le champ texte est caché quand l'avis est rangé (on le rouvre avec « Modifier »).
  const hideField = (p) => !!parse(avisTexte(p)) && editing !== p.id;

  const field = () => document.getElementById("comment");
  const hint = (t) => { const el = document.getElementById("avHint"); if (el) { el.hidden = !t; el.textContent = t || ""; } };
  // Dictée et « Réécrire » écrivent un brouillon : rien ne part aux amis sans « Enregistrer mon avis ».
  // La fiche a pu être fermée pendant l'attente : on enregistre, sans la remettre comme fiche en cours (elle se rouvrait).
  function saveNow(id, patch) {
    if ("comment" in patch) { const { comment, ...reste } = patch, p = S.places.find((x) => x.id === id) || {}; patch = { ...reste, commentDraft: comment === (p.comment || "") ? null : comment }; }
    setEdit(id, patch); if (current && current.id === id) current = S.places.find((x) => x.id === id) || current;
  }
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
    hint(msg || `Touche le micro 🎤 en bas du clavier et parle : le texte s'écrit tout seul.${canTidy() ? " Ensuite, « Réécrire » le met au propre." : ""}`);
  }
  // ---------- Enregistrement (iPhone) ----------
  function stopMr(cancel) { mrCancel = !!cancel; clearInterval(mrTimer); if (mr && mr.state !== "inactive") { try { mr.stop(); } catch (e) { /* rien */ } } }
  async function startMr() {
    const id = current.id;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { keyboardFallback(e && e.name === "NotAllowedError" ? "Le micro est refusé pour Cozy Spots. Autorise-le (Réglages de l'iPhone › Safari › Micro), ou touche le micro 🎤 du clavier." : ""); return; }
    if (!current || current.id !== id) { stream.getTracks().forEach((t) => t.stop()); return; }
    mrStream = stream; mrId = id; mrChunks = []; mrCancel = false;
    try { mr = new MediaRecorder(stream); } catch (e) { stream.getTracks().forEach((t) => t.stop()); mrStream = null; keyboardFallback(); return; }
    mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) mrChunks.push(ev.data); };
    mr.onstop = () => {
      const type = (mr && mr.mimeType) || (mrChunks[0] && mrChunks[0].type) || "audio/mp4";
      mr = null; clearInterval(mrTimer); micUi(false);
      if (mrStream) { mrStream.getTracks().forEach((t) => t.stop()); mrStream = null; }
      const secs = (Date.now() - mrT0) / 1000;
      if (mrCancel) { hint(""); return; }
      if (secs < 1.5 || !mrChunks.length) { hint("C'était trop court : touche « Dicter mon avis » et parle quelques secondes."); return; }
      transcribe(mrId, new Blob(mrChunks, { type }));
    };
    mr.start(1000); mrT0 = Date.now(); micUi(true);
    const tick = () => { const s = Math.floor((Date.now() - mrT0) / 1000); hint(`🔴 J'enregistre (${s} s)… dis ce que tu as pris, l'ambiance, le service. Touche « Arrêter » quand tu as fini.`); if (s >= MAX_S) stopMr(); };
    tick(); mrTimer = setInterval(tick, 1000);
  }
  // L'enregistrement de l'iPhone (AAC) est converti en WAV 16 kHz mono : un format que l'IA lit à coup sûr, et léger.
  async function toWav(blob) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const buf = await new Promise((ok, no) => { blob.arrayBuffer().then((ab) => { const p = ac.decodeAudioData(ab, ok, no); if (p && p.then) p.then(ok, no); }, no); });
    ac.close && ac.close();
    const rate = 16000, len = Math.max(1, Math.ceil(buf.duration * rate));
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const off = new OAC(1, len, rate);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start(0);
    const out = await new Promise((ok, no) => { off.oncomplete = (e) => ok(e.renderedBuffer); const p = off.startRendering(); if (p && p.then) p.then(ok, no); });
    const pcm = out.getChannelData(0), n = pcm.length;
    const dv = new DataView(new ArrayBuffer(44 + n * 2));
    const str = (o, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); };
    str(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt "); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, "data"); dv.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, pcm[i])); dv.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
    const bytes = new Uint8Array(dv.buffer);
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return "data:audio/wav;base64," + btoa(bin);
  }
  function audioPrompt() {
    return `Voici un message vocal : une personne donne son avis sur un restaurant ou un lieu, en français.
1. Écris fidèlement ce qu'elle dit dans "texte" (ponctué, sans les hésitations).
2. Range-le en un résumé propre, à la première personne, fidèle : n'invente rien, ne rajoute aucun plat ni aucune opinion.
Réponds UNIQUEMENT avec ce JSON, sans texte autour :
{"texte": "ce qu'elle a dit", "plats": "les plats à prendre (ou à éviter), en une ou deux phrases courtes", "ambiance": "l'ambiance, le cadre, avec qui y aller", "service": "le service, l'accueil, l'attente", "autre": "le reste utile : prix, réservation, conseils ; sinon vide", "commander": "liste très courte des plats recommandés, séparés par des virgules, sinon vide"}
Laisse une rubrique vide ("") si la personne n'en parle pas. Chaque rubrique fait au plus 200 caractères. Si on n'entend aucune parole, renvoie {"texte": ""}.`;
  }
  async function transcribe(id, blob) {
    if (typeof aiConsent === "function" && !aiConsent()) { keyboardFallback(); return; }
    hint("J'écris et je range ton avis…");
    document.querySelectorAll("[data-av-tidy],[data-av-mic]").forEach((b) => (b.disabled = true));
    const done = () => document.querySelectorAll("[data-av-tidy],[data-av-mic]").forEach((b) => (b.disabled = false));
    try {
      const audio = await toWav(blob);
      const out = await Promise.race([aiAsk(audioPrompt(), [], false, { audio }), new Promise((_, no) => setTimeout(() => no(Object.assign(new Error("lent"), { slow: true })), 45000))]);
      const m = String(out).match(/\{[\s\S]*\}/);
      const j = m ? JSON.parse(m[0]) : null;
      const clean = (x) => String(x || "").replace(/\s+/g, " ").trim().slice(0, 300);
      const said = j ? String(j.texte || "").trim().slice(0, 2000) : "";
      if (!said) { done(); hint("Je n'ai rien entendu : réessaie en parlant près du téléphone."); return; }
      const p = S.places.find((x) => x.id === id) || {};
      const base = avisTexte(p).trim();
      const raw = ((base && !parse(base) ? base + "\n" : "") + said).slice(0, 2000);
      const lines = RUBS.map(([k, l]) => (clean(j[k]) ? `${l} : ${clean(j[k])}` : "")).filter(Boolean);
      const patch = { comment: lines.length >= 2 && !(base && !parse(base)) ? gfCoupe(lines.join("\n"), 1000) : raw };
      if (patch.comment !== raw) patch.commentAvant = raw;
      if (!p.toOrder && clean(j.commander)) patch.toOrder = clean(j.commander).slice(0, 120);
      editing = null; saveNow(id, patch); reopen(id);
      toast(patch.comment === raw ? "Avis écrit" : "Avis écrit et rangé");
      if (patch.comment === raw && base && canTidy()) hint("Touche « Réécrire » pour tout remettre au propre.");
    } catch (e) {
      done();
      hint(e && e.slow ? "L'IA met trop de temps à répondre. Réessaie, ou touche le micro 🎤 du clavier."
        : "Je n'ai pas réussi à écrire ton avis. " + (typeof aiError === "function" ? aiError(e).replace(/^La lecture a échoué( : |\. )/, "").replace(/[.\s]*$/, "") + ". " : "") + "Tu peux aussi toucher le micro 🎤 du clavier.");
    }
  }

  function startRec() {
    if (!current) return;
    if (!SR && CAN_REC && canTidy()) { startMr(); return; }
    if (!SR) { keyboardFallback(); return; }
    const id = current.id, f = field();
    if (f) f.hidden = false;
    recId = id; recBase = (f ? f.value : avisTexte(current)).trim(); recText = "";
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
      else { hint(canTidy() ? "" : "Texte gardé : touche « Enregistrer mon avis » pour le valider."); reopen(id); }
    };
    try { rec.start(); micUi(true); hint("Je t'écoute… dis ce que tu as pris, l'ambiance, le service. Touche « Arrêter » quand tu as fini."); }
    catch (e) { rec = null; keyboardFallback(); }
  }

  function prompt(text) {
    return `Voici l'avis d'une personne sur un restaurant ou un lieu, tapé ou dicté avec le micro du clavier (il peut y avoir des fautes de reconnaissance vocale).
Réécris-le plus joliment : un texte propre et agréable à lire, en français, à la première personne, fidèle à ce qu'elle dit : n'invente rien, ne rajoute aucun plat ni aucune opinion. Corrige l'orthographe, la ponctuation et les mots mal reconnus quand c'est évident (noms de plats).
Réponds UNIQUEMENT avec ce JSON, sans texte autour :
{"propre": "tout l'avis réécrit en un petit texte soigné (au plus 400 caractères)", "plats": "les plats à prendre (ou à éviter), en une ou deux phrases courtes", "ambiance": "l'ambiance, le cadre, avec qui y aller", "service": "le service, l'accueil, l'attente", "autre": "le reste utile : prix, réservation, conseils ; sinon vide", "commander": "liste très courte des plats recommandés, séparés par des virgules, sinon vide"}
Laisse une rubrique vide ("") si la personne n'en parle pas. Chaque rubrique fait au plus 200 caractères.
Si l'avis est court (une ou deux phrases), "propre" suffit : une ou deux jolies phrases, et laisse les rubriques vides.

Avis :
"""${text.slice(0, 2000)}"""`;
  }
  async function tidy(id, text) {
    if (!canTidy() || !text) return;
    if (typeof aiConsent === "function" && !aiConsent()) { reopen(id); return; }
    hint("Je réécris ton avis… (ton texte est gardé)");
    { const tb = document.querySelector("[data-av-tidy]"); if (tb) { tb.textContent = "Je réécris…"; tb.classList.add("en-cours"); } }
    document.querySelectorAll("[data-av-tidy],[data-av-mic]").forEach((b) => (b.disabled = true));
    // Le champ est bloqué pendant la réécriture : ce qu'on taperait pendant l'attente serait écrasé (jugement du 23/12/2026).
    const champ = document.getElementById("comment"); if (champ) champ.readOnly = true;
    const libre = () => { const c = document.getElementById("comment"); if (c) c.readOnly = false; };
    try {
      // L'IA gratuite répond parfois lentement : au-delà de 20 s, on garde le texte tel quel.
      const out = await Promise.race([aiAsk(prompt(text), [], false, { reecrire: true }), new Promise((_, no) => setTimeout(() => no(Object.assign(new Error("lent"), { slow: true })), 20000))]);
      const m = String(out).match(/\{[\s\S]*\}/);
      const j = m ? JSON.parse(m[0]) : null;
      if (!j) throw new Error("réponse illisible");
      const clean = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 300);
      const lines = RUBS.map(([k, l]) => (clean(j[k]) ? `${l} : ${clean(j[k])}` : "")).filter(Boolean);
      const propre = String(j.propre || "").replace(/\s+/g, " ").trim().slice(0, 600);
      if (lines.length < 2 && !propre) throw new Error("réponse illisible");
      const p = S.places.find((x) => x.id === id) || {};
      // Peu de choses dites : une ou deux jolies phrases. Beaucoup : rangé par rubriques (plats, ambiance, service…).
      const long = text.length >= 180;
      const patch = { comment: gfCoupe((long && lines.length >= 2) || !propre ? lines.join("\n") : propre, 1000), commentAvant: text };
      if (!p.toOrder && clean(j.commander)) patch.toOrder = clean(j.commander).slice(0, 120);
      editing = null;
      libre();
      saveNow(id, patch);
      reopen(id);
      toast("Avis réécrit : touche « Enregistrer mon avis » pour le valider");
    } catch (e) {
      hint(e && e.slow ? "La réécriture prend trop de temps : ton texte est gardé tel quel. Tu pourras réessayer plus tard."
        : typeof aiError === "function" ? aiError(e).replace("La lecture", "La réécriture") : "La réécriture a échoué, réessaie.");
      libre();
      document.querySelectorAll("[data-av-tidy],[data-av-mic]").forEach((b) => (b.disabled = false));
      { const tb = document.querySelector("[data-av-tidy]"); if (tb) { tb.textContent = "Réécrire"; tb.classList.remove("en-cours"); } }
    }
  }

  document.getElementById("sheet").addEventListener("click", (e) => {
    const t = e.target.closest("[data-av-mic],[data-av-tidy],[data-av-edit],[data-av-undo]");
    if (!t || !current) return;
    const id = current.id;
    if (t.hasAttribute("data-av-mic")) { if (mr) stopMr(); else if (rec) stopRec(); else startRec(); return; }
    if (t.hasAttribute("data-av-tidy")) { const f = field(); const cur = (f && !f.hidden ? f.value : avisTexte(current)).trim();
      // le texte tapé juste avant est enregistré tout de suite (sinon l'enregistrement différé écraserait la réécriture)
      if (typeof commentTimer !== "undefined") clearTimeout(commentTimer);
      if (f && !f.hidden && cur !== avisTexte(current).trim()) saveNow(id, { comment: cur });
      tidy(id, parse(cur) && avant(id) ? avant(id) : cur); return; }
    if (t.hasAttribute("data-av-edit")) { editing = id; reopen(id); setTimeout(() => { const f = field(); if (f) f.focus(); }, 50); return; }
    if (t.hasAttribute("data-av-undo")) { const old = avant(id); if (old == null) return; editing = null; saveNow(id, { comment: old, commentAvant: null }); reopen(id); }
  });
  // Fermer la fiche ou en ouvrir une autre arrête la dictée en cours.
  const sheetEl = document.getElementById("sheet");
  new MutationObserver(() => {
    if (rec && (!current || current.id !== recId || !field())) { try { rec.abort(); } catch (e) { /* rien */ } rec = null; }
    if (mr && (!current || current.id !== mrId)) stopMr(true);
  })
    .observe(sheetEl, { childList: true, subtree: false });

  // Le bouton « Réécrire » apparaît dès qu'on a écrit quelques mots (tapés ou dictés).
  document.getElementById("sheet").addEventListener("input", (e) => {
    if (e.target.id !== "comment") return;
    if (current) oublier(current.id);
    const b = document.querySelector("[data-av-tidy]"); if (b) b.hidden = e.target.value.trim().length < 8;
  });
  // « Revenir à mon texte » n'a plus lieu d'être une fois l'avis enregistré ou retapé à la main.
  const oublier = (id) => {
    if (S.places.find((x) => x.id === id)?.commentAvant != null) saveNow(id, { commentAvant: null });
    document.querySelector("#sheet [data-av-undo]")?.remove();
  };
  window.AvisVocal = { oublier, sheetHtml, hideField, cardHtml, friendHtml, oneLine, parse };
})();
