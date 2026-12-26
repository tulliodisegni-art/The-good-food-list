// Batterie de test de la recherche Cozy Spots (accueil, home.js).
// Lancement, depuis la racine du dépôt :   node scripts/test_recherche.mjs
// Il faut « playwright » (avec son Chromium) et « http-server », installés dans le projet ou en global.
// Le script construit www/ dans un dossier temporaire (hors du dépôt), le sert sur le port 8116 (PORT=… pour
// changer), simule Capacitor, fige l'heure au samedi 26/12/2026 à 20 h (Paris) et bloque tout le réseau extérieur.
// VERBEUX=1 affiche les trois premiers résultats de chaque phrase. Code de sortie 1 s'il y a un échec.
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const charger = (nom) => { try { return require(nom); } catch { return require(join(execFileSync("npm", ["root", "-g"]).toString().trim(), nom)); } };
const { chromium } = charger("playwright");

const racine = fileURLToPath(new URL("..", import.meta.url)), tmp = mkdtempSync(join(tmpdir(), "cozy-rech-"));
for (const f of readdirSync(racine)) if (!["node_modules", ".git", "android", "ios", "www", "supabase", "stores", "proto", "assets"].includes(f)) cpSync(join(racine, f), join(tmp, f), { recursive: true });
execFileSync("node", [join(tmp, "scripts/build_www.mjs")], { stdio: "ignore" });
const PORT = process.env.PORT || 8116;
const serveur = spawn("http-server", [join(tmp, "www"), "-p", String(PORT), "-a", "127.0.0.1", "-c-1", "-s"], { stdio: "ignore" });
const fin = () => { serveur.kill(); rmSync(tmp, { recursive: true, force: true }); };

// Attentes : min / max (nombre de résultats), top (les 3 premiers : cat, cuisine, nom ou résumé), tous (tous les
// résultats), premier (le premier), villeTete (ville des 3 premiers), prix (prix maximal de tous les résultats), arr, ville (de tous), label (étiquettes affichées),
// texte (page affichée), autour ([lat, lng, mètres] pour tous les résultats), tard (tous ferment à minuit ou après).
const P = "paris", NY = "ny";
const GARE_LYON = [48.8443, 2.3744, 1500], BOBIGNY = [48.909, 2.44, 8000];
const CAS = [
  [P, "grec pas cher", { min: 1, max: 6, tous: /grec|greek/, prix: 2 }],
  [P, "resto grec", { min: 2, max: 10, tous: /grec|greek/ }],
  [P, "grec", { min: 2, max: 12, top: /grec|greek/ }],
  [P, "kebab", { min: 1, max: 8, top: /kebab/ }],
  [P, "kebab ouvert", { max: 5, tous: /kebab/ }],
  [P, "kebab pas cher", { min: 1, max: 5, tous: /kebab/, prix: 2 }],
  [P, "poke pas cher", { max: 0, texte: /Rien trouvé/ }],
  [P, "poke", { max: 0 }],
  [P, "crepe pas cher", { min: 1, max: 4, tous: /crepe/, prix: 2 }],
  [P, "crêperie", { min: 2, max: 5, tous: /crepe/ }],
  [P, "chicha", { max: 0, texte: /Rien trouvé/ }],
  [P, "bar à chicha", { max: 0 }],
  [P, "chic", { min: 20, top: /./ }],
  [P, "happy hour", { min: 5, top: /bar|verre|rooftop|cocktail|tapas/, texte: /happy hours ne sont pas encore indiqués/i }],
  [P, "happy hour pas cher", { min: 1, prix: 2, top: /bar|verre|rooftop|cocktail|tapas/ }],
  [P, "resto ouvert tard", { min: 5, max: 450, tard: true }],
  [P, "bar ouvert après minuit", { min: 3, tard: true }],
  [P, "manger tard", { min: 5, max: 450, tard: true }],
  [P, "pizza a 10 balles", { min: 1, tous: /pizz/, texte: /à ce prix/ }],
  [P, "pizza pas cher", { min: 3, tous: /pizz/, prix: 2 }],
  [P, "resto a 10 €", { min: 5, prix: 1 }],
  [P, "burger à 10 euros", { min: 1, tous: /burger/, prix: 1 }],
  [P, "bar pas cher étudiant", { min: 3, prix: 2, top: /bar|verre|rooftop|cocktail|tapas/ }],
  [P, "resto étudiant", { min: 5, prix: 2 }],
  [P, "tacos", { min: 3, max: 25, top: /tacos|mexicain/ }],
  [P, "tacos pas cher", { min: 2, max: 20, tous: /tacos|mexicain/, prix: 2 }],
  [P, "ramen pas cher", { min: 3, max: 40, tous: /ramen/, prix: 2 }],
  [P, "couscous pas cher", { min: 2, max: 15, tous: /couscous/, prix: 2 }],
  [P, "bar paris 11", { min: 3, max: 40, arr: 11 }],
  [P, "restaurant paris 16", { min: 10, max: 90, arr: 16 }],
  [P, "paris 11", { min: 30, arr: 11 }],
  [P, "resto près de la gare de Lyon", { min: 3, max: 150, autour: GARE_LYON }],
  [P, "resto gare de lyon", { min: 3, max: 150, autour: GARE_LYON }],
  [P, "gare de Lyon", { min: 1, autour: GARE_LYON }],
  [P, "bar près de la tour eiffel", { min: 1, autour: [48.8584, 2.2945, 1500] }],
  [P, "resto près de la gare de Trifouilly", { texte: /pas (compris|reconnu)/i }],
  [P, "verre ouest", { min: 5, top: /bar|verre|rooftop|cocktail|tapas|francais/ }],
  [P, "café 16e", { min: 3, arr: 16, premier: /cafe|the|patisserie|brunch/ }],
  [P, "bar à vin calme 11e", { min: 1, arr: 11 }],
  [P, "Terminus Nord", { min: 1, max: 3, premier: /terminus/ }],
  [P, "terminu nord", { min: 1, max: 3, premier: /terminus/ }],
  [P, "brunch dimanche", { min: 5, top: /brunch|cafe/ }],
  [P, "rooftop", { min: 10, top: /rooftop|terrasse|vue|toit/ }],
  [P, "sushi", { min: 5, top: /japonais|sushi/ }],
  [P, "pizza 11e", { min: 2, arr: 11, top: /pizz|italien/ }],
  [P, "végétarien marais", { min: 1, max: 30 }],
  [P, "boîte de nuit", { min: 3, top: /soiree|boite|club|festi/ }],
  [P, "anniversaire saint germain", { min: 3, max: 250 }],
  [P, "resto avec enfants", { min: 1, max: 80 }],
  [P, "goûter", { min: 10, top: /cafe|patisserie|the|glacier/ }],
  [P, "glace", { min: 3, max: 40, top: /glac/ }],
  [P, "où boire un verre ce soir", { min: 10, top: /bar|verre|rooftop|cocktail|tapas/ }],
  [P, "resto japonais pas cher", { min: 5, tous: /japon|sushi|ramen|udon/, prix: 2 }],
  [P, "ouvert maintenant terrasse", { min: 2, max: 100 }],
  [P, "resto près de Bobigny", { min: 1, max: 10, autour: [...BOBIGNY] }],
  [P, "avenue de New York", { min: 1, max: 5, ville: "paris" }],
  [P, "paris brest", { max: 5, ville: "paris" }],
  [P, "italien marais", { min: 2, max: 30, top: /italien/ }],
  [P, "un verre à montmartre", { min: 2, top: /bar|verre|rooftop|cocktail|tapas|francais|soiree/ }],
  [P, "bistrot", { min: 10 }],
  [P, "mcdo", { max: 3 }],
  [P, "halal pas cher", { min: 1, prix: 2 }],
  [P, "chinois belleville", { min: 1, top: /chinois/ }],
  [P, "le train bleu", { min: 1, max: 5, premier: /train bleu/ }],
  [P, "bowling", { max: 3 }],
  [P, "kebab 11e", { max: 3 }],
  [NY, "new york", { min: 100, ville: "ny" }],
  [NY, "brunch", { min: 3, villeTete: "ny", top: /brunch|cafe|petit/ }],
  [NY, "brunch à paris", { min: 5, ville: "paris", label: /Paris/ }],
  [NY, "bar paris 11", { min: 3, max: 40, ville: "paris", arr: 11 }],
  [NY, "café 16e", { min: 3, ville: "paris", arr: 16, label: /Paris/, texte: /À Paris/ }],
  [NY, "pizza 11e", { min: 2, ville: "paris", arr: 11, label: /Paris/ }],
  [NY, "gare de Lyon", { min: 1, ville: "paris", label: /Paris/, autour: GARE_LYON }],
  [NY, "bastille", { min: 5, ville: "paris", label: /Paris/ }],
  [NY, "tour eiffel", { min: 1, ville: "paris", label: /Paris/ }],
  [NY, "resto marais", { min: 5, ville: "paris", label: /Paris/ }],
  [NY, "cocktail ny", { min: 1, ville: "ny" }],
  [NY, "bar à Lyon", { max: 10, texte: /Lyon/ }],
  [NY, "pizza", { min: 1, villeTete: "ny", top: /pizz|italien/ }],
  [NY, "kebab", { max: 3 }],
  [NY, "soho", { min: 1, ville: "ny" }],
];

let echecs = 0;
try {
  await new Promise((r) => setTimeout(r, 900));
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", timezoneId: "Europe/Paris", serviceWorkers: "block" });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: {} }; });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.clock.setFixedTime(new Date("2026-12-26T20:00:00+01:00"));
  await page.goto(`http://127.0.0.1:${PORT}/index.html`);
  await page.waitForFunction(() => typeof S !== "undefined" && S.places.length > 500 && document.querySelector("#gfQ"), null, { timeout: 20000 });
  for (const [ville, q, a] of CAS) {
    const r = await page.evaluate(([ville, q]) => {
      GF.city = ville; GF.prec = false; GF.list = null; renderHome();
      const x = gfSearchRes(q);
      gfLiveSearch(q);
      return {
        texte: document.querySelector("#home .gf-main").innerText,
        labels: x.labels.join(" · "),
        res: x.res.map((p) => ({ nom: p.name, t: norm(`${p.cat} ${p.cuisine || ""} ${p.name} ${p.summary || ""} ${p.note || ""}`), prix: p.price, arr: p.arr, ville: gfCityOf(p), lat: p.lat, lng: p.lng, tard: !!gfLate(p) })),
      };
    }, [ville, q]);
    const L = r.res, pb = [], n = L.length;
    const dist = (p, [lat, lng]) => (p.lat ? Math.hypot((p.lng - lng) * 73200, (p.lat - lat) * 111200) : Infinity);
    const tous = (f, quoi) => { const k = L.filter((p) => !f(p)); if (k.length) pb.push(`${quoi} : ${k.length} hors attente (ex. ${k[0].nom})`); };
    if (a.min != null && n < a.min) pb.push(`${n} résultats, au moins ${a.min}`);
    if (a.max != null && n > a.max) pb.push(`${n} résultats, au plus ${a.max}`);
    if (a.top) { const k = L.slice(0, 3).filter((p) => !a.top.test(p.t)); if (k.length) pb.push(`tête : ${k.map((p) => p.nom).join(", ")}`); }
    if (a.premier && !(n && a.premier.test(L[0].t))) pb.push(`premier : ${L[0]?.nom}`);
    if (a.villeTete && L.slice(0, 3).some((p) => p.ville !== a.villeTete)) pb.push("ville des premiers");
    if (a.tous) tous((p) => a.tous.test(p.t), "type");
    if (a.prix) tous((p) => p.prix && p.prix <= a.prix, "prix");
    if (a.arr) tous((p) => p.arr === a.arr, "arrondissement");
    if (a.ville) tous((p) => p.ville === a.ville, "ville");
    if (a.autour) tous((p) => dist(p, a.autour) <= a.autour[2], "distance");
    if (a.tard) tous((p) => p.tard, "tard");
    if (a.label && !a.label.test(r.labels)) pb.push(`étiquettes « ${r.labels} »`);
    if (a.texte && !a.texte.test(r.texte)) pb.push(`page : « ${r.texte.slice(0, 110).replace(/\n/g, " ")} »`);
    if (pb.length) echecs++;
    if (pb.length || process.env.VERBEUX) console.log(`${pb.length ? "ÉCHEC" : "ok   "} [${ville}] ${q} (${n}) ${pb.join(" | ")}${process.env.VERBEUX ? "  → " + L.slice(0, 3).map((p) => p.nom).join(" ; ") : ""}`);
  }
  if (erreurs.length) { echecs++; console.log("Erreurs JS :", erreurs.slice(0, 5)); }
  console.log(`\nScore : ${CAS.length - echecs}/${CAS.length}`);
  await br.close();
} finally { fin(); }
process.exit(echecs ? 1 : 0);
