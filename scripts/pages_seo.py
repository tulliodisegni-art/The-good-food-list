"""Pages lisibles par Google et ChatGPT (sans JavaScript) : une page par quartier et par adresse,
plus le plan du site (sitemap.xml). Lancé à chaque mise en ligne, après la mise à jour des fiches.

L'appli elle-même se construit en JavaScript : un robot qui ne lance pas le JavaScript n'y voit
qu'une page vide. Ces pages donnent le même contenu en texte simple, avec un bouton vers l'appli.
"""
import datetime
import html
import json
import os
import re
import shutil

BASE = "https://tulliodisegni-art.github.io/The-good-food-list/"
OUT = "adresses"
# Villes montrées au lancement (Tel-Aviv et Jérusalem sont en pause, voir GF_PAUSE dans home.js).
VILLES_OK = {"New York", "Autour de Paris"}

e = html.escape
today = datetime.date.today().isoformat()


def slug(s):
    s = s.lower()
    for a, b in (("àâä", "a"), ("éèêë", "e"), ("îï", "i"), ("ôö", "o"), ("ùûü", "u"), ("ç", "c")):
        s = re.sub(f"[{a}]", b, s)
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def arr_name(n):
    return "Paris 1er" if n == 1 else f"Paris {n}e"


def keep(p):
    if p.get("closed") or (p.get("shared") and not p.get("valide")):
        return False
    if p["list"] == "villes":
        return p.get("city") in VILLES_OK
    return p["list"] in ("paris", "sorties", "precieuses")


places = [p for p in json.load(open("data/places.json", encoding="utf-8")) if keep(p) and p.get("name")]
masques = set(json.load(open("data/config.json", encoding="utf-8")).get("masques", []))
places = [p for p in places if p["id"] not in masques]


def group_of(p):
    if p["list"] == "paris" and p.get("arr"):
        return f"paris-{p['arr']}", arr_name(p["arr"])
    if p["list"] == "sorties":
        return "sorties", "Sorties et activités à Paris"
    if p["list"] == "precieuses":
        return "soirees", "Soirées et adresses précieuses à Paris"
    if p["list"] == "villes":
        return slug(p["city"]), p["city"]
    return "paris-autres", "Paris, autres quartiers"


def court(u):
    return re.sub(r"^https?://(www\.)?", "", u).rstrip("/")


PRIX = {1: "€", 2: "€€", 3: "€€€", 4: "€€€€"}

CSS = """body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f4f5f1;color:#1c2230;line-height:1.55}
main{max-width:760px;margin:0 auto;padding:28px 20px 48px}
a{color:#1d3b78}
.fil{font-size:.9rem;margin:0 0 14px}
h1{font-size:1.6rem;line-height:1.25;margin:0 0 8px}
.k{font-size:.8rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#1d3b78;margin:0}
.sous{color:#4a5160;margin:0 0 22px}
ul.l{list-style:none;padding:0;margin:0}
ul.l li{background:#fff;border:1px solid #e3e5df;border-radius:12px;padding:12px 14px;margin:0 0 10px}
ul.l li p{margin:2px 0 0;color:#4a5160;font-size:.95rem}
.btn{display:inline-block;margin:18px 0 6px;padding:12px 18px;border-radius:12px;background:#1d3b78;color:#fff;text-decoration:none;font-weight:600}
dl{margin:16px 0}dt{font-weight:600;margin-top:8px}dd{margin:0}
footer{margin-top:36px;font-size:.85rem;color:#4a5160}"""


def page(title, desc, path, body, ld=None):
    url = BASE + path
    ld_s = f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>' if ld else ""
    return f"""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{url}">
<link rel="icon" href="../icons/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../icons/apple-touch-icon.png">
<meta property="og:type" content="website"><meta property="og:locale" content="fr_FR">
<meta property="og:site_name" content="Cozy Spots"><meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{url}">
<meta property="og:image" content="{BASE}icons/icon-512.png">
{ld_s}
<style>{CSS}</style>
</head>
<body><main>
{body}
<footer>Cozy Spots, une appli <a href="https://officinadisegni.fr/">OFFICINA DISEGNI</a> · adresses choisies à la main.</footer>
</main></body>
</html>
"""


def place_ld(p):
    resto = p["list"] in ("paris", "villes")
    ld = {"@context": "https://schema.org", "@type": "Restaurant" if resto else "LocalBusiness", "name": p["name"], "url": BASE + f"{OUT}/{p['id']}.html"}
    if p.get("address"):
        ld["address"] = p["address"]
    if p.get("phone"):
        ld["telephone"] = p["phone"]
    if p.get("lat") and p.get("lng"):
        ld["geo"] = {"@type": "GeoCoordinates", "latitude": p["lat"], "longitude": p["lng"]}
    if resto and p.get("cat"):
        ld["servesCuisine"] = p["cat"]
    if p.get("price") in PRIX:
        ld["priceRange"] = PRIX[p["price"]]
    if p.get("website"):
        ld["sameAs"] = p["website"]
    return ld


shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT)

groups = {}
for p in places:
    groups.setdefault(group_of(p), []).append(p)

urls = [BASE, BASE + f"{OUT}/"]

# Une page par adresse.
for (gid, gname), items in groups.items():
    for p in items:
        lieu = p.get("city") if p["list"] == "villes" else (arr_name(p["arr"]) if p.get("arr") else "Paris")
        quoi = p.get("cat") or "Adresse"
        desc = (p.get("summary") or f"{quoi} à {lieu}, choisi à la main par Cozy Spots.")[:300]
        infos = []
        if p.get("address"):
            infos.append(("Adresse", e(p["address"])))
        if p.get("price") in PRIX:
            infos.append(("Prix", PRIX[p["price"]]))
        if p.get("phone"):
            infos.append(("Téléphone", f'<a href="tel:{e(re.sub(r"[^0-9+]", "", p["phone"]))}">{e(p["phone"])}</a>'))
        if p.get("website"):
            infos.append(("Site", f'<a href="{e(p["website"])}" rel="nofollow noopener">{e(court(p["website"]))}</a>'))
        if p.get("instagram"):
            infos.append(("Instagram", f'<a href="https://www.instagram.com/{e(p["instagram"])}/" rel="nofollow noopener">@{e(p["instagram"])}</a>'))
        dl = "".join(f"<dt>{k}</dt><dd>{v}</dd>" for k, v in infos)
        body = f"""<p class="fil"><a href="index.html">Toutes les adresses</a> › <a href="{gid}.html">{e(gname)}</a></p>
<p class="k">{e(quoi)} · {e(lieu)}</p>
<h1>{e(p['name'])}</h1>
<p class="sous">{e(p.get('summary') or '')}</p>
<dl>{dl}</dl>
<a class="btn" href="../rejoindre.html?lieu={e(p['id'])}">Voir dans Cozy Spots</a>"""
        path = f"{OUT}/{p['id']}.html"
        open(path, "w", encoding="utf-8").write(page(f"{p['name']} – {quoi}, {lieu} | Cozy Spots", desc, path, body, place_ld(p)))
        urls.append(BASE + path)


def order(k):
    gid = k[0][0]
    m = re.match(r"paris-(\d+)$", gid)
    return (0, int(m.group(1))) if m else (1, gid)


# Une page par quartier ou par ville.
for (gid, gname), items in groups.items():
    items.sort(key=lambda p: (p.get("cat") or "", p["name"].lower()))
    lis = "".join(
        f'<li><a href="{e(p["id"])}.html"><strong>{e(p["name"])}</strong></a> · {e(p.get("cat") or "")}'
        + (f" · {PRIX[p['price']]}" if p.get("price") in PRIX else "")
        + (f"<p>{e(p['summary'])}</p>" if p.get("summary") else "")
        + "</li>"
        for p in items
    )
    titre = gname if gid in ("sorties", "soirees") else (f"Les bonnes adresses de {gname}" if gid.startswith("paris-") else f"Bonnes adresses : {gname}")
    desc = f"{len(items)} adresses choisies à la main : {gname}. Restaurants, cafés et bonnes tables triés par envie, avec Cozy Spots."
    body = f"""<p class="fil"><a href="index.html">Toutes les adresses</a></p>
<h1>{e(titre)}</h1>
<p class="sous">{len(items)} adresses choisies à la main, sans pub ni note achetée.</p>
<ul class="l">{lis}</ul>
<a class="btn" href="../">Ouvrir Cozy Spots</a>"""
    path = f"{OUT}/{gid}.html"
    ld = {"@context": "https://schema.org", "@type": "ItemList", "name": titre, "numberOfItems": len(items),
          "itemListElement": [{"@type": "ListItem", "position": i + 1, "url": BASE + f"{OUT}/{p['id']}.html", "name": p["name"]} for i, p in enumerate(items)]}
    open(path, "w", encoding="utf-8").write(page(f"{titre} | Cozy Spots", desc, path, body, ld))
    urls.append(BASE + path)

# Sommaire.
nb_paris = sum(len(v) for k, v in groups.items() if not k[0] in {slug(c) for c in VILLES_OK})
lis = "".join(f'<li><a href="{gid}.html"><strong>{e(gname)}</strong></a> · {len(items)} adresses</li>' for (gid, gname), items in sorted(groups.items(), key=order))
body = f"""<p class="k">Cozy Spots</p>
<h1>Les bonnes adresses de Paris, quartier par quartier</h1>
<p class="sous">Déjà {nb_paris} adresses choisies à la main rien qu'à Paris : restaurants, cafés, sorties et soirées. Et la liste grandit ailleurs.</p>
<ul class="l">{lis}</ul>
<a class="btn" href="../">Ouvrir Cozy Spots</a>"""
# Questions fréquentes : des réponses courtes, que Google, Siri ou ChatGPT peuvent reprendre telles quelles.
faq = [
    ("Qu'est-ce que Cozy Spots ?", "Cozy Spots est une appli de bonnes adresses où sortir : restaurants, cafés, bars et soirées, triés par quartier et par envie. Elle compte aujourd'hui près de 800 adresses choisies à la main à Paris, et la liste grandit ailleurs."),
    ("Comment trouver vite une adresse ?", "Sur l'accueil, « Choisir vite » propose des filtres qui se combinent : Ouvert maintenant, Ce soir, Près de moi, En amoureux, Pas cher, En terrasse. On peut aussi choisir une envie (manger, un café, un verre, faire la fête) et un coin de Paris."),
    ("Cozy Spots est-elle gratuite ?", "Oui, l'appli est gratuite aujourd'hui, et son usage de base le restera. Une option payante pourra s'ajouter plus tard, par exemple pour lire automatiquement une capture ou un reel. Dans l'appli du téléphone, on peut s'en servir sans compte ; le compte, gratuit lui aussi, sert à retrouver ses adresses et à partager ses avis avec ses amis."),
    ("Les adresses sont-elles payées pour être dans l'appli ?", "Non, on ne paie pas pour entrer dans la liste : les adresses sont choisies à la main. Certains lieux pourront payer pour être mis en avant avec une offre pour les membres ; ils porteront alors la mention « Partenaire »."),
    ("Où télécharger Cozy Spots ?", "L'appli n'est pas encore sur l'App Store ni sur Google Play : elle est en phase de test. Sur iPhone, on l'installe avec TestFlight, l'appli de test d'Apple ; sur Android, la version de test s'obtient sur demande. Sur le web, elle s'ouvre pour l'instant sur invitation."),
]
body += '<h2>Questions fréquentes</h2>' + "".join(f"<h3>{e(q)}</h3><p>{e(a)}</p>" for q, a in faq)
ld_faq = {"@context": "https://schema.org", "@type": "FAQPage",
          "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]}
open(f"{OUT}/index.html", "w", encoding="utf-8").write(
    page("Bonnes adresses à Paris par quartier | Cozy Spots", f"{nb_paris} restaurants, cafés et sorties choisis à la main à Paris, triés par arrondissement.", f"{OUT}/", body, ld_faq)
)

# Plan du site.
with open("sitemap.xml", "w", encoding="utf-8") as f:
    f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
    for u in urls:
        f.write(f"  <url><loc>{e(u)}</loc><lastmod>{today}</lastmod></url>\n")
    f.write("</urlset>\n")

print(f"{len(places)} adresses, {len(groups)} pages de quartier, {len(urls)} liens dans sitemap.xml")
