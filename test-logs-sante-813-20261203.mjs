/* test-logs-sante-813-20261203.mjs -- game813. The REAL compterEnvoi and rpcServeurBrut are extracted from serveur-web.js and EXECUTED on a fake
 *   network: a node that refuses every eth_getLogs and serves eth_call is asked for logs once, then no more while it is set aside for logs, and it
 *   stays available for eth_call. DOES NOT PROVE: the prod rate (read on /sante.envois after the release). */
import { readFileSync } from 'node:fs';
import { creerSante } from './rpc-sante.js';
import { avecRepliLogs, classeEnvoi } from './repli-logs.js';
import { simRefusee } from './simulation-lue.js';
const S = readFileSync(new URL(process.env.SRV || './serveur-web.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let ok = 0, ko = 0; const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
const cut = (a, b) => { const i = S.indexOf(a), j = S.indexOf(b, i); if (i < 0 || j < 0) throw new Error('slice not found: ' + a); return S.slice(i, j); };
const src = cut('function compterEnvoi(', '/** lecteurUrl') + cut('const METHODES_TETE', '/* ⛔ 2026-10-09 : le scan des creations');
function world({ replis = ['x'], logsOk = false, limitAll = false } = {}) {
  let now = 1e6; const sent = [], clock = { maintenant: () => now }, SANTE_RPC = creerSante(clock), SANTE_LOGS = creerSante(clock);
  const net = { logsOk, limitAll };
  const fetchF = async (url, o) => { const { method } = JSON.parse(o.body); sent.push(method);
    const no = net.limitAll || (method === 'eth_getLogs' && !net.logsOk);
    return { status: no ? 429 : 200, json: async () => (no ? { error: { message: 'request limit reached' } } : { result: method === 'eth_getLogs' ? [] : '0x1' }) }; };
  const f = new Function('RPC_LIST', 'RPC_FAITS_POOL', 'SANTE_RPC', 'SANTE_LOGS', 'REPLIS_LOGS_SERVEUR', 'fetch', 'classeEnvoi', 'libelleNoeud', 'compterAppel', 'envoisNoeuds', 'ENVOIS_HOTES_MAX', 'ENVOIS_CLASSES', 'setTimeout', 'simRefusee', 'masquerCle', 'envoiGenre', 'let rpcTour = 0, rpcId = 0;' + src + '; return rpcServeurBrut;');
  /* game881/882: the reader throws a revert at once (simRefusee) and keeps error kinds per host (masquerCle, envoiGenre) */
  const brut = f(['https://a.test'], ['https://a.test'], SANTE_RPC, SANTE_LOGS, replis, fetchF, classeEnvoi, (u) => new URL(u).host, () => {}, { parHote: {} }, 9, ['ok', 'limite', 'erreur', 'reseau'], (g) => g(),
    simRefusee, (s) => s, (q) => String(q));
  return { brut, sent, net, SANTE_RPC, SANTE_LOGS, plus: (ms) => { now += ms; } };
}
const err = (p) => p.then(() => null, (e) => e.message), Q = [{ fromBlock: '0x1', toBlock: '0x2' }];
{ const w = world(); const e = await err(w.brut('eth_getLogs', Q));
  t('a refused log read is sent once, not 3 times', w.sent.length === 1 && /request limit reached/.test(e), w.sent.length);
  await err(w.brut('eth_getLogs', Q)); await err(w.brut('eth_getLogs', Q));
  t('set aside for logs: nothing more is sent', w.sent.length === 1, w.sent.length);
  t('the host stays available for eth_call', w.SANTE_RPC.disponible('a.test') && (await w.brut('eth_call', [{ to: '0x1' }, 'latest'])) === '0x1');
  t('the fallback node serves the read', JSON.stringify(await avecRepliLogs(w.brut, [async () => ['log']])('eth_getLogs', Q)) === '["log"]');
  const n = w.sent.length; w.plus(15001); w.net.logsOk = true;
  t('after the pause it is asked again, and serves again', Array.isArray(await w.brut('eth_getLogs', Q)) && w.sent.length === n + 1);
  t('and it is not set aside any more', Array.isArray(await w.brut('eth_getLogs', Q))); }
{ const w = world({ limitAll: true }); await err(w.brut('eth_call', [{ to: '0x1' }, 'latest']));
  t('eth_call keeps its 3 tries and its own state', w.sent.length === 3 && !w.SANTE_RPC.disponible('a.test') && w.SANTE_LOGS.disponible('a.test'), w.sent.length); }
{ const w = world({ replis: [] }); await err(w.brut('eth_getLogs', Q)); await err(w.brut('eth_getLogs', Q));
  t('no fallback node (trial mode): as before, 3 tries each time', w.sent.length === 6, w.sent.length); }
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
