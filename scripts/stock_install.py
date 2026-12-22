"""Ajoute des photos d'illustration triées à la main aux séries de chaque type (images/stock).

Usage : python3 scripts/stock_install.py <dossier photos du robot> [rejets séparés par des virgules, ex. francais/5,japonais/7]
Chaque photo gardée devient images/stock/<type>-N.jpg (1280 px de large au plus), ses crédits vont dans
images/stock/credits.json, le nombre de photos par type dans STOCK_N (app.js), et la liste des crédits des
mentions légales est réécrite.
"""
import html, json, os, re, sys
from PIL import Image

src = sys.argv[1]
rej = set(x.strip() for x in (sys.argv[2] if len(sys.argv) > 2 else "").split(",") if x.strip())
cred = json.load(open("images/stock/credits.json"))
new = json.load(open(os.path.join(src, "credits.json")))
seen = {(c.get("page") or "") for c in cred.values()}
added = 0
for c in new:
    slug = c["file"].split("/")[-2]
    num = os.path.splitext(c["file"].split("/")[-1])[0]
    if f"{slug}/{num}" in rej or not c.get("page") or c["page"] in seen:
        continue
    path = os.path.join(src, slug, num + ".jpg")
    if not os.path.exists(path) or not os.path.exists(f"images/stock/{slug}.jpg"):
        continue
    try:
        im = Image.open(path).convert("RGB")
    except Exception:
        continue
    n = 2
    while f"{slug}-{n}" in cred or os.path.exists(f"images/stock/{slug}-{n}.jpg"):
        n += 1
    im.thumbnail((1280, 960))
    im.save(f"images/stock/{slug}-{n}.jpg", quality=80, optimize=False)
    cred[f"{slug}-{n}"] = {k: c.get(k, "") for k in ("key", "title", "page", "license", "artist")}
    seen.add(c["page"])
    added += 1
cred = dict(sorted(cred.items(), key=lambda kv: (re.sub(r"-\d+$", "", kv[0]), int((re.findall(r"-(\d+)$", kv[0]) or ["1"])[0]))))
json.dump(cred, open("images/stock/credits.json", "w"), ensure_ascii=False, indent=1)

# Nombre de photos par type (app.js)
cnt = {}
for k in cred:
    base = re.sub(r"-\d+$", "", k) if re.search(r"-\d+$", k) and re.sub(r"-\d+$", "", k) in cred else k
    cnt[base] = cnt.get(base, 0) + 1
js = open("app.js").read()
lit = "const STOCK_N = " + json.dumps({k: v for k, v in sorted(cnt.items()) if v > 1}, separators=(",", ":")) + ";"
js = re.sub(r"const STOCK_N = \{.*?\};", lit, js, count=1)
open("app.js", "w").write(js)

# Crédits dans les mentions légales
LIC = {"CC BY-SA": "by-sa", "CC BY": "by"}
def lic_link(l):
    m = re.match(r"CC (BY-SA|BY) ([\d.]+)", l)
    if m:
        return f'<a href="https://creativecommons.org/licenses/{m.group(1).lower()}/{m.group(2)}/deed.fr">{html.escape(l)}</a>'
    if re.match(r"CC0", l):
        return '<a href="https://creativecommons.org/publicdomain/zero/1.0/deed.fr">CC0</a>'
    return html.escape(l or "domaine public")
items = []
for k, c in cred.items():
    who = html.escape(c.get("artist") or "auteur inconnu")
    items.append(f'<li>{html.escape(c["key"])} : <a href="{html.escape(c["page"])}">{html.escape(c.get("title") or "photo")}</a> par {who}, licence {lic_link(c.get("license", ""))}</li>')
ml = open("mentions-legales.html").read()
a = ml.index("<p>Photos d'illustration des types de cuisine") if "<p>Photos d'illustration des types de cuisine" in ml else ml.index("<p>Photos d'illustration des catégories")
b = ml.index("</ul>", a)
ul = ml.index("<ul", a)
ml = ml[:a] + "<p>Photos d'illustration des types de cuisine (vignettes et fiches sans photo du lieu), Wikimedia Commons et Openverse, réduites et recadrées :</p>\n" + ml[ul:ml.index(">", ul) + 1] + "\n" + "\n".join(items) + "\n" + ml[b:]
open("mentions-legales.html", "w").write(ml)
print("ajoutées :", added, "| séries :", {k: v for k, v in cnt.items() if v > 1})
