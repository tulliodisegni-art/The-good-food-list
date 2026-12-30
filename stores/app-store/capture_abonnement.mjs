// Capture de l'écran d'achat Cozy+ pour la relecture d'Apple (« App Review screenshot » de chaque abonnement).
// Depuis la racine du dépôt : node stores/app-store/capture_abonnement.mjs   (Playwright + Chromium déjà installés)
// L'iPhone et la boutique sont simulés ; aucun réseau, aucun fichier de l'appli modifié.
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright"); // require : trouve aussi l'installation globale
const ici = path.dirname(fileURLToPath(import.meta.url)), racine = path.resolve(ici, "../..");
const sortie = path.join(ici, "captures", "relecture-abonnement.png");
const ORIGINE = "https://appli.local";

const navigateur = await chromium.launch();
const page = await navigateur.newPage({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "fr-FR", serviceWorkers: "block" });
// account.js est remplacé par un faux compte : le serveur (rpc gf_cozyplus_cles) « ouvre » Cozy+ avec une clé factice.
const COMPTE = `window.Account = { user: null, ready: Promise.resolve(null), push() {}, flush() {}, pending: () => 0, isFirstSync: () => false, horsLigne: () => false,
  sb: { rpc: async (nom) => ({ data: nom === "gf_cozyplus_cles" ? { ios: "appl_factice", android: "" } : null, error: null }) } };`;
await page.route("**/*", (route) => {
  const u = new URL(route.request().url());
  const f = path.join(racine, u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname));
  if (u.origin !== ORIGINE || !existsSync(f) || !statSync(f).isFile()) return route.abort();
  const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2" }[path.extname(f)];
  const corps = u.pathname === "/account.js" ? COMPTE : u.pathname === "/compte.js" ? "" : readFileSync(f);
  return route.fulfill({ body: corps, contentType: type ? `${type}; charset=utf-8` : "application/octet-stream" });
});
await page.addInitScript(() => {
  localStorage.setItem("gate.goodfood.ok", "1"); // pas d'écran d'invitation
  const produit = (identifier, priceString) => ({ identifier, priceString, introPrice: { price: 0, periodNumberOfUnits: 1, periodUnit: "WEEK" } });
  // native.js construit window.gfAchats à partir de ce module : c'est lui qu'on simule.
  const Purchases = {
    isConfigured: async () => ({ isConfigured: false }), configure: async () => {}, addCustomerInfoUpdateListener: async () => {},
    getCustomerInfo: async () => ({ customerInfo: { entitlements: { active: {} } } }),
    getProducts: async () => ({ products: [produit("cozyplus_mensuel", "1,99 €"), produit("cozyplus_annuel", "14,99 €")] }),
    checkTrialOrIntroductoryPriceEligibility: async ({ productIdentifiers }) => Object.fromEntries(productIdentifiers.map((i) => [i, { status: 2 }])),
  };
  const muet = new Proxy({}, { get: (_, n) => (n === "then" ? undefined : async () => ({})) });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { Purchases }, registerPlugin: () => muet };
});
await page.goto(ORIGINE + "/", { waitUntil: "load" });
await page.waitForFunction(() => window.gfCozy && window.gfAchats);
await page.waitForFunction(() => window.gfCozy.ouvert()); // la réponse du serveur est arrivée
await page.waitForTimeout(3000);
await page.evaluate(() => window.gfCozy.ouvrir());
// attend les prix lus dans la (fausse) boutique, essai compris (« 7 jours gratuits, puis … » sans le texte de repli)
await page.waitForFunction(() => [...document.querySelectorAll("#sheet [data-cozy-acheter] small")].filter((s) => /^7 jours gratuits, puis/.test(s.textContent)).length === 2);
// Rien d'autre que l'écran d'achat : on masque le reste et le panneau occupe toute la hauteur.
await page.addStyleTag({ content: "body>:not(#sheet):not(#backdrop):not(script):not(style){visibility:hidden!important} #sheet{top:0!important;max-height:none!important;height:100%!important;border-radius:0!important}" });
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.waitForTimeout(800);
await page.screenshot({ path: sortie });
await navigateur.close();
console.log("ok", sortie);
