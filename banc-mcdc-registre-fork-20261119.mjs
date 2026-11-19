/* banc-mcdc-registre-fork-20261119.mjs — MCDc ENTERS THE STOCK REGISTRY: THE ENTRY PROOF, TWO REAL BUYS THROUGH THE APP'S OWN ROUTE, AND
 * THE DEPTH GATE REFUSING A DRAINED POOL. Fork only (the shared base-anvil fork at FORK, B20 precompiles): impersonation on the fork,
 * nothing signed, no real money. Every state change is undone by ONE evm_revert at the end.
 *
 * Owner's go of 2026-11-19, item 2. Steps, each asserted:
 *   1. the entry proof (prouverAction, actions-chaine.js) of the address and creation tx COPIED from actions-chaine-graine.js:
 *      code === 0xef, B20Created log of the factory in a status 0x1 receipt, tx.from = the issuer's creator;
 *   2. the fork's OWN state: if its fork block falls in a window where MCDc's market maker had pulled its liquidity, the server's verdict
 *      (routeAction, coterVenueCL 'aero-new', venuesServies with admise = estDeviseConnue, the server's own functions) FAILS, the
 *      plan-time gate (porteAchatNeuve) REFUSES and planRail with a stale « passes » verdict is REFUSED;
 *   3. the market maker's OWN next put-back (its first Mint tx after the fork block, found by eth_getLogs on a public node, replayed from
 *      its own sender on the fork): the pool is deep again. The verdict: HORS_REGISTRE with the registry of before (admise false),
 *      'aero-new' passing and chosen with this change;
 *   4. $10 then $100 bought through planRail (rails-api.js, what /api/rails/plan serves), USDC funded by impersonating a holder (the v4
 *      PoolManager): APPROBATIONS -> approve sent -> planRail again -> PRET -> swap sent, status 0x1, received >= the minimum shown,
 *      fee > 0 to the fee wallet, exactly the amount paid;
 *   5. the market maker's own next pull (its first Burn tx after that Mint, replayed the same way): the gate REFUSES, planRail with the
 *      stale verdict is REFUSED by it, the fresh server verdict fails, and the census line says why.
 * ⚠️ The fork is SHARED: another agent's evm_revert in the middle would make numbers false. The bench re-reads every balance it asserts
 *   on and checks its own snapshot reverts; it cannot prove nobody touched the fork between two of its calls.
 * Usage: FORK=http://127.0.0.1:9549 node banc-mcdc-registre-fork-20261119.mjs  (output: mesures/mcdc-registre-fork-20261119.json) */
import fs from 'node:fs';
import { strict as assert } from 'node:assert';
import { planRail } from './rails-api.js';
import { prouverAction, routeAction, routeServie } from './actions-chaine.js';
import { GRAINE_ACTIONS } from './actions-chaine-graine.js';
import { coterVenueCL, venuesServies, lireCodeQuoteurNouvelle, overrideQuoteur, porteAchatNeuve, ROUTEUR_AERO_NOUVEAU } from './liquidite-actions.js';
import { QUOTEUR_AERODROME_CL } from './rolls-en-action.js';
import { estDeviseConnue } from './pool-sans-hook.js';
import { ACTIONS_COINBASE } from './paires.js';
import { FEE_WALLET } from './frais-creation.js';
import { selecteur, topic } from './keccak.js';
import { censusStock } from './stock-census.js';

const FORK = process.env.FORK || 'http://127.0.0.1:9549';
const PUBLIC = process.env.PUBLIC_RPC || 'https://base-rpc.publicnode.com';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const PM = '0x498581ff718922c3f8e6a244956af099b2652b2b'; /* Uniswap v4 PoolManager: holds USDC, impersonated on the fork only */
const TESTER = '0x1000000000000000000000000000000000000d0d';
const row = GRAINE_ACTIONS.find((r) => r[3] === 'MCDc');
assert.ok(row, 'MCDc is not in the census seed');
const [MCD, TX_CREATION] = row;

let id = 1;
const mk = (url) => async (method, params = []) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }) });
  const j = await r.json(); if (j.error) { const e = new Error((j.error.message || 'error') + ' ' + JSON.stringify(j.error.data || '')); e.data = j.error.data; throw e; } return j.result;
};
const fork = mk(FORK), pub = mk(PUBLIC);
const w = (a) => a.toLowerCase().slice(2).padStart(64, '0'), n = (x) => BigInt(x).toString(16).padStart(64, '0');
const balance = async (t, a) => BigInt('0x' + (await fork('eth_call', [{ to: t, data: selecteur('balanceOf(address)') + w(a) }, 'latest'])).slice(2, 66));
async function send(from, c) {
  const h = await fork('eth_sendTransaction', [{ from, to: c.to, data: c.data, value: c.value || '0x0', gas: '0x7a1200' }]);
  let r = null; for (let i = 0; i < 80 && !r; i++) { try { r = await fork('eth_getTransactionReceipt', [h]); } catch (_) { r = null; } if (!r) await new Promise((ok) => setTimeout(ok, 250)); }
  assert.ok(r, 'no receipt for ' + h); return r;
}
const forkTime = async () => parseInt((await fork('eth_getBlockByNumber', ['latest', false])).timestamp, 16) * 1000;
const usd = (raw) => (Number(raw) / 1e6).toFixed(2);
const appel = (to, data) => fork('eth_call', [{ to, data }, 'latest']);
let codeQ = null;
const appelDevis = async (to, data) => (String(to).toLowerCase() === QUOTEUR_AERODROME_CL ? fork('eth_call', [{ to, data }, 'latest', overrideQuoteur(codeQ)]) : appel(to, data));

/** the server's verdict for MCDc on this fork, by the server's functions (serveur-web.js actionsChaineTour, one route pass) */
async function serverVerdict(admise) {
  const r = await routeAction({ appel, adr: MCD });
  assert.equal(r.etat, 'OK', 'our route not read: ' + r.pourquoi);
  const servi = routeServie(r);
  const cN = await coterVenueCL({ appel, appelDevis, venue: 'aero-new', adr: MCD });
  assert.equal(cN.etat, 'OK', 'aero-new not read: ' + cN.pourquoi);
  Object.assign(servi, venuesServies({ route: servi, coteNeuve: cN, admise }));
  return servi;
}
/** the market maker's own tx (first log of `kind` on the pool after `from`), read from a public node, replayed from its sender */
async function replayOwn(pool, kind, from) {
  const t = kind === 'MINT' ? topic('Mint(address,address,int24,int24,uint128,uint256,uint256)') : topic('Burn(address,int24,int24,uint128,uint256,uint256)');
  const logs = await pub('eth_getLogs', [{ address: pool, fromBlock: '0x' + from.toString(16), toBlock: '0x' + (from + 9000).toString(16), topics: [t] }]);
  assert.ok(logs.length, 'no ' + kind + ' of this pool in the 9000 blocks after ' + from);
  const tx = await pub('eth_getTransactionByHash', [logs[0].transactionHash]);
  assert.ok(tx && tx.hash === logs[0].transactionHash, kind + ' tx not read');
  await fork('anvil_impersonateAccount', [tx.from]); await fork('anvil_setBalance', [tx.from, '0x8ac7230489e80000']);
  let motif = null; /* the revert reason, read by a simulation first (a receipt carries none) */
  try { await fork('eth_call', [{ from: tx.from, to: tx.to, data: tx.input, value: tx.value }, 'latest']); } catch (e) { motif = String(e.message).split(' "0x')[0].slice(0, 120); }
  if (motif) throw new Error('the ' + kind + ' replay reverts: ' + motif + ' (tx ' + tx.hash + ', mainnet block ' + parseInt(tx.blockNumber, 16) + ')');
  const r = await send(tx.from, { to: tx.to, data: tx.input, value: tx.value });
  assert.equal(r.status, '0x1', 'the ' + kind + ' replay reverted (tx ' + tx.hash + ')');
  return { tx: tx.hash, from: tx.from, to: tx.to, blocMainnet: parseInt(tx.blockNumber, 16) };
}
/* ── when the market maker's own put-back cannot replay (its keeper checks a fair-price timestamp against block.timestamp: FAIR_STALE on
 *   a fork whose clock was moved ahead), the depth is restored by OUR OWN fork-only LP position, USDC only, just above the pool price —
 *   the side the depth rule measures (selling $10,000 of the stock). The position manager is the `owner` of the pool's Mint logs
 *   (read from chain, factory() = the newer factory), never an address typed from memory. ── */
const i24 = (x) => (BigInt(x) < 0n ? (1n << 256n) + BigInt(x) : BigInt(x)).toString(16).padStart(64, '0');
async function positionManagerOf(pool, from) {
  const t = topic('Mint(address,address,int24,int24,uint128,uint256,uint256)');
  const logs = await pub('eth_getLogs', [{ address: pool, fromBlock: '0x' + from.toString(16), toBlock: '0x' + (from + 9000).toString(16), topics: [t] }]);
  assert.ok(logs.length, 'no Mint log to read the position manager from');
  const pm = '0x' + logs[0].topics[1].slice(26);
  const f = await fork('eth_call', [{ to: pm, data: selecteur('factory()') }, 'latest']);
  assert.equal('0x' + f.slice(26, 66), '0x9cb220581b91b0c83223012fe69688b92ad07a76', 'the Mint owner is not a position manager of the newer factory');
  return pm;
}
async function ownDepth(pool, npm, usdcAmount) {
  const s0 = await fork('eth_call', [{ to: pool, data: selecteur('slot0()') }, 'latest']);
  const sqrtP = BigInt('0x' + s0.slice(2, 66)), tick = Number(BigInt.asIntN(24, BigInt('0x' + s0.slice(66, 130))));
  const ts = Number(BigInt('0x' + (await fork('eth_call', [{ to: pool, data: selecteur('tickSpacing()') }, 'latest'])).slice(2, 66)));
  const t0 = '0x' + (await fork('eth_call', [{ to: pool, data: selecteur('token0()') }, 'latest'])).slice(26, 66);
  assert.equal(t0, USDC, 'USDC is expected as token0 (a range above the price then holds USDC only)');
  const lower = (Math.floor(tick / ts) + 1) * ts, upper = lower + 50 * ts;
  assert.equal((await send(PM, { to: USDC, data: selecteur('transfer(address,uint256)') + w(TESTER) + n(usdcAmount) })).status, '0x1');
  assert.equal((await send(TESTER, { to: USDC, data: selecteur('approve(address,uint256)') + w(npm) + n(usdcAmount) })).status, '0x1');
  const deadline = Math.floor((await forkTime()) / 1000) + 600;
  const data = selecteur('mint((address,address,int24,int24,int24,uint256,uint256,uint256,uint256,address,uint256,uint160))')
    + w(USDC) + w(MCD) + i24(ts) + i24(lower) + i24(upper) + n(usdcAmount) + n(0) + n(0) + n(0) + w(TESTER) + n(deadline) + n(0);
  const r = await send(TESTER, { to: npm, data });
  assert.equal(r.status, '0x1', 'own LP mint reverted');
  const T = topic('Transfer(address,address,uint256)');
  const nft = r.logs.find((l) => l.address.toLowerCase() === npm && l.topics[0] === T && l.topics.length === 4);
  assert.ok(nft, 'no position NFT minted');
  return { npm, tokenId: BigInt(nft.topics[3]), tick, sqrtP: String(sqrtP), tickLower: lower, tickUpper: upper, usdc: String(usdcAmount), tx: r.transactionHash };
}
async function removeOwnDepth(pos) {
  const p = await fork('eth_call', [{ to: pos.npm, data: selecteur('positions(uint256)') + n(pos.tokenId) }, 'latest']);
  const liq = BigInt('0x' + p.slice(2 + 64 * 7, 2 + 64 * 8)); /* positions(): nonce, operator, token0, token1, tickSpacing, tickLower, tickUpper, liquidity, … */
  assert.ok(liq > 0n, 'own position liquidity not read');
  const deadline = Math.floor((await forkTime()) / 1000) + 600;
  const r = await send(TESTER, { to: pos.npm, data: selecteur('decreaseLiquidity((uint256,uint128,uint256,uint256,uint256))') + n(pos.tokenId) + n(liq) + n(0) + n(0) + n(deadline) });
  assert.equal(r.status, '0x1', 'own LP removal reverted');
  /* and collected, as a market maker's pull does (otherwise the USDC stays in the pool's balance, owed to us, usable by nobody) */
  const max = (1n << 128n) - 1n;
  const c = await send(TESTER, { to: pos.npm, data: selecteur('collect((uint256,address,uint128,uint128))') + n(pos.tokenId) + w(TESTER) + n(max) + n(max) });
  assert.equal(c.status, '0x1', 'own LP collect reverted');
  return { liquidite: String(liq), tx: r.transactionHash, txCollect: c.transactionHash };
}
const depsFor = async (verdict) => ({ rpc: fork, chaine: 8453, maintenant: await forkTime(), venueAction: () => verdict });

const out = { lu: new Date().toISOString(), mcd: MCD, txCreation: TX_CREATION, etapes: {} };
const info = await fork('anvil_nodeInfo').catch(() => null);
assert.ok(info && info.forkConfig, 'FORK is not an anvil fork: refusing to run');
assert.equal(await fork('eth_chainId'), '0x2105');
assert.equal(Number(BigInt(await appel(MCD, selecteur('decimals()')))), 8, 'B20 precompile missing: use base-anvil');
const forkBlock = Number(info.forkConfig.forkBlockNumber);
out.fork = { url: FORK, forkBlock, head: parseInt(await fork('eth_blockNumber'), 16) };
codeQ = await lireCodeQuoteurNouvelle(fork);
assert.ok(codeQ, 'patched quoter code not built');

/* 1. the entry proof */
const proof = await prouverAction({ rpc: fork, adr: MCD, tx: TX_CREATION });
assert.equal(proof.etat, 'PROUVE', 'entry proof: ' + proof.code + ' ' + proof.pourquoi);
assert.equal(String(await fork('eth_getCode', [MCD, 'latest'])).toLowerCase(), '0xef');
assert.ok(ACTIONS_COINBASE.some((s) => s.adr === MCD && s.symbole === 'MCDc'), 'MCDc is not in ACTIONS_COINBASE');
assert.equal(estDeviseConnue(MCD), true);
out.etapes.preuve = { etat: proof.etat, symbole: proof.symbole, nom: proof.nom, decimales: proof.decimales, bloc: proof.bloc, createur: proof.createur, code: '0xef' };
console.log('1. entry proof:', proof.etat, proof.symbole, '«' + proof.nom + '»', 'block', proof.bloc, 'creator', proof.createur, '· code 0xef');

const snap = await fork('evm_snapshot');
try {
  for (const a of [PM, TESTER]) { await fork('anvil_impersonateAccount', [a]); await fork('anvil_setBalance', [a, '0x8ac7230489e80000']); }
  assert.equal((await send(PM, { to: USDC, data: selecteur('transfer(address,uint256)') + w(TESTER) + n(200_000_000n) })).status, '0x1');
  assert.equal(await balance(USDC, TESTER) >= 200_000_000n, true, 'USDC funding not seen');

  /* 2. the fork's own state */
  const v0 = await serverVerdict(true);
  const n0 = v0.venues['aero-new'];
  const POOL = n0.pool;
  assert.ok(/^0x[0-9a-f]{40}$/.test(String(POOL || '')), 'no aero-new pool read');
  const stale = { ...v0, meilleure: 'aero-new', venues: { 'aero-new': { ...n0, passe: true, code: null } } }; /* a verdict that still says « passes » */
  const porte0 = await porteAchatNeuve({ rpc: fork, action: MCD, verdict: n0 });
  const plan0 = await planRail({ de: USDC, vers: MCD, montant: '10000000', compte: TESTER }, await depsFor(stale));
  out.etapes.etatDuFork = { poolUsdc: String(await balance(USDC, POOL)), aeroNew: n0, meilleure: v0.meilleure, porte: porte0, planRailVerdictPerime: { etat: plan0.etat, via: plan0.via, codePorte: plan0.codePorte, pourquoi: plan0.pourquoi } };
  console.log('2. fork state (block ' + forkBlock + '): pool USDC', usd(out.etapes.etatDuFork.poolUsdc), '· server verdict aero-new', n0.code, '· gate', porte0.etat, porte0.code || '', '· planRail (stale verdict)', plan0.etat, 'via', plan0.via);
  const drainedAtFork = n0.passe !== true;
  if (drainedAtFork) {
    assert.equal(porte0.etat, 'REFUSE', 'the gate must refuse the drained pool');
    assert.equal(plan0.via, 'porteAchatNeuve'); assert.equal(plan0.etat, 'REFUSE');
    assert.notEqual(v0.meilleure, 'aero-new');
  }

  /* 3. the market maker's own put-back */
  let mint = null, own = null;
  if (drainedAtFork) {
    try {
      mint = await replayOwn(POOL, 'MINT', forkBlock + 1);
      console.log('3. put-back replayed (' + mint.tx.slice(0, 10) + '…, mainnet block ' + mint.blocMainnet + ', from ' + mint.from + '): pool USDC', usd(await balance(USDC, POOL)));
    } catch (e) {
      const raison = String(e.message).split('\n')[0].slice(0, 200);
      const npm = await positionManagerOf(POOL, forkBlock + 1);
      own = await ownDepth(POOL, npm, 100_000_000_000n);
      own.pourquoi = 'the market maker’s own put-back did not replay on this fork: ' + raison;
      console.log('3. the market maker’s put-back does not replay here (' + raison.slice(0, 70) + '…); own fork-only LP: ' + usd(own.usdc) + ' USDC, ticks',
        own.tickLower, '..', own.tickUpper, '(pool tick', own.tick + ') via', npm, '· pool USDC', usd(await balance(USDC, POOL)));
    }
  }
  const avant = await serverVerdict(false);
  const apres = await serverVerdict(estDeviseConnue(MCD));
  assert.equal(avant.venues['aero-new'].code, 'HORS_REGISTRE', 'before the change: ' + avant.venues['aero-new'].code);
  assert.equal(avant.meilleure, null);
  assert.equal(apres.meilleure, 'aero-new', 'after the change aero-new must be chosen: ' + JSON.stringify(apres.venues));
  const vN = apres.venues['aero-new'];
  const poolUsdc1 = await balance(USDC, vN.pool);
  out.etapes.verdictServeur = { remise: mint, positionPropre: own ? { ...own, tokenId: String(own.tokenId) } : null, avant: { notreRoute: avant.code, aeroNew: avant.venues['aero-new'].code }, apres: { notreRoute: apres.code, meilleure: apres.meilleure, aeroNew: vN }, poolUsdc: String(poolUsdc1) };
  console.log('   server verdict: our route', apres.code, '· aero-new before', avant.venues['aero-new'].code, '-> after passes, pool', vN.pool, 'ts', vN.tickSpacing,
    '· pool USDC', usd(poolUsdc1), '· usable', usd(vN.usdcUtilisable), '· $10 cost', vN.ecartBps, 'bps · round trip', vN.perteBps, 'bps');

  /* 4. two buys through planRail */
  const achats = [];
  for (const montant of [10_000_000n, 100_000_000n]) {
    const etapes = [];
    let p = await planRail({ de: USDC, vers: MCD, montant: String(montant), compte: TESTER }, await depsFor(apres));
    etapes.push(p.etat);
    if (p.etat === 'APPROBATIONS') {
      assert.equal(p.via, 'planVenueNeuve'); assert.equal(p.aSigner.length, 1);
      assert.equal((await send(TESTER, p.aSigner[0])).status, '0x1');
      p = await planRail({ de: USDC, vers: MCD, montant: String(montant), compte: TESTER }, await depsFor(apres));
      etapes.push(p.etat);
    }
    assert.equal(p.etat, 'PRET', '$' + Number(montant) / 1e6 + ': ' + p.pourquoi);
    assert.equal(p.via, 'planVenueNeuve'); assert.equal(p.aSigner[0].to, ROUTEUR_AERO_NOUVEAU);
    const avantM = await balance(MCD, TESTER), avantF = await balance(MCD, FEE_WALLET), avantU = await balance(USDC, TESTER);
    const r = await send(TESTER, p.aSigner[0]);
    assert.equal(r.status, '0x1', 'swap reverted');
    const recu = (await balance(MCD, TESTER)) - avantM, frais = (await balance(MCD, FEE_WALLET)) - avantF, paye = avantU - (await balance(USDC, TESTER));
    assert.equal(paye, montant, 'paid a different USDC amount');
    assert.ok(recu >= BigInt(p.resume.recoitAuMoins), 'received less than the minimum shown');
    assert.ok(frais > 0n, 'no fee');
    const x = { usdc: Number(montant) / 1e6, etapes: etapes.join('>'), paye: String(paye), recu: String(recu), recoitAuMoins: p.resume.recoitAuMoins, quote: p.resume.quote, impactBps: p.resume.impactBps, frais: String(frais), gaz: parseInt(r.gasUsed, 16), tx: r.transactionHash };
    achats.push(x);
    console.log('4. $' + x.usdc, x.etapes, '· paid', usd(paye), 'USDC · received', (Number(recu) / 1e8).toFixed(8), 'MCDc (min', (Number(p.resume.recoitAuMoins) / 1e8).toFixed(8) + ') · fee',
      (Number(frais) / 1e8).toFixed(8), 'MCDc · impact', p.resume.impactBps, 'bps · gas', x.gaz);
  }
  out.etapes.achats = achats;

  /* 5. the market maker's own next pull */
  /* the drain: our own position removed (when we added it), else the market maker's own next pull, replayed */
  const pull = own ? { ...(await removeOwnDepth(own)), via: 'own LP removed (decreaseLiquidity)' } : { ...(await replayOwn(vN.pool, 'BURN', mint ? mint.blocMainnet + 1 : forkBlock + 1)), via: 'market maker pull replayed' };
  const poolUsdc2 = await balance(USDC, vN.pool);
  const porte = await porteAchatNeuve({ rpc: fork, action: MCD, verdict: vN });
  assert.equal(porte.etat, 'REFUSE', 'the depth gate must refuse the drained pool: ' + JSON.stringify(porte));
  const pStale = await planRail({ de: USDC, vers: MCD, montant: '10000000', compte: TESTER }, await depsFor(apres));
  assert.notEqual(pStale.etat, 'PRET'); assert.notEqual(pStale.etat, 'APPROBATIONS');
  assert.equal(pStale.via, 'porteAchatNeuve');
  const frais = await serverVerdict(true);
  assert.notEqual(frais.meilleure, 'aero-new', 'the next route pass must not choose the drained pool');
  const census = await censusStock({ appel, appelDevis, target: { adr: MCD, symbol: 'MCDc', inRegistry: true, displayOnly: false } });
  out.etapes.retrait = { ...pull, poolUsdcAvant: String(poolUsdc1), poolUsdcApres: String(poolUsdc2),
    porte, planRailVerdictPerime: { etat: pStale.etat, via: pStale.via, pourquoi: pStale.pourquoi, codePorte: pStale.codePorte }, verdictServeurFrais: { aeroNew: frais.venues['aero-new'], meilleure: frais.meilleure }, census: { code: census.code, sentence: census.sentence } };
  console.log('5. drain: ' + pull.via + ' (' + pull.tx.slice(0, 10) + '…): pool USDC', usd(poolUsdc1), '->', usd(poolUsdc2),
    '· gate', porte.etat, porte.code, '· planRail with the stale verdict:', pStale.etat, 'via', pStale.via, '· fresh server verdict aero-new', frais.venues['aero-new'].code);
  console.log('   census line:', census.sentence);
} finally {
  out.revert = await fork('evm_revert', [snap]);
}
fs.mkdirSync('mesures', { recursive: true });
fs.writeFileSync(process.env.SORTIE || 'mesures/mcdc-registre-fork-20261119.json', JSON.stringify(out, null, 1));
console.log('done · revert', out.revert);
