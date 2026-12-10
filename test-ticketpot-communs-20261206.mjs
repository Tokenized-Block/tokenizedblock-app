/* test-ticketpot-communs-20261206.mjs -- game887: lireJour read verifier, chain id and paused for EVERY day, though they do not depend on the
 *   day (prod 06/12: ~460 calls / 10 min from ticketpot-attestation lireJour, the largest unlabelled reader). Runs the REAL lireJour (or the
 *   file in argv[2], RED witness on the old version) on a counted fake node.
 *   Proves: with an io carrying `commun: null`, 3 days cost 3 + 3x3 = 12 calls instead of 18, same values; a failed shared read is dropped
 *   and the next day reads again; an io WITHOUT the key reads them every time (the /api route, unchanged); the server's timer uses one
 *   shared io per tick. DOES NOT PROVE: the prod count after the deploy (read /sante again). */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const M = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : new URL('./ticketpot-attestation.js', import.meta.url).href);
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + JSON.stringify(d) : '')); } };
const { selecteur } = await import('./keccak.js');
const TP = await import('./ticketpot-plan.js');
const SEL_VER = String(selecteur(TP.SIG_VERIFIER)).toLowerCase(), SEL_PAUSED = String(selecteur(TP.SIG_PAUSED)).toLowerCase(), SEL_CLOSED = String(selecteur(TP.SIG_CLOSED)).toLowerCase();
const CT = '0x' + 'c2'.repeat(20), VER = '0x' + '3'.repeat(40);
const w = (n) => '0x' + BigInt(n).toString(16).padStart(64, '0');
function noeud(pannes = 0) {
  const n = { appels: 0, communs: 0, pannes };
  n.rpc = async (m, p) => {
    n.appels++;
    if (m === 'eth_chainId') { n.communs++; if (n.pannes > 0) { n.pannes--; throw new Error('node down'); } return '0x2105'; }
    const d = String(p[0].data).toLowerCase();
    if (d === SEL_VER) { n.communs++; return '0x' + '0'.repeat(24) + VER.slice(2); }
    if (d === SEL_PAUSED) { n.communs++; return w(0); }
    const day = Number(BigInt('0x' + d.slice(10)));
    return d.startsWith(SEL_CLOSED) ? w(day % 2) : w(0);
  };
  return n;
}
{ const n = noeud(), io = { rpc: n.rpc, contrat: CT, commun: null };
  const r = []; for (const d of [20790, 20791, 20792]) r.push(await M.lireJour(io, d));
  t('shared io: 3 days cost 12 calls (3 shared + 3 per day), not 18', n.appels === 12, n);
  t('same values: verifier, chain 8453, closed per day', r.every((x) => x.verifier === VER && x.chaine === 8453) && r[0].ferme === false && r[1].ferme === true && r[2].ferme === false, r.map((x) => [x.verifier, x.chaine, x.ferme])); }
{ const n = noeud(1), io = { rpc: n.rpc, contrat: CT, commun: null };
  let e1 = null; try { await M.lireJour(io, 20790); } catch (e) { e1 = e; }
  const r2 = await M.lireJour(io, 20791).catch((e) => e);
  t('a failed shared read throws for that day, and is NOT kept: the next day reads again and succeeds', !!e1 && r2 && r2.chaine === 8453, { e1: e1 && e1.message, r2: r2 && (r2.message || r2.chaine) }); }
{ const n = noeud(), io = { rpc: n.rpc, contrat: CT };
  await M.lireJour(io, 20790); await M.lireJour(io, 20791);
  t('an io without `commun` (the /api route) reads them every time: 2 days = 12 calls', n.appels === 12, n); }
{ const S = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const a = S.indexOf('async function lireTicketPotSrv('), b = a < 0 ? -1 : a + S.slice(a).search(/\r?\n\}\r?\n/) /* CRLF-safe */, f = a < 0 || b <= a ? '' : S.slice(a, b);
  t('server timer: one shared io per tick, used by all four day reads', /const ioTour = \{ rpc: rpcServeur, contrat, commun: null \}/.test(f) && (f.match(/lireJourTicketPot\(ioTour, /g) || []).length === 4 && !/lireJourTicketPot\(\{/.test(f)); }
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
