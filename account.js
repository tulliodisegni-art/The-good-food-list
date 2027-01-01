/* Comptes (e-mail + mot de passe) et sauvegarde en ligne, communs à Repz, Mijonote et Cozy Spots.
   Même projet Supabase que Jobello (table « docs », dossier « fichiers »), chaque ligne est privée à son compte.
   Un seul compte sert pour toutes les applis. Les données restent aussi sur le téléphone (marche hors ligne) :
   chaque modification part en ligne, et au lancement on récupère ce qui a changé ailleurs.
   Réglages : window.ACCT_CFG = { app, name, url, key, logo, link } défini avant ce fichier, après vendor/supabase.js. */
(function () {
  const C = Object.assign({}, window.ACCT_CFG || {});
  // Appli des stores : comptes à part, dans le projet Supabase de Cozy Spots (pas ceux de Repz, Mijonote et Jobello).
  // On peut y découvrir les adresses sans compte (règle 5.1.1 d'Apple) : le compte sert aux amis, à publier, et à tout
  // retrouver sur ses autres appareils.
  if (window.GF_NATIVE && window.GF_STORE_ACCT) Object.assign(C, window.GF_STORE_ACCT, { shared: false, guest: true });
  const AUTH_KEY = C.storageKey || "td.auth";
  if (!C.url || !C.key || !window.supabase) { window.Account = null; return; }
  /* Renouvellement de session : la bibliothèque efface la session sur toute erreur autre que 502/503/504 (un 500 ou un
     429 du serveur déconnectait et vidait le téléphone). Seul un refus explicite compte ; le reste est présenté comme une
     panne (503) : la session est gardée et on réessaiera. */
  const REFUS = /^(bad_jwt|user_not_found|user_banned|session_not_found|session_expired|refresh_token_not_found|refresh_token_already_used|invalid_grant)$/;
  // Demi-emoji (texte coupé au milieu) ou caractère nul : la base refuse tout l'envoi. On les retire de chaque requête,
  // même pour une valeur déjà enregistrée sur le téléphone. (Une vraie barre oblique tapée est doublée dans le JSON : on n'y touche pas.)
  const sain = (b) => { if (typeof b !== "string" || !/\\u(d[89a-f]|0000)/i.test(b)) return b; return b.replace(/\\\\|\\u(?:d[89a-f][0-9a-f]{2}|0000)/gi, (m) => (m === "\\\\" ? m : "")); };
  // Serveur en panne : la bibliothèque redemandait la session une vingtaine de fois par minute. On espace, de 15 s à 1 min.
  let pannes = 0, repos = 0;
  addEventListener("online", () => { repos = 0; });
  const PANNE = () => new Response('{"message":"Failed to fetch"}', { status: 503, headers: { "content-type": "application/json" } });
  async function authFetch(input, init) {
    if (init && typeof init.body === "string") init = Object.assign({}, init, { body: sain(init.body) });
    const session = /\/auth\/v1\/token\?.*grant_type=refresh_token/.test(String((input && input.url) || input));
    if (session && Date.now() < repos) return PANNE();
    const r = await fetch(input, init);
    if (r.ok && session) pannes = 0;
    if (r.ok || !session) return r;
    let j = {}; try { j = (await r.clone().json()) || {}; } catch (e) {}
    if ([400, 401, 403].includes(r.status) && [j.error_code, j.code, j.error].some((c) => REFUS.test(c))) return r;
    repos = Date.now() + Math.min(60000, 15000 * ++pannes);
    return PANNE();
  }
  const sb = window.supabase.createClient(C.url, C.key, { auth: { persistSession: true, storageKey: AUTH_KEY, detectSessionInUrl: true }, global: { fetch: authFetch } });
  const A = C.app + "/";
  // Notifications coupées dans Réglages (« gfl.pushCoupe ») : l'appli réenregistre le téléphone à chaque ouverture
  // (native.js), on arrête ici cet envoi.
  const rpc = sb.rpc.bind(sb);
  sb.rpc = (fn, ...a) => (fn === "push_register" && localStorage.getItem("gfl.pushCoupe") ? Promise.resolve({ data: null, error: { message: "coupées" } }) : rpc(fn, ...a));
  let user = null, readyRes;
  const ready = new Promise((r) => (readyRes = r));
  const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const okey = () => "acct." + C.app + "." + (user ? user.id : "x") + ".outbox";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  /* ---------- connexion avec Google / Apple ----------
     Les boutons n'apparaissent que si le fournisseur est activé dans Supabase (Authentication › Providers) :
     rien à republier le jour où on l'active. Dans l'appli iPhone / Android, Google refuse qu'on se connecte dans la page de l'appli :
     « Continuer avec Google » s'ouvre donc dans le navigateur du téléphone, puis revient dans l'appli (googleNatif ci-dessous).
     Sur iPhone, « Continuer avec Apple » est proposé en premier (règle 4.8 d'Apple). */
  const SOC_ICON = {
    google: '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>',
    apple: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.5 1.3-.1 1.7-.8 3.3-.8 1.5 0 1.9.8 3.3.8 1.4 0 2.2-1.2 3-2.4 1-1.4 1.3-2.7 1.4-2.8-.1 0-2.6-1-2.4-4.2zM13.9 5c.7-.8 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z"/></svg>',
  };
  const SOC_NAME = { google: "Google", apple: "Apple" };
  // Appli iPhone : « Continuer avec Apple » par le module natif (ios/App/App/AppleConnexion.swift), sans mot de passe.
  const appleNatif = () => { try { return !!(window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === "ios" && window.Capacitor.Plugins && window.Capacitor.Plugins.AppleConnexion); } catch (e) { return false; } };
  async function socialProviders(url, key) {
    const natif = !!(window.GF_NATIVE);
    // Site : Google seulement (Apple sur le web demanderait un « Services ID » et un secret à renouveler tous les 6 mois).
    // iPhone : Apple puis Google. Android : Google.
    const voulus = !natif ? ["google"] : appleNatif() ? ["apple", "google"] : ["google"];
    try { const r = await fetch(url + "/auth/v1/settings", { headers: { apikey: key } }); const j = await r.json(); return voulus.filter((p) => j && j.external && j.external[p]); } catch (e) { return []; }
  }
  /* « Continuer avec Google » dans l'appli : la page de Google s'ouvre dans le navigateur du téléphone (iPhone : fenêtre de
     connexion d'Apple, ASWebAuthenticationSession, module ConnexionWeb dans AppleConnexion.swift ; Android : onglet Chrome,
     @capacitor/browser). Google renvoie ensuite vers cozyspots://connexion?code=…, que l'appli lit pour ouvrir la session.
     Cette adresse doit être dans Supabase › Authentication › URL Configuration › Redirect URLs. */
  const RETOUR = (C.schema || "cozyspots") + "://connexion";
  // Client à part, en PKCE, rien que pour « Continuer avec Google » dans l'appli : le « code » renvoyé ne sert qu'avec le
  // secret (code_verifier) gardé sur ce téléphone au moment où l'appli a lancé la connexion. Un lien piégé qui porterait
  // directement des jetons (…://connexion#access_token=…) ou le code de quelqu'un d'autre est donc refusé.
  const PK_KEY = AUTH_KEY + ".google";
  let pk = null;
  const pkce = () => pk || (pk = window.supabase.createClient(C.url, C.key, { auth: { flowType: "pkce", storageKey: PK_KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } }));
  async function poserSession(u) {
    let x; try { x = new URL(u); } catch (e) { throw new Error("ERREUR"); }
    const p = new URLSearchParams((x.hash || "").replace(/^#/, "") + "&" + (x.search || "").replace(/^\?/, ""));
    if (p.get("error")) throw new Error(p.get("error_description") || p.get("error"));
    if (!p.get("code")) throw new Error("ERREUR");
    try {
      const r = await pkce().auth.exchangeCodeForSession(p.get("code"));
      if (r.error) return r;
      return await sb.auth.setSession({ access_token: r.data.session.access_token, refresh_token: r.data.session.refresh_token });
    } finally {
      // la session passe au client habituel ; la copie du client PKCE (et son secret, déjà utilisé) est effacée
      try { Object.keys(localStorage).forEach((k) => { if (k.indexOf(PK_KEY) === 0) localStorage.removeItem(k); }); } catch (e) {}
    }
  }
  async function googleNatif() {
    const P = window.Capacitor.Plugins;
    const o = await pkce().auth.signInWithOAuth({ provider: "google", options: { redirectTo: RETOUR, skipBrowserRedirect: true } });
    if (o.error) throw o.error;
    if (window.Capacitor.getPlatform() === "ios") {
      const r = await P.ConnexionWeb.ouvrir({ url: o.data.url, schema: RETOUR.split(":")[0] });
      return poserSession(r.url);
    }
    // Android : l'onglet Chrome se ferme tout seul quand Google renvoie vers l'appli ; s'il est fermé à la main, c'est annulé.
    const url = await new Promise((ok, ko) => {
      const fini = []; let rendu = false;
      const stop = (f, v) => { if (rendu) return; rendu = true; fini.forEach((h) => { try { h.remove(); } catch (e) {} }); f(v); };
      Promise.resolve(P.App.addListener("appUrlOpen", (e) => { if (e && e.url && e.url.indexOf(RETOUR) === 0) stop(ok, e.url); })).then((h) => fini.push(h));
      Promise.resolve(P.Browser.addListener("browserFinished", () => setTimeout(() => stop(ko, new Error("ANNULE")), 1500))).then((h) => fini.push(h));
      P.Browser.open({ url: o.data.url }).catch((e) => stop(ko, e));
    });
    return poserSession(url);
  }
  // Android a pu fermer l'appli pendant la connexion : elle se rouvre alors directement sur l'adresse de retour.
  async function retourAuLancement() {
    try {
      if (!window.GF_NATIVE || !window.Capacitor.Plugins.App) return;
      const r = await window.Capacitor.Plugins.App.getLaunchUrl();
      if (!r || !r.url || r.url.indexOf(RETOUR) !== 0) return;
      if (sessionStorage.getItem("connexion.lue") === r.url) return;
      sessionStorage.setItem("connexion.lue", r.url);
      await poserSession(r.url);
    } catch (e) {}
  }
  // Jeton d'Apple donné à Supabase : le nonce brut part ici, sa version hachée (SHA-256) part chez Apple (module natif).
  // Même e-mail vérifié qu'un compte existant (si on choisit « Partager mon adresse e-mail ») : Supabase rattache Apple à ce compte.
  async function appleNatifConnexion(sb) {
    const brut = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    const a = await window.Capacitor.Plugins.AppleConnexion.connecter({ nonce: brut });
    const r = await sb.auth.signInWithIdToken({ provider: "apple", token: a.identityToken, nonce: brut });
    const nom = [a.givenName, a.familyName].filter(Boolean).join(" "); // Apple ne le donne qu'à la toute première connexion
    if (!r.error && nom && r.data && r.data.user && !(r.data.user.user_metadata || {}).full_name) { try { await sb.auth.updateUser({ data: { full_name: nom } }); } catch (e) {} }
    return r;
  }

  /* ---------- envoi des modifications (avec file d'attente hors ligne) ---------- */
  let flushing = null, dernierRefus = null;
  const panne = (e) => !navigator.onLine || /network|fetch|load failed/i.test((e && (e.message || e)) + "");
  function push(key, val) {
    if (!user) {
      // Panne au démarrage : la session de ce compte existe toujours, elle n'a pas pu être renouvelée. Ce qu'on fait en
      // attendant va dans SA file d'attente, et part dès que la session revient (avant, c'était perdu à la déconnexion).
      const connu = sansSession && LS.get(UIDK, null);
      if (!connu) { ready.then((u) => (u || (sansSession && LS.get(UIDK, null))) && push(key, val)); return; }
      const cle = "acct." + C.app + "." + connu + ".outbox", ob = LS.get(cle, {});
      ob[key] = val === undefined ? { del: 1 } : { v: val }; LS.set(cle, ob); return;
    }
    // Carnet d'un autre compte encore là, question pas encore posée (autreCompte) : rien ne part sur celui-ci.
    const reste = LS.get(RESTE, null); if (reste && reste !== user.id) return;
    const ob = LS.get(okey(), {}); ob[key] = val === undefined ? { del: 1 } : { v: val }; LS.set(okey(), ob);
    clearTimeout(push.t); push.t = setTimeout(flush, 400);
  }
  // Version du compte pour une clé (avant de fusionner). Une erreur garde la modification en attente.
  const lire = async (key) => { const { data, error } = await sb.from("docs").select("data").eq("path", A + key); if (error) throw error; return data[0] ? data[0].data : undefined; };
  function flush() {
    if (!user || flushing) return flushing || Promise.resolve();
    flushing = (async () => {
      const ob = LS.get(okey(), {});
      for (const [key, op] of Object.entries(ob)) {
        const path = A + key, col = A + key.slice(0, Math.max(0, key.lastIndexOf("/")));
        // L'appli peut fusionner avec ce qui est déjà en ligne (window.GF_FUSION, voir plus.js).
        let v = op.v;
        const fusion = !op.del && window.GF_FUSION && window.GF_FUSION[key];
        if (fusion) try { v = await fusion(v, lire); } catch (e) { dernierRefus = e; break; }
        const r = op.del ? await sb.from("docs").delete().eq("path", path) : await sb.from("docs").upsert({ owner: user.id, path, col, data: v, updated_at: new Date().toISOString() });
        // Valeur refusée par la base (22xxx, 23xxx) : elle reste en attente, les autres partent quand même.
        if (r.error) { dernierRefus = r.error; if (/^(22|23)/.test(r.error.code || "")) continue; break; }
        dernierRefus = null;
        const cur = LS.get(okey(), {}); if (JSON.stringify(cur[key]) === JSON.stringify(op)) { delete cur[key]; LS.set(okey(), cur); }
      }
      noter();
    })().finally(() => { flushing = null; if (dernierRefus && !panne(dernierRefus)) verifier(); });
    return flushing;
  }
  async function pullAll() {
    const out = []; let from = 0;
    for (;;) {
      const { data, error } = await sb.from("docs").select("path,data,updated_at").like("path", A + "%").range(from, from + 999);
      if (error) throw error; out.push(...data.map((r) => ({ key: r.path.slice(A.length), data: r.data, at: r.updated_at }))); if (data.length < 1000) break; from += 1000;
    }
    return out;
  }
  const pending = () => Object.keys(LS.get(okey(), {}));
  const guestKey = () => "acct." + C.app + ".sansCompte";
  const syncedKey = () => "acct." + C.app + "." + (user ? user.id : "x") + ".synced";

  /* ---------- session devenue invalide (compte supprimé depuis un autre téléphone, mot de passe changé…) ---------- */
  const UIDK = "acct." + C.app + ".uid"; // le compte de ce téléphone, tant qu'on ne s'est pas déconnecté
  /* Session perdue avec des changements pas encore envoyés : le carnet reste sur le téléphone. Si un AUTRE compte se connecte
     ensuite, on ne le verse jamais dans ce compte sans demander : il est mis de côté, et rendu à son propriétaire. */
  const RESTE = "acct." + C.app + ".reste";
  const cote = (uid) => "cs.cote." + uid;
  async function autreCompte() {
    const avant = LS.get(RESTE, null);
    if (avant && avant !== user.id) {
      await pageLue;
      // Tout était déjà sur le compte d'avant : rien à demander, on repart d'un téléphone propre.
      const sauve = !Object.keys(LS.get("acct." + C.app + "." + avant + ".outbox", {})).length && LS.get(trace(avant), null) === contenu();
      if (sauve && window.GF_NETTOYER) {
        try { if (window.gfViderPartages) await window.gfViderPartages(); } catch (e) {}
        window.GF_NETTOYER();
        LS.set(RESTE, undefined); LS.set(UIDK, user.id);
        location.reload();
        return true;
      }
      const plein = window.GF_CARNET && window.GF_CARNET();
      if (plein && !confirm("Ce téléphone contient encore les adresses et les notes d'un autre compte, pas encore enregistrées en ligne.\n\nElles sont à toi ? Touche OK pour les ajouter à ce compte.\n\nSinon, touche Annuler : elles sont mises de côté, et leur propriétaire les retrouvera en se reconnectant sur ce téléphone.")) {
        // Mise de côté impossible (mémoire pleine) : on ne détruit rien et on ne mélange rien, on quitte ce compte.
        try { localStorage.setItem(cote(avant), plein); } catch (e) { await sb.auth.signOut({ scope: "local" }).catch(() => {}); localStorage.removeItem(AUTH_KEY); alert("Mémoire du téléphone pleine : connexion annulée pour ne rien perdre."); location.reload(); return true; }
        window.GF_NETTOYER();
        LS.set(UIDK, user.id);
        location.reload();
        return true;
      }
    }
    LS.set(RESTE, undefined);
    return false;
  }
  // Son propre carnet mis de côté : on le rend (ajouté à ce qu'il y a déjà, comme une sauvegarde restaurée).
  async function rendre() {
    const v = localStorage.getItem(cote(user.id));
    if (!v) return;
    await pageLue;
    try { if (window.GF_RENDRE && window.GF_RENDRE(v)) localStorage.removeItem(cote(user.id)); } catch (e) {}
  }
  const trace = (uid) => "acct." + C.app + "." + uid + ".empreinte";
  // Ce que le téléphone contenait la dernière fois que tout était sur le compte : sert à ne jamais effacer du non envoyé.
  const contenu = () => JSON.stringify(["custom", "edits", "colls", "gfHide"].map((k) => localStorage.getItem("gfl." + k)));
  function noter() { if (user && !pending().length && LS.get(syncedKey(), false)) LS.set(trace(user.id), contenu()); }
  const pageLue = new Promise((r) => (document.readyState === "complete" ? r() : addEventListener("load", r, { once: true })));
  let partant = false;
  async function partir(uid, supprime) {
    if (partant) return; partant = true;
    const attente = LS.get("acct." + C.app + "." + uid + ".outbox", {});
    const toutEnvoye = !Object.keys(attente).length && LS.get(trace(uid), null) === contenu();
    // Compte supprimé : on efface. Simple session perdue : on n'efface que ce qui est sûrement sur le compte.
    const vider = supprime || toutEnvoye;
    try { if (window.GFPush) await window.GFPush.forget(); } catch (e) {}
    try { await sb.auth.signOut({ scope: "local" }); } catch (e) {}
    try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
    LS.set(UIDK, undefined);
    LS.set(RESTE, vider ? undefined : uid); // ce qui reste ici est à ce compte-là
    if (supprime) try { localStorage.removeItem(cote(uid)); } catch (e) {}
    if (vider) {
      try { if (window.gfViderPartages) await window.gfViderPartages(); } catch (e) {}
      await pageLue;
      if (window.GF_NETTOYER) window.GF_NETTOYER();
      Object.keys(localStorage).filter((k) => k.startsWith("acct." + C.app + "." + uid)).forEach((k) => localStorage.removeItem(k));
    }
    try { sessionStorage.setItem("cs.message", supprime ? "Ce compte a été supprimé : tu es déconnecté et ses données ont été effacées de ce téléphone."
      : vider ? "Ta connexion n'est plus valable : tu es déconnecté. Tes données sont sur ton compte, reconnecte-toi pour les retrouver."
      : "Ta connexion n'est plus valable : tu es déconnecté. Ce qui est sur ce téléphone y reste : reconnecte-toi pour l'envoyer sur ton compte."); } catch (e) {}
    location.reload();
  }
  // Vrai si la session ne vaut plus rien (et on s'est déconnecté). Une panne réseau ne compte jamais.
  async function verifier() {
    if (!user || partant) return false;
    const uid = user.id;
    try {
      const { data, error } = await sb.auth.getUser();
      if (!user || partant || !error || (data && data.user)) return false;
      const code = error.code || "";
      const supprime = code === "user_not_found" || /sub claim in JWT does not exist/i.test(error.message || "");
      const invalide = supprime || (error.name === "AuthSessionMissingError" && !localStorage.getItem(AUTH_KEY))
        || ((error.status === 401 || error.status === 403) && /^(session_not_found|session_expired|bad_jwt|user_banned)$/.test(code));
      if (!invalide) return false;
      await partir(uid, supprime);
      return true;
    } catch (e) { return false; }
  }

  /* ---------- fichiers (photos) ---------- */
  const fpath = (id) => user.id + "/" + C.app + "/" + id;
  async function putBlob(id, blob) { if (!user) return; await sb.storage.from("fichiers").upload(fpath(id), blob, { upsert: true, contentType: blob.type || "application/octet-stream" }); }
  async function getBlob(id) { if (!user) return null; const { data, error } = await sb.storage.from("fichiers").download(fpath(id)); return error ? null : data; }
  async function delBlob(id) { if (!user) return; await sb.storage.from("fichiers").remove([fpath(id)]); }
  async function listBlobs() {
    if (!user) return []; const out = []; let offset = 0;
    for (;;) { const { data, error } = await sb.storage.from("fichiers").list(user.id + "/" + C.app, { limit: 1000, offset }); if (error || !data) break; out.push(...data.map((f) => f.name)); if (data.length < 1000) break; offset += 1000; }
    return out;
  }

  /* ---------- écran de connexion ---------- */
  const css = `.ac-ov{position:fixed;inset:0;z-index:2147482000;background:var(--ac-bg,#0E1838);display:flex;padding:24px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;overflow:auto}
.ac-card{position:relative;margin:auto;background:#fff;color:#0A1330;border-radius:20px;padding:24px 20px;width:100%;max-width:380px;display:flex;flex-direction:column;gap:12px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
.ac-card img{width:72px;height:72px;border-radius:16px;align-self:center}
.ac-card h1{margin:0;text-align:center;font-size:1.5rem;font-weight:600} .ac-card p{margin:0;color:#4A5270;font-size:.9375rem;text-align:center;line-height:1.4}
.ac-card label{font-size:.8125rem;font-weight:500;color:#626A87;display:grid;gap:4px}
.ac-card input{font:inherit;font-size:1.0625rem;padding:12px 14px;min-height:48px;border-radius:12px;border:1px solid rgba(10,19,48,.16);background:#F4F5F8;color:#0A1330;width:100%;box-sizing:border-box}
.ac-card button{font:inherit;font-weight:600;min-height:48px;padding:12px 20px;border-radius:12px;border:0;background:var(--ac-acc,#1d3b78);box-shadow:inset 0 1px 0 rgba(255,255,255,.3);color:var(--ac-on,#fff);cursor:pointer}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .ac-ov{--ac-acc:#86a6ea;--ac-on:#0A1330}} :root[data-theme="dark"] .ac-ov{--ac-acc:#86a6ea;--ac-on:#0A1330}
.ac-card button:disabled{opacity:.45;cursor:default}
.ac-card button.ghost{color:#0A1330;background:none;box-shadow:none;border:1px solid rgba(10,19,48,.16);font-weight:500}
.ac-pw{position:relative;display:block;margin-top:-8px} .ac-pw input{padding-right:92px}
.ac-card button.ac-eye{position:absolute;right:4px;top:50%;transform:translateY(-50%);min-height:40px;padding:6px 12px;background:none;box-shadow:none;font-weight:500;font-size:.8125rem;color:#4A5270}
.ac-card button.soc{display:flex;align-items:center;justify-content:center;gap:10px;background:#fff;box-shadow:none;border:1px solid rgba(10,19,48,.16);color:#0A1330;font-weight:600}
.ac-or{display:flex;align-items:center;gap:10px;color:#4A5270;font-size:.8125rem;margin:2px 0}.ac-or::before,.ac-or::after{content:"";flex:1;height:1px;background:rgba(10,19,48,.12)}
.ac-card button.link{background:none;box-shadow:none;border:0;min-height:0;padding:8px;font-weight:500;font-size:.9375rem;color:#4A5270;text-decoration:underline;text-underline-offset:3px}
/* Zone de toucher de 44 px sans changer le dessin : elle dépasse, invisible. */
.ac-card button.link{position:relative}.ac-card button.link::after{content:"";position:absolute;left:0;right:0;top:50%;height:44px;min-height:100%;transform:translateY(-50%)}
.ac-card p.legal{font-size:.8125rem;margin-top:4px} .ac-card p.legal a{color:inherit}
.ac-card button.ac-x{position:absolute;top:10px;right:10px;width:40px;height:40px;min-height:0;padding:0;border-radius:50%;background:#F4F5F8;box-shadow:none;display:grid;place-items:center}
.ac-card button.ac-x svg{width:16px;height:16px;fill:none;stroke:#4A5270;stroke-width:2.4;stroke-linecap:round}
.ac-card .err{min-height:1.2em;font-size:.9375rem;text-align:center;color:#C8352B} .ac-card .err.ok{color:#1E9C80}`;
  const st = document.createElement("style"); st.textContent = css; (document.head || document.documentElement).appendChild(st);

  /* Code reçu par e-mail (6 chiffres) : confirmer l'inscription, se connecter sans mot de passe, ou choisir un nouveau
     mot de passe, sans quitter l'appli. Dans l'appli des stores, le lien du mail ouvrirait le site (autres comptes, sur
     invitation) au lieu de l'appli : on se sert du code. */
  let codeRecovery = false; // « mot de passe oublié » par code : l'écran du code demande lui-même le nouveau mot de passe
  const isMail = (m) => /.+@.+\..+/.test(m);
  const tooSoon = (m) => /security purposes|only request this after|rate limit|too many/i.test(m || "");
  const offline = (m) => /network|fetch|load failed/i.test(m || "");
  const ATTENTE = 20000; // au-delà, on rend la main avec un bouton « Réessayer »
  function login(later, why) {
    return new Promise((res) => {
      const d = document.createElement("div"); d.className = "ac-ov"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", C.name ? "Compte " + C.name : "Compte");
      document.body.appendChild(d); try { window.mesure && mesure("ecran_connexion"); } catch (e) {} 
      const $ = (s) => d.querySelector(s);
      const sayer = () => { const err = $("#ac-err"); return (t, ok) => { err.textContent = t; err.className = "err" + (ok ? " ok" : ""); }; };
      const finish = (u) => { d.remove(); res(u); };
      let lastMail = "";
      function main(msg) {
        // Croix en haut : on referme sans avoir à descendre jusqu'à « Plus tard » (sous l'écran sur un petit iPhone).
        d.innerHTML = `<div class="ac-card">${C.guest && later ? `<button class="ac-x" id="ac-x" aria-label="Fermer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>` : ""}${C.logo ? `<img src="${esc(C.logo)}" alt="">` : ""}<h1>${esc(C.name)}</h1>
        <p>${C.guest ? "Avec un compte gratuit, tu suis tes amis, tu partages tes adresses avec eux et tu retrouves tout sur tes autres appareils." : "Connecte-toi pour retrouver tes données sur tous tes appareils."}${C.shared === false ? "" : " Le même compte marche pour toutes les applis."}</p>
        ${why ? `<p><b>${esc(why)}</b></p>` : ""}
        <div id="ac-soc" style="display:grid;gap:8px"></div>
        <label>E-mail<input id="ac-mail" type="email" autocomplete="username" inputmode="email" autocapitalize="off" value="${esc(lastMail)}"></label>
        <label for="ac-pass">Mot de passe</label><span class="ac-pw"><input id="ac-pass" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="current-password"><button type="button" class="ac-eye" id="ac-eye" aria-pressed="false" aria-controls="ac-pass" aria-label="Afficher le mot de passe">Afficher</button></span>
        <div class="err" id="ac-err" role="alert"></div>
        <button id="ac-in">Se connecter</button><button class="ghost" id="ac-up">Créer mon compte</button><button class="link" id="ac-otp">Me connecter sans mot de passe</button><button class="link" id="ac-fg">Mot de passe oublié</button>
        ${C.guest ? `<button class="link" id="ac-skip">${later ? "Plus tard" : "Découvrir sans compte"}</button>` : ""}
        <p class="legal">En créant un compte, tu confirmes avoir au moins 15 ans (ou l'accord d'un parent) et tu acceptes les <a href="${esc(C.link)}cgu.html" target="_blank" rel="noopener">conditions d'utilisation</a> (aucun contenu choquant ou haineux n'est toléré) et la <a href="${esc(C.link)}confidentialite.html" target="_blank" rel="noopener">politique de confidentialité</a>.</p></div>`;
        const say = sayer();
        if (msg) say(msg, true);
        socialProviders(C.url, C.key).then((ps) => {
          if (!ps.length || !d.isConnected || !$("#ac-soc")) return;
          const box = $("#ac-soc");
          box.innerHTML = ps.map((p) => `<button class="soc" data-p="${p}">${SOC_ICON[p]}Continuer avec ${SOC_NAME[p]}</button>`).join("") + '<div class="ac-or">ou avec ton e-mail</div>';
          box.querySelectorAll("[data-p]").forEach((b) => (b.onclick = async () => {
            say("Un instant…", true);
            b.disabled = true; setTimeout(() => (b.disabled = false), 4000); // contre le double toucher
            if (b.dataset.p === "apple" && appleNatif()) {
              try { const r = await appleNatifConnexion(sb); if (r.error) throw r.error; try { window.mesure && mesure("connexion"); } catch (e) {} finish(r.data.user); }
              catch (e) { const m = String((e && (e.code || e.message)) || ""); say(/ANNULE/.test(m) ? "" : offline(m) ? "Pas de connexion. Vérifie ton Wi-Fi ou tes données, puis réessaie." : "Connexion avec Apple impossible pour l'instant."); }
              return;
            }
            if (b.dataset.p === "google" && window.GF_NATIVE) {
              try { const r = await googleNatif(); if (r.error) throw r.error; try { window.mesure && mesure("connexion"); } catch (e) {} finish(r.data.user); }
              catch (e) { const m = String((e && (e.code || e.message)) || ""); say(/ANNULE/.test(m) ? "" : offline(m) ? "Pas de connexion. Vérifie ton Wi-Fi ou tes données, puis réessaie." : "Connexion avec Google impossible pour l'instant."); }
              return;
            }
            const r = await sb.auth.signInWithOAuth({ provider: b.dataset.p, options: { redirectTo: C.link } });
            if (r.error) say(offline(r.error.message) ? "Pas de connexion. Vérifie ton Wi-Fi ou tes données, puis réessaie." : "Connexion avec " + SOC_NAME[b.dataset.p] + " impossible pour l'instant.");
          }));
        });
        const creds = () => ({ email: $("#ac-mail").value.trim(), password: $("#ac-pass").value });
        let enCours = false;
        const go = async (up) => {
          if (enCours) return;
          const { email, password } = creds(); lastMail = email;
          if (!isMail(email)) return say(email ? "Cette adresse e-mail n'est pas complète (ex. prenom@gmail.com)." : "Entre ton adresse e-mail.");
          if (!password) return say(up ? "Choisis un mot de passe (6 caractères minimum)." : "Entre ton mot de passe.");
          if (password.length < 6) return say("Mot de passe : 6 caractères minimum.");
          say("Un instant…", true);
          const boutons = ["#ac-in", "#ac-up", "#ac-otp", "#ac-fg"].map($).filter(Boolean), bouton = $(up ? "#ac-up" : "#ac-in");
          $("#ac-in").textContent = "Se connecter"; $("#ac-up").textContent = "Créer mon compte";
          enCours = true; boutons.forEach((b) => (b.disabled = true));
          const libre = () => { enCours = false; boutons.forEach((b) => (b.disabled = false)); };
          const envoi = up ? sb.auth.signUp({ email, password, options: { emailRedirectTo: C.link } }) : sb.auth.signInWithPassword({ email, password });
          let r;
          try { r = await Promise.race([envoi, new Promise((ok) => setTimeout(() => ok(null), ATTENTE))]); } catch (e) { r = { error: e }; }
          libre();
          if (!r) {
            say("Le serveur met trop de temps à répondre. Vérifie ta connexion puis touche « Réessayer ».");
            bouton.textContent = "Réessayer";
            // La réponse finit par arriver et elle est bonne : on entre.
            envoi.then((x) => { if (d.isConnected && x && !x.error && x.data.session) finish(x.data.user); }).catch(() => {});
            return;
          }
          if (r.error) {
            const m = r.error.message || "";
            if (!up && /not confirmed/i.test(m)) { // compte jamais confirmé : on renvoie un code
              const s = await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: C.link } });
              if (!s.error || tooSoon(s.error.message)) return codeStep("inscription", email);
            }
            return say(/invalid login/i.test(m) ? "E-mail ou mot de passe incorrect. Pas sûr de ton mot de passe ? Touche « Me connecter sans mot de passe » : tu recevras un code par e-mail." : /already registered|already exists/i.test(m) ? "Ce compte existe déjà : connecte-toi." : /confirm/i.test(m) ? "Confirme d'abord ton e-mail avec le code reçu." : offline(m) ? "Pas de connexion. Vérifie ton Wi-Fi ou tes données, puis réessaie." : "Impossible pour l'instant, réessaie.");
          }
          // adresse déjà inscrite : Supabase ne le dit pas et n'envoie rien
          if (up && r.data.user && Array.isArray(r.data.user.identities) && !r.data.user.identities.length) return say("Ce compte existe déjà : connecte-toi, ou reçois un code de connexion.");
          try { window.mesure && mesure(up ? "compte_cree" : "connexion"); } catch (e) {} 
          if (!r.data.session) return codeStep("inscription", email);
          finish(r.data.user);
        };
        // Envoie un code (connexion sans mot de passe, ou mot de passe oublié) puis passe à l'écran du code
        const sendCode = async (kind) => {
          const { email } = creds(); lastMail = email;
          if (!isMail(email)) { say("Entre d'abord ton adresse e-mail."); $("#ac-mail").focus(); return; }
          if (enCours) return;
          say("Envoi du code…", true);
          const boutons = ["#ac-in", "#ac-up", "#ac-otp", "#ac-fg"].map($).filter(Boolean);
          enCours = true; boutons.forEach((b) => (b.disabled = true));
          let r;
          try { r = kind === "oubli" ? await sb.auth.resetPasswordForEmail(email, { redirectTo: C.link }) : await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: C.link } }); }
          catch (e) { r = { error: e || { message: "" } }; }
          finally { enCours = false; boutons.forEach((b) => (b.disabled = false)); }
          if (r.error && !tooSoon(r.error.message)) return say(offline(r.error.message) ? "Pas de connexion. Vérifie ton Wi-Fi ou tes données, puis réessaie." : "Envoi impossible, réessaie dans un moment.");
          codeStep(kind, email);
        };
        $("#ac-in").onclick = () => go(false); $("#ac-up").onclick = () => go(true);
        $("#ac-otp").onclick = () => sendCode("connexion"); $("#ac-fg").onclick = () => sendCode("oubli");
        if ($("#ac-x")) $("#ac-x").onclick = () => $("#ac-skip").click();
        if ($("#ac-skip")) $("#ac-skip").onclick = () => { LS.set(guestKey(), true); try { window.mesure && mesure("sans_compte"); } catch (e) {} finish(null); };
        $("#ac-pass").onkeydown = (e) => { if (e.key === "Enter") go(false); };
        $("#ac-eye").onclick = () => { const p = $("#ac-pass"), show = p.type === "password"; p.type = show ? "text" : "password"; $("#ac-eye").textContent = show ? "Masquer" : "Afficher"; $("#ac-eye").setAttribute("aria-pressed", String(show)); $("#ac-eye").setAttribute("aria-label", `${show ? "Masquer" : "Afficher"} le mot de passe`); p.focus(); };
      }
      // kind : "inscription" (confirmer l'adresse), "connexion" (sans mot de passe) ou "oubli" (nouveau mot de passe)
      function codeStep(kind, email) {
        const oubli = kind === "oubli";
        d.innerHTML = `<div class="ac-card"><h1>Code reçu par e-mail</h1>
        <p>On vient d'envoyer un code à 6 chiffres à <b>${esc(email)}</b>. ${oubli ? "Tape-le, puis choisis ton nouveau mot de passe." : "Tape-le ici pour continuer."} Regarde aussi dans les indésirables.</p>
        <label>Code<input id="ac-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" autocapitalize="off"></label>
        ${oubli ? `<label for="ac-np">Nouveau mot de passe (6 caractères minimum)</label><span class="ac-pw"><input id="ac-np" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="new-password"><button type="button" class="ac-eye" id="ac-eye" aria-pressed="false" aria-controls="ac-np" aria-label="Afficher le mot de passe">Afficher</button></span>` : ""}
        <div class="err" id="ac-err" role="alert"></div>
        <button id="ac-ok">Valider</button><button class="link" id="ac-again">Renvoyer le code</button><button class="link" id="ac-back">Retour</button></div>`;
        const say = sayer(), code = $("#ac-code"), np = $("#ac-np"); setTimeout(() => code.focus(), 100);
        let occupe = false; // le 6e chiffre valide tout seul : « Valider » touché en même temps n'envoie pas deux fois
        const libre = () => { occupe = false; const v = $("#ac-ok"); if (v) v.disabled = false; };
        const ok = async () => {
          if (occupe) return;
          const token = code.value.replace(/\D/g, "");
          if (token.length < 6) return say("Entre le code à 6 chiffres reçu par e-mail.");
          if (oubli && np.value.length < 6) return say("Nouveau mot de passe : 6 caractères minimum.");
          say("Un instant…", true);
          occupe = true; $("#ac-ok").disabled = true;
          if (oubli) codeRecovery = true;
          let r = await sb.auth.verifyOtp({ email, token, type: oubli ? "recovery" : "email" });
          if (r.error && kind === "inscription") r = await sb.auth.verifyOtp({ email, token, type: "signup" });
          if (r.error) { codeRecovery = false; libre(); return say(offline(r.error.message) ? "Pas de connexion. Vérifie ton Wi-Fi ou tes données, puis réessaie." : "Code incorrect ou expiré. Vérifie-le, ou demande un nouveau code."); }
          try { window.mesure && mesure(kind === "inscription" ? "compte_confirme" : "connexion"); } catch (e) {} 
          if (oubli) {
            const u = await sb.auth.updateUser({ password: np.value }); codeRecovery = false;
            if (u.error) { say("Tu es connecté. Ce mot de passe n'a pas été accepté : tu pourras le changer dans Mon compte."); setTimeout(() => finish(r.data.user), 2500); return; }
          }
          finish(r.data.user);
        };
        $("#ac-ok").onclick = ok;
        code.onkeydown = (e) => { if (e.key === "Enter") (np ? np.focus() : ok()); };
        code.oninput = () => { const t = code.value.replace(/\D/g, ""); if (t.length === 6 && !np) ok(); };
        if (np) {
          np.onkeydown = (e) => { if (e.key === "Enter") ok(); };
          $("#ac-eye").onclick = () => { const show = np.type === "password"; np.type = show ? "text" : "password"; $("#ac-eye").textContent = show ? "Masquer" : "Afficher"; $("#ac-eye").setAttribute("aria-pressed", String(show)); $("#ac-eye").setAttribute("aria-label", `${show ? "Masquer" : "Afficher"} le mot de passe`); np.focus(); };
        }
        $("#ac-again").onclick = async () => {
          say("Envoi d'un nouveau code…", true);
          $("#ac-again").disabled = true;
          const r = kind === "oubli" ? await sb.auth.resetPasswordForEmail(email, { redirectTo: C.link })
            : kind === "inscription" ? await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: C.link } })
            : await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: C.link } });
          const encore = $("#ac-again"); if (encore) encore.disabled = false;
          say(!r.error ? "Nouveau code envoyé." : tooSoon(r.error.message) ? "Attends une minute avant de redemander un code." : "Envoi impossible, réessaie dans un moment.", !r.error);
        };
        $("#ac-back").onclick = () => main();
      }
      main();
    });
  }
  // lien « nouveau mot de passe » reçu par e-mail
  sb.auth.onAuthStateChange((ev) => {
    if (ev !== "PASSWORD_RECOVERY" || codeRecovery) return;
    setTimeout(async () => {
      if (window.Compte) return window.Compte.recovery(sb);
      const p = prompt("Choisis ton nouveau mot de passe (6 caractères minimum)"); if (p && p.length >= 6) { const r = await sb.auth.updateUser({ password: p }); alert(r.error ? "Impossible de changer le mot de passe." : "Mot de passe changé."); }
    }, 300);
  });

  // Ouvert serveur en panne ou sans réseau, session à renouveler : l'appli démarrait « sans compte » et le restait après le
  // retour du réseau. Dès que la session est renouvelée, on recharge, sauf si on est en train d'écrire (on attend).
  let sansSession = false, attendReprise = null;
  sb.auth.onAuthStateChange((ev, s) => {
    if (!sansSession || user || partant || attendReprise || !s || !s.user || !/^(TOKEN_REFRESHED|SIGNED_IN)$/.test(ev)) return;
    // Jamais en plein geste : pas de fiche ni de fenêtre ouverte, rien d'écrit, et l'écran laissé tranquille quelques
    // secondes. Appli passée en arrière-plan : tout de suite, sauf si un texte est en cours.
    let touche = Date.now();
    for (const t of ["pointerdown", "keydown", "scroll", "touchmove"]) addEventListener(t, () => { touche = Date.now(); }, { capture: true, passive: true });
    const libre = () => {
      const a = document.activeElement, vu = (el) => el.getClientRects().length > 0;
      if ((a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.value) || location.hash === "#ajouter") return false;
      if ([...document.querySelectorAll("textarea,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden])")].some((i) => i.value && vu(i))) return false;
      if (document.hidden) return true;
      return Date.now() - touche > 5000 && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && ![...document.querySelectorAll("#sheet,[role=dialog],dialog[open]")].some(vu);
    };
    const reprendre = () => { if (libre()) { clearInterval(attendReprise); location.reload(); } };
    attendReprise = setInterval(reprendre, 3000); setTimeout(reprendre, 200);
  });

  // Le compte de ce téléphone. Si un autre y était encore (session refusée sans avoir fermé l'appli), son carnet est toujours
  // là : on le note, et autreCompte() demande avant de mélanger quoi que ce soit.
  const noterCompte = () => { const avant = LS.get(UIDK, null); if (avant && avant !== user.id) LS.set(RESTE, avant); LS.set(UIDK, user.id); };
  async function start() {
    await retourAuLancement();
    const { data } = await sb.auth.getSession();
    user = data.session?.user || null;
    sansSession = !user && !!localStorage.getItem(AUTH_KEY);
    // La session a disparu sans qu'on se déconnecte : le serveur l'a refusée au renouvellement.
    const connu = LS.get(UIDK, null);
    if (!user && connu && !localStorage.getItem(AUTH_KEY)) return partir(connu, false);
    if (user) {
      noterCompte();
      await Promise.race([verifier(), new Promise((r) => setTimeout(r, 4000))]); // réseau lent : on n'attend pas plus
      if (partant) return;
      if (await autreCompte()) return;
    }
    // sans compte (appli des stores) : on ne redemande pas à chaque ouverture, le bouton reste dans Réglages et Mes amis
    // Appli des stores (compte facultatif) : on ouvre directement sur l'accueil, sans écran de connexion (choix de Tullio du 22/12/2026,
    // « en 3 secondes on comprend l'appli ») ; le compte se propose quand il sert (Réglages, Mes amis, publier).
    if (!user && !C.guest) { user = await login(); if (user) { noterCompte(); if (await autreCompte()) return; } }
    if (user) await rendre(); // avant la première synchro
    readyRes(user);
  }
  // Se connecter plus tard, depuis l'appli : on recharge pour tout reprendre avec le compte (coches et notes du téléphone comprises).
  async function signIn(why) {
    if (user) return user;
    const u = await login(true, why);
    if (u) { LS.set(guestKey(), undefined); location.reload(); }
    return u;
  }
  if (C.guest) document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-signin]"); if (b) { e.preventDefault(); signIn(); } });
  // Déconnexion. S'il reste des changements pas encore envoyés, on ne déconnecte pas (ils seraient perdus) : renvoie false.
  // Renvoie "notifications" si on ne peut pas dire au serveur d'arrêter d'en envoyer à ce téléphone.
  async function signOut(clearLocal) {
    await flush(); if (pending().length) await flush();
    if (pending().length) return (await verifier()) ? true : false;
    let jeton = null; try { jeton = JSON.parse(localStorage.getItem("gfl.push") || "{}").token; } catch (e) {}
    if (jeton && window.GFPush) {
      const platform = window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform();
      const r = await sb.from("push_subs").delete().eq("endpoint", platform + ":" + jeton);
      if (r.error && panne(r.error)) return "notifications";
    }
    partant = true;
    try { if (window.GFPush) await window.GFPush.forget(); } catch (e) {}
    try { if (window.gfViderPartages) await window.gfViderPartages(); } catch (e) {}
    try { await sb.auth.signOut({ scope: "local" }); } catch (e) {}
    try { localStorage.removeItem(AUTH_KEY); } catch (e) {} // hors ligne, signOut garde la session
    LS.set(UIDK, undefined);
    if (clearLocal) await clearLocal();
    location.reload();
    return true;
  }

  /* ---------- suppression du compte (exigée par Apple et Google) ----------
     Le compte est commun à toutes les applis : on efface d'abord les photos de toutes les applis,
     puis la fonction delete_my_account (supabase/app-stores.sql) supprime le compte et, en cascade, toutes ses données. */
  const dit = (m) => Object.assign(new Error(m), { dit: true }); // message déjà clair : montré tel quel
  async function wipeDir(bucket, prefix) {
    const st = sb.storage.from(bucket);
    for (let guard = 0; guard < 50; guard++) {
      const { data, error } = await st.list(prefix, { limit: 1000 });
      // Liste impossible : on arrête tout (sauf dossier de stockage qui n'existe pas), pour ne pas laisser de photos en ligne.
      if (error && !/bucket not found/i.test(error.message || "")) throw dit("Tes photos n'ont pas pu être effacées. Vérifie ta connexion et réessaie : ton compte n'est pas supprimé.");
      if (error || !data || !data.length) return;
      const files = data.filter((f) => f.id).map((f) => prefix + "/" + f.name);
      for (const d of data.filter((f) => !f.id)) await wipeDir(bucket, prefix + "/" + d.name);
      if (!files.length) return;
      const { error: rmErr } = await st.remove(files);
      // Un fichier qui ne s'efface pas : on arrête tout, plutôt que de supprimer le compte en laissant des photos en ligne.
      if (rmErr) throw dit("Tes photos n'ont pas pu être effacées. Vérifie ta connexion et réessaie : ton compte n'est pas supprimé.");
    }
  }
  /* Compte créé avec « Continuer avec Apple » : avant de le supprimer, Apple demande de couper le lien (règle 5.1.1(v)).
     L'iPhone redemande un code à Apple (une touche) et la fonction « apple-revoque » le fait révoquer. Si ça échoue, la suppression continue. */
  async function appleRevoque() {
    try {
      const prov = (user && user.app_metadata && user.app_metadata.providers) || [];
      if (prov.indexOf("apple") < 0 || !(appleNatif())) return;
      const a = await window.Capacitor.Plugins.AppleConnexion.connecter({});
      if (a && a.authorizationCode) await sb.functions.invoke("apple-revoque", { body: { code: a.authorizationCode } });
    } catch (e) {}
  }
  /* Les adresses publiées « pour tous » sont dans la base Good Food, même depuis un compte du site (Jobello) :
     delete_my_account ne les voit pas. La fonction « publier » les efface avec le même jeton. */
  const GF_PUBLIER = "https://lgccirvrgrghlczdabch.supabase.co/functions/v1/publier";
  const GF_CLE = "sb_publishable_3Kki5YC0p_5aShv3ISVG3Q_EYlGiD-0";
  async function effacePublications() {
    const rate = () => dit("Tes adresses publiées n'ont pas pu être effacées. Vérifie ta connexion et réessaie : ton compte n'est pas supprimé.");
    const ses = (await sb.auth.getSession()).data.session;
    if (!ses) throw rate();
    let r;
    try {
      r = await fetch(GF_PUBLIER, { method: "POST", headers: { apikey: GF_CLE, authorization: `Bearer ${ses.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ action: "effacer_mes_publications" }) });
    } catch (e) { throw rate(); }
    // 404, ou 400 « table » (ancienne fonction qui ne connaît pas l'action) : pas encore déployée, on continue.
    if (r.status === 404) return console.debug("effacer_mes_publications indisponible", r.status);
    if (!r.ok) throw rate();
  }
  async function deleteAccount(clearLocal) {
    if (!user) throw new Error("Pas connecté");
    const fait = [];
    let photos = false, dernier = false;
    try {
      // Les publications d'abord : si ça échoue, rien n'a encore été effacé.
      await effacePublications();
      fait.push("tes adresses publiées");
      // tous les fichiers, y compris ceux rangés directement à la racine (documents Jobello) et les partages Mijonote
      photos = true;
      await wipeDir("fichiers", user.id);
      await wipeDir("mj-public", user.id);
      await wipeDir("mj-envois", user.id);
      await wipeDir("gf-photos", user.id); // photos Cozy Spots : lieux, profil d'influenceur, images de vidéo
      const { data: fams } = await sb.from("mj_membres").select("famille").eq("membre", user.id); // table absente : rien
      for (const f of fams || []) await wipeDir("mj-famille", f.famille + "/" + user.id);
      photos = false;
      fait.push("tes photos");
      await appleRevoque();
      partant = true; // la vérification de session ne doit pas passer devant
      dernier = true;
      const { error } = await sb.rpc("delete_my_account");
      if (error) {
        // Réponse perdue en route ? Si le compte n'existe plus, c'est fait.
        const u = await sb.auth.getUser().catch(() => null);
        if (!(u && u.error && u.error.code === "user_not_found")) throw error;
      }
    } catch (e) {
      partant = false;
      // Réponse perdue à la toute dernière étape, sans réseau pour vérifier : on ne peut pas savoir.
      if (dernier && panne(e)) throw new Error((fait.length ? "Déjà effacé : " + fait.join(" et ") + ". " : "") + "Connexion coupée : on ne sait pas encore si ton compte est supprimé. Rouvre l'appli avec du réseau pour le savoir.");
      if (e && e.dit) throw new Error((fait.length ? "Déjà effacé : " + fait.join(" et ") + ". " : "") + e.message);
      const absent = /function|schema cache/i.test((e && e.message) || "") && !panne(e);
      throw new Error((fait.length ? "Déjà effacé : " + fait.join(" et ") + (photos ? ", et peut-être une partie de tes photos" : "") + ". " : "")
        + "Ton compte n'est pas encore supprimé" + (absent ? " (la suppression n'est pas installée sur le serveur)" : panne(e) ? " (pas de connexion)" : "")
        + ". Réessaie, ou écris à contact@officinadisegni.fr.");
    }
    try { if (window.GFPush) await window.GFPush.forget(); } catch (e) {}
    try { if (window.gfViderPartages) await window.gfViderPartages(); } catch (e) {}
    try { await sb.auth.signOut({ scope: "local" }); } catch (e) {}
    try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
    LS.set(UIDK, undefined);
    if (clearLocal) await clearLocal();
    try { sessionStorage.setItem("cs.message", "Compte supprimé."); } catch (e) {}
    location.reload();
  }

  // « Mon compte » (compte.js) : mot de passe, adresse e-mail, changer de compte, déconnexion, suppression.
  function manage(o) {
    if (!user || !window.Compte) return false;
    window.Compte.open(Object.assign({ sb, email: user.email, app: C.name, shared: C.shared !== false, link: C.link,
      reseaux: (user.app_metadata && user.app_metadata.providers) || [], code: (enCours) => { codeRecovery = enCours; } }, o || {}));
    return true;
  }

  window.Account = {
    shared: C.shared !== false, guest: !!C.guest,
    ready, push, flush, pullAll, pending, putBlob, getBlob, delBlob, listBlobs, signIn, signOut, deleteAccount, manage, sb,
    get user() { return user; },
    isFirstSync: () => !LS.get(syncedKey(), false), markSynced: () => { LS.set(syncedKey(), true); noter(); },
    verifier, horsLigne: () => !navigator.onLine || (!!dernierRefus && panne(dernierRefus)),
  };
  const go = () => { if (window.Gate && !window.Gate.allowed()) document.addEventListener("gate-open", start, { once: true }); else start(); };
  if (document.body) go(); else document.addEventListener("DOMContentLoaded", go);
  addEventListener("online", () => flush());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") verifier(); });
})();
