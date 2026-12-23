// Cozy Spots : paiement et arrêt d'un partenariat (projet Supabase « Jobello »).
// Le lieu ouvre partenaire.html avec son lien personnel (code). Cette fonction :
//  - continuer : prépare la page de paiement Stripe. Le lieu y donne lui-même sa carte ou son RIB. Premier débit le
//    lendemain de la période gratuite (le 1er avril 2027 pour les premiers), jamais avant ;
//  - etat      : relit l'abonnement chez Stripe après le paiement ;
//  - arreter   : arrête le partenariat ET l'abonnement. Si le mois est déjà payé, la mise en avant reste jusqu'à sa fin ;
//  - verifier  : appelée chaque matin (cron), relit tous les abonnements.
// Secret à poser par Tullio : STRIPE_PARTENAIRES_KEY (clé restreinte Stripe). Sans elle, « arreter » marche quand même
// pour les lieux qui n'ont pas encore d'abonnement.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const PAGE = "https://tulliodisegni-art.github.io/The-good-food-list/partenaire.html";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, apikey, authorization", "access-control-allow-methods": "POST, OPTIONS" };
const rep = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json" } });
const EN_COURS = ["trialing", "active", "past_due"];
type Lieu = Record<string, any>;

class SansCle extends Error {}
async function stripe(method: string, path: string, params?: Record<string, string>, idem?: string) {
  const key = Deno.env.get("STRIPE_PARTENAIRES_KEY");
  if (!key) throw new SansCle("STRIPE_PARTENAIRES_KEY absente");
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method,
    headers: { authorization: `Bearer ${key}`, "stripe-version": "2024-06-20", ...(params ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...(idem ? { "idempotency-key": idem } : {}) },
    body: params ? new URLSearchParams(params).toString() : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(`Stripe ${r.status} ${d?.error?.code || d?.error?.type || ""}`), { code: d?.error?.code });
  return d;
}

// Minuit à Paris, le lendemain du dernier jour gratuit.
function premierDebit(gratuitJusqu: string): number {
  const [a, m, j] = gratuitJusqu.split("-").map(Number);
  const utc = Date.UTC(a, m - 1, j + 1);
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }).format(utc));
  return utc / 1000 - h * 3600;
}
const jourParis = (s: number) => new Date(s * 1000).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

async function ecrire(p: Lieu, champs: Lieu) {
  const { error } = await db.from("gf_partenaires").update(champs).eq("place_id", p.place_id);
  if (error) throw new Error("base : " + error.message);
  Object.assign(p, champs);
}

// Relit chez Stripe la page de paiement puis l'abonnement, et note le résultat.
async function relire(p: Lieu) {
  if (p.stripe_session) {
    const s = await stripe("GET", "checkout/sessions/" + p.stripe_session);
    if (s.status === "complete" && s.subscription) await ecrire(p, { stripe_client: s.customer, stripe_abo: s.subscription, stripe_session: null });
    else if (s.status === "expired") await ecrire(p, { stripe_session: null });
  }
  if (!p.stripe_abo) return;
  const a = await stripe("GET", "subscriptions/" + p.stripe_abo);
  const champs: Lieu = { abo_statut: a.status, abo_verif: new Date().toISOString() };
  if (a.cancel_at_period_end && EN_COURS.includes(a.status)) champs.arret_le = jourParis(a.current_period_end - 1);
  if (a.status === "canceled" && p.arret_le) champs.statut = "arrete";
  await ecrire(p, champs);
}

async function continuer(p: Lieu) {
  if (p.statut !== "partenaire") return rep({ error: "arrete" }, 409);
  await relire(p);
  if (EN_COURS.includes(p.abo_statut)) return rep({ deja: true });
  if (p.stripe_session) { // page déjà ouverte et pas terminée : on la reprend, pour ne pas créer deux abonnements
    const s = await stripe("GET", "checkout/sessions/" + p.stripe_session);
    if (s.status === "open" && s.url) return rep({ url: s.url });
  }
  const centimes = Math.round(Number(p.prix_mois) * 100);
  if (!(centimes > 0)) return rep({ error: "gratuit" }, 409);
  const q: Record<string, string> = {
    mode: "subscription", locale: "fr", client_reference_id: p.place_id,
    success_url: PAGE + "?paiement=ok", cancel_url: PAGE + "?paiement=annule",
    billing_address_collection: "required", payment_method_collection: "always",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": String(centimes),
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": `Partenariat Cozy Spots : ${p.nom}`,
    "subscription_data[metadata][place_id]": p.place_id,
    "subscription_data[description]": "Partenariat Cozy Spots, sans engagement. TVA non applicable, art. 293 B du CGI.",
  };
  if (p.stripe_client) q.customer = p.stripe_client;
  if (p.gratuit_jusqu) {
    const debut = premierDebit(p.gratuit_jusqu), min = Date.now() / 1000 + 48 * 3600 + 600; // Stripe demande au moins 48 h
    if (debut > min) q["subscription_data[trial_end]"] = String(debut);
    else if (debut > Date.now() / 1000) q["subscription_data[trial_end]"] = String(Math.ceil(min));
  }
  const s = await stripe("POST", "checkout/sessions", q, `cozy-${p.code}-${Math.floor(Date.now() / 60000)}`);
  await ecrire(p, { stripe_session: s.id });
  return rep({ url: s.url });
}

async function arreter(p: Lieu) {
  if (p.statut === "arrete") return rep({ ok: true, arret_le: p.arret_le });
  if (p.stripe_session || p.stripe_abo) await relire(p); // si Stripe ne répond pas, on ne dit jamais « arrêté »
  if (p.stripe_session) { await stripe("POST", `checkout/sessions/${p.stripe_session}/expire`, {}); await ecrire(p, { stripe_session: null }); }
  if (p.stripe_abo && p.abo_statut === "active") {
    const a = await stripe("POST", "subscriptions/" + p.stripe_abo, { cancel_at_period_end: "true" });
    await ecrire(p, { arret_le: jourParis(a.current_period_end - 1) }); // le mois payé va jusqu'au bout, plus aucun débit ensuite
    return rep({ ok: true, arret_le: p.arret_le, mois_paye: true });
  }
  if (p.stripe_abo && !["canceled", "incomplete_expired"].includes(p.abo_statut)) {
    const a = await stripe("DELETE", "subscriptions/" + p.stripe_abo);
    await ecrire(p, { abo_statut: a.status });
  }
  await ecrire(p, { statut: "arrete", arret_le: jourParis(Date.now() / 1000) });
  return rep({ ok: true, arret_le: p.arret_le });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return rep({ error: "methode" }, 405);
  let b: any; try { b = await req.json(); } catch { return rep({ error: "json" }, 400); }
  try {
    if (b?.action === "verifier") {
      const vieux = new Date(Date.now() - 3600e3).toISOString();
      const { data, error } = await db.from("gf_partenaires").select("*").eq("statut", "partenaire")
        .or("stripe_abo.not.is.null,stripe_session.not.is.null").or(`abo_verif.is.null,abo_verif.lt.${vieux}`).limit(100);
      if (error) throw new Error("base : " + error.message);
      let ok = 0;
      for (const p of data || []) try { await relire(p); ok++; } catch (e) { if (e instanceof SansCle) break; console.error("verifier", p.place_id, (e as Error).message); }
      return rep({ lus: ok });
    }
    if (typeof b?.code !== "string" || !/^[0-9a-f-]{36}$/i.test(b.code)) return rep({ error: "code" }, 400);
    const { data: p, error } = await db.from("gf_partenaires").select("*").eq("code", b.code).in("statut", ["partenaire", "arrete"]).maybeSingle();
    if (error) throw new Error("base : " + error.message);
    if (!p) return rep({ error: "inconnu" }, 404);
    if (b.action === "continuer") return await continuer(p);
    if (b.action === "arreter") return await arreter(p);
    if (b.action === "etat") { await relire(p); return rep({ abo: p.abo_statut, arret_le: p.arret_le }); }
    return rep({ error: "action" }, 400);
  } catch (e) {
    if (e instanceof SansCle) return rep({ error: "pas_pret" }, 503);
    console.error("partenaires", (e as Error).message);
    return rep({ error: "erreur" }, 502);
  }
});
