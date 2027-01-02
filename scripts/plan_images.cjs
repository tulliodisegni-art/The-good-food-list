// Dessine d'avance le plan d'une ville en images, livrées avec l'appli : la carte s'affiche sans attendre le réseau.
// Mêmes données (OpenStreetMap, licence ODbL) et mêmes couleurs que le plan vectoriel tiles/<ville>.pmtiles, qui prend
// la suite de tout près (zoom 16 et plus) et autour. À relancer quand le plan change (une ou deux fois par an suffisent).
// Usage : node scripts/plan_images.cjs <plan.pmtiles> <ville>     (PW=/chemin/vers/node_modules/playwright si besoin)
// La zone et les zooms viennent de GF_PLANS dans app.js : une seule définition pour l'appli et pour ce script.
const fs = require("fs"), path = require("path");
const { chromium } = require(process.env.PW || "playwright");
const ROOT = path.resolve(__dirname, ".."), [fichier, ville] = process.argv.slice(2);
const source = /const GF_PLANS = (\{[\s\S]*?\n\});/.exec(fs.readFileSync(path.join(ROOT, "app.js"), "utf8"));
const P = source && new Function(`return ${source[1]}`)()[ville];
if (!fichier || !P || !P.images) { console.error("Usage : node scripts/plan_images.cjs <plan.pmtiles> <ville de GF_PLANS avec « images »>"); process.exit(1); }
const fd = fs.openSync(fichier, "r"), taille = fs.fstatSync(fd).size;
const lib = (f) => fs.readFileSync(path.join(ROOT, "vendor", f), "utf8");
(async () => {
  const b = await chromium.launch();
  const pg = await (await b.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 })).newPage();
  await pg.route("http://plan.test/**", (r) => {
    const m = /bytes=(\d+)-(\d+)/.exec(r.request().headers().range || "");
    if (!m) return r.fulfill({ status: 200, contentType: "text/html", body: "<body style='margin:0'><div id=map></div>" });
    const de = +m[1], a = Math.min(+m[2], taille - 1), buf = Buffer.alloc(a - de + 1);
    fs.readSync(fd, buf, 0, buf.length, de);
    return r.fulfill({ status: 206, headers: { "content-range": `bytes ${de}-${a}/${taille}`, etag: '"1"' }, body: buf });
  });
  await pg.goto("http://plan.test/");
  await pg.addStyleTag({ content: lib("leaflet/leaflet.css") });
  await pg.addScriptTag({ content: lib("leaflet/leaflet.js") });
  await pg.addScriptTag({ content: lib("protomaps/protomaps-leaflet.js") });
  const dest = path.join(ROOT, "images", "plan", ville);
  fs.rmSync(dest, { recursive: true, force: true });
  let n = 0, poids = 0;
  for (const [z, [x0, y0, x1, y1]] of Object.entries(P.images)) {
    // Toute la zone d'un coup : les noms à cheval sur deux images restent entiers.
    await pg.evaluate(async ({ z, x0, y0, x1, y1 }) => {
      const el = document.getElementById("map"); if (window.carte) carte.remove();
      el.style.cssText = `width:${(x1 - x0 + 1) * 256}px;height:${(y1 - y0 + 1) * 256}px`;
      window.carte = L.map(el, { zoomControl: false, attributionControl: false, fadeAnimation: false, zoomAnimation: false });
      const c = L.CRS.EPSG3857.pointToLatLng(L.point((x0 + x1 + 1) * 128, (y0 + y1 + 1) * 128), z);
      window.plan = protomapsL.leafletLayer({ url: "http://plan.test/p.pmtiles", flavor: "light", lang: "fr", maxDataZoom: 15 });
      const fini = new Promise((ok) => plan.on("load", ok));
      carte.setView(c, z); plan.addTo(carte); await fini;
      await new Promise((ok) => setTimeout(ok, 1500)); // derniers noms redessinés sur les voisines
    }, { z: +z, x0, y0, x1, y1 });
    for (let x = x0; x <= x1; x++) {
      fs.mkdirSync(path.join(dest, z, String(x)), { recursive: true });
      const col = await pg.evaluate(({ x, y0, y1, z }) => {
        const out = [];
        for (let y = y0; y <= y1; y++) { const t = plan._tiles[`${x}:${y}:${z}`]; out.push(t && t.el.toDataURL("image/webp", 0.72).split(",")[1]); }
        return out;
      }, { x, y0, y1, z: +z });
      col.forEach((d, i) => {
        if (!d) throw new Error(`image manquante ${z}/${x}/${y0 + i}`);
        const buf = Buffer.from(d, "base64"); n++; poids += buf.length;
        fs.writeFileSync(path.join(dest, z, String(x), `${y0 + i}.webp`), buf);
      });
    }
    console.log(`zoom ${z} : fait (${n} images, ${(poids / 1e6).toFixed(1)} Mo)`);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
