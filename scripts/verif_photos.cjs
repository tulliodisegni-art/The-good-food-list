// Vérifie les photos de la branche en cours comme sur un iPhone : la page est servie depuis le dépôt à l'adresse du
// site (la clé Google n'accepte que celle-ci). Captures : liste du 2e (vignettes) et fiches (galerie, photo Google).
const { webkit, devices } = require("playwright");
const fs = require("fs"), path = require("path");
const BASE = "https://tulliodisegni-art.github.io/The-good-food-list/";
const IDS = (process.env.IDS || "paris-2-italien-pizz-aria,paris-1-italien-cicciolina").split(",");
(async () => {
  const b = await webkit.launch();
  const ctx = await b.newContext({ ...devices["iPhone 13"] });
  await ctx.route(BASE + "**", (r) => {
    const u = new URL(r.request().url()); let f = decodeURIComponent(u.pathname.replace("/The-good-food-list/", "")) || "index.html";
    if (f.endsWith("/")) f += "index.html";
    const p = path.join(process.cwd(), f);
    if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) return r.fulfill({ status: 404, body: "" });
    const ext = path.extname(p), ct = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/json" }[ext] || "application/octet-stream";
    r.fulfill({ status: 200, body: fs.readFileSync(p), contentType: ct });
  });
  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => console.log("ERREUR:", e.message));
  await pg.goto(BASE + "#paris", { waitUntil: "networkidle" });
  await pg.waitForTimeout(4000);
  fs.mkdirSync("verif", { recursive: true });
  const unlock = () => pg.evaluate(() => document.querySelectorAll(".gt-ov").forEach((e) => e.remove())); // écran d'invitation
  await unlock();
  await pg.evaluate(() => { try { S.arr = 2; renderAll(); } catch (e) { console.log(e.message); } });
  await pg.waitForTimeout(2500);
  await pg.screenshot({ path: "verif/liste.png" });
  const info = await pg.evaluate(() => [...document.querySelectorAll(".rthumb img")].slice(0, 40).map((i) => i.getAttribute("src")));
  console.log("vignettes:", JSON.stringify(info));
  let n = 0;
  for (const id of IDS) {
    await pg.evaluate((id) => openSheet(id), id);
    await pg.waitForTimeout(9000); await unlock();
    await pg.screenshot({ path: `verif/fiche-${n}.png` });
    console.log(id, await pg.evaluate(() => { const g = document.querySelector("#sheet gmp-place-details-compact"), s = g && g.parentElement; return JSON.stringify({ g: g && g.getBoundingClientRect(), sh: g && g.scrollHeight, s: s && s.getBoundingClientRect() }); }));
    await pg.evaluate(() => { const t = document.querySelector("#sheet .gal-track"); if (t) t.scrollLeft = t.clientWidth; });
    await pg.waitForTimeout(1500);
    await pg.screenshot({ path: `verif/fiche-${n}-b.png` });
    n++;
  }
  await b.close();
})();
