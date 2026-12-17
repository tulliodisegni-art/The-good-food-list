// Prépare le dossier www/ que Capacitor met dans l'appli iPhone / Android :
// une copie des fichiers de l'appli web (sans les scripts, les notes ni les outils).
// Usage : node scripts/build_www.mjs   (puis « npx cap sync »)
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "www");
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

// Fichiers à la racine : la page, les scripts et les styles de l'appli.
// Pas d'écran d'invitation (gate.js) : l'appli des stores est ouverte à tous, avec un compte (décision du 17/12/2026).
// Le site, lui, reste sur invitation.
const skip = new Set(["sw.js", "gate.js", "package.json", "package-lock.json", "capacitor.config.json"]);
for (const f of readdirSync(root)) {
  if (skip.has(f)) continue;
  if (/\.(html|js|css|webmanifest)$/.test(f)) cpSync(join(root, f), join(out, f));
}
for (const d of ["icons", "images", "vendor"]) cpSync(join(root, d), join(out, d), { recursive: true });

{
  const page = join(out, "index.html"), gate = '<script src="gate.js"></script>';
  const html = readFileSync(page, "utf8");
  if (!html.includes(gate)) throw new Error("index.html : écran d'invitation (gate.js) introuvable");
  writeFileSync(page, html.replace(gate, ""));
}

// La liste livrée avec l'appli (secours hors connexion ; l'appli prend la version à jour sur le site).
mkdirSync(join(out, "data"));
for (const f of ["places.json", "config.json"]) cpSync(join(root, "data", f), join(out, "data", f));

// Numéro du code de l'appli : empreinte des fichiers de www/, sans la liste (data/, lue en direct sur le site)
// ni les réglages ci-dessous. Le même code donne le même numéro, dans l'appli envoyée aux stores comme dans
// le paquet de la mise à jour express (scripts/paquet_appli.mjs).
function empreinte(dir) {
  const h = createHash("sha256");
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const p = join(d, e.name), rel = relative(dir, p).split(sep).join("/");
      if (rel === "data" || e.name.startsWith(".")) continue;
      if (e.isDirectory()) { walk(p); continue; }
      h.update(rel + "\0");
      h.update(readFileSync(p));
      h.update("\0");
    }
  };
  walk(dir);
  return h.digest("hex").slice(0, 12);
}
const version = empreinte(out);

// Réglages propres à l'appli installée : notifications Android seulement si Firebase est configuré.
// Le paquet de la mise à jour express (APPLI_EXPRESS=1) ne les connaît pas : native.js reprend ceux de l'appli installée.
const express = process.env.APPLI_EXPRESS === "1";
const fcm = existsSync(join(root, "android", "app", "google-services.json"));
const page = join(out, "index.html");
const html = readFileSync(page, "utf8");
const tag = '<script src="native.js"></script>';
if (!html.includes(tag)) throw new Error("index.html doit charger native.js");
const cfg = express ? { express: true } : { fcm };
writeFileSync(page, html.replace(tag, `<script>window.GF_NATIVE_CFG=${JSON.stringify(cfg)};window.APPLI_VERSION="${version}";</script>${tag}`));

console.log(`www/ prêt (code ${version}${express ? ", paquet de la mise à jour express" : `, notifications Android : ${fcm ? "oui" : "non, pas de google-services.json"}`})`);
