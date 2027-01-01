"""Convertit les notes texte (data/*.txt) en data/places.json.

Format des notes :
  # 12              -> arrondissement (liste Paris)
  ## Italien        -> catégorie
  Nom | adresse | marque [arrondissement réel] | note
Les coordonnées déjà trouvées dans places.json sont conservées.
"""
import json
import urllib.request
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
MARKS = {"*": "✅", "!": "🤌"}


def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def parse(path, list_id):
    places, arr, cat = [], None, None
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("## "):
            cat = line[3:].strip()
            continue
        if line.startswith("# "):
            arr = int(line[2:])
            continue
        parts = [p.strip() for p in line.split("|")] + ["", "", ""]
        name, addr, extra, note = parts[0], parts[1], parts[2], parts[3]
        mark, real_arr = "", arr
        for tok in extra.split():
            if tok.isdigit():
                real_arr = int(tok)
            else:
                mark = MARKS.get(tok, tok)
        if addr and list_id == "paris" and "750" not in addr:
            addr = f"{addr}, 750{real_arr:02d} Paris"
        m = re.search(r"750(\d\d)", addr)
        places.append({
            "id": f"{list_id}-{arr or 0}-{slug(cat)}-{slug(name)}",
            "list": list_id,
            "arr": arr if arr else (int(m.group(1)) if m else None),
            "cat": cat,
            "name": name,
            "address": addr,
            "mark": mark,
            **({"note": note} if note else {}),
        })
    return places


def main():
    out = DATA / "places.json"
    old = {}
    if out.exists():
        old = {p["id"]: p for p in json.loads(out.read_text(encoding="utf-8"))}
    places = parse(DATA / "paris.txt", "paris") + parse(DATA / "precieuses.txt", "precieuses")
    # Adresses relevées dans les enregistrements Instagram (Paris, New York, Tel-Aviv, Jérusalem).
    insta = DATA / "instagram.json"
    if insta.exists():
        places += json.loads(insta.read_text(encoding="utf-8"))
    # Adresses publiées depuis l'appli (bouton « Publier pour tous »).
    shared = DATA / "ajouts.json"
    if shared.exists():
        places += [{**c, "shared": True} for c in map(clean_place, json.loads(shared.read_text(encoding="utf-8"))) if c]
    # Adresses publiées depuis l'appli sans clé (base Supabase, table « ajouts »).
    # Seulement celles validées par le propriétaire (modifs.json) : les autres restent dans la base, où il les voit pour les
    # valider, sans alourdir la liste de tout le monde ni passer par les recherches payantes.
    # Une fois validée, l'adresse garde la version validée : son auteur ne peut pas changer ses liens après coup.
    fixes0 = DATA / "modifs.json"
    valides = {k for k, v in (json.loads(fixes0.read_text(encoding="utf-8")) if fixes0.exists() else {}).items() if isinstance(v, dict) and v.get("valide")}
    connus = {x["id"] for x in places}
    for p in supabase_ajouts():
        if p["id"] in connus or p["id"] not in valides:
            continue
        deja = old.get(p["id"])
        if deja and deja.get("valide"):
            p = {k: v for k, v in deja.items() if not (k in ("photo", "photoSrc") and deja.get("photoSrc") == "galerie")}
        places.append({**p, "shared": True})
    seen = set()
    for p in places:
        while p["id"] in seen:
            p["id"] += "-2"
        seen.add(p["id"])
        prev = old.get(p["id"], {})
        # Garde les infos enrichies à la main ou par le géocodage.
        for key, val in prev.items():
            if key == "photo" and prev.get("photoSrc") == "galerie":
                continue  # recalculée plus bas depuis data/photos.json
            if key == "photoSrc" and val == "galerie":
                continue
            if val and not p.get(key):
                p[key] = val
    # Vrais liens des menus, relevés sur le site de chaque lieu et vérifiés (scripts/menus_photos.mjs) :
    # page « Carte / Menu » ou PDF du site ; sinon le menu affiché par Google.
    menus_file = DATA / "menus.json"
    if menus_file.exists():
        menus = json.loads(menus_file.read_text(encoding="utf-8"))
        for p in places:
            m = menus.get(p["id"])
            if not m:
                continue
            if m.get("menu"):
                p["menu"], p["menuSrc"] = m["menu"], "site"
            else:
                p.pop("menu", None)
                p["menuSrc"] = "google"
    # Corrections publiées depuis l'appli (classement, infos) : elles priment sur les notes.
    fixes = DATA / "modifs.json"
    if fixes.exists():
        mods = json.loads(fixes.read_text(encoding="utf-8"))
        for p in places:
            for key, val in mods.get(p["id"], {}).items():
                if val in ("", None, 0) and key in ("prec", "city", "arr", "price"):
                    p.pop(key, None)
                else:
                    p[key] = val
    # Paris : l'arrondissement suit le code postal de l'adresse (75116 = 16e), pas la section des notes.
    for p in places:
        m = re.search(r"\b75(0[0-2]\d|116)\b", p.get("address") or "")
        if m and p.get("list") != "villes":
            p["arr"] = 16 if m.group(1) == "116" else int(m.group(1))
    # Vignette de la liste : sans photo principale, on prend la première de la galerie (relue à l'œil).
    # Photos mortes : data/photos-cassees.json (relevées par scripts/photos_manquantes.mjs), jamais affichées.
    gal_file, dead_file = DATA / "photos.json", DATA / "photos-cassees.json"
    gal = json.loads(gal_file.read_text(encoding="utf-8")) if gal_file.exists() else {}
    dead = set(json.loads(dead_file.read_text(encoding="utf-8"))) if dead_file.exists() else set()
    for p in places:
        if p.get("photo") in dead:
            p.pop("photo", None)
            p.pop("photoSrc", None)
        if not p.get("photo"):
            first = next((u for u in gal.get(p["id"], []) if u not in dead), None)
            if first:
                p["photo"], p["photoSrc"] = first, "galerie"
    places = [p for p in places if not p.get("removed")]
    out.write_text(json.dumps(places, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(places)} lieux -> {out}", file=sys.stderr)


URL_KEYS = ("menu", "booking", "website", "source", "photo", "closedSrc", "gmaps")
NUM_KEYS = {"arr": (1, 20, True), "price": (1, 4, True), "gRating": (0, 5, False), "lat": (-90, 90, False), "lng": (-180, 180, False), "rating": (0, 5, True)}
# Champs de texte (TEXT_KEYS dans app.js) : un nombre ou un vrai/faux à leur place est retiré. Sinon un compte pouvait
# publier « address: 5 » et arrêter toutes les mises en ligne (01/01/2027).
TEXT_KEYS = {"id", "name", "cat", "cuisine", "address", "city", "country", "zone", "chain", "summary", "note",
             "comment", "commentDraft", "commentAvant", "instagram", "toOrder", "list", "mark", "prec", "hours", "resa", "menuSrc", "priceSrc",
             "photoSrc", "ohSrc", "ohAt", "addedAt", "author"}
URL_OK = re.compile(r"^https?://[^\s\"'<>]+$", re.I)


def clean_place(p):
    """Même filtre que cleanPlace (app.js) : n'importe quel compte peut publier dans « ajouts ».
    Liens web seulement, nombres là où il faut des nombres, texte simple sans balise, sinon le champ est retiré."""
    if not isinstance(p, dict):
        return None
    out = {}
    for k, v in p.items():
        if not isinstance(k, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,40}", k):
            continue
        if k in URL_KEYS:
            if isinstance(v, str) and URL_OK.match(v.strip()):
                out[k] = v.strip()
            continue
        if k in NUM_KEYS:
            lo, hi, whole = NUM_KEYS[k]
            try:
                n = float(v)
            except (TypeError, ValueError):
                continue
            if isinstance(v, bool) or not (lo <= n <= hi) or n != n:
                continue
            out[k] = int(round(n)) if whole else n
            continue
        if k in TEXT_KEYS:
            if isinstance(v, str):
                out[k] = re.sub(r"[<>]", "", v)[:2000]
            continue
        if k == "phone":
            if isinstance(v, str):
                t = re.sub(r"[^\d+ ().-]", "", v)[:30]
                if t:
                    out[k] = t
            continue
        if k == "oh":
            if isinstance(v, list) and len(v) == 7:
                out[k] = [re.sub(r"[^\d:,-]", "", str(x if x is not None else ""))[:60] for x in v]
            continue
        if isinstance(v, bool):
            out[k] = v
        elif isinstance(v, (int, float)) and v == v and abs(v) != float("inf"):
            out[k] = v
        elif isinstance(v, str):
            out[k] = re.sub(r"[<>]", "", v)[:2000]
    return out if out.get("id") and str(out.get("name") or "").strip() else None


def supabase_ajouts():
    try:
        cfg = json.loads((DATA / "config.json").read_text(encoding="utf-8")).get("avis", {})
        if not cfg.get("url"):
            return []
        req = urllib.request.Request(f"{cfg['url']}/rest/v1/ajouts?select=place,author_id&order=created_at.asc&limit=5000", headers={"apikey": cfg["key"]})
        rows = json.load(urllib.request.urlopen(req, timeout=20))
        out, auteurs = {}, {}
        for r in rows:
            p = clean_place(r.get("place"))
            # Une adresse appartient au premier compte qui l'a publiée : un autre ne peut pas la réécrire.
            if p and auteurs.setdefault(p["id"], r.get("author_id")) == r.get("author_id"):
                # N'importe qui peut écrire dans cette table : les marques réservées au propriétaire
                # (validation pour l'appli des stores, « institution ») ne viennent que de modifs.json.
                for k in ("valide", "institution", "removed"):
                    p.pop(k, None)
                out[p["id"]] = p  # la dernière version de son auteur l'emporte
        print(f"{len(out)} ajouts depuis Supabase", file=sys.stderr)
        return list(out.values())
    except Exception as e:
        print(f"Supabase injoignable : {e}", file=sys.stderr)
        return []

if __name__ == "__main__":
    main()
