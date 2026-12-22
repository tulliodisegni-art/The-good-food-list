// Photos d'illustration libres de droits (Wikimedia Commons, CC BY / CC BY-SA / CC0 / domaine public)
// pour les tuiles sans photo : une ou plusieurs candidates par catégorie (data/stock-queries.json).
// Les candidates sont déposées sur la branche "photos" pour être choisies à la main.
// Usage : node scripts/stock_photos.mjs [catégorie,catégorie…]
import { writeFile, mkdir, readFile } from "node:fs/promises";
const Q = JSON.parse(await readFile("data/stock-queries.json", "utf8"));
const ONLY = (process.argv[2] || process.env.ONLY || "").split(",").filter(Boolean);
const api = (p) => `https://commons.wikimedia.org/w/api.php?format=json&${p}`;
const UA = { "user-agent": "CozySpotsBot/1.0 (https://github.com/tulliodisegni-art/The-good-food-list; photos d'illustration)" };
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    let r = null;
    try { r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) }); } catch (e) { console.log("  délai dépassé", url.slice(0, 120)); continue; }
    if (r.ok) return r;
    console.log("  HTTP", r.status, url.slice(0, 120)); await sleep(2000 * (i + 1));
  }
  return null;
}
const credits = [];
const PER = +process.env.PER || 4;
const PERQ = +process.env.PERQ || Infinity; // au plus PERQ photos par recherche : des plats variés plutôt que 10 fois le même
for (const [key, qs] of Object.entries(Q)) {
  if (ONLY.length && !ONLY.includes(key)) continue;
  const dir = `photos/${slug(key)}`; await mkdir(dir, { recursive: true });
  let n = 0; const seen = new Set();
  for (const q of qs) {
    let nq = 0;
    let j = null;
    if (process.env.SOURCE === "openverse") { // Openverse (Flickr, Wikimedia…) : photos sous licence libre, sans recherche Commons saturée
      const r = await get(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license_type=commercial,modification&aspect_ratio=wide&size=large&mature=false&page_size=12`);
      const x = r ? await r.json().catch(() => null) : null;
      for (const it of x?.results || []) {
        if (seen.has(it.url) || !/^(by|by-sa|cc0|pdm)$/.test(it.license)) continue;
        if ((it.width || 0) < 1000 || (it.width || 0) < (it.height || 0) * 1.15) continue;
        seen.add(it.url);
        const img = await get(it.url, 1); if (!img) continue;
        let buf; try { buf = Buffer.from(await img.arrayBuffer()); } catch (e) { continue; }
        if (buf.length < 30000) continue;
        n++; const file = `${dir}/${n}.jpg`;
        await writeFile(file, buf);
        const lic = it.license === "cc0" ? "CC0" : it.license === "pdm" ? "Public domain" : `CC ${it.license.toUpperCase()} ${it.license_version || ""}`.trim();
        credits.push({ key, file, title: it.title || "", page: it.foreign_landing_url, license: lic, artist: (it.creator || "").slice(0, 80), source: it.source });
        if (n >= PER || ++nq >= PERQ) break;
      }
      await sleep(3500); // Openverse sans clé : une recherche toutes les 3 s
      if (n >= PER) break;
      continue;
    }
    for (let t = 0; t < 5 && !j; t++) { // la recherche Commons répond parfois « too busy » : on réessaie
      const r = await get(api(`action=query&generator=search&gsrnamespace=6&gsrlimit=20&gsrsearch=${encodeURIComponent(q)}&prop=imageinfo&iiprop=url|size|extmetadata|mime&iiurlwidth=1280`));
      if (!r) break;
      const x = await r.json();
      if (x.error) { console.log("  API", x.error.code); await sleep(8000 * (t + 1)); continue; }
      j = x;
    }
    await sleep(1500); // Wikimedia refuse les recherches trop rapprochées (« too busy »)
    if (!j) continue;
    const pages = Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index);
    for (const p of pages) {
      const ii = p.imageinfo?.[0]; if (!ii || seen.has(p.title) || !/jpeg|png/.test(ii.mime || "")) continue;
      if (ii.width < 1200 || ii.width < ii.height * 1.15) continue; // paysage, bonne définition
      const lic = (ii.extmetadata?.LicenseShortName?.value || "").trim();
      if (!/^(CC BY|CC0|Public domain|PD)/i.test(lic) || /NC|ND/.test(lic)) continue;
      seen.add(p.title);
      const img = await get(ii.thumburl); if (!img) continue;
      let buf; try { buf = Buffer.from(await img.arrayBuffer()); } catch (e) { continue; }
      n++; const file = `${dir}/${n}.jpg`;
      await writeFile(file, buf);
      const artist = (ii.extmetadata?.Artist?.value || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
      credits.push({ key, file, title: p.title, page: ii.descriptionurl, license: lic, artist });
      await sleep(300);
      if (n >= PER || ++nq >= PERQ) break;
    }
    if (n >= PER) break;
  }
  console.log(key, n);
  await writeFile("photos/credits.json", JSON.stringify(credits, null, 1)); // à chaque type : rien de perdu si le robot est arrêté
}
await writeFile("photos/credits.json", JSON.stringify(credits, null, 1));
