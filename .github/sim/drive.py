# Pilote le simulateur iPhone avec idb : touche des éléments par leur nom (arbre d'accessibilité) et prend des captures.
import json, subprocess, sys, time, os
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
log = open(os.path.join(OUT, "journal.txt"), "a")
def sh(*a):
    r = subprocess.run(list(a), capture_output=True, text=True); return r.stdout
def tree():
    try: return json.loads(sh("idb", "ui", "describe-all", "--json"))
    except Exception as e: log.write(f"describe error {e}\n"); return []
def snap(name):
    subprocess.run(["xcrun", "simctl", "io", "booted", "screenshot", os.path.join(OUT, name + ".png")], capture_output=True)
    t = tree()
    with open(os.path.join(OUT, name + ".txt"), "w") as f:
        for e in t:
            fr = e.get("frame") or {}
            f.write(f"{e.get('type')}\t{(e.get('AXLabel') or '')[:80]}\t{(e.get('AXValue') or '')[:40] if isinstance(e.get('AXValue'), str) else ''}\t{int(fr.get('x',0))},{int(fr.get('y',0))},{int(fr.get('width',0))},{int(fr.get('height',0))}\n")
    return t
def find(label, t=None, last=False):
    t = t or tree()
    m = [e for e in t if (e.get("AXLabel") or "").strip().startswith(label)]
    if not m: return None
    return m[-1] if last else m[0]
def tap(label, last=False):
    e = find(label, last=last)
    if not e: log.write(f"PAS TROUVÉ: {label}\n"); return False
    fr = e["frame"]; x = fr["x"] + fr["width"] / 2; y = fr["y"] + fr["height"] / 2
    sh("idb", "ui", "tap", str(int(x)), str(int(y))); log.write(f"tap {label} @ {int(x)},{int(y)}\n"); return True
def tapxy(x, y): sh("idb", "ui", "tap", str(int(x)), str(int(y))); log.write(f"tap xy {x},{y}\n")
steps = json.load(open(sys.argv[2]))
for i, s in enumerate(steps):
    k = s[0]
    if k == "wait": time.sleep(s[1])
    elif k == "snap": snap(f"{i:02d}-{s[1]}")
    elif k == "tap": tap(s[1], last=len(s) > 2 and s[2]); time.sleep(2)
    elif k == "tapxy": tapxy(s[1], s[2]); time.sleep(2)
    elif k == "type": sh("idb", "ui", "text", s[1]); time.sleep(1)
    elif k == "swipe": sh("idb", "ui", "swipe", *map(str, s[1:])); time.sleep(1.5)
    elif k == "appearance": subprocess.run(["xcrun", "simctl", "ui", "booted", "appearance", s[1]]); time.sleep(2)
    log.flush()
