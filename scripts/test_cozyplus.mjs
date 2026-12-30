// Cozy+ (cozyplus.js) : essai dans la vraie appli, avec téléphone, serveur et boutique factices. Aucun réseau.
//   node scripts/test_cozyplus.mjs      (code 1 si un cas échoue)
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORIGINE = "https://appli.local";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const CLES = { ios: "appl_factice", android: "goog_factice" };

// account.js est remplacé par ce faux compte : rpc répond ce que dit « __faux » (gardé d'un rechargement à l'autre).
const COMPTE = `window.__faux = () => JSON.parse(localStorage.getItem("__faux"));
window.Account = { user: null, ready: Promise.resolve(null), guest: false, shared: true,
  push() {}, flush() {}, pending: () => 0, isFirstSync: () => false, horsLigne: () => false, manage() {}, signIn() {},
  sb: { rpc: async (nom) => { if (nom !== "gf_cozyplus_cles") return { data: null, error: null };
    const f = window.__faux(); window.__rpc = (window.__rpc || 0) + 1;
    return f.horsLigne ? { data: null, error: { message: "hors ligne" } } : { data: f.cles, error: null }; } } };`;

function telephone(plateforme) {
  localStorage.setItem("gate.goodfood.ok", "1");
  window.__rc = [];
  if (!plateforme) return; // site web
  const lire = () => JSON.parse(localStorage.getItem("__faux"));
  const info = () => ({ customerInfo: { entitlements: { active: lire().achete ? { cozyplus: {} } : {} } } });
  const produit = (identifier, priceString) => ({ identifier, priceString, introPrice: { price: 0, periodNumberOfUnits: 1, periodUnit: "WEEK" } });
  const note = (n, v) => async (...a) => { window.__rc.push(n); return v(...a); };
  const Purchases = {
    isConfigured: note("isConfigured", () => ({ isConfigured: false })), configure: note("configure", () => {}), addCustomerInfoUpdateListener: note("ecoute", () => {}),
    getCustomerInfo: note("info", info), getAppUserID: note("qui", () => ({ appUserID: "" })),
    getProducts: note("produits", () => ({ products: [produit("cozyplus_mensuel", "1,99 €"), produit("cozyplus_annuel", "19,99 €")] })),
    checkTrialOrIntroductoryPriceEligibility: note("essai", ({ productIdentifiers }) => Object.fromEntries(productIdentifiers.map((i) => [i, { status: 2 }]))),
    purchaseStoreProduct: note("achat", () => { localStorage.setItem("__faux", JSON.stringify({ ...lire(), achete: true })); return info(); }),
    restorePurchases: note("restaurer", info),
  };
  const muet = new Proxy({}, { get: (_, n) => (n === "then" ? undefined : async () => ({})) });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => plateforme, Plugins: { Purchases }, registerPlugin: () => muet };
}

const navigateur = await chromium.launch();
async function ouvrir(plateforme, faux = {}) {
  const contexte = await navigateur.newContext({ locale: "fr-FR", serviceWorkers: "block", viewport: { width: 430, height: 932 } });
  const page = await contexte.newPage();
  page.erreurs = [];
  page.on("pageerror", (e) => page.erreurs.push(e.message));
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    const f = path.join(racine, u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname));
    if (u.origin !== ORIGINE || !existsSync(f) || !statSync(f).isFile()) return route.abort();
    const faussaire = u.pathname === "/account.js" ? COMPTE : u.pathname === "/compte.js" ? "" : null;
    const type = TYPES[path.extname(f)];
    return route.fulfill({ body: faussaire ?? readFileSync(f), contentType: type ? `${type}; charset=utf-8` : "application/octet-stream" });
  });
  await page.addInitScript((f) => { if (!localStorage.getItem("__faux")) localStorage.setItem("__faux", JSON.stringify(f)); }, { cles: null, achete: false, horsLigne: false, ...faux });
  await page.addInitScript(telephone, plateforme);
  await page.goto(ORIGINE + "/");
  await pret(page);
  return page;
}
const pret = async (p) => { await p.waitForFunction(() => window.gfCozy && typeof openSettings === "function"); await p.waitForTimeout(1500); };
const regler = (p, v) => p.evaluate((v) => localStorage.setItem("__faux", JSON.stringify({ ...window.__faux(), ...v })), v);
const retour = async (p) => { await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.waitForTimeout(700); }; // retour dans l'appli
const etat = (p) => p.evaluate(() => ({ gratuites: aiGratuit(), plus: gfPlusActif(), ouvert: gfCozy.ouvert(), propose: gfCozy.propose() }));
const reglages = (p) => p.evaluate(() => { openSettings(); const l = document.querySelector("#sheet [data-cozy-ligne]"); return l ? l.innerText : ""; });
const rc = (p) => p.evaluate(() => window.__rc);

let echecs = 0;
const verifie = (nom, vrai, detail = "") => { if (!vrai) echecs++; console.log(`${vrai ? "ok    " : "ÉCHEC "} ${nom}${!vrai && detail !== "" ? " → " + JSON.stringify(detail) : ""}`); };
async function cas(nom, fn) { try { await fn(nom); } catch (e) { verifie(nom + " (plantage)", false, e.message.split("\n")[0]); } }

for (const pf of ["ios", "android"]) await cas(`(a) fermé (aucune clé), ${pf}`, async (n) => {
  const p = await ouvrir(pf);
  const e = await etat(p);
  verifie(`${n} : invisible dans Réglages`, (await reglages(p)) === "");
  verifie(`${n} : 15 lectures gratuites, rien de proposé`, e.gratuites === 15 && !e.ouvert && e.propose === "", e);
  await p.evaluate(() => gfCozy.ouvrir());
  verifie(`${n} : pas d'écran d'achat`, (await p.locator("#sheet .cozy").count()) === 0);
  verifie(`${n} : RevenueCat jamais appelé`, (await rc(p)).length === 0, await rc(p));
});

await cas("(b) ouvert + (c) achat + (d) refermé", async () => {
  const p = await ouvrir("ios", { cles: CLES });
  const e = await etat(p);
  verifie("(b) clés données : ligne dans Réglages", (await reglages(p)).includes("Découvrir"));
  verifie("(b) 15 lectures gratuites, Cozy+ proposé", e.gratuites === 15 && e.propose !== "" && !e.plus, e);
  await p.click("#sheet [data-cozy-ligne] [data-cozy]");
  await p.waitForFunction(() => [...document.querySelectorAll("#sheet [data-cozy-acheter] small")].filter((s) => /^7 jours gratuits, puis/.test(s.textContent)).length === 2, null, { timeout: 5000 });
  const t = await p.locator("#sheet .cozy").innerText();
  verifie("(b) écran d'achat : 80 lectures au lieu de 15, pas « illimité »", t.includes("80 lectures") && t.includes("au lieu de 15") && !/illimit/i.test(t), t);
  verifie("(b) écran d'achat (1,99 / 19,99, restaurer)", t.includes("1,99") && t.includes("19,99") && t.includes("Restaurer mes achats"), t);

  await p.click('#sheet [data-cozy-acheter="cozyplus_mensuel"]');
  await p.waitForSelector("#sheet .cozy-actif", { timeout: 5000 });
  const a = await etat(p);
  verifie("(c) achat réussi : actif, plus rien à proposer", a.plus && a.propose === "", a);
  const lit = (n, bienvenue) => p.evaluate(([n, b]) => { store.set("aiDebut", Date.now() - (b ? 0 : 30 * 864e5)); for (let i = 0; i < n; i++) aiCompte(); return aiReste(); }, [n, bienvenue]);
  await p.evaluate(() => { store.set("aiLectures", { [aiMois()]: 100 }); store.set("aiLuAccueil", { [aiMois()]: 100 }); });
  verifie("(c) 100 lectures avant de s'abonner : 80 entières, puis 77", (await lit(0)) === 80 && (await lit(3)) === 77 && (await lit(0, true)) === 77);
  verifie("(c) plus rien après 80", (await lit(77)) === 0 && (await p.evaluate(() => aiFini())).includes("maximum"));
  verifie("(c) les lectures Cozy+ ne mangent pas les gratuites", (await p.evaluate(() => { store.set("plus", false); const n = aiReste(); store.set("plus", true); return n; })) === 15);
  verifie("(c) Réglages : « Actif »", (await reglages(p)).includes("Actif"));

  await regler(p, { cles: null });
  await retour(p); // Réglages encore ouverts : la ligne doit disparaître toute seule
  verifie("(d) clés retirées : ligne disparue sans recharger", (await p.locator("#sheet [data-cozy-ligne]").count()) === 0);
  const d = await etat(p);
  verifie("(d) l'abonné garde ses avantages", d.plus && !d.ouvert, d);
  await p.reload(); await pret(p);
  verifie("(d) après relance : invisible, avantages gardés", (await reglages(p)) === "" && (await etat(p)).plus);
  verifie("aucune erreur JavaScript", p.erreurs.length === 0, p.erreurs);
});

await cas("(d) refermé, non abonné", async (n) => {
  const p = await ouvrir("android", { cles: CLES });
  await regler(p, { cles: null });
  await retour(p);
  const e = await etat(p);
  verifie(`${n} : invisible, plus rien de proposé`, (await reglages(p)) === "" && e.propose === "", e);
});

await cas("(d2) nombre de lectures gratuites changé dans la base, Cozy+ fermé", async (n) => {
  const p = await ouvrir("ios", { cles: { gratuites: 3 } });
  const e = await etat(p);
  verifie(`${n} : 3 lectures, Cozy+ toujours invisible`, e.gratuites === 3 && !e.ouvert && (await reglages(p)) === "", e);
  const reste = () => p.evaluate(() => { store.set("aiDebut", Date.now() - 30 * 864e5); store.set("aiLuAccueil", {}); return aiReste(); });
  verifie(`${n} : 3 restantes après la bienvenue`, (await reste()) === 3, await reste());
  await p.evaluate(() => store.set("aiLectures", { [aiMois()]: 3 }));
  verifie(`${n} : plus rien après 3 lectures`, (await reste()) === 0 && (await p.evaluate(() => aiFini())).includes("Tes 3 lectures"));
  await regler(p, { cles: { gratuites: 20, abonnes: 60 } });
  await retour(p);
  verifie(`${n} : relevé à 20, 17 restantes sans relancer`, (await reste()) === 17, await reste());
  verifie(`${n} : maximum des abonnés lu aussi`, (await p.evaluate(() => aiPlusMax())) === 60);
  await regler(p, { cles: { gratuites: 0 } });
  await retour(p);
  verifie(`${n} : nombre absurde ignoré`, (await etat(p)).gratuites === 15);
});

await cas("(g) collections jamais limitées, Cozy+ ouvert", async (n) => {
  const p = await ouvrir("ios", { cles: CLES });
  const nb = await p.evaluate(() => { store.set("colls", ["a", "b", "c", "d"].map((x) => ({ id: x, name: x, ids: [] }))); return typeof collPickHtml === "function" ? collPickHtml({ id: "x" }) : ""; }).catch((e) => String(e));
  verifie(`${n} : le champ « Créer » reste à 4 collections`, nb.includes("Créer") && !nb.includes("data-cozy"), nb.slice(0, 200));
});

await cas("(e) hors ligne", async (n) => {
  const p = await ouvrir("ios", { cles: CLES });
  await regler(p, { horsLigne: true, cles: null });
  await p.reload(); await pret(p);
  verifie(`${n} : la relance a bien interrogé le serveur`, (await p.evaluate(() => window.__rpc)) >= 1);
  const e = await etat(p);
  verifie(`${n} : dernière réponse gardée (ligne et proposition)`, (await reglages(p)) !== "" && e.ouvert && e.propose !== "", e);
});

await cas("(f) site web", async (n) => {
  const p = await ouvrir("", { cles: CLES, achete: true });
  await p.evaluate(() => localStorage.setItem("gfl.cozyCles", JSON.stringify({ ios: "appl_factice" })));
  const e = await etat(p);
  verifie(`${n} : rien (ni ligne, ni limite, ni écran)`, (await reglages(p)) === "" && !e.ouvert && !e.plus, e);
  await p.evaluate(() => gfCozy.ouvrir());
  verifie(`${n} : ni écran d'achat, ni serveur interrogé`, (await p.locator("#sheet .cozy").count()) === 0 && !(await p.evaluate(() => window.__rpc)));
});

await navigateur.close();
console.log(echecs ? `\n${echecs} ÉCHEC(S)` : "\nTout est ok");
process.exit(echecs ? 1 : 0);
