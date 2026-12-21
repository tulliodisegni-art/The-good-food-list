// Ancienne fonction « ai » de la base « Good Food » (remplacée par « ia » depuis novembre 2026, plus appelée par aucune appli).
// 21/12/2026 (contrôle de sécurité) : elle appelait encore Gemini Flash et Claude Opus sans aucune garde. Elle est remplacée
// par cette version qui ne fait plus rien. Pour la supprimer complètement : tableau de bord Supabase › Edge Functions › ai › Delete.
Deno.serve(() => new Response(JSON.stringify({ error: "fonction retirée : utiliser « ia »" }), { status: 410, headers: { "content-type": "application/json" } }));
