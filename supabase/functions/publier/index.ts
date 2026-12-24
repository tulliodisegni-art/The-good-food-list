// Cozy Spots : fonction « publier » (Supabase Edge Function, verify_jwt désactivé : elle vérifie elle-même la connexion).
// Publier un avis ou une adresse pour tout le monde demande d'être connecté à un compte.
// Les comptes vivent dans deux projets : celui de Jobello (site web) et celui de Good Food (appli des stores).
// La fonction vérifie le jeton auprès des deux, puis écrit avec la clé serveur en notant qui a publié (author_id).
// Les tables « avis » et « ajouts » n'acceptent plus d'écriture directe depuis l'appli.
const ORIGINS = [/^https:\/\/tulliodisegni-art\.github\.io$/, /^capacitor:\/\/localhost$/, /^https?:\/\/localhost(:\d+)?$/];
const COMPTES = [
  { url: Deno.env.get("SUPABASE_URL") ?? "", key: Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
  { url: "https://vvxkkqcmjrwytagbxdfg.supabase.co", key: "sb_publishable_A-kJQIoJXxdXmjHF8iM40g_RP6myhMo" },
];
const PLAFOND_JOUR = 40;

const headers = (origin: string) => ({
  "access-control-allow-origin": origin || "*",
  "access-control-allow-headers": "apikey, authorization, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
  "content-type": "application/json",
});

async function qui(token: string): Promise<string | null> {
  for (const c of COMPTES) {
    if (!c.url || !c.key) continue;
    try {
      const r = await fetch(`${c.url}/auth/v1/user`, { headers: { apikey: c.key, authorization: `Bearer ${token}` } });
      if (r.ok) { const u = await r.json(); if (u?.id) return u.id; }
    } catch { /* projet suivant */ }
  }
  return null;
}

const txt = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const h = headers(origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: h });
  if (req.method !== "POST") return out({ error: "méthode" }, 405);
  if (!ORIGINS.some((o) => o.test(origin))) return out({ error: "origine refusée" }, 403);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const uid = token ? await qui(token) : null;
  if (!uid) return out({ error: "connexion", message: "Connecte-toi pour publier." }, 401);

  let body: { action?: string; table?: string; row?: Record<string, unknown> };
  try { body = await req.json(); } catch { return out({ error: "format" }, 400); }
  const url = Deno.env.get("SUPABASE_URL")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sh = { apikey: service, ...(service.startsWith("sb_") ? {} : { authorization: `Bearer ${service}` }), "content-type": "application/json" };

  // Suppression de compte : efface tout ce que CE compte a publié (le numéro vient du jeton vérifié, jamais du corps).
  if (body.action === "effacer_mes_publications") {
    let n = 0;
    for (const t of ["ajouts", "avis"]) {
      const d = await fetch(`${url}/rest/v1/${t}?author_id=eq.${encodeURIComponent(uid)}`, { method: "DELETE", headers: { ...sh, prefer: "return=minimal,count=exact" } });
      if (!d.ok) {
        const detail = (await d.text()).slice(0, 200);
        // La table « avis » (ou sa colonne author_id) peut ne pas exister : ce n'est pas une erreur.
        if (t === "avis" && /PGRST205|PGRST204|42P01|42703/.test(detail)) continue;
        return out({ error: "base", detail }, 500);
      }
      n += Number((d.headers.get("content-range") ?? "*/0").split("/")[1]) || 0;
    }
    return out({ ok: true, n });
  }
  const row = body.row ?? {};
  let table: string, data: Record<string, unknown>;
  // Avis publics fermés (23/12/2026) : l'avis se donne à ses amis (« Mon avis », table gf_shared). Plus personne ne
  // peut publier sous un nom libre (« Cozy Spots officiel »…) sans modération.
  if (body.table === "avis") return out({ error: "ferme", message: "Les avis se partagent maintenant avec tes amis, depuis « Mon avis »." }, 410);
  if (body.table === "ajouts") {
    const place = row.place;
    if (!place || typeof place !== "object" || Array.isArray(place)) return out({ error: "adresse" }, 400);
    if (JSON.stringify(place).length > 20000) return out({ error: "trop long" }, 400);
    table = "ajouts";
    // Pas de nom d'auteur libre : seul le compte (author_id) dit qui a publié.
    data = { place, author: null, author_id: uid };
  } else return out({ error: "table" }, 400);

  // Plafond : 40 publications par compte et par jour, pour couper court au spam.
  const since = new Date(Date.now() - 864e5).toISOString();
  const c = await fetch(`${url}/rest/v1/${table}?select=id&author_id=eq.${uid}&created_at=gte.${since}`, { headers: { ...sh, prefer: "count=exact", range: "0-0" } });
  const n = Number((c.headers.get("content-range") ?? "*/0").split("/")[1]) || 0;
  if (n >= PLAFOND_JOUR) return out({ error: "plafond", message: "Beaucoup de publications aujourd'hui, réessaie demain." }, 429);

  const r = await fetch(`${url}/rest/v1/${table}`, { method: "POST", headers: { ...sh, prefer: "return=representation" }, body: JSON.stringify(data) });
  if (!r.ok) return out({ error: "base", detail: (await r.text()).slice(0, 200) }, 500);
  const [saved] = await r.json();
  return out({ ok: true, saved });
});
