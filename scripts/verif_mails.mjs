// Vérifie des adresses mail SANS envoyer de mail : domaine qui reçoit du courrier (MX),
// puis, si le port 25 est ouvert, demande au serveur s'il accepte le destinataire (RCPT TO),
// et teste une adresse au hasard du même domaine pour repérer les serveurs qui disent oui à tout.
// Entrée : .github/mails/verif.json {essai, emails:[...]}. Sortie : out/verif.json + out/journal.txt
import fs from 'node:fs';
import dns from 'node:dns/promises';
import net from 'node:net';

const cfg = JSON.parse(fs.readFileSync('.github/mails/verif.json', 'utf8'));
const emails = [...new Set(cfg.emails.map(e => e.trim().toLowerCase()))];
fs.mkdirSync('out', { recursive: true });
const journal = fs.createWriteStream('out/journal.txt');
const log = (...a) => { const s = a.join(' '); console.log(s); journal.write(s + '\n'); };

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);

async function mxOf(domain) {
  try {
    const mx = await withTimeout(dns.resolveMx(domain), 10000);
    if (mx.length) return { mx: mx.sort((a, b) => a.priority - b.priority).map(m => m.exchange).filter(Boolean) };
  } catch (e) { if (!/ENODATA|ENOTFOUND|timeout|ESERVFAIL/.test(String(e.code || e.message))) return { err: String(e.code || e.message) }; }
  try { const a = await withTimeout(dns.resolve4(domain), 10000); if (a.length) return { mx: [domain], implicite: true }; } catch {}
  return { mx: [] };
}

// Petite conversation SMTP, sans DATA (aucun mail n'est envoyé)
function smtpCheck(host, rcpts, helo) {
  return new Promise(resolve => {
    const res = { host, steps: [], rcpt: {} };
    const sock = net.connect({ host, port: 25 });
    let buf = '', stage = 0, i = 0, done = false;
    const finish = (why) => { if (done) return; done = true; if (why) res.err = why; try { sock.write('QUIT\r\n'); } catch {} sock.destroy(); resolve(res); };
    sock.setTimeout(20000, () => finish('timeout'));
    sock.on('error', e => finish(String(e.code || e.message)));
    sock.on('data', d => {
      buf += d.toString();
      // attendre une réponse complète (dernière ligne « 250 ... » sans tiret)
      const lines = buf.split('\r\n').filter(Boolean);
      const last = lines[lines.length - 1] || '';
      if (!/^\d{3} /.test(last) || !buf.endsWith('\r\n')) return;
      const code = +last.slice(0, 3); const text = lines.join(' | ').slice(0, 300); buf = '';
      res.steps.push(code);
      if (stage === 0) { if (code !== 220) return finish('accueil ' + text); stage = 1; sock.write(`EHLO ${helo}\r\n`); }
      else if (stage === 1) { if (code !== 250) return finish('ehlo ' + text); stage = 2; sock.write('MAIL FROM:<>\r\n'); }
      else if (stage === 2) { if (code !== 250) return finish('mailfrom ' + text); stage = 3; sock.write(`RCPT TO:<${rcpts[0]}>\r\n`); }
      else if (stage === 3) {
        res.rcpt[rcpts[i]] = { code, text };
        i++;
        if (i < rcpts.length) sock.write(`RCPT TO:<${rcpts[i]}>\r\n`); else finish();
      }
    });
  });
}

const helo = 'verif.example.org';
const byDomain = {};
for (const e of emails) { const d = e.split('@')[1]; (byDomain[d] ||= []).push(e); }
const out = {};
let port25 = null;

async function doDomain(d) {
  const m = await mxOf(d);
  if (!m.mx || !m.mx.length) { for (const e of byDomain[d]) out[e] = { verdict: 'mauvais', raison: m.err ? 'dns ' + m.err : 'le domaine ne reçoit pas de mail (pas de MX)' }; return; }
  if (port25 === false) { for (const e of byDomain[d]) out[e] = { verdict: 'mx_ok', mx: m.mx[0], raison: 'port 25 fermé, boîte non vérifiée' }; return; }
  const rnd = 'zz' + Math.random().toString(36).slice(2, 10) + 'q@' + d;
  let r = null;
  for (const host of m.mx.slice(0, 2)) { r = await smtpCheck(host, [...byDomain[d], rnd], helo); if (!r.err || r.steps.length) break; }
  const catchAll = r.rcpt[rnd] && r.rcpt[rnd].code === 250;
  for (const e of byDomain[d]) {
    const x = r.rcpt[e];
    if (!x) out[e] = { verdict: 'inconnu', mx: m.mx[0], raison: r.err || 'pas de réponse' };
    else if (x.code === 250 || x.code === 251) out[e] = { verdict: catchAll ? 'accepte_tout' : 'ok', mx: m.mx[0], code: x.code };
    else if (x.code >= 500 && /5\.1\.1|5\.1\.0|user unknown|unknown user|no such|does not exist|not exist|invalid recipient|recipient rejected|unknown recipient|mailbox unavailable|address rejected|not found|inconnu|introuvable/i.test(x.text)) out[e] = { verdict: 'mauvais', mx: m.mx[0], code: x.code, raison: x.text };
    else out[e] = { verdict: 'inconnu', mx: m.mx[0], code: x.code, raison: x.text };
  }
}

// Test du port 25 sur le premier domaine qui a un MX
for (const d of Object.keys(byDomain)) {
  const m = await mxOf(d); if (!m.mx || !m.mx.length) continue;
  const t = await smtpCheck(m.mx[0], ['postmaster@' + d], helo);
  port25 = !(t.err && !t.steps.length && /timeout|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH/.test(t.err));
  log('port 25 :', port25 ? 'ouvert' : 'fermé', '(' + m.mx[0] + ' ' + (t.err || 'ok') + ')');
  break;
}

const doms = Object.keys(byDomain); let k = 0;
await Promise.all(Array.from({ length: 8 }, async () => { while (k < doms.length) { const d = doms[k++]; try { await doDomain(d); } catch (e) { for (const x of byDomain[d]) out[x] = { verdict: 'inconnu', raison: String(e.message) }; } } }));
const count = {}; for (const v of Object.values(out)) count[v.verdict] = (count[v.verdict] || 0) + 1;
log('FIN', JSON.stringify(count));
fs.writeFileSync('out/verif.json', JSON.stringify({ port25, count, res: out }, null, 1));
journal.end();
process.exit(0);
