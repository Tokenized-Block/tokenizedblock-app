/* banc-census-rail-fork-20261119.mjs — A BUY THROUGH THE RAIL ON THE CENSUS VERDICT ALONE (routeWithCensus, 2026-11-19).
 * The case it proves: a registry stock with NO route verdict served (the route pass has not read it: KOc had no row at all) whose daily
 *   census record says the newer Aerodrome factory passes. The server serves venueActionServie = routeWithCensus({ route: null, rec }) and
 *   the panel's Buy plans through planRail. Fork only (base-anvil at FORK), impersonation on the fork, nothing signed with a real key, no
 *   real money; ONE evm_snapshot / evm_revert around the writes.
 * Steps, each asserted, for SYM (default LITEc):
 *   1. censusStock (the census code, at the fork's head) -> record; routeWithCensus with route null -> meilleure 'aero-new';
 *      with admise = false (not in the registry) -> no 'aero-new' (HORS_REGISTRE stays off);
 *   2. $10 through planRail with that served route: APPROBATIONS -> approve -> PRET (via planVenueNeuve, router ROUTEUR_AERO_NOUVEAU) -> swap:
 *      status 0x1, paid exactly $10, received >= the minimum shown, fee > 0 to the fee wallet;
 *   3. the same route with a census record that FAILS (a copy with passes:false) -> no 'aero-new', planRail does not take the newer factory.
 * Usage: FORK=http://127.0.0.1:9571 SYM=LITEc node banc-census-rail-fork-20261119.mjs (output mesures/census-rail-fork-<SYM>-20261119.json) */
import fs from 'node:fs';
import { strict as assert } from 'node:assert';
import { planRail } from './rails-api.js';
import { censusStock, routeWithCensus } from './stock-census.js';
import { lireCodeQuoteurNouvelle, overrideQuoteur, ROUTEUR_AERO_NOUVEAU } from './liquidite-actions.js';
import { QUOTEUR_AERODROME_CL } from './rolls-en-action.js';
import { estDeviseConnue } from './pool-sans-hook.js';
import { ACTIONS_COINBASE } from './paires.js';
import { FEE_WALLET } from './frais-creation.js';
import { selecteur } from './keccak.js';

const FORK = process.env.FORK || 'http://127.0.0.1:9571';
const SYM = process.env.SYM || 'LITEc';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const PM = '0x498581ff718922c3f8e6a244956af099b2652b2b'; /* Uniswap v4 PoolManager: holds USDC, impersonated on the fork only */
const TESTER = '0x1000000000000000000000000000000000000d1f';
const st = ACTIONS_COINBASE.find((s) => s.symbole === SYM);
assert.ok(st, SYM + ' is not in ACTIONS_COINBASE');
const ADR = st.adr.toLowerCase();
let id = 1;
const fork = async (method, params = []) => {
  const r = await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error((j.error.message || 'error') + ' ' + JSON.stringify(j.error.data || ''));
  return j.result;
};
const w = (a) => a.toLowerCase().slice(2).padStart(64, '0'), n = (x) => BigInt(x).toString(16).padStart(64, '0');
const balance = async (t, a) => BigInt('0x' + String(await fork('eth_call', [{ to: t, data: selecteur('balanceOf(address)') + w(a) }, 'latest'])).slice(2, 66));
async function send(from, c) {
  const h = await fork('eth_sendTransaction', [{ from, to: c.to, data: c.data, value: c.value || '0x0', gas: '0x7a1200' }]);
  let r = null; for (let i = 0; i < 240 && !r; i++) { try { r = await fork('eth_getTransactionReceipt', [h]); } catch (_) { r = null; } if (!r) { if (i === 8) await fork('evm_mine'); await new Promise((ok) => setTimeout(ok, 250)); } }
  assert.ok(r, 'no receipt for ' + h); return r;
}
const forkTime = async () => parseInt((await fork('eth_getBlockByNumber', ['latest', false])).timestamp, 16) * 1000;

const out = { lu: new Date().toISOString(), sym: SYM, adr: ADR, etapes: {} };
const info = await fork('anvil_nodeInfo');
assert.ok(info && info.forkConfig, 'FORK is not an anvil fork');
assert.equal(await fork('eth_chainId'), '0x2105');
out.fork = { url: FORK, forkBlock: Number(info.forkConfig.forkBlockNumber) };
const codeQ = await lireCodeQuoteurNouvelle(fork);
assert.ok(codeQ, 'patched quoter code not built');
const appel = (to, data) => fork('eth_call', [{ to, data }, 'latest']);
const appelDevis = (to, data) => (String(to).toLowerCase() === QUOTEUR_AERODROME_CL ? fork('eth_call', [{ to, data }, 'latest', overrideQuoteur(codeQ)]) : appel(to, data));

/* 1. the census record and the route it serves */
const t0 = await forkTime();
const rec = await censusStock({ appel, appelDevis, target: { adr: ADR, symbol: SYM, inRegistry: true, displayOnly: false }, maintenant: t0 });
out.etapes.census = { passes: rec.passes, code: rec.code, best: rec.best, supply: rec.supply };
console.log('1. census of', SYM, 'at the fork head:', rec.passes ? 'PASS' : rec.code, 'on', rec.best && rec.best.venue, '· pool', rec.best && rec.best.pool,
  '· USDC', rec.best && (Number(rec.best.usdcPool) / 1e6).toFixed(0), '· usable', rec.best && (Number(rec.best.usdcUtilisable) / 1e6).toFixed(0), '· $10 cost', rec.best && rec.best.ecartBps, 'bps · round trip', rec.best && rec.best.perteBps, 'bps');
assert.equal(rec.passes, true, SYM + ' does not pass the census at the fork head: ' + rec.sentence);
assert.equal(rec.best.venue, 'aero-new');
assert.equal(estDeviseConnue(ADR), true);
const servi = routeWithCensus({ route: null, rec, admise: estDeviseConnue(ADR), now: t0 });
assert.equal(servi.meilleure, 'aero-new'); assert.equal(servi.meilleureSource, 'census');
assert.equal(routeWithCensus({ route: null, rec, admise: false, now: t0 }), null, 'a stock out of the registry must not get the census venue');

const snap = await fork('evm_snapshot');
try {
  for (const a of [PM, TESTER]) { await fork('anvil_impersonateAccount', [a]); await fork('anvil_setBalance', [a, '0x8ac7230489e80000']); }
  assert.equal((await send(PM, { to: USDC, data: selecteur('transfer(address,uint256)') + w(TESTER) + n(50_000_000n) })).status, '0x1');
  /* 2. $10 through planRail, the served route being the census's alone */
  const montant = 10_000_000n;
  const deps = async (v) => ({ rpc: fork, chaine: 8453, maintenant: await forkTime(), venueAction: () => v });
  const etapes = [];
  let p = await planRail({ de: USDC, vers: ADR, montant: String(montant), compte: TESTER }, await deps(servi));
  etapes.push(p.etat);
  if (p.etat === 'APPROBATIONS') {
    assert.equal(p.via, 'planVenueNeuve');
    assert.equal((await send(TESTER, p.aSigner[0])).status, '0x1');
    p = await planRail({ de: USDC, vers: ADR, montant: String(montant), compte: TESTER }, await deps(servi));
    etapes.push(p.etat);
  }
  assert.equal(p.etat, 'PRET', '$10: ' + p.pourquoi);
  assert.equal(p.via, 'planVenueNeuve'); assert.equal(p.aSigner[0].to, ROUTEUR_AERO_NOUVEAU);
  const avM = await balance(ADR, TESTER), avF = await balance(ADR, FEE_WALLET), avU = await balance(USDC, TESTER);
  const r = await send(TESTER, p.aSigner[0]);
  assert.equal(r.status, '0x1', 'swap reverted');
  const recu = (await balance(ADR, TESTER)) - avM, frais = (await balance(ADR, FEE_WALLET)) - avF, paye = avU - (await balance(USDC, TESTER));
  assert.equal(paye, montant); assert.ok(recu >= BigInt(p.resume.recoitAuMoins), 'received less than the minimum shown'); assert.ok(frais > 0n, 'no fee');
  out.etapes.achat = { usdc: 10, etapes: etapes.join('>'), via: p.via, routeur: p.aSigner[0].to, paye: String(paye), recu: String(recu), recoitAuMoins: p.resume.recoitAuMoins, frais: String(frais), gaz: parseInt(r.gasUsed, 16), tx: r.transactionHash, status: r.status };
  console.log('2. $10', etapes.join('>'), 'via', p.via, '· paid', (Number(paye) / 1e6).toFixed(2), 'USDC · received', (Number(recu) / 1e8).toFixed(8), SYM,
    '(min', (Number(p.resume.recoitAuMoins) / 1e8).toFixed(8) + ') · fee', (Number(frais) / 1e8).toFixed(8), SYM, '· gas', parseInt(r.gasUsed, 16), '· status', r.status);
  /* 3. a failing census record serves no newer-factory route; the plan does not take that venue */
  const ko = { ...rec, passes: false, code: 'ALLER_RETOUR', best: { ...rec.best, passe: false, code: 'ALLER_RETOUR' } };
  const servi3 = routeWithCensus({ route: null, rec: ko, admise: true, now: t0 });
  assert.equal(servi3, null);
  const p3 = await planRail({ de: USDC, vers: ADR, montant: String(montant), compte: TESTER }, await deps(servi3));
  assert.notEqual(p3.via, 'planVenueNeuve');
  out.etapes.recordQuiEchoue = { servi: servi3, planVia: p3.via || null, planEtat: p3.etat };
  console.log('3. failing census record: route', servi3, '· planRail', p3.etat, 'via', p3.via || '(none)', '— not the newer factory');
} finally {
  out.revert = await fork('evm_revert', [snap]);
}
fs.mkdirSync('mesures', { recursive: true });
fs.writeFileSync('mesures/census-rail-fork-' + SYM + '-20261119.json', JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? String(v) : v), 1));
console.log('done · revert', out.revert);
