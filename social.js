/* Cozy Spots : suivre des gens (sur demande, à accepter) et voir leurs adresses.
   Chacun a un pseudo. Ce qui est partagé avec ses abonnés : les adresses qu'on a ajoutées, et pour les autres
   « testé » et la note en étoiles. Les commentaires et les envies restent privés ; une adresse peut être cachée.
   Tout nouveau membre suit Tullio d'office (sa liste est la base de l'appli). Tables : supabase/social.sql.
   Influenceurs : profils publics validés par le propriétaire, suivis sans accord (supabase/influenceurs.sql). */
(function () {
  const Acc = window.Account;
  if (!Acc) return;
  const sb = Acc.sb;
  const SO = { me: null, profiles: new Map(), follows: [], rows: [], ownerId: null, who: "", ready: false };
  const meId = () => (Acc.user ? Acc.user.id : null);
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const nameOf = (uid) => { const p = SO.profiles.get(uid); return p ? (p.name || "@" + p.handle) : "?"; };
  const accepted = () => SO.follows.filter((f) => f.follower === meId() && f.status === "accepted").map((f) => f.followee);
  const requests = () => SO.follows.filter((f) => f.followee === meId() && f.status === "pending");

  /* ---------- chargement ---------- */
  async function load() {
    await Acc.ready; const me = meId(); if (!me) return;
    const [{ data: mine, error: eMe }, { data: fol, error: eFol }] = await Promise.all([
      sb.from("gf_profiles").select("*").eq("user_id", me).maybeSingle(),
      sb.from("gf_follows").select("*").or(`follower.eq.${me},followee.eq.${me}`),
    ]);
    // réseau lent ou session pas encore rafraîchie : on garde ce qu'on connaît, surtout pas « pas de pseudo »
    if (eMe || eFol) throw eMe || eFol;
    SO.me = mine || null; SO.follows = fol || [];
    SO.meChecked = true;
    if (SO.me) rememberHandle(SO.me.handle);
    // Propriétaire reconnu par la base (utile dans l'appli des stores, où le compte est à part)
    if (SO.me && SO.me.is_owner && store.get("owner", false) !== true) {
      store.set("owner", true);
      // Le propriétaire voit aussi les villes en pause (GF_PAUSE) : on refait la liste tout de suite.
      if (typeof rebuild === "function") { rebuild(); if (typeof renderAll === "function") renderAll(); }
    }
    const ids = new Set(SO.follows.flatMap((f) => [f.follower, f.followee]));
    const { data: profs } = await sb.from("gf_profiles").select("user_id,handle,name,is_owner,public_status").or(`is_owner.eq.true${ids.size ? `,user_id.in.(${[...ids].join(",")})` : ""}`);
    SO.profiles = new Map((profs || []).map((p) => [p.user_id, p])); if (SO.me) SO.profiles.set(me, SO.me);
    SO.ownerId = (profs || []).find((p) => p.is_owner)?.user_id || null;
    const fids = accepted();
    if (fids.length) { const { data: rows } = await sb.from("gf_shared").select("owner,id,data,updated_at").in("owner", fids); SO.rows = rows || []; } else SO.rows = [];
    try { localStorage.setItem("gfl.socialCache", JSON.stringify({ uid: meId(), follows: SO.follows, profiles: [...SO.profiles.values()], rows: SO.rows, ownerId: SO.ownerId, me: SO.me })); } catch (e) {}
    try { await Promise.all([loadExtras(), loadPublics(), loadEchanges()]); } catch (e) {}
    SO.ready = true;
  }
  /* ---------- parler avec un ami : cœur et réponses sous son avis (supabase/reponses-amis.sql) ----------
     Une conversation n'est visible que par l'auteur de l'avis et par l'ami qui répond. */
  SO.coeurs = []; SO.reponses = [];
  const VU = () => "gfl.reponsesVues." + (meId() || "x");
  async function loadEchanges() {
    if (!meId()) return;
    const [c, m] = await Promise.all([
      sb.from("gf_coeurs").select("owner,place_id,fan").limit(2000),
      sb.from("gf_reponses").select("id,owner,place_id,fan,author,texte,created_at").order("id", { ascending: false }).limit(1000),
    ]);
    if (!c.error) SO.coeurs = c.data || [];
    if (!m.error) SO.reponses = (m.data || []).reverse();
  }
  const visible = (m) => !(window.Moderation && window.Moderation.isHidden("reponse", m.id));
  const fil = (owner, pid, fan) => SO.reponses.filter((m) => m.owner === owner && m.place_id === pid && m.fan === fan && visible(m));
  const vues = () => { try { return JSON.parse(localStorage.getItem(VU()) || "{}"); } catch (e) { return {}; } };
  const nouvelles = () => { const v = vues(); return SO.reponses.filter((m) => m.author !== meId() && visible(m) && !(v[m.place_id] >= m.id) && Date.now() - new Date(m.created_at) < 14 * 864e5); };
  function marquerVu(pid) {
    const n = SO.reponses.filter((m) => m.place_id === pid).reduce((x, m) => Math.max(x, m.id), 0), v = vues();
    if (n && v[pid] !== n) { v[pid] = n; try { localStorage.setItem(VU(), JSON.stringify(v)); } catch (e) {} }
  }
  const COEUR = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 5.6a5.4 5.4 0 0 0-7.7 0L12 6.7l-1.1-1.1a5.4 5.4 0 1 0-7.7 7.7L12 22l8.8-8.7a5.4 5.4 0 0 0 0-7.7z"/></svg>`;
  function filHtml(owner, pid, fan, ouvert) {
    const l = fil(owner, pid, fan), autre = owner === meId() ? fan : owner;
    return `${l.length ? `<ul class="fil">${l.map((m) => `<li><b>${m.author === meId() ? "Toi" : h(nameOf(m.author))}</b> ${h(m.texte)} ${m.author === meId() ? `<button class="linkish small" data-rep-del="${h(m.id)}">Effacer</button>` : window.Moderation ? window.Moderation.reportBtn("reponse", m.id, `Réponse de ${nameOf(m.author)}`, m.author, true) : ""}</li>`).join("")}</ul>` : ""}
      <form class="fil-form" data-rep-form data-owner="${h(owner)}" data-fan="${h(fan)}"${l.length || ouvert ? "" : " hidden"}><input name="t" maxlength="500" required autocomplete="off" enterkeyhint="send" aria-label="Répondre à ${h(nameOf(autre))}" placeholder="Répondre à ${h(nameOf(autre))}"><button class="btn primary small" type="submit">Envoyer</button></form>`;
  }
  // Sous l'avis d'un ami (uid) ou sous le mien (uid = moi) dans « Avis des amis » (avisBlock, extras.js).
  function echangesHtml(p, uid) {
    const me = meId(); if (!me) return "";
    marquerVu(p.id);
    if (!uid || uid === me) {
      const aime = SO.coeurs.filter((c) => c.owner === me && c.place_id === p.id).map((c) => nameOf(c.fan)).filter((n) => n !== "?");
      const fans = [...new Set(SO.reponses.filter((m) => m.owner === me && m.place_id === p.id && visible(m)).map((m) => m.fan))];
      return `${aime.length ? `<p class="fil-aime">${COEUR} ${h(aime.slice(0, 3).join(", "))}${aime.length > 3 ? ` et ${plural(aime.length - 3, "autre")}` : ""}</p>` : ""}${fans.map((f) => filHtml(me, p.id, f, true)).join("")}`;
    }
    const on = SO.coeurs.some((c) => c.owner === uid && c.place_id === p.id && c.fan === me);
    const suit = SO.follows.find((f) => f.follower === me && f.followee === uid), parler = suit && !suit.via_public;
    return `<div class="fil-act"><button class="fil-coeur${on ? " on" : ""}" data-coeur="${h(uid)}" aria-pressed="${on}">${COEUR} J'aime</button>${parler && !fil(uid, p.id, me).length ? `<button class="linkish" data-rep-open>Répondre</button>` : ""}</div>${parler ? filHtml(uid, p.id, me) : ""}`;
  }
  const redessiner = (pid) => { if (typeof current !== "undefined" && current && current.id === pid) openSheet(pid, true); };
  document.addEventListener("submit", async (e) => {
    const f = e.target; if (!f.matches("[data-rep-form]") || !current) return; e.preventDefault();
    const p = current, t = f.elements.t.value.trim(), b = f.querySelector("button"); if (!t) return;
    if (window.Moderation && window.Moderation.refus(t)) return;
    const avant = b.textContent; b.disabled = true; b.textContent = "Envoi…";
    const { error } = await sb.from("gf_reponses").insert({ owner: f.dataset.owner, place_id: p.id, fan: f.dataset.fan, lieu: gfCoupe(p.name, 80), texte: gfSansDemi(t) });
    if (error) {
      b.disabled = false; b.textContent = avant;
      if (/trop de/.test(error.message)) toast("Trop de réponses d'un coup, réessaie plus tard");
      else toast(dire(error, "Réponse non envoyée. Réessaie dans un moment."), { retry: () => { if (f.isConnected) f.requestSubmit(); } });
      return;
    }
    window.mesure && mesure("reponse_ami");
    await loadEchanges().catch(() => {}); redessiner(p.id);
  });
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-coeur],[data-rep-open],[data-rep-del]"); if (!t || !current) return;
    const p = current, me = meId();
    if (t.hasAttribute("data-rep-open")) { const f = t.closest("li").querySelector("[data-rep-form]"); f.hidden = false; t.hidden = true; f.elements.t.focus(); return; }
    if (t.dataset.repDel) {
      if (!confirm("Effacer ta réponse ?")) return;
      const { error } = await sb.from("gf_reponses").delete().eq("id", t.dataset.repDel);
      if (error) { toast(dire(error, "Réponse non effacée. Réessaie dans un moment.")); return; }
      SO.reponses = SO.reponses.filter((m) => String(m.id) !== t.dataset.repDel); redessiner(p.id); return;
    }
    // Le cœur réagit tout de suite, et revient si le serveur refuse.
    const uid = t.dataset.coeur, on = !t.classList.contains("on"), dessine = (x) => { t.classList.toggle("on", x); t.setAttribute("aria-pressed", x); };
    dessine(on); t.disabled = true;
    const { error } = on ? await sb.from("gf_coeurs").insert({ owner: uid, place_id: p.id }) : await sb.from("gf_coeurs").delete().eq("owner", uid).eq("place_id", p.id).eq("fan", me);
    t.disabled = false;
    if (error && !/duplicate/i.test(error.message)) { dessine(!on); toast(dire(error, "Ton « J'aime » n'a pas été enregistré. Réessaie dans un moment.")); return; }
    SO.coeurs = SO.coeurs.filter((c) => !(c.owner === uid && c.place_id === p.id && c.fan === me)); if (on) SO.coeurs.push({ owner: uid, place_id: p.id, fan: me });
  });
  // Notification touchée : ?avis=<adresse> ouvre la fiche, à jour, sur les avis.
  function ouvrirAvis() {
    const id = new URLSearchParams(location.search).get("avis"); if (!id) return;
    try { history.replaceState(null, "", location.pathname + location.hash); } catch (x) {}
    if (!S.places.some((p) => p.id === id)) return;
    openSheet(id); setTimeout(() => document.querySelector("#sheet .avis")?.scrollIntoView({ block: "start" }), 300);
  }
  /* ---------- influenceurs : profils publics validés, lisibles aussi sans compte ---------- */
  SO.publics = []; SO.askPublic = []; SO.videos = []; SO.askVideos = [];
  try { SO.publics = JSON.parse(localStorage.getItem("gfl.publics") || "[]"); SO.videos = JSON.parse(localStorage.getItem("gfl.videos") || "[]"); } catch (e) {}
  const isPublic = (uid) => SO.publics.some((p) => p.user_id === uid);
  // Profil signalé : on ne le montre plus sur ce téléphone (même liste que les avis signalés, « gfl.signales »).
  const signale = (uid) => !!(window.Moderation && window.Moderation.isHidden("membre", uid));
  const montres = () => SO.publics.filter((p) => !signale(p.user_id));
  async function loadPublics() {
    const { data, error } = await sb.rpc("gf_publics"); if (error) return;
    SO.publics = (data || []).filter((p) => !(window.Moderation && window.Moderation.isBlocked && window.Moderation.isBlocked(p.user_id)));
    for (const p of SO.publics) if (!SO.profiles.has(p.user_id)) SO.profiles.set(p.user_id, p);
    try { localStorage.setItem("gfl.publics", JSON.stringify(SO.publics)); } catch (e) {}
    const v = await sb.rpc("gf_videos_publiques");
    if (!v.error) { SO.videos = (v.data || []).filter((x) => isPublic(x.user_id)); try { localStorage.setItem("gfl.videos", JSON.stringify(SO.videos)); } catch (e) {} }
    if (isOwner()) { const c = await sb.rpc("gf_videos_a_choisir"); if (!c.error) SO.askVideos = c.data || []; }
    if (isOwner()) { const a = await sb.from("gf_profiles").select("user_id,handle,name,bio,insta,photo").eq("public_status", "demande").limit(50); if (!a.error) SO.askPublic = a.data || []; }
  }
  const instaUrl = (x) => (/^[A-Za-z0-9._]{1,30}$/.test(x || "") ? `https://www.instagram.com/${x}/` : "");
  const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
  const face = (p) => (okPath(p.photo) ? `<img class="fr-ava" src="${h(photoUrl(p.photo))}" alt="">` : avatar(p.user_id));
  function followBtn(p) {
    if (p.user_id === meId()) return `<span class="muted small">C'est toi</span>`;
    const f = SO.follows.find((g) => g.follower === meId() && g.followee === p.user_id);
    return f && f.status === "accepted" ? `<button class="btn ghost small" data-inf-stop="${h(p.user_id)}">Suivi</button>` : `<button class="btn primary small" data-inf-follow="${h(p.handle)}">Suivre</button>`;
  }
  const infRow = (p) => `<div class="inf-row"><button class="inf-open" data-inf-open="${h(p.user_id)}">${face(p)}<span><b>${h(p.name || "@" + p.handle)}</b>${h(p.bio || "")}</span></button>${followBtn(p)}</div>`;
  function publicsHtml() {
    const l = montres(); if (!l.length) return "";
    return `<section class="sec"><div class="sec-h"><h2>Influenceurs à suivre</h2></div><div class="inf-rows">${l.slice(0, 5).map(infRow).join("")}</div>${l.length > 5 ? `<button class="btn small" data-inf-all>Voir tous les influenceurs</button>` : ""}</section>`;
  }
  async function openPublic(uid) {
    const p = montres().find((x) => x.user_id === uid); if (!p) return;
    const draw = (list) => openPanel(`<div data-inf-panel="${h(uid)}"><div class="inf-head">${face(p)}<div><h2 class="panel-title">${h(p.name || "@" + p.handle)}</h2><p class="muted small">${plural(Number(p.adresses) || 0, "adresse")}, ${plural(Number(p.abonnes) || 0, "abonné")}</p></div></div>
      ${p.bio ? `<p>${h(p.bio)}</p>` : ""}
      <div class="row-actions">${followBtn(p)}${accepted().includes(uid) ? `<button class="btn small" data-social-see="${h(uid)}">Ses adresses</button><button class="btn small" data-inf-map="${h(uid)}">Sur la carte</button>` : ""}${instaUrl(p.insta) ? `<a class="btn ghost small" href="${h(instaUrl(p.insta))}" target="_blank" rel="noopener">Instagram</a>` : ""}</div>
      <h3>Quelques adresses</h3>
      ${list === null ? gfSquelette(3) : list === false ? `<p class="muted small">Ses adresses n'ont pas pu être chargées.</p><button class="btn small" type="button" data-inf-open="${h(uid)}">Réessayer</button>` : list.length ? `<ul class="inf-list">${list.filter((a) => !avisMasque(uid, a.id)).map((a) => { const pl = (S.places || []).find((x) => x.id === a.id), nom = pl ? pl.name : a.nom; if (!nom) return ""; const in_ = `<b>${h(nom)}</b>${a.note ? ` <span class="avis-stars">${"★".repeat(Math.max(0, Math.min(5, a.note)))}</span>` : ""}${a.collab ? COLLAB : ""}${a.commentaire ? `<q>${h((window.AvisVocal ? window.AvisVocal.oneLine(a.commentaire) : a.commentaire).slice(0, 140))}</q>` : ""}`; return `<li>${pl ? `<button data-inf-place="${h(pl.id)}">${in_}</button>` : `<div>${in_}</div>`}</li>`; }).join("")}</ul>` : `<p class="muted small">Pas encore d'adresse partagée.</p>`}
      ${uid !== meId() && window.Moderation && uid !== SO.ownerId ? `<p>${window.Moderation.reportBtn("membre", uid, `Profil de ${nameOf(uid)}`, uid, true)}${Acc.user ? ` ${window.Moderation.blockBtn(uid, nameOf(uid))}` : ""}</p>` : ""}
      <p class="muted small">En le suivant, tu vois ses adresses et ses avis. Cette personne ne voit pas les tiens.</p></div>`, "friends-panel");
    draw(null);
    const { data, error } = await sb.rpc("gf_public_apercu", { p_user: uid });
    if (document.querySelector(`[data-inf-panel="${uid}"]`)) draw(error ? false : data || []);
  }
  const COLLAB = ` <span class="collab">Collaboration commerciale</span>`;
  /* En haut de la fiche : la vidéo d'un influenceur choisie par le propriétaire, visible aussi sans compte. */
  const videoChez = (u) => (/instagram/.test(u) ? "Instagram" : /tiktok/.test(u) ? "TikTok" : /youtu/.test(u) ? "YouTube" : "Facebook");
  function videoHaut(p) {
    const v = SO.videos.find((x) => x.place_id === p.id), url = v && videoUrl(v.url);
    if (!url || !okPath(v.photo)) return "";
    const cle = "video:" + v.user_id + ":" + p.id, M = window.Moderation;
    if (signale(v.user_id) || (M && M.isHidden("avis", cle))) return "";
    const signaler = M && v.user_id !== meId() && v.user_id !== SO.ownerId ? `<p class="sheet-report muted small">Un problème avec cette vidéo ? ${M.reportBtn("avis", cle, `Vidéo de ${v.nom} sur ${p.name}`, v.user_id, true)}</p>` : "";
    return `<a class="pv" href="${h(url)}" target="_blank" rel="noopener"><span class="pv-img"><img src="${h(photoUrl(v.photo))}" alt=""><span class="pv-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3.5v17l14-8.5z"/></svg></span></span><b>${h(v.nom)} a testé ce lieu en vidéo</b>${v.collab ? COLLAB : ""}<small>La vidéo s'ouvre dans ${videoChez(url)}</small></a>${signaler}`;
  }
  const videosAVoir = () => SO.askVideos.filter((v) => !v.statut && videoUrl(v.url) && okPath(v.photo));
  // Dans « Mes amis », pour le propriétaire : quelle vidéo va en haut de quelle fiche.
  function videosBlock() {
    const l = isOwner() ? SO.askVideos.map((v, i) => ({ ...v, i })).filter((v) => videoUrl(v.url) && okPath(v.photo)) : [];
    if (!l.length) return "";
    return `<section class="block"><h3>Vidéos des influenceurs</h3><p class="muted small">Celle que tu choisis s'affiche en haut de la fiche du lieu, pour tout le monde. Une seule par lieu.</p><ul class="social-list">${l.map((v) => { const pl = (S.places || []).find((x) => x.id === v.place_id);
      return `<li class="vid-li"><img src="${h(photoUrl(v.photo))}" alt="" loading="lazy"><span class="fr-name">${h(pl ? pl.name : v.lieu || "Lieu")}<small class="muted">${h(v.nom)}<br>${v.collab ? "Mention « Collaboration commerciale » cochée" : "Sans mention « Collaboration commerciale »"}</small><a class="small" href="${h(videoUrl(v.url))}" target="_blank" rel="noopener">Voir la vidéo</a></span><span class="fr-act">${v.statut === "oui" ? `<button class="btn ghost small" data-vid-non="${v.i}">Retirer</button>` : `<button class="btn primary small" data-vid-oui="${v.i}">Mettre en haut</button>${v.statut ? "" : `<button class="btn ghost small" data-vid-non="${v.i}">Refuser</button>`}`}</span></li>`; }).join("")}</ul></section>`;
  }
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-vid-oui],[data-vid-non]"); if (!t) return;
    const oui = t.dataset.vidOui !== undefined, v = SO.askVideos[Number(oui ? t.dataset.vidOui : t.dataset.vidNon)]; if (!v) return;
    t.disabled = true;
    const { error } = await sb.rpc("gf_video_choix", { p_place: v.place_id, p_user: v.user_id, p_url: v.url, p_photo: v.photo, p_oui: oui });
    if (error && !/a changé/.test(error.message)) { t.disabled = false; toast(dire(error, "Choix non enregistré. Réessaie dans un moment.")); return; }
    await loadPublics().catch(() => {}); refresh();
    toast(error ? "L'influenceur vient de changer sa vidéo, regarde la nouvelle" : oui ? "La vidéo est en haut de la fiche" : v.statut === "oui" ? "La vidéo n'est plus en haut de la fiche" : "Vidéo refusée");
  });
  /* Sous « Lien de ta vidéo » : l'image de couverture (Instagram et TikTok ne la donnent pas aux autres applis). */
  function videoPhotoHtml(e) {
    if (!videoUrl(e.video)) return "";
    const ok = okPath(e.videoPhoto);
    return `<div class="video-photo">${ok ? `<img src="${h(photoUrl(e.videoPhoto))}" alt="Image de ta vidéo">` : ""}<div><p class="small">${ok ? "Ta vidéo peut maintenant être choisie pour le haut de la fiche, visible par tout le monde." : "Ajoute une image de ta vidéo, une capture d'écran par exemple. Elle pourra alors être choisie pour le haut de la fiche, visible par tout le monde, même sans compte."}</p>
      <label class="btn small" for="avisVideoPhoto">${ok ? "Changer l'image" : "Ajouter une image"}</label><input class="sr" id="avisVideoPhoto" type="file" accept="image/*" data-video-photo>${ok ? ` <button class="linkish small" type="button" data-video-photo-del>Retirer l'image</button>` : ""}</div></div>`;
  }
  // La zone suit le champ pendant la saisie, pour la même raison que le message d'erreur : rien ne bouge en touchant « Enregistrer ».
  function zonePhoto(champ) {
    const z = champ.closest(".video-champ"), old = z.querySelector(".video-photo"), url = videoUrl(champ.value);
    if (!!old === !!url) return;
    if (old) old.remove(); else z.insertAdjacentHTML("beforeend", videoPhotoHtml({ ...edit(current.id), video: url }));
  }
  function setVideoPhoto(id, path) {
    const old = edit(id).videoPhoto;
    setEdit(id, { videoPhoto: path }); publish();
    if (okPath(old) && old !== path) sb.storage.from(BUCKET).remove([old]).catch(() => {});
    if (current && current.id === id) openSheet(id, true);
  }
  document.addEventListener("change", async (e) => {
    if (!e.target.matches("[data-video-photo]") || !current) return;
    const id = current.id, f = e.target.files && e.target.files[0]; if (!f) return;
    const envoyer = async () => {
      toast("Envoi de l'image…", "attente");
      try { setVideoPhoto(id, await upload(f)); toast("Image ajoutée"); } catch (x) { toast(dire(x, "Image non envoyée"), { retry: envoyer }); }
    };
    envoyer();
  });
  document.addEventListener("click", (e) => { if (e.target.closest("[data-video-photo-del]") && current) setVideoPhoto(current.id, ""); });
  /* Dans « Mes amis » : demander un profil public, ou l'arrêter. */
  function publicBlock() {
    const me = SO.me; if (!me || me.public_status === undefined || me.is_owner) return "";
    if (me.public_status === "oui") return `<section class="block"><h3>Ton profil est public</h3><p class="muted small">Tout le monde peut te suivre et voir les adresses, notes, photos et commentaires que tu partages. En cas d'invitation ou de paiement par un lieu, coche « Collaboration commerciale » sous ton avis : c'est obligatoire.</p><button class="linkish small" data-inf-end="${h(me.user_id)}">Redevenir privé</button></section>`;
    if (me.public_status === "demande") return `<section class="block"><h3>Profil influenceur</h3><p class="muted small">Ta demande est en cours de vérification.</p><button class="linkish small" data-inf-end="${h(me.user_id)}">Annuler ma demande</button></section>`;
    return `<section class="block"><h3>Tu es influenceur ?</h3><p class="muted small">Passe ton profil en public : tout le monde pourra te suivre sans te demander.</p><button class="btn small" data-inf-ask>Demander un profil public</button>
      <form class="edit-info" data-inf-form hidden><label for="infPhoto">Ta photo de profil</label><input id="infPhoto" name="photo" type="file" accept="image/*" required><label for="infInsta">Ton compte Instagram</label><input id="infInsta" name="insta" maxlength="31" required autocapitalize="off" autocomplete="off" placeholder="@toncompte"><label for="infBio">Ta présentation</label><textarea id="infBio" name="bio" rows="2" maxlength="160" required placeholder="Ex. Les meilleures terrasses de l'Est parisien"></textarea>
      <p class="muted small">Une fois ton profil validé, tout le monde verra ton pseudo, ta photo, ta présentation et les adresses, notes, photos et commentaires que tu partages avec tes amis. Tu pourras redevenir privé quand tu veux.</p><button class="btn primary small" type="submit">Envoyer ma demande</button></form></section>`;
  }
  const askBlock = () => (isOwner() && SO.askPublic.length ? `<section class="block fr-req"><h3>Influenceurs à valider</h3><ul class="social-list">${SO.askPublic.map((p) => `<li>${face(p)}<span class="fr-name">${h(p.name || "@" + p.handle)}<small class="muted">@${h(p.handle)}<br>${h(p.bio || "")}</small>${instaUrl(p.insta) ? `<a class="small" href="${h(instaUrl(p.insta))}" target="_blank" rel="noopener">Instagram @${h(p.insta)}</a>` : ""}</span><span class="fr-act"><button class="btn primary small" data-inf-ok="${h(p.user_id)}">Valider</button><button class="btn ghost small" data-inf-end="${h(p.user_id)}">Refuser</button></span></li>`).join("")}</ul><p class="muted small">Vérifie que le compte Instagram est bien le sien avant de valider.</p></section>` : "");
  document.addEventListener("submit", async (e) => {
    if (!e.target.matches("[data-inf-form]")) return; e.preventDefault();
    const f = e.target, insta = f.elements.insta.value.trim().replace(/^@/, ""), bio = f.elements.bio.value.trim(), b = f.querySelector("[type=submit]");
    if (window.Moderation && window.Moderation.refus(bio, insta)) return;
    if (!instaUrl(insta)) { toast("Écris juste le nom de ton compte Instagram"); return; }
    const avant = b.textContent; b.disabled = true; b.textContent = "Envoi de la photo…";
    try {
      const photo = await upload(f.elements.photo.files[0]);
      b.textContent = "Envoi de la demande…";
      const { error } = await sb.rpc("gf_demande_public", { p_bio: bio, p_insta: insta, p_photo: photo });
      if (error) throw new Error("Demande non envoyée, réessaie");
    } catch (x) { b.disabled = false; b.textContent = avant; toast(dire(x, "Demande non envoyée, réessaie")); return; }
    try { await load(); } catch (x) {} refresh(); toast("Demande envoyée");
  });
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-inf-all],[data-inf-place],[data-inf-open],[data-inf-follow],[data-inf-stop],[data-inf-map],[data-inf-ask],[data-inf-end],[data-inf-ok]"); if (!t) return;
    const d = t.dataset;
    let avant = null;
    try {
      if (t.hasAttribute("data-inf-all")) { openPanel(`<h2 class="panel-title">Influenceurs à suivre</h2><div class="inf-rows">${montres().map(infRow).join("")}</div>`); return; }
      if (d.infPlace) { openSheet(d.infPlace); return; }
      if (d.infOpen) { await openPublic(d.infOpen); return; }
      if (d.infMap) { closeSheet(); await showOnMap(d.infMap); return; }
      if (t.hasAttribute("data-inf-ask")) { t.hidden = true; const f = t.parentNode.querySelector("form"); f.hidden = false; f.elements.insta.focus(); return; }
      if (d.infFollow && !Acc.user) { if (Acc.signIn) await Acc.signIn(); return; }
      if (d.infEnd && d.infEnd === meId() && SO.me.public_status === "oui" && !confirm("Redevenir privé ? Tes abonnés venus par ton profil public ne verront plus tes adresses.")) return;
      const open = t.closest("[data-inf-panel]");
      avant = t.innerHTML; t.disabled = true; t.textContent = "Envoi…";
      if (d.infFollow) { const p = await follow(d.infFollow); toast(followed(p)); }
      if (d.infStop) await unfollow(d.infStop);
      if (d.infOk || d.infEnd) {
        const { error } = d.infOk ? await sb.rpc("gf_valide_public", { p_user: d.infOk }) : await sb.rpc("gf_fin_public", { p_user: d.infEnd });
        verifie({ error });
        await load(); refresh(); toast(d.infOk ? "Profil public : il apparaît sur l'accueil" : "C'est fait");
      }
      if (open) await openPublic(open.dataset.infPanel);
    } catch (x) { t.disabled = false; if (avant !== null) t.innerHTML = avant; toast(dire(x)); }
  });
  function fromCache() {
    // Le cache des amis n'est relu que pour le compte encore connecté sur ce téléphone (jugement du 23/12/2026) :
    // après une déconnexion ou sur un autre compte, rien des amis de l'ancien compte ne s'affiche.
    try { const c = JSON.parse(localStorage.getItem("gfl.socialCache") || "null"); if (!c) return;
      const enCours = (() => { for (const k of ["cs.auth", "td.auth"]) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); if (v && v.user && v.user.id) return v.user.id; } catch (e) {} } return null; })();
      if (!c.uid || c.uid !== enCours) { localStorage.removeItem("gfl.socialCache"); return; } SO.follows = c.follows || []; SO.profiles = new Map((c.profiles || []).map((p) => [p.user_id, p])); SO.rows = c.rows || []; SO.ownerId = c.ownerId; SO.me = c.me; } catch (e) {}
  }
  /* pseudo retenu sur l'appareil (Safari et appli sur l'écran d'accueil ont chacun leur stockage, d'où aussi le compte) */
  const HKEY = () => "gfl.handle." + (meId() || "x");
  function rememberHandle(hd) { try { if (hd) localStorage.setItem(HKEY(), hd); localStorage.removeItem("gfl.handleSkip." + (meId() || "x")); } catch (e) {} if (hd) try { const m = store.get("handles", {}) || {}; if (m[meId()] !== hd) store.set("handles", { ...m, [meId()]: hd }); } catch (e) {} }
  function knownHandle() { let v = ""; try { v = localStorage.getItem(HKEY()) || ""; } catch (e) {} if (!v) try { v = (store.get("handles", {}) || {})[meId()] || ""; } catch (e) {} if (!v && SO.me && SO.me.user_id === meId()) v = SO.me.handle; return v; }

  /* ---------- ajout des adresses des gens suivis à la liste ---------- */
  const jourOk = (d) => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "");
  function decorate(places) {
    SO.baseIds = new Set(S.base.map((p) => p.id));
    const by = new Map(places.map((p) => [p.id, p]));
    // « à moi » = ce que j'ai fait moi-même (pas les ✅ hérités de la liste de base)
    const custom = new Set(store.get("custom", []).map((p) => p.id)), ed = store.get("edits", {});
    for (const p of places) { const e = ed[p.id] || {}; p.mine = custom.has(p.id) || !!e.tested || !!e.rating || !!e.want; p.friends = []; }
    for (const r of SO.rows) {
      if (r.owner === meId() || !r.data || (window.Moderation && window.Moderation.isHidden("adresse", r.id))) continue;
      if (r.data.place && r.data.place.list === "pending") continue; // brouillon d'un ami envoyé par une ancienne version
      let p = by.get(r.id);
      const fp = r.data.place && window.gfCleanPlace ? window.gfCleanPlace({ ...r.data.place, id: String(r.id) }) : null;
      if (!p && fp && typeof gfPaused === "function" && gfPaused(fp)) continue; // Tel-Aviv / Jérusalem : en pause sauf pour le propriétaire
      if (!p && fp) { delete fp.comment; delete fp.commentDraft; delete fp.commentAvant; delete fp.toOrder; p = { ...fp, id: r.id, fromFriend: r.owner, tested: false, rating: 0, want: false, mine: false, friends: [] }; places.push(p); by.set(r.id, p); }
      const fr = Math.round(Number(r.data.rating) || 0);
      if (p) p.friends.push({ uid: r.owner, tested: !!r.data.tested, rating: fr >= 0 && fr <= 5 ? fr : 0, added: !!r.data.place, collab: r.data.collab === true, video: videoUrl(r.data.video), avisLe: jourOk(r.data.avisLe), avisMaj: jourOk(r.data.avisMaj), vu: r.updated_at,
        comment: typeof r.data.comment === "string" ? gfCoupe(r.data.comment, 1000) : "", deal: r.data.deal && typeof r.data.deal.t === "string" ? { t: gfCoupe(r.data.deal.t, 200), until: /^\d{4}-\d{2}-\d{2}$/.test(r.data.deal.until || "") ? r.data.deal.until : null } : null,
        photos: Array.isArray(r.data.photos) ? r.data.photos.filter(okPath).slice(0, 6) : [] });
    }
  }
  function isOf(p, w) {
    if ((p.friends || []).some((f) => f.uid === w && (f.tested || f.rating || f.added))) return true;
    return w === SO.ownerId && !p.fromFriend && !p.custom && !p.friendsOnly && SO.baseIds && SO.baseIds.has(p.id);
  }
  function match(p) {
    const w = SO.who; if (!w) return true;
    if (w === "me") return !!p.mine && !p.fromFriend;
    if ((p.friends || []).some((f) => f.uid === w)) return true;
    return w === SO.ownerId && !p.fromFriend && !p.custom && !p.friendsOnly && SO.baseIds && SO.baseIds.has(p.id);
  }

  /* ---------- lien vidéo d'un influenceur ----------
     Seulement l'adresse d'une vraie vidéo Instagram, TikTok, YouTube ou Facebook : on la réécrit
     nous-mêmes à partir du morceau reconnu (ni redirection, ni code de suivi, ni autre site). */
  function videoUrl(v) {
    if (typeof v !== "string") return "";
    let t = v.trim().slice(0, 600); const m = t.match(/https?:\/\/\S+/i); t = m ? m[0] : "https://" + t;
    let u; try { u = new URL(t); } catch (e) { return ""; }
    if (u.username || u.password || u.port) return "";
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, ""), path = u.pathname;
    const pick = (re, base) => { const r = path.match(re); return r ? base + r[1] : ""; };
    const id = (k, re) => { const x = u.searchParams.get(k) || ""; return re.test(x) ? x : ""; };
    if (host === "instagram.com") return pick(/^(\/(?:[\w.]+\/)?(?:reels?|p|tv)\/[\w-]+)\/?$/, "https://www.instagram.com") || pick(/^(\/share\/(?:(?:reel|p)\/)?[\w-]+)\/?$/, "https://www.instagram.com");
    if (host === "tiktok.com") return pick(/^(\/@[\w.-]+\/(?:video|photo)\/\d+)\/?$/, "https://www.tiktok.com") || pick(/^(\/t\/\w+)\/?$/, "https://www.tiktok.com");
    if (host === "vm.tiktok.com" || host === "vt.tiktok.com") return pick(/^(\/\w+)\/?$/, "https://" + host);
    if (host === "youtu.be") return pick(/^(\/[\w-]{6,20})\/?$/, "https://youtu.be");
    if (host === "youtube.com") { const y = path === "/watch" && id("v", /^[\w-]{6,20}$/); return y ? "https://www.youtube.com/watch?v=" + y : pick(/^(\/(?:shorts|live)\/[\w-]{6,20})\/?$/, "https://www.youtube.com"); }
    if (host === "facebook.com") { const f = /^\/watch\/?$/.test(path) && id("v", /^\d+$/); return f ? "https://www.facebook.com/watch/?v=" + f : pick(/^(\/reel\/\d+|\/[\w.-]+\/videos\/(?:[\w.-]+\/)?\d+|\/share\/[vr]\/\w+)\/?$/, "https://www.facebook.com"); }
    if (host === "fb.watch") return pick(/^(\/[\w-]+)\/?$/, "https://fb.watch");
    return "";
  }

  /* ---------- ce que je partage ---------- */
  const STRIP = ["comment", "want", "hidden", "friends", "fromFriend", "mine", "tested", "rating", "myPhotos", "photosOtees", "deal", "shareComment", "toOrder", "collab", "video", "videoPhoto", "commentDraft", "commentAvant", "ft", "texteRecu", "lu", "avisLe", "avisMaj"];
  let pubT = null;
  let chaine = Promise.resolve(), echec = false, panneReseau = false;
  const refuses = new Map(); // id → contenu que la base a refusé (message honnête, sans bloquer les autres avis)
  function publish() { clearTimeout(pubT); pubT = setTimeout(publishNow, 1500); }
  // Un envoi à la fois ; vrai quand tout est chez les amis (15 s au plus, l'envoi continue derrière).
  function publishNow() {
    clearTimeout(pubT);
    chaine = chaine.then(doPublish).catch(() => false);
    return Promise.race([chaine, new Promise((r) => setTimeout(() => r(false), 15000))]);
  }
  const dejaEnvoye = () => { try { return JSON.parse(localStorage.getItem("gfl.socialPushed." + meId()) || "{}"); } catch (e) { return {}; } };
  // Ce que mes amis doivent voir, adresse par adresse.
  function aPartager() {
    const custom = new Map(store.get("custom", []).map((p) => [p.id, p]));
    const out = {};
    const ed = store.get("edits", {});
    for (const p of S.places) {
      // Brouillons « À compléter » (lien, texte partagé, fiche lue par l'IA) : privés, jamais envoyés aux amis.
      if (p.fromFriend || p.hidden || p.list === "pending") continue;
      const isCustom = custom.has(p.id), e = isCustom ? custom.get(p.id) : (ed[p.id] || {});
      const ok = (t) => !window.Moderation || window.Moderation.propre(t);
      const ph = (e.myPhotos || []).filter(okPath).slice(-12), deal = e.deal && e.deal.t && ok(e.deal.t) ? { t: gfCoupe(e.deal.t, 200), until: e.deal.until || null } : null, com = e.shareComment && e.comment && ok(e.comment) ? gfCoupe(e.comment, 1000) : "", vid = SO.me.public_status === "oui" ? videoUrl(e.video) : "";
      if (!isCustom && !e.tested && !e.rating && !ph.length && !deal && !com && !vid) continue;
      const d = { tested: !!e.tested, rating: e.rating || 0 };
      if (ph.length) d.photos = ph; if (deal) d.deal = deal; if (com) d.comment = com; if (e.collab) d.collab = true; if (vid) d.video = vid; if (vid && okPath(e.videoPhoto)) d.videoPhoto = e.videoPhoto;
      if (d.tested || d.rating || com || vid) { if (e.avisLe) d.avisLe = e.avisLe; if (e.avisMaj) d.avisMaj = e.avisMaj; }
      if (isCustom) { const c = { ...custom.get(p.id) }; for (const k of STRIP) delete c[k]; d.place = c; }
      out[p.id] = d;
    }
    return out;
  }
  // Où en est l'avis de cette adresse : « envoye », « envoi », « attente » (réseau) ou « pseudo » (pas encore choisi).
  function avisEtat(id) {
    if (!SO.me) return SO.meChecked && navigator.onLine ? "pseudo" : "attente";
    const voulu = JSON.stringify(aPartager()[id]);
    if (voulu === JSON.stringify(dejaEnvoye()[id])) return "envoye";
    if (!navigator.onLine || (echec && panneReseau)) return "attente";
    if (voulu !== undefined && refuses.get(id) === voulu) return "refuse";
    return echec ? "erreur" : "envoi";
  }
  function majStatut() {
    const st = document.getElementById("avisStatus"), p = typeof current !== "undefined" && current && S.places.find((x) => x.id === current.id);
    if (st && p && typeof avisStatus === "function") st.outerHTML = avisStatus(p);
  }
  async function doPublish() {
    const me = meId(); if (!me || !SO.me || !S.base.length) return false;
    const out = aPartager(), prev = dejaEnvoye();
    const up = Object.entries(out).filter(([id, d]) => JSON.stringify(prev[id]) !== JSON.stringify(d)).map(([id, data]) => ({ owner: me, id, data, updated_at: new Date().toISOString() }));
    const del = Object.keys(prev).filter((id) => !out[id]);
    // Ce qui est arrivé est noté au fur et à mesure.
    const fait = { ...prev };
    const noter = () => localStorage.setItem("gfl.socialPushed." + me, JSON.stringify(fait));
    let refus = 0;
    try {
      for (let i = 0; i < up.length; i += 200) {
        const lot = up.slice(i, i + 200), r = await sb.from("gf_shared").upsert(lot);
        if (r.error) {
          // Une valeur refusée (400, 22xxx, 23xxx) : on envoie un par un pour que les autres passent.
          if (!(r.status === 400 || /^(22|23)/.test(r.error.code || ""))) throw r.error;
          for (const ligne of lot) {
            const u = await sb.from("gf_shared").upsert([ligne]);
            if (!u.error) { fait[ligne.id] = out[ligne.id]; refuses.delete(ligne.id); }
            else if (u.status === 400 || /^(22|23)/.test(u.error.code || "")) { refus++; refuses.set(ligne.id, JSON.stringify(out[ligne.id])); }
            else throw u.error;
          }
        } else for (const ligne of lot) { fait[ligne.id] = out[ligne.id]; refuses.delete(ligne.id); }
        noter();
      }
      if (del.length) { const r = await sb.from("gf_shared").delete().eq("owner", me).in("id", del); if (r.error) throw r.error; for (const id of del) delete fait[id]; }
      noter();
      echec = false; majStatut(); return !refus;
    } catch (e) {
      try { noter(); } catch (x) {}
      echec = true; panneReseau = sansReseau(e); majStatut(); return false; /* réessai au retour du réseau ou au prochain changement */
    }
  }
  // « Supprimer mon avis » : on note que l'adresse est encore chez les amis, même si ce téléphone ne le savait pas,
  // pour que l'effacement parte (maintenant, ou au retour du réseau).
  async function retirerAvis(id, videoPhoto) {
    const me = meId(); if (!me) return false;
    const prev = dejaEnvoye(); prev[id] = { retrait: Date.now() };
    try { localStorage.setItem("gfl.socialPushed." + me, JSON.stringify(prev)); } catch (e) {}
    if (okPath(videoPhoto)) sb.storage.from(BUCKET).remove([videoPhoto]).catch(() => {});
    await publishNow();
    return !(id in dejaEnvoye());
  }
  // Retour du réseau : ce qui n'est pas parti repart tout seul.
  addEventListener("online", async () => {
    if (!meId()) return;
    const attendait = echec;
    try { await load(); } catch (e) {}
    echec = false; if (!S.base.length) return;
    refresh();
    if (await publishNow()) { if (attendait) toast("Envoyé à tes amis"); }
    else setTimeout(publishNow, 5000);
  });

  /* ---------- actions ---------- */
  const handleOk = (x) => /^[a-z0-9._]{3,20}$/.test(x);
  const toHandle = (x) => String(x || "").trim().toLowerCase().replace(/^@/, "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9._]/g, "");
  // Une panne réseau se dit en français ; un message technique ne s'affiche jamais.
  const sansReseau = (e) => !navigator.onLine || /failed to fetch|load failed|networkerror|network request failed/i.test((e && (e.message || e)) + "");
  const PAS_DE_RESEAU = PAS_CONNEXION;
  const dire = (e, sinon) => (sansReseau(e) ? PAS_DE_RESEAU : e && e.name === "Error" && e.message ? e.message : sinon || "Impossible pour l'instant, réessaie");
  const verifie = (r, sinon) => { if (r.error) throw new Error(sansReseau(r.error) ? PAS_DE_RESEAU : sinon || "Impossible pour l'instant, réessaie"); return r; };
  async function setHandle(raw, name) {
    const handle = toHandle(raw); if (!handleOk(handle)) throw new Error("Pseudo : 3 à 20 lettres, chiffres, points ou _.");
    // Nom affiché : 30 caractères au plus, et pas de « Cozy Spots » ni « officiel » (même règle dans la base).
    name = gfCoupe(String(name || "").trim(), 30); if (/cozy ?spots|officiel/i.test(name) && !(SO.me && SO.me.is_owner)) name = "";
    if (window.Moderation && !(window.Moderation.propre(handle) && window.Moderation.propre(name))) throw new Error(window.Moderation.MESSAGE_REFUS + ".");
    const r = SO.me ? await sb.from("gf_profiles").update({ handle, name: name || gfCoupe(SO.me.name, 30) || null }).eq("user_id", meId()) : await sb.from("gf_profiles").insert({ handle, name: name || null });
    if (r.error) throw new Error(sansReseau(r.error) ? PAS_DE_RESEAU : /duplicate|unique/i.test(r.error.message) ? "Ce pseudo est déjà pris." : "Impossible d'enregistrer le pseudo.");
    rememberHandle(handle);
    await load().catch(() => {}); publish(); refresh();
  }
  async function follow(raw) {
    const handle = toHandle(raw); if (!handleOk(handle)) throw new Error("Pseudo invalide.");
    const { data: p } = verifie(await sb.from("gf_profiles").select("user_id,handle,name").eq("handle", handle).maybeSingle());
    if (!p) throw new Error("Personne avec ce pseudo.");
    if (p.user_id === meId()) throw new Error("C'est toi !");
    const r = await sb.from("gf_follows").insert({ follower: meId(), followee: p.user_id });
    if (r.error && !/duplicate/i.test(r.error.message)) verifie(r, "Demande impossible.");
    window.mesure && mesure("ami_suivi");
    await load().catch(() => {}); refresh(); return p;
  }
  const followed = (p) => (accepted().includes(p.user_id) ? `Tu suis ${p.name || "@" + p.handle}` : `Demande envoyée à ${p.name || "@" + p.handle}`);
  async function answer(follower, ok) {
    verifie(ok ? await sb.from("gf_follows").update({ status: "accepted" }).eq("follower", follower).eq("followee", meId())
      : await sb.from("gf_follows").delete().eq("follower", follower).eq("followee", meId()));
    await load().catch(() => {}); refresh();
  }
  async function unfollow(uid) { verifie(await sb.from("gf_follows").delete().eq("follower", meId()).eq("followee", uid)); if (SO.who === uid) SO.who = ""; await load().catch(() => {}); refresh(); }
  async function removeFollower(uid) { verifie(await sb.from("gf_follows").delete().eq("follower", uid).eq("followee", meId())); await load().catch(() => {}); refresh(); }

  function refresh() { if (!S.base.length) return; rebuild(); renderAll(); if (document.querySelector("[data-social]")) { const s = document.querySelector("[data-social]"); const v = document.getElementById("socialFollow")?.value; s.outerHTML = panelHtml(); if (v) { const i = document.getElementById("socialFollow"); i.value = v; search(v); } } const sh = document.querySelector("[data-social-short]"); if (sh) sh.outerHTML = settingsHtml(); updateBadge(); }

  /* ---------- affichage ---------- */
  function barHtml() {
    const ids = accepted(); if (!ids.length) return "";
    const chip = (v, label) => `<button class="chip ${SO.who === v ? "on" : ""}" data-who="${h(v)}">${h(label)}</button>`;
    return chip("", "Tout le monde") + chip("me", "Moi") + ids.sort((a, b) => (b === SO.ownerId) - (a === SO.ownerId) || nameOf(a).localeCompare(nameOf(b))).map((u) => chip(u, nameOf(u))).join("");
  }
  function renderBars() {
    renderMapBar();
    for (const [anchor, id] of [["#chipsParis", "whoParis"], ["#univPrec", "whoPrec"]]) {
      const a = document.querySelector(anchor); if (!a) continue;
      let el = document.getElementById(id); if (!el) { el = document.createElement("div"); el.id = id; el.className = "chips who-bar"; el.setAttribute("aria-label", "Adresses de qui"); a.parentNode.insertBefore(el, a); }
      el.innerHTML = barHtml(); el.hidden = !el.innerHTML;
    }
  }
  /* ---------- carte : défiler les amis et voir leurs adresses en plus des miennes ---------- */
  SO.mapWho = "";
  // Toute la liste de l'ami (pas seulement ce qu'il a en plus de moi), filtrable par ville et cuisine.
  SO.mapCity = ""; SO.mapCat = "";
  const mapOk = (p) => p.list !== "pending" && (!SO.mapCity || (typeof gfCityOf === "function" && gfCityOf(p) === SO.mapCity)) && (!SO.mapCat || (typeof gfGroup === "function" ? gfGroup(p) : p.cat) === SO.mapCat);
  const extras = (uid) => (S.places || []).filter((p) => p.lat && isOf(p, uid) && mapOk(p));
  const friendCount = (uid) => (S.places || []).filter((p) => p.lat && p.list !== "pending" && isOf(p, uid)).length;
  function mapBarHtml() {
    const ids = accepted().filter((u) => u !== meId()); if (!ids.length) return "";
    const chip = (v, label, n) => `<button class="chip ${SO.mapWho === v ? "on" : ""}" data-map-who="${h(v)}">${h(label)}${n != null ? ` <small>${n}</small>` : ""}</button>`;
    return chip("", "Ma carte") + ids.sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map((u) => chip(u, nameOf(u), SO.mapWho === u ? extras(u).length : friendCount(u))).join("")
      + (SO.mapWho && (SO.mapCity || SO.mapCat) ? `<button class="chip" data-map-clear>${h([SO.mapCity && typeof gfCities === "function" ? (gfCities(true).find((c) => c.id === SO.mapCity) || {}).name : "", SO.mapCat].filter(Boolean).join(" · "))} ✕</button>` : "");
  }
  function renderMapBar() {
    const ui = document.querySelector("#view-carte .map-ui"); if (!ui) return;
    let el = document.getElementById("mapWho");
    if (!el) { el = document.createElement("div"); el.id = "mapWho"; el.className = "map-who"; el.setAttribute("aria-label", "Carte de mes amis"); ui.appendChild(el); }
    el.innerHTML = mapBarHtml(); el.hidden = !el.innerHTML;
  }
  // Sur la carte, un ami choisi : seulement ses adresses que je n'ai pas.
  function mapMatch(p) { return SO.mapWho ? isOf(p, SO.mapWho) && mapOk(p) : null; }
  // Depuis « Les adresses de … » : la carte avec sa liste, dans la ville et la cuisine choisies.
  async function showOnMap(uid, city, cat) {
    SO.mapWho = uid; SO.mapCity = city || ""; SO.mapCat = cat || "";
    if (location.hash !== "#carte") { location.hash = "carte"; await new Promise((r) => setTimeout(r, 150)); }
    if (typeof map === "undefined" || !map) { if (typeof initMap === "function") await initMap(); }
    if (typeof map === "undefined" || !map) return;
    map.invalidateSize(); renderMapBar(); refreshMarkers(); fitWho();
  }
  function fitWho() {
    const pts = SO.mapWho ? extras(SO.mapWho) : [];
    if (pts.length && typeof map !== "undefined" && map) map.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), { padding: [50, 50], maxZoom: 15 });
    else if (SO.mapWho) toast(`Aucune adresse de ${nameOf(SO.mapWho)} à placer sur la carte ici`);
  }
  function sheetHtml(p) {
    const pub = SO.me && SO.me.public_status === "oui", qui = pub ? "mes abonnés" : "mes amis", Qui = pub ? "Mes abonnés" : "Mes amis";
    const mineLine = !p.fromFriend && meId() && (p.tested || p.rating || store.get("custom", []).some((c) => c.id === p.id))
      ? `<button class="btn ghost small" data-share-toggle="${h(p.id)}">${p.hidden ? '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> Masquée pour ' + qui + ' · la montrer' : '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg> ' + Qui + ' la voient · la masquer'}</button>` : "";
    // Les notes et commentaires des amis sont dans « Avis des amis » (avisBlock, extras.js).
    if (!mineLine && !p.fromFriend) return "";
    // Mon bouton a déjà son contour : pas de second cadre autour.
    return p.fromFriend ? `<div class="friends-box"><p class="muted small">Adresse de <b>${h(nameOf(p.fromFriend))}</b>.${window.Moderation && p.fromFriend !== SO.ownerId ? window.Moderation.blockBtn(p.fromFriend, nameOf(p.fromFriend)) : ""}</p></div>` : `<div>${mineLine}</div>`;
  }
  const avisMasque = (uid, pid) => !!(window.Moderation && window.Moderation.isHidden("avis", "ami:" + uid + ":" + pid));
  // Avis des amis : chaque ami qui a noté, testé, ajouté ou commenté l'adresse.
  function friendReviews(p) {
    return (p.friends || []).filter((f) => f.tested || f.rating || f.added || f.comment || f.video).filter((f) => !avisMasque(f.uid, p.id)).map((f) => ({ uid: f.uid, author: nameOf(f.uid), rating: f.rating, tested: f.tested, added: f.added, comment: f.comment, collab: f.collab, video: f.video, avisLe: f.avisLe, avisMaj: f.avisMaj, vu: f.vu, influenceur: isPublic(f.uid) }));
  }
  // Case sous « Mon avis » : mes amis voient mon commentaire (cochée d'office pour un nouveau commentaire).
  function shareBox(p) {
    if (!Acc.user || p.fromFriend) return "";
    const e = edit(p.id), on = e.shareComment !== undefined ? !!e.shareComment : !e.comment;
    return `<label class="share-comment"><input type="checkbox" data-share-comment ${on ? "checked" : ""}> ${SO.me && SO.me.public_status === "oui" ? "Tous mes abonnés voient" : "Mes amis voient"} aussi mon commentaire</label>${SO.me && SO.me.public_status === "oui" ? `<label class="share-comment"><input type="checkbox" data-collab ${e.collab ? "checked" : ""}> Collaboration commerciale (invitation ou paiement par le lieu)</label>
      <div class="edit-info video-champ"><label for="avisVideo">Lien de ta vidéo sur ce lieu (facultatif)</label><input id="avisVideo" type="url" inputmode="url" data-avis-video maxlength="600" autocapitalize="off" autocomplete="off" placeholder="https://www.instagram.com/reel/…" value="${h(videoUrl(e.video))}" aria-describedby="avisVideoMsg"><p class="small" id="avisVideoMsg" role="alert" hidden></p>${videoPhotoHtml(e)}</div>` : ""}`;
  }
  /* =====================================================================
     Fiches : photos des amis, bons plans des amis, offres des restos (Espace resto)
     ===================================================================== */
  SO.offers = []; SO.claims = []; SO.allClaims = []; SO.consent = new Set();
  const BUCKET = "gf-photos";
  const photoUrl = (path) => { try { return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl; } catch (e) { return ""; } };
  const okPath = (x) => typeof x === "string" && /^[0-9a-f-]{36}\/[\w.-]{6,80}\.(jpe?g|webp|png)$/i.test(x);
  const today = () => new Date().toISOString().slice(0, 10);
  const live = (until) => !until || String(until) >= today();
  const frDate = (d) => { try { return new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long" }); } catch (e) { return d; } };
  const edit = (id) => { const c = store.get("custom", []).find((x) => x.id === id); return c || store.get("edits", {})[id] || {}; };
  const isOwner = () => !!(SO.me && SO.me.is_owner);
  async function loadExtras() {
    const me = meId(); if (!me) return;
    const [o, c, k] = await Promise.all([
      sb.from("gf_offers").select("id,place_id,place_name,author,text,until,photo,created_at").order("created_at", { ascending: false }).limit(500),
      sb.from("gf_venue_claims").select("*").order("created_at", { ascending: false }).limit(200),
      sb.from("gf_photo_consent").select("place_id").limit(5000),
    ]);
    if (!k.error) { SO.consent = new Set((k.data || []).map((x) => x.place_id)); try { localStorage.setItem("gfl.photoConsent", JSON.stringify([...SO.consent])); } catch (e) {} }
    if (!o.error) SO.offers = (o.data || []).filter((x) => live(x.until) && !(window.Moderation && window.Moderation.isHidden("offre", x.id)));
    if (!c.error) { SO.allClaims = c.data || []; SO.claims = SO.allClaims.filter((x) => x.user_id === me); }
    try { localStorage.setItem("gfl.offersCache", JSON.stringify(SO.offers)); } catch (e) {}
  }
  try { SO.offers = JSON.parse(localStorage.getItem("gfl.offersCache") || "[]"); SO.consent = new Set(JSON.parse(localStorage.getItem("gfl.photoConsent") || "[]")); } catch (e) {}
  const ownerClaims = () => (isOwner() ? SO.allClaims.filter((c) => c.status === "pending") : []);
  const myClaim = (pid) => SO.claims.find((c) => c.place_id === pid);
  const offersFor = (pid) => SO.offers.filter((o) => o.place_id === pid);

  /* Photos : réduites sur le téléphone (1280 px, JPEG) avant l'envoi. */
  const illisible = () => Object.assign(new Error("Cette image ne s'ouvre pas. Choisis une autre photo (JPEG ou PNG)."), { definitif: true });
  function shrink(file) {
    return new Promise((res, rej) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)); const c = document.createElement("canvas"), x = c.getContext("2d"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); /* PNG transparent : blanc, pas noir */ x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob((b) => (b ? res(b) : rej(illisible())), "image/jpeg", 0.82); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(illisible()); };
      img.src = url;
    });
  }
  async function upload(file) {
    const blob = await shrink(file);
    const rnd = Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, "0")).join("");
    const path = `${meId()}/${rnd}.jpg`;
    const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw new Error(/bucket|not found/i.test(error.message) ? "Les photos s'activeront dès que la base sera mise à jour." : sansReseau(error) ? PAS_DE_RESEAU : "Photo non envoyée. Réessaie dans un moment.");
    return path;
  }
  // Photo retirée sans réseau : son fichier est effacé dès que possible (avant, il restait lisible par son adresse).
  const RESTES = "gfl.social.photosAEffacer";
  const restes = () => { try { return JSON.parse(localStorage.getItem(RESTES) || "[]"); } catch (e) { return []; } };
  const noterRestes = (L) => { try { if (L.length) localStorage.setItem(RESTES, JSON.stringify(L.slice(-200))); else localStorage.removeItem(RESTES); } catch (e) {} };
  let effaceEnCours = false;
  async function effacerRestes(ajout) {
    if (ajout) noterRestes([...new Set([...restes(), ajout])]);
    const moi = meId(), L = moi ? restes().filter((x) => x.startsWith(moi + "/")) : [];
    if (!L.length || effaceEnCours) return;
    effaceEnCours = true;
    try { const { error } = await sb.storage.from(BUCKET).remove(L); if (!error) noterRestes(restes().filter((x) => !L.includes(x))); } catch (e) {}
    effaceEnCours = false;
  }
  window.addEventListener("online", () => setTimeout(() => effacerRestes(), 1500));
  Acc.ready.then((u) => u && setTimeout(() => effacerRestes(), 5000)).catch(() => {});
  function pickPhoto(cb, who) {
    const ok = confirm(who === "resto" ? "Tu confirmes que cette photo appartient à ton restaurant et autorises Cozy Spots à l'afficher sur ta fiche ?" : "Tu confirmes avoir pris cette photo toi-même ? Elle sera visible par tes amis sur la fiche, et tu pourras la retirer quand tu veux.");
    if (!ok) return;
    const i = document.createElement("input"); i.type = "file"; i.accept = "image/*";
    const envoyer = async (f) => { toast("Envoi de la photo…", "attente"); try { await cb(await upload(f)); effacerRestes(); } catch (x) { toast(dire(x, "Photo non envoyée"), x && x.definitif ? undefined : { retry: () => envoyer(f) }); } };
    i.onchange = () => { const f = i.files && i.files[0]; if (f) envoyer(f); };
    i.click();
  }

  /* Photos à mettre en tête de la galerie : les miennes, celles des amis, celle de l'offre du resto. Vraies photos prises sur place. */
  function extraPhotos(p) {
    const out = [];
    for (const path of edit(p.id).myPhotos || []) if (okPath(path)) out.push(photoUrl(path));
    for (const f of p.friends || []) for (const path of f.photos || []) if (okPath(path) && !(window.Moderation && window.Moderation.isHidden("photo", path))) out.push(photoUrl(path));
    for (const o of offersFor(p.id)) if (okPath(o.photo)) out.push(photoUrl(o.photo));
    return out;
  }

  function sheetMore(p) {
    if (!Acc.user) return "";
    const e = edit(p.id), fr = (p.friends || []).filter((f) => f.uid !== meId());
    const off = offersFor(p.id), deals = fr.filter((f) => f.deal && live(f.deal.until) && !(window.Moderation && window.Moderation.isHidden("bonplan", f.uid + ":" + p.id)));
    const mine = (e.myPhotos || []).filter(okPath), theirs = fr.flatMap((f) => (f.photos || []).filter(okPath).map((path) => ({ path, uid: f.uid }))).filter((x) => !(window.Moderation && window.Moderation.isHidden("photo", x.path)));
    const claim = myClaim(p.id), myDeal = e.deal && live(e.deal.until) ? e.deal : null;
    const rep = (kind, id, label, uid) => (window.Moderation ? window.Moderation.reportBtn(kind, id, label, uid, true) : "");
    const offerHtml = (o) => `<li class="offer"><span class="offer-badge">Offre du resto</span>${okPath(o.photo) ? `<img src="${h(photoUrl(o.photo))}" alt="" loading="lazy">` : ""}<p>${h(o.text)}</p>${window.gfAlcool ? window.gfAlcool(o.text) : ""}
      <small class="muted">${o.until ? "Jusqu'au " + h(frDate(o.until)) : "Sans date de fin"}</small>${o.author === meId() || isOwner() ? ` <button class="linkish small" data-offer-del="${h(o.id)}">Retirer</button>` : rep("offre", o.id, `Offre de ${p.name}`, o.author)}${window.OffreMembre ? window.OffreMembre.boutons(p, o) : ""}</li>`;
    return `<section class="block social-more" data-social-more="${h(p.id)}">
      ${off.length ? `<div class="block-head"><h3>Offres du resto</h3></div><ul class="offers">${off.map(offerHtml).join("")}</ul>` : ""}
      <div class="block-head"><h3>Bons plans</h3></div>
      ${deals.length ? `<ul class="deals">${deals.map((f) => `<li><b>${h(nameOf(f.uid))}</b> : ${h(f.deal.t)}${f.deal.until ? ` <small class="muted">jusqu'au ${h(frDate(f.deal.until))}</small>` : ""} ${rep("bonplan", f.uid + ":" + p.id, `Bon plan de ${nameOf(f.uid)}`, f.uid)}</li>`).join("")}</ul>` : ""}
      ${myDeal ? `<p class="my-deal">Ton bon plan : <b>${h(myDeal.t)}</b>${myDeal.until ? ` · jusqu'au ${h(frDate(myDeal.until))}` : ""} <button class="linkish small" data-deal-del>retirer</button></p>` : ""}
      ${!deals.length && !myDeal && !off.length ? `<p class="muted small">Pas encore de bon plan ici (menu du midi, happy hour, offre TheFork…).</p>` : ""}
      ${myDeal ? "" : `<button class="btn small" data-deal-add>+ Ajouter un bon plan</button>`}
      ${/thefork\./i.test(p.booking || "") ? ` <a class="btn ghost small" href="${h(typeof bookUrl === "function" ? bookUrl(p.booking) : p.booking)}" target="_blank" rel="noopener">Voir les offres TheFork</a>` : ""}
      <div class="block-head" style="margin-top:14px"><h3>Photos des amis</h3><span class="rating-label">${mine.length + theirs.length || ""}</span></div>
      ${mine.length || theirs.length ? `<div class="fr-photos">${mine.map((path) => `<figure><img src="${h(photoUrl(path))}" alt="" loading="lazy"><figcaption>Moi <button class="linkish" data-photo-del="${h(path)}">retirer</button></figcaption></figure>`).join("")}${theirs.map((x) => `<figure><img src="${h(photoUrl(x.path))}" alt="" loading="lazy"><figcaption>${h(nameOf(x.uid))} ${rep("photo", x.path, `Photo de ${nameOf(x.uid)}`, x.uid)}</figcaption></figure>`).join("")}</div>` : `<p class="muted small">Ajoute une photo prise sur place : tes amis la verront sur la fiche.</p>`}
      <button class="btn small" data-photo-add>+ Ajouter une photo</button>
      <div class="resto-zone">${claim && claim.status === "approved" ? `<h4>Espace resto</h4><form class="edit-info" data-offer-form><label>Ton offre ou ton bon plan</label><textarea name="t" rows="2" maxlength="300" required placeholder="Ex. -20 % sur l'addition du lundi au jeudi midi"></textarea><label>Jusqu'au (facultatif)</label><input type="date" name="until" min="${today()}"><div class="row-actions"><button class="btn primary small" type="submit">Publier l'offre</button><button class="btn ghost small" type="button" data-offer-photo>Avec une photo</button></div></form>
          <label class="share-comment"><input type="checkbox" data-photo-consent ${SO.consent.has(p.id) ? "checked" : ""}> J'autorise Cozy Spots à afficher sur ma fiche les photos de notre site internet</label>`
        : isOwner() ? `<label class="share-comment"><input type="checkbox" data-photo-consent ${SO.consent.has(p.id) ? "checked" : ""}> Le resto a donné son accord pour ses photos (par écrit)</label>` : ""}</div>
    </section>`;
  }
  // En haut de la fiche, même sans compte : la demande d'Espace resto (la page Bons plans dit d'y toucher).
  function claimHtml(p) {
    const c = Acc.user && myClaim(p.id);
    if (c) return c.status === "approved" ? "" : `<p class="muted small">Espace resto : ta demande pour gérer cette fiche est en cours de vérification.</p>`;
    return `<button class="link-btn" data-claim>C'est ton établissement ? Publie tes offres ici</button>`;
  }
  function friendsLineComment(f) { return f.comment ? (window.AvisVocal ? window.AvisVocal.friendHtml(f.comment) : `<q>${h(f.comment.slice(0, 280))}</q>`) : ""; }

  /* ---------- accueil : ce que font les amis, et les offres des restos ---------- */
  function homeHtml() {
    if (!Acc.user) return publicsHtml();
    const byId = new Map(S.places.map((p) => [p.id, p]));
    const acts = SO.rows.filter((r) => r.owner !== meId() && r.owner !== SO.ownerId && r.data && byId.has(r.id) && !(window.Moderation && window.Moderation.isHidden("adresse", r.id)) && !avisMasque(r.owner, r.id))
      .sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || ""))).slice(0, 8);
    const offs = SO.offers.filter((o) => byId.has(o.place_id)).slice(0, 10);
    const verb = (d) => [d.place ? "a ajouté" : d.tested ? "a testé" : d.rating ? "a noté" : "aime", d.rating ? " " + "★".repeat(Math.max(0, Math.min(5, Math.round(d.rating)))) : ""];
    const reqN = requests().length;
    const rep = nouvelles().filter((m) => byId.has(m.place_id)), der = [...new Map(rep.map((m) => [m.place_id + m.fan, m])).values()].reverse().slice(0, 3);
    const repHtml = der.length ? `<section class="sec"><div class="sec-h"><h2>On t'a répondu</h2></div><div class="fr-feed">${der.map((m) => `<button class="fr-act-row" data-gf-id="${h(m.place_id)}">${avatar(m.author)}<span><b>${h(nameOf(m.author))}</b> sur <b>${h(byId.get(m.place_id).name)}</b><q>${h(m.texte.slice(0, 120))}</q></span></button>`).join("")}</div></section>` : "";
    if (!acts.length && !offs.length) return `${repHtml}${publicsHtml()}<section class="sec"><button class="fr-cta" data-open-friends>${reqN ? `<b>${reqN} demande${reqN > 1 ? "s" : ""} d'amis</b><span>Touche pour répondre</span>` : `<b>Ajoute tes amis</b><span>Vois leurs adresses, leurs avis, leurs photos et leurs bons plans</span>`}<i>›</i></button></section>`;
    return `${repHtml}${publicsHtml()}${offs.length ? `<section class="sec"><div class="sec-h"><h2>Offres des restos</h2></div><div class="rail">${offs.map((o) => { const p = byId.get(o.place_id); return `<button class="offer-tile" data-gf-id="${h(p.id)}"><span class="offer-badge">Offre</span><b>${h(p.name)}</b><span>${h(o.text.slice(0, 90))}</span>${o.until ? `<small>jusqu'au ${h(frDate(o.until))}</small>` : ""}</button>`; }).join("")}</div></section>` : ""}
    ${acts.length ? `<section class="sec"><div class="sec-h"><h2>Chez tes amis</h2><button class="all" data-open-friends>${reqN ? `${reqN} demande${reqN > 1 ? "s" : ""} ›` : "Mes amis ›"}</button></div><div class="fr-feed">${acts.map((r) => { const p = byId.get(r.id), [v, st] = verb(r.data); return `<button class="fr-act-row" data-gf-id="${h(p.id)}">${avatar(r.owner)}<span><b>${h(nameOf(r.owner))}</b> ${v} <b>${h(p.name)}</b>${st}${r.data.collab === true ? COLLAB : ""}${r.data.comment ? `<q>${h((window.AvisVocal ? window.AvisVocal.oneLine(r.data.comment) : String(r.data.comment)).slice(0, 90))}</q>` : ""}${r.data.deal && live(r.data.deal.until) ? `<em>Bon plan : ${h(String(r.data.deal.t).slice(0, 80))}</em>` : ""}</span></button>`; }).join("")}</div></section>` : ""}`;
  }

  /* ---------- clics de la fiche ---------- */
  async function claimFlow(p) {
    const role = prompt(`Tu gères ${p.name} ? Indique ton rôle (gérant, propriétaire, chef…)`, ""); if (!role) return;
    const contact = prompt("Un téléphone ou un e-mail professionnel pour vérifier que c'est bien toi", ""); if (!contact) return;
    const { error } = await sb.from("gf_venue_claims").insert({ place_id: p.id, place_name: p.name, role: gfCoupe(role, 80), contact: gfCoupe(contact, 200) });
    if (error) throw new Error(/does not exist|relation/i.test(error.message) ? "L'Espace resto s'activera dès que la base sera mise à jour." : "Demande non envoyée, réessaie.");
    await loadExtras(); toast("Demande envoyée : on te recontacte pour vérifier, puis tu pourras publier tes offres"); openSheet(p.id, true);
  }
  async function postOffer(p, form, photo) {
    const t = form.querySelector("[name=t]").value.trim(), until = form.querySelector("[name=until]").value || null;
    if (t.length < 3) throw new Error("Écris ton offre");
    if (window.Moderation && !window.Moderation.propre(t)) throw new Error(window.Moderation.MESSAGE_REFUS);
    const { error } = await sb.from("gf_offers").insert({ place_id: p.id, place_name: p.name, text: gfCoupe(t, 300), until, photo: photo || null });
    if (error) throw new Error("Offre non publiée, réessaie.");
    await loadExtras(); toast("Offre publiée : tous les membres la voient sur la fiche"); openSheet(p.id, true);
  }
  // Le message d'erreur part dès que le lien devient bon : sinon le bouton « Enregistrer » bouge sous le doigt.
  document.addEventListener("input", (e) => {
    if (!e.target.matches("[data-avis-video]") || (e.target.value.trim() && !videoUrl(e.target.value))) return;
    e.target.setAttribute("aria-invalid", "false"); document.getElementById("avisVideoMsg").hidden = true;
    zonePhoto(e.target);
  });
  document.addEventListener("change", async (e) => {
    if (e.target.matches("[data-photo-consent]") && current) {
      const pid = current.id, on = e.target.checked;
      const r = on ? await sb.from("gf_photo_consent").insert({ place_id: pid }) : await sb.from("gf_photo_consent").delete().eq("place_id", pid);
      if (r.error && !/duplicate/i.test(r.error.message)) { e.target.checked = !on; toast(/does not exist|relation/i.test(r.error.message) ? "S'activera dès que la base sera mise à jour" : dire(r.error, "Choix non enregistré. Réessaie dans un moment.")); return; }
      if (on) SO.consent.add(pid); else SO.consent.delete(pid);
      try { localStorage.setItem("gfl.photoConsent", JSON.stringify([...SO.consent])); } catch (x) {}
      toast(on ? "Merci ! Les photos de votre site s'affichent sur la fiche" : "Accord retiré : les photos de votre site ne s'affichent plus");
      try { rebuild(); renderAll(); openSheet(pid, true); } catch (x) { /* la fiche se mettra à jour à la prochaine ouverture */ }
      return;
    }
    if (e.target.matches("[data-collab]") && current) { setEdit(current.id, { collab: e.target.checked }); publish(); toast(e.target.checked ? "Mention affichée sur ton avis" : "Mention retirée"); return; }
    if (e.target.matches("[data-avis-video]") && current) {
      const raw = e.target.value.trim(), url = videoUrl(raw), msg = document.getElementById("avisVideoMsg"), bad = !!raw && !url;
      e.target.setAttribute("aria-invalid", bad); msg.hidden = !bad;
      msg.textContent = bad ? "Ce lien n'est pas reconnu, il n'est pas enregistré. Colle le lien d'une vidéo Instagram, TikTok, YouTube ou Facebook." : "";
      if (bad) return;
      if (url === videoUrl(edit(current.id).video)) { e.target.value = url; return; }
      const img = edit(current.id).videoPhoto;
      e.target.value = url; setEdit(current.id, url ? { video: url } : { video: "", videoPhoto: "" }); publish();
      if (!url && okPath(img)) sb.storage.from(BUCKET).remove([img]).catch(() => {}); // sans lien, l'image ne sert plus
      zonePhoto(e.target);
      toast(!url ? "Lien de la vidéo retiré" : current.hidden ? "Lien enregistré. Cette adresse est masquée pour tes abonnés." : "Tes abonnés voient ta vidéo sous ton avis"); return;
    }
    if (!e.target.matches("[data-share-comment]") || !current) return;
    setEdit(current.id, { shareComment: e.target.checked }); publish();
    { const st = document.getElementById("avisStatus"), p = S.places.find((x) => x.id === current.id) || current; if (st && typeof avisStatus === "function") st.outerHTML = avisStatus(p); }
    toast(e.target.checked ? "Tes amis voient ton commentaire" : "Ton commentaire redevient privé");
  });
  document.addEventListener("submit", async (e) => {
    if (!e.target.matches("[data-offer-form]") || !current) return; e.preventDefault();
    const b = e.target.querySelector("[type=submit], button:not([type])"), avant = b && b.textContent;
    if (b && b.disabled) return;
    if (b) { b.disabled = true; b.textContent = "Publication…"; }
    try { await postOffer(current, e.target, null); } catch (x) { toast(dire(x)); if (b) { b.disabled = false; b.textContent = avant; } }
  });
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-photo-add],[data-photo-del],[data-deal-add],[data-deal-del],[data-claim],[data-offer-del],[data-offer-photo],[data-claim-ok],[data-claim-no]"); if (!t) return;
    const p = current;
    try {
      if (t.dataset.claimOk || t.dataset.claimNo) {
        const [pid, uid] = (t.dataset.claimOk || t.dataset.claimNo).split("|");
        const q = t.dataset.claimOk ? sb.from("gf_venue_claims").update({ status: "approved" }) : sb.from("gf_venue_claims").delete();
        t.disabled = true;
        const { error } = await q.eq("place_id", pid).eq("user_id", uid); verifie({ error });
        await loadExtras(); refresh(); toast(t.dataset.claimOk ? "Resto validé : il peut publier ses offres" : "Demande refusée"); return;
      }
      if (!p) return;
      if (t.hasAttribute("data-photo-add")) { if ((edit(p.id).myPhotos || []).length >= 6) { toast("6 photos au maximum : retires-en une d'abord"); return; } pickPhoto(async (path) => { const avant = edit(p.id).myPhotos || [];
        // Deux envois en même temps : pas plus de 6. Et la fiche ne se rouvre que si on y est encore.
        if (avant.length >= 6) { effacerRestes(path); toast("6 photos au maximum : celle-ci n'est pas ajoutée"); return; }
        setEdit(p.id, { myPhotos: [...avant, path] }); publish(); if (current && current.id === p.id && !$("#sheet").hidden) openSheet(p.id, true); toast(`Photo ajoutée à « ${p.name} » : tes amis la voient`); }); return; }
      if (t.dataset.photoDel) { const path = t.dataset.photoDel; setEdit(p.id, { myPhotos: (edit(p.id).myPhotos || []).filter((x) => x !== path), photosOtees: [...(edit(p.id).photosOtees || []), path].slice(-60) }); publish(); effacerRestes(path); openSheet(p.id, true); return; }
      if (t.hasAttribute("data-deal-add")) {
        const txt = prompt("Ton bon plan (ex. menu midi 19 €, happy hour 18h-20h, -30 % sur TheFork)", ""); if (!txt || txt.trim().length < 3) return;
        let until = prompt("Valable jusqu'à quand ? (ex. 31/12) Laisse vide si pas de date", "");
        const m = /^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?$/.exec((until || "").trim());
        if (m) { const y = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : String(new Date().getFullYear() + (Number(m[2]) < new Date().getMonth() + 1 ? 1 : 0)); until = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; } else until = null;
        if (window.Moderation && window.Moderation.refus(txt)) return;
        setEdit(p.id, { deal: { t: gfCoupe(txt.trim(), 200), until } }); publish(); openSheet(p.id, true); toast("Bon plan ajouté : tes amis le voient"); return;
      }
      if (t.hasAttribute("data-deal-del")) { setEdit(p.id, { deal: null }); publish(); openSheet(p.id, true); return; }
      if (t.hasAttribute("data-claim")) {
        if (!Acc.user) { await Acc.signIn(`Pour gérer la fiche «\u00a0${p.name}\u00a0», crée d'abord un compte gratuit. Ensuite, rouvre la fiche et touche à nouveau « C'est ton établissement ? ».`); return; }
        await claimFlow(p); return;
      }
      if (t.dataset.offerDel) { if (!confirm("Retirer cette offre ?")) return; t.disabled = true; verifie(await sb.from("gf_offers").delete().eq("id", t.dataset.offerDel), "Offre non retirée. Réessaie dans un moment."); await loadExtras(); openSheet(p.id, true); toast("Offre retirée"); return; }
      if (t.hasAttribute("data-offer-photo")) { const form = t.closest("form"); if (!form.querySelector("[name=t]").value.trim()) { toast("Écris d'abord ton offre"); return; } pickPhoto((path) => postOffer(p, form, path), "resto"); return; }
    } catch (x) { t.disabled = false; toast(dire(x)); }
  });

  // L'appli des stores n'a pas d'adresse web, et le site est sur invitation : elle envoie la page « Rejoindre » du site
  // (installer l'appli, créer son compte, chercher le pseudo).
  const myLink = () => { if (!SO.me) return ""; const who = encodeURIComponent(SO.me.handle); return window.GF_NATIVE && window.GATE_CFG ? `${window.GATE_CFG.link}rejoindre.html?suivre=${who}` : `${location.origin + location.pathname}?suivre=${who}`; };
  const countOf = (uid) => SO.rows.filter((r) => r.owner === uid).length;
  const initial = (uid) => h((nameOf(uid).replace(/^@/, "")[0] || "?").toUpperCase());
  const avatar = (uid) => `<span class="fr-ava" style="background:${["#1d3b78", "#2c7a4b", "#c23b3b", "#d0782a", "#7a4ea3", "#0f7c8a"][[...String(uid)].reduce((a, c) => a + c.charCodeAt(0), 0) % 6]}">${initial(uid)}</span>`;
  function qrSvg(text) {
    if (typeof qrcode !== "function" || !text) return "";
    try { const q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); } catch (e) { return ""; }
  }
  /* Le panneau « Mes amis » : bien visible (bouton en haut de l'écran), tout se fait en un toucher. */
  function panelHtml() {
    const me = SO.me, req = requests(), ids = accepted();
    const pend = SO.follows.filter((f) => f.follower === meId() && f.status === "pending");
    const followers = SO.follows.filter((f) => f.followee === meId() && f.status === "accepted");
    const block = (u) => (window.Moderation && u !== SO.ownerId ? `<span style="white-space:nowrap">${window.Moderation.reportBtn("membre", u, `Profil de ${nameOf(u)}`, u)}${window.Moderation.blockBtn(u, nameOf(u))}</span>` : "");
    if (!Acc.user) return `<section class="block" data-social><p class="muted small">${Acc.guest ? "Avec un compte gratuit, tu suis tes amis et tu vois leurs adresses préférées." : "Connecte-toi pour retrouver tes amis."}</p>${Acc.guest ? `<div class="row-actions"><button class="btn primary" data-signin>Me connecter ou créer mon compte</button></div>` : ""}</section>`;
    return `<div data-social>
      ${req.length ? `<section class="block fr-req"><h3>${req.length === 1 ? "1 personne veut te suivre" : req.length + " personnes veulent te suivre"}</h3><ul class="social-list">${req.map((f) => `<li>${avatar(f.follower)}<span class="fr-name">${h(nameOf(f.follower))}</span><span class="fr-act"><button class="btn primary small" data-social-ok="${f.follower}" data-also="1">Accepter</button><button class="btn ghost small" data-social-no="${f.follower}">Refuser</button>${block(f.follower)}</span></li>`).join("")}</ul>
        <p class="muted small">En acceptant, cette personne voit tes adresses, et tu lui envoies une demande en retour.</p></section>` : ""}
      ${ownerClaims().length ? `<section class="block fr-req"><h3>Restos à vérifier</h3><ul class="social-list">${ownerClaims().map((c) => `<li><span class="fr-name">${h(c.place_name)}<small class="muted">${h(nameOf(c.user_id) === "?" ? "" : nameOf(c.user_id) + " · ")}${h(c.role)} · ${h(c.contact)}</small></span><span class="fr-act"><button class="btn primary small" data-claim-ok="${h(c.place_id)}|${h(c.user_id)}">Valider</button><button class="btn ghost small" data-claim-no="${h(c.place_id)}|${h(c.user_id)}">Refuser</button></span></li>`).join("")}</ul>
        <p class="muted small">Appelle ou écris au contact pour vérifier que c'est bien le resto, puis valide : il pourra publier ses offres sur sa fiche.</p></section>` : ""}
      ${askBlock()}
      ${videosBlock()}
      <section class="block fr-me">
        ${me ? `<div class="fr-card">${qrSvg(myLink()) ? `<div class="fr-qr" aria-label="QR code de ton profil">${qrSvg(myLink())}</div>` : ""}
          <div><p class="fr-handle">@${h(me.handle)}</p><p class="muted small">Ton ami scanne ce code avec l'appareil photo de son téléphone, ou tu lui envoies ton lien.</p></div></div>
          <div class="row-actions"><button class="btn primary" data-social-link="${h(myLink())}">Inviter un ami</button><button class="btn ghost" data-social-rename>Changer de pseudo</button></div>`
        : `<p class="muted small">Choisis un pseudo pour que tes amis puissent te retrouver.</p><div class="row-actions"><button class="btn primary" data-social-rename>Choisir mon pseudo</button></div>`}
      </section>
      <section class="block"><h3>Trouver un ami</h3>
        <input id="socialFollow" type="search" placeholder="Pseudo ou prénom" autocapitalize="off" autocomplete="off" enterkeyhint="search">
        <ul class="social-list" id="socialFound"></ul>
      </section>
      ${(() => {
        /* Chaque personne n'apparaît qu'une fois : amis (on se suit tous les deux), je suis, me suivent. */
        const fol = new Set(followers.map((f) => f.follower)), sent = new Set(pend.map((f) => f.followee));
        const mutual = ids.filter((u) => fol.has(u)), onlyMe = ids.filter((u) => !fol.has(u)), onlyThem = [...fol].filter((u) => !ids.includes(u));
        const sub = (u) => (u === SO.ownerId ? "liste de base" : countOf(u) + " adresse" + (countOf(u) > 1 ? "s" : ""));
        const row = (u, extra, acts) => `<li>${avatar(u)}<span class="fr-name">${h(nameOf(u))}<small class="muted">${extra}</small></span><span class="fr-act">${acts}</span></li>`;
        const see = (u) => `<button class="btn small" data-social-see="${u}">Ses adresses</button>`;
        const sec = (title, n, body, hint) => (n ? `<section class="block"><h3>${title} <small class="muted">${n}</small></h3>${hint ? `<p class="muted small">${hint}</p>` : ""}<ul class="social-list">${body}</ul></section>` : "");
        return sec("Amis", mutual.length, mutual.map((u) => row(u, sub(u), see(u) + (u === SO.ownerId ? "" : `<button class="btn ghost small" data-social-unfollow="${u}">Ne plus suivre</button>${block(u)}`))).join(""), "Vous vous suivez : chacun voit les adresses de l'autre.")
          + sec("Je suis", onlyMe.length + [...sent].filter((u) => !fol.has(u)).length,
            onlyMe.map((u) => row(u, sub(u), see(u) + (u === SO.ownerId ? "" : `<button class="btn ghost small" data-social-unfollow="${u}">Ne plus suivre</button>${block(u)}`))).join("")
            + pend.filter((f) => !fol.has(f.followee)).map((f) => row(f.followee, "En attente de réponse", `<button class="linkish" data-social-unfollow="${f.followee}">annuler</button>`)).join(""), onlyMe.length ? "Tu vois leurs adresses, eux ne te suivent pas." : "")
          + sec("Me suivent", onlyThem.length, onlyThem.map((u) => row(u, sent.has(u) ? "ta demande de suivi est envoyée" : "voit tes adresses",
            (sent.has(u) ? "" : `<button class="btn primary small" data-social-followback="${u}">Suivre aussi</button>`) + `<button class="btn ghost small" data-social-remove="${u}">Retirer</button>${block(u)}`)).join(""), "Ils voient tes adresses. Suis-les aussi pour voir les leurs.");
      })()}
      ${publicBlock()}
      <p class="muted small fr-note">Tes amis voient les adresses que tu as ajoutées et celles que tu as testées, avec ta note, tes photos, tes bons plans, et ton commentaire si la case est cochée sous ton avis. Quand tu réponds à l'avis d'un ami, vous êtes les seuls à voir vos réponses. Tes envies restent privées, et tu peux masquer une adresse depuis sa fiche.</p>
    </div>`;
  }
  // Lien d'un ami (?suivre=pseudo) : « Mes amis » avec son pseudo rempli. Rien n'est envoyé sans toucher « Suivre ».
  function montrerAmi(q) {
    const hq = toHandle(q);
    if (!hq || hq === (SO.me && SO.me.handle)) return;
    openFriends();
    const i = document.getElementById("socialFollow");
    if (i) { i.value = hq; search(hq); } else amiVoulu = hq;
  }
  // Le même lien collé ou partagé dans l'appli, déjà ouverte.
  async function suivreLien(q) {
    if (Acc.user) return montrerAmi(q);
    const hq = toHandle(q); if (!hq) return;
    try { localStorage.setItem("gfl.suivre", hq); } catch (x) {}
    if (confirm(`Pour suivre @${hq}, crée ton compte gratuit (ou connecte-toi). Continuer ?`) && Acc.signIn) await Acc.signIn();
  }
  function openFriends() {
    if (typeof openPanel !== "function") return;
    // Rien en mémoire encore : des blocs gris, pas un panneau vide qui ferait croire qu'on n'a ni pseudo ni amis.
    const attente = !!Acc.user && !SO.meChecked && !SO.me;
    openPanel(`<h2 class="panel-title">Mes amis</h2>${attente ? `<div data-social>${gfSquelette(3)}</div>` : panelHtml()}`, "friends-panel");
    load().then(() => { const s = document.querySelector("[data-social]"); if (s) { const v = document.getElementById("socialFollow")?.value || amiVoulu; s.outerHTML = panelHtml(); const i = document.getElementById("socialFollow"); if (v && i) { i.value = v; amiVoulu = ""; search(v); } } updateBadge(); }).catch((e) => {
      const s = document.querySelector("[data-social]");
      if (s && attente) s.innerHTML = `<p class="muted small">${h(dire(e, "Tes amis n'ont pas pu être chargés. Réessaie dans un moment."))}</p><button class="btn" type="button" data-open-friends>Réessayer</button>`;
    });
  }
  let amiVoulu = ""; // pseudo reçu par lien, à remettre dans la recherche une fois le panneau chargé
  /* Recherche en direct, par pseudo ou prénom (les profils sont lisibles par les comptes connectés). */
  let findT = null, findSeq = 0;
  function search(raw) {
    clearTimeout(findT);
    const out = document.getElementById("socialFound"); if (!out) return;
    const q = String(raw || "").trim().replace(/^@/, "").replace(/[^\p{L}\p{N}._ -]/gu, "");
    if (q.length < 2) { out.innerHTML = ""; return; }
    findT = setTimeout(async () => {
      const seq = ++findSeq;
      const { data, error } = await sb.from("gf_profiles").select("user_id,handle,name").or(`handle.ilike.%${toHandle(q) || q}%,name.ilike.%${q}%`).limit(8);
      if (seq !== findSeq || !document.getElementById("socialFound")) return;
      if (error) { out.innerHTML = `<li class="muted small">${h(dire(error, "Recherche impossible. Réessaie dans un moment."))}</li>`; return; }
      const list = (data || []).filter((p) => p.user_id !== meId() && !signale(p.user_id) && !(window.Moderation && window.Moderation.isBlocked && window.Moderation.isBlocked(p.user_id)));
      for (const p of list) if (!SO.profiles.has(p.user_id)) SO.profiles.set(p.user_id, p);
      out.innerHTML = list.length ? list.map((p) => {
        const f = SO.follows.find((g) => g.follower === meId() && g.followee === p.user_id);
        const st = !f ? `<button class="btn primary small" data-social-followid="${h(p.handle)}">Suivre</button>` : f.status === "accepted" ? `<span class="muted small">déjà suivi</span>` : `<span class="muted small">demande envoyée</span>`;
        return `<li>${avatar(p.user_id)}<span class="fr-name">${h(p.name || "@" + p.handle)}<small class="muted">@${h(p.handle)}</small></span><span class="fr-act">${st}</span></li>`;
      }).join("") : `<li class="muted small">Personne avec ce nom. Envoie-lui ton lien avec « Inviter un ami ».</li>`;
    }, 250);
  }
  document.addEventListener("input", (e) => { if (e.target.id === "socialFollow") search(e.target.value); });
  /* Dans Réglages : juste un raccourci vers le panneau. */
  function settingsHtml() {
    const n = requests().length;
    return `<section class="block" data-social-short><h3>Mes amis</h3><p class="muted small">${SO.me ? `Ton pseudo : <b>@${h(SO.me.handle)}</b> · ${accepted().length} suivi${accepted().length > 1 ? "s" : ""}` : Acc.user ? "Choisis un pseudo pour que tes amis te retrouvent." : "Avec un compte, tu suis tes amis et tu vois leurs adresses."}</p>
      <button class="btn" data-open-friends>${n > 1 ? `Voir les ${n} demandes` : n ? "Voir la demande" : "Ouvrir mes amis"}</button></section>`;
  }
  /* Bouton « Amis » en haut de l'écran, avec une pastille quand quelqu'un veut nous suivre. */
  function ensureButton() {
    const bar = document.querySelector(".top-actions"); if (!bar || document.getElementById("openFriends")) return;
    const b = document.createElement("button");
    b.className = "icon-btn fr-btn"; b.id = "openFriends"; b.setAttribute("aria-label", "Mes amis"); b.dataset.openFriends = "";
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg><span class="fr-badge" hidden></span>`;
    bar.insertBefore(b, bar.firstChild);
  }
  function updateBadge() {
    ensureButton();
    const n = Acc.user ? requests().length + ownerClaims().length + SO.askPublic.length + videosAVoir().length : 0;
    for (const b of document.querySelectorAll(".fr-badge")) { b.hidden = !n; b.textContent = n > 9 ? "9+" : String(n); }
    for (const b of document.querySelectorAll("[data-open-friends].fr-btn")) b.setAttribute("aria-label", n ? `Mes amis, ${n} demande${n > 1 ? "s" : ""}` : "Mes amis");
  }

  const css = `.who-bar{margin-bottom:4px}.who-bar[hidden]{display:none}
.friends-box{border:1px solid var(--line,#e5e5e5);border-radius:12px;padding:10px 12px;display:grid;gap:8px}
.friends-box ul{margin:0;padding-left:18px;display:grid;gap:3px;font-size:.9375rem}
.social-list{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:6px}
.social-list li{display:flex;justify-content:space-between;align-items:center;gap:8px;border:1px solid var(--line,#e5e5e5);border-radius:12px;padding:8px 10px}
.map-who{display:flex;gap:6px;overflow-x:auto;width:100%;padding:2px 0 4px;scrollbar-width:none;-webkit-overflow-scrolling:touch}.map-who::-webkit-scrollbar{display:none}
.map-who .chip{flex:none;box-shadow:var(--shadow);background:var(--surface,#fff);white-space:nowrap}.map-who .chip.on{background:var(--plaque,#1d3b78);color:#fff}.map-who .chip small{opacity:.7;font-weight:700}
.fr-btn{position:relative}.fr-badge{position:absolute;top:-3px;right:-3px;min-width:18px;height:18px;padding:0 5px;border-radius:12px;background:#d93636;color:#fff;font:700 11px/18px Manrope,system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px var(--surface,#fff)}.fr-badge[hidden]{display:none}
.friends-panel .block{margin-bottom:14px}.friends-panel h3 small{font-weight:600}
.fr-req{border:1.5px solid #d93636;border-radius:16px;padding:12px}
.fr-card{display:flex;gap:14px;align-items:center;margin-bottom:10px}.fr-qr{flex:none;width:118px;height:118px;background:#fff;border-radius:12px;padding:4px}.fr-qr svg{width:100%;height:100%;display:block}
.fr-handle{font:700 1.25rem Manrope,system-ui,sans-serif;margin:0 0 4px}
#socialFollow{width:100%;box-sizing:border-box}
.friends-panel{grid-template-columns:minmax(0,1fr)}.fr-me,.fr-me>*,.fr-card>*{min-width:0}.fr-card>div:last-child{overflow-wrap:anywhere}
.social-list li{justify-content:flex-start;flex-wrap:wrap}.fr-name{flex:1 1 40%;min-width:0;display:grid;line-height:1.25;overflow:hidden;text-overflow:ellipsis}.fr-name small{font-size:.8125rem}
.fr-act{display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.fr-ava{flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:800;font-size:.9375rem}
.fr-note{margin-top:4px}
.inf-rows{display:grid}.inf-row{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--line,#e5e5e5)}.inf-row:last-child{border-bottom:0}.inf-open{flex:1;min-width:0;display:flex;align-items:center;gap:12px;text-align:left;background:none;border:0;padding:0;color:inherit;font:inherit;cursor:pointer}.inf-open b{display:block}.inf-open span:not(.fr-ava){font-size:.9375rem;line-height:1.35}.inf-row>.btn{flex:none}.inf-open .fr-ava{width:52px;height:52px;font-size:1.25rem}img.fr-ava{object-fit:cover}
@media (max-width:360px){[data-inf-panel] .row-actions{flex-wrap:wrap}[data-inf-panel] .row-actions .btn{flex:1 1 auto;white-space:nowrap}}.inf-head{display:flex;gap:14px;align-items:center;margin-bottom:8px}.inf-head .fr-ava{width:72px;height:72px;font-size:1.5rem}.inf-head .panel-title{margin:0}.inf-list{list-style:none;margin:0 0 14px;padding:0}.inf-list li{border-bottom:1px solid var(--line,#e5e5e5)}.inf-list button,.inf-list div{display:block;width:100%;box-sizing:border-box;text-align:left;border:0;background:none;color:inherit;padding:12px 0;font:inherit;cursor:pointer}.inf-list div{cursor:default}.inf-list q{display:block;color:var(--muted,#666);font-size:.9375rem;margin-top:2px;quotes:"« " " »"}
.fil-act{display:flex;gap:16px;align-items:center;margin-top:8px;font-size:.9375rem}.fil-act button{min-height:36px}.fil-coeur{display:inline-flex;gap:6px;align-items:center;background:none;border:0;padding:0;color:inherit;font:inherit;cursor:pointer}.fil-coeur .ico,.fil-aime .ico{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2}.fil-coeur.on .ico,.fil-aime .ico{fill:#d93636;stroke:#d93636}.avis-list .fil-aime{display:flex;gap:6px;align-items:center;font-size:.9375rem;margin:8px 0 0}
.avis-list .fil{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:6px}.avis-list .fil li{background:none;border:0;border-radius:0;padding:0;font-size:.9375rem;overflow-wrap:anywhere}.fil .linkish{font-size:.8125rem;color:var(--muted,#666);margin-left:4px}.fil-form{display:flex;gap:8px;margin-top:8px}.fil-form[hidden]{display:none}.fil-form input{flex:1;min-width:0;font:inherit;font-size:17px;color:inherit;background:var(--surface,#fff);border:1px solid var(--line,#ddd);border-radius:12px;padding:10px 12px}.fil-form .btn{flex:none}
.avis-video{display:block;width:fit-content;margin-top:4px;padding:8px 0;font-weight:700}.video-champ{margin:12px 0}
.pv{display:block;margin:16px 0 4px;color:inherit;text-decoration:none}.pv-img{position:relative;display:block;height:190px;border-radius:16px;overflow:hidden;background:var(--line,#e5e5e5)}.pv-img img{width:100%;height:100%;object-fit:cover;display:block}.pv-play{position:absolute;left:50%;top:50%;width:60px;height:60px;margin:-30px 0 0 -30px;border-radius:50%;background:#fff;display:grid;place-items:center}.pv-play svg{width:26px;height:26px;fill:#1d3a7a;margin-left:4px}.pv b{display:block;margin-top:10px;font-size:1.0625rem}.pv small{display:block;font-size:.9375rem;color:var(--muted,#666)}
.edit-info .video-photo input{width:1px;padding:0;border:0}.video-photo{display:flex;gap:12px;align-items:center;margin-top:8px}.video-photo img{flex:none;width:72px;height:96px;object-fit:cover;border-radius:12px}.video-photo p{margin:0 0 8px}.edit-info .video-photo label.btn{display:inline-flex;margin:0;font-size:.9375rem;color:inherit}.social-list .vid-li{align-items:flex-start;flex-wrap:wrap}.vid-li img{flex:none;width:60px;height:80px;object-fit:cover;border-radius:6px}.vid-li .fr-name{flex:1;min-width:0}.vid-li .fr-act{flex-basis:100%}
.collab{display:block;font-size:.8125rem;font-weight:700}
.social-more .offers,.social-more .deals{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:8px}
.offer{border:1.5px solid #e9b949;background:rgba(233,185,73,.1);border-radius:12px;padding:10px 12px}.offer p{margin:6px 0 2px;font-weight:600}.offer img{width:100%;max-height:220px;object-fit:cover;border-radius:12px;margin-top:6px;display:block}
.offer-badge{display:inline-block;background:#e9b949;color:#1d2130;font-weight:800;font-size:.6875rem;padding:2px 8px;border-radius:999px;text-transform:uppercase;letter-spacing:.03em}
.deals li{border:1px solid var(--line,#e5e5e5);border-radius:12px;padding:8px 10px;font-size:.9375rem}.my-deal{font-size:.9375rem;margin:4px 0 8px}
.fr-photos{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;margin-bottom:8px;scrollbar-width:none}.fr-photos figure{flex:none;margin:0;width:140px}.fr-photos img{width:140px;height:140px;object-fit:cover;border-radius:12px;display:block;background:var(--line,#eee)}.fr-photos figcaption{font-size:.8125rem;margin-top:3px;display:flex;gap:6px;flex-wrap:wrap}
.share-comment{display:flex;gap:8px;align-items:center;margin:12px 0 4px;font-size:.9375rem}.resto-zone{margin-top:12px;border-top:1px dashed var(--line,#ddd);padding-top:10px}.resto-zone h4{margin:0 0 6px}
.friends-box q{display:block;color:var(--muted,#666);margin:2px 0 0;quotes:"« " " »"}
.fr-cta{width:100%;display:grid;grid-template-columns:1fr auto;gap:2px 10px;text-align:left;border:0;border-radius:16px;padding:16px 18px;background:linear-gradient(135deg,#2c7a4b,#1d3b78);color:#fff;cursor:pointer;font:inherit}.fr-cta b{font-size:1.0625rem}.fr-cta span{opacity:.85;font-size:.9375rem;grid-column:1}.fr-cta i{grid-row:1/3;grid-column:2;align-self:center;font-style:normal;font-size:1.5rem}
.fr-feed{display:grid;gap:8px}.fr-act-row{display:flex;gap:10px;align-items:flex-start;text-align:left;border:1px solid var(--line,#e5e5e5);background:var(--surface,#fff);color:inherit;border-radius:12px;padding:10px 12px;font:inherit;font-size:.9375rem;cursor:pointer;width:100%}.fr-act-row q{display:block;color:var(--muted,#666);margin-top:2px;quotes:"« " " »"}.fr-act-row em{display:block;font-style:normal;color:#a86a1f;font-weight:600;margin-top:2px}
.offer-tile{flex:none;width:210px;text-align:left;border:1.5px solid #e9b949;background:var(--surface,#fff);color:inherit;border-radius:16px;padding:12px;display:grid;gap:4px;font:inherit;cursor:pointer}.offer-tile span:not(.offer-badge){font-size:.9375rem}.offer-tile small{color:var(--muted,#666)}.offer-tile .offer-badge{justify-self:start}
[data-social] h4{margin:12px 0 4px;font-size:.9375rem} .linkish{background:none;border:0;padding:0;color:inherit;text-decoration:underline;cursor:pointer;font:inherit}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  /* ---------- clics ---------- */
  document.addEventListener("click", async (e) => {
    if (e.target.closest("[data-open-friends]")) {
      // Sans compte (appli des stores) : le bouton Amis mène tout droit à la création du compte, puis rouvre Mes amis.
      if (Acc.guest && !Acc.user && Acc.signIn) { try { sessionStorage.setItem("gfl.ouvrirAmis", "1"); } catch (x) {} const u = await Acc.signIn(); if (!u) { try { sessionStorage.removeItem("gfl.ouvrirAmis"); } catch (x) {} } return; }
      openFriends(); return;
    }
    if (e.target.closest("[data-map-clear]")) { SO.mapCity = ""; SO.mapCat = ""; renderMapBar(); refreshMarkers(); fitWho(); return; }
    const t = e.target.closest("[data-social-see],[data-social-followid],[data-map-who],[data-who],[data-share-toggle],[data-social-rename],[data-social-follow],[data-social-ok],[data-social-no],[data-social-unfollow],[data-social-remove],[data-social-followback],[data-social-link]");
    if (!t) return;
    // Réponse immédiate : le bouton change tout de suite, sans attendre le serveur ; il revient comme avant si ça échoue.
    let undo = null;
    const instant = (label) => { const was = t.innerHTML; t.disabled = true; t.setAttribute("aria-busy", "true"); t.textContent = label; undo = () => { t.disabled = false; t.removeAttribute("aria-busy"); t.innerHTML = was; }; };
    /* Réponse immédiate : la ligne disparaît dès le toucher, et revient si le serveur refuse. */
    const quick = (t.dataset.socialOk || t.dataset.socialNo || t.dataset.socialUnfollow || t.dataset.socialRemove) ? t.closest("li") : null;
    if (quick) quick.hidden = true;
    try {
      if (t.dataset.mapWho !== undefined) {
        SO.mapWho = t.dataset.mapWho; SO.mapCity = ""; SO.mapCat = ""; renderMapBar(); refreshMarkers(); fitWho();
        return;
      }
      if (t.dataset.who !== undefined) { SO.who = t.dataset.who; rebuild(); renderAll(); return; }
      if (t.dataset.shareToggle) { const p = S.places.find((x) => x.id === t.dataset.shareToggle); setEdit(p.id, { hidden: !p.hidden }); publish(); renderAll(); openSheet(p.id, true); return; }
      if (t.hasAttribute("data-social-rename")) { const v = prompt("Ton pseudo (3 à 20 lettres ou chiffres)", SO.me ? SO.me.handle : toHandle(store.get("name", "") || (Acc.user.email || "").split("@")[0])); if (v) { toast("Enregistrement du pseudo…", "attente"); await setHandle(v); toast("Pseudo enregistré"); } return; }
      if (t.hasAttribute("data-social-follow")) { const i = document.getElementById("socialFollow"); const p = await follow(i.value); toast(followed(p)); return; }
      if (t.dataset.socialSee) { closeSheet(); if (typeof gfOpen === "function") { if (location.hash && location.hash !== "#accueil") location.hash = "accueil"; gfOpen({ who: t.dataset.socialSee }); } return; }
      if (t.dataset.socialFollowid) { instant("Envoyé ✓"); const p = await follow(t.dataset.socialFollowid); toast(followed(p)); return; }
      if (t.dataset.socialOk) { const uid = t.dataset.socialOk; await answer(uid, true); let back = false; if (t.dataset.also && !SO.follows.some((g) => g.follower === meId() && g.followee === uid)) { const pr = SO.profiles.get(uid); if (pr) try { await follow(pr.handle); back = true; } catch (x) {} } toast(accepted().includes(uid) ? `Vous êtes amis avec ${nameOf(uid)}` : back ? `Demande acceptée. Demande envoyée en retour à ${nameOf(uid)}` : "Demande acceptée"); return; }
      if (t.dataset.socialNo) { await answer(t.dataset.socialNo, false); return; }
      if (t.dataset.socialUnfollow) { await unfollow(t.dataset.socialUnfollow); return; }
      if (t.dataset.socialFollowback) { const pr = SO.profiles.get(t.dataset.socialFollowback); if (!pr) return; instant("Demande envoyée ✓"); await follow(pr.handle); toast(SO.follows.some((g) => g.follower === meId() && g.followee === pr.user_id && g.status === "accepted") ? `Vous êtes amis avec ${pr.name || "@" + pr.handle}` : `Demande envoyée à ${pr.name || "@" + pr.handle}`); return; }
      if (t.dataset.socialRemove) { await removeFollower(t.dataset.socialRemove); return; }
      if (t.dataset.socialLink) { const url = t.dataset.socialLink, text = window.GF_NATIVE && SO.me ? `Rejoins-moi sur Cozy Spots : installe l'appli, puis cherche @${SO.me.handle} dans Mes amis.` : "Suis-moi sur Cozy Spots pour voir mes adresses :"; try { if (navigator.share) { await navigator.share({ title: "Mon profil", text, url }); return; } } catch (x) { if (x && x.name === "AbortError") return; } try { await navigator.clipboard.writeText(text + " " + url); toast("Lien copié"); } catch (x) { prompt("Lien de ton profil", url); } return; }
    } catch (x) { if (undo) undo(); if (quick) quick.hidden = false; toast(dire(x)); }
  });

  /* ---------- démarrage ---------- */
  fromCache();
  ensureButton(); updateBadge();
  window.Social = { publishNow, avisEtat, retirerAvis, videoUrl, videoHaut, echangesHtml, photoConsent: (id) => SO.consent.has(id), sheetMore, claimHtml, homeHtml, extraPhotos, openFriends, suivreLien, isOf, nameOf, badgeHtml: () => { const n = Acc.user ? requests().length + ownerClaims().length + SO.askPublic.length + videosAVoir().length : 0; return `<span class="fr-badge"${n ? "" : " hidden"}>${n > 9 ? "9+" : n}</span>`; }, reload: () => load().then(refresh).catch(() => {}), decorate, match, mapMatch, publish, friendReviews, shareBox, friendCount, showOnMap, renderBars, sheetHtml, settingsHtml, state: SO };
  (async () => {
    await Acc.ready;
    if (!Acc.user) { const etat = () => JSON.stringify([SO.publics, SO.videos]), avant = etat(); await loadPublics().catch(() => {}); if (etat() !== avant) refresh(); }
    if (SO.me && SO.me.user_id && SO.me.user_id !== meId()) SO.me = null; // cache d'un autre compte
    let ok = false;
    for (let i = 0; i < 3 && !ok; i++) { try { await load(); ok = true; } catch (e) { await new Promise((r) => setTimeout(r, 1500 * (i + 1))); } }
    if (!ok) { refresh(); return; }
    // première fois seulement : choisir son pseudo (jamais si on en connaît déjà un, jamais redemandé après « Annuler »)
    if (!SO.me && SO.meChecked) {
      const known = knownHandle();
      const skipKey = "gfl.handleSkip." + meId();
      if (known) { try { await setHandle(known); } catch (x) { /* pris entre-temps : on le changera dans Réglages */ } }
      else if (!localStorage.getItem(skipKey)) {
        const sug = toHandle(store.get("name", "") || (Acc.user.email || "").split("@")[0]).slice(0, 20);
        const v = prompt("Choisis ton pseudo pour que tes amis puissent te suivre (lettres, chiffres, points)", handleOk(sug) ? sug : "");
        if (v) try { await setHandle(v); } catch (x) { toast(dire(x) + " Tu pourras le choisir dans Réglages › Mes amis."); }
        try { localStorage.setItem(skipKey, "1"); } catch (e) {}
      }
    }
    // lien de profil reçu : ?suivre=pseudo
    let q = new URLSearchParams(location.search).get("suivre");
    if (q) { try { history.replaceState(null, "", location.pathname + location.hash); } catch (x) {} }
    // Sans compte : on garde le pseudo et on propose de créer un compte ; le suivi est proposé après la connexion.
    if (q && !Acc.user) { const hq = toHandle(q); if (hq) { try { localStorage.setItem("gfl.suivre", hq); } catch (x) {} if (confirm(`Pour suivre @${hq}, crée ton compte gratuit (ou connecte-toi). Continuer ?`) && Acc.signIn) await Acc.signIn(); } q = null; }
    else if (Acc.user) { try { q = q || localStorage.getItem("gfl.suivre"); localStorage.removeItem("gfl.suivre"); } catch (x) {} }
    if (q) montrerAmi(q);
    const n = requests().length; if (n) toast(n === 1 ? `${nameOf(requests()[0].follower)} veut te suivre : touche le bouton Amis en haut` : `${n} demandes d'amis : touche le bouton Amis en haut`);
    refresh(); publish(); majStatut(); ouvrirAvis();
    try { if (sessionStorage.getItem("gfl.ouvrirAmis")) { sessionStorage.removeItem("gfl.ouvrirAmis"); openFriends(); } } catch (x) {}
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") load().then(refresh).catch(() => {}); });
  })();
})();
