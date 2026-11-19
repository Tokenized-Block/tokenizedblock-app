/* banc-stocks-routes-fork-20261119.mjs — A STOCK NEWLY ADMITTED TO THE REGISTRY (its newer-factory Aerodrome pool passes): ENTRY PROOF, TWO REAL
 * BUYS THROUGH THE APP'S OWN ROUTE, AND THE SAME POOL DRAINED BY ITS OWN LIQUIDITY PROVIDERS, REFUSED. Fork only (shared base-anvil at FORK),
 * impersonation on the fork, nothing signed, no real money; ONE evm_snapshot / evm_revert around everything.
 * Steps, each asserted, for SYM (default HOODc):
 *   1. prouverAction on the creation tx READ from the B20 factory's B20Created log (public node), code 0xef;
 *   2. the server's verdict by the server's own functions (routeAction, coterVenueCL 'aero-new', venuesServies): HORS_REGISTRE with
 *      admise = false (the registry of before), 'aero-new' passing and chosen with admise = estDeviseConnue (the registry now);
 *   3. $10 then $100 through planRail (what /api/rails/plan serves): APPROBATIONS -> approve -> PRET -> swap, status 0x1, received >= the
 *      minimum shown, exactly the amount paid, fee > 0 to the fee wallet;
 *   4. the pool's OWN positions removed by their owners (position NFTs of the Mint logs' position manager, ownerOf read on the fork,
 *      each impersonated: decreaseLiquidity + collect) until the depth rule fails: the plan-time gate REFUSES, planRail with the stale
 *      « passes » verdict is REFUSED by it, and the fresh server verdict fails.
 * Usage: FORK=http://127.0.0.1:9562 SYM=HOODc node banc-stocks-routes-fork-20261119.mjs (output mesures/stocks-routes-fork-<SYM>-20261119.json) */
import fs from 'node:fs';
import { strict as assert } from 'node:assert';
import { planRail } from './rails-api.js';
import { prouverAction, routeAction, routeServie } from './actions-chaine.js';
import { coterVenueCL, venuesServies, lireCodeQuoteurNouvelle, overrideQuoteur, porteAchatNeuve, ROUTEUR_AERO_NOUVEAU, FACTORY_AERO_NOUVELLE } from './liquidite-actions.js';
import { QUOTEUR_AERODROME_CL } from './rolls-en-action.js';
import { estDeviseConnue } from './pool-sans-hook.js';
import { ACTIONS_COINBASE } from './paires.js';
import { FEE_WALLET } from './frais-creation.js';
import { FACTORY as FACTORY_B20, TOPIC_CREATED } from './index-blocks.js';
import { selecteur, topic, keccak256Hex } from './keccak.js';
const keccakPacked = (hex) => keccak256Hex(Uint8Array.from(hex.match(/../g).map((x) => parseInt(x, 16)))).replace(/^0x/, '');

const FORK = process.env.FORK || 'http://127.0.0.1:9562';
const PUBLIC = process.env.PUBLIC_RPC || 'https://base-rpc.publicnode.com';
const SYM = process.env.SYM || 'HOODc';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const PM = '0x498581ff718922c3f8e6a244956af099b2652b2b'; /* Uniswap v4 PoolManager: holds USDC, impersonated on the fork only */
const TESTER = '0x1000000000000000000000000000000000000d0e';
const st = ACTIONS_COINBASE.find((s) => s.symbole === SYM);
assert.ok(st, SYM + ' is not in ACTIONS_COINBASE');
const ADR = st.adr.toLowerCase();

let id = 1;
const mk = (url) => async (method, params = []) => {
  for (let t = 0; t < 4; t++) {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }) });
    const txt = await r.text();
    let j; try { j = JSON.parse(txt); } catch (_) { if (t === 3) throw new Error(url + ' answered: ' + txt.slice(0, 80)); await new Promise((s) => setTimeout(s, 1500)); continue; }
    if (j.error) { const e = new Error((j.error.message || 'error') + ' ' + JSON.stringify(j.error.data || '')); e.data = j.error.data; throw e; }
    return j.result;
  }
};
const fork = mk(FORK), pub = mk(PUBLIC);
const w = (a) => a.toLowerCase().slice(2).padStart(64, '0'), n = (x) => BigInt(x).toString(16).padStart(64, '0');
const word = (h, i) => BigInt('0x' + String(h).slice(2 + 64 * i, 66 + 64 * i));
const balance = async (t, a) => word(await fork('eth_call', [{ to: t, data: selecteur('balanceOf(address)') + w(a) }, 'latest']), 0);
async function send(from, c) {
  const h = await fork('eth_sendTransaction', [{ from, to: c.to, data: c.data, value: c.value || '0x0', gas: '0x7a1200' }]);
  /* a tx sent from an impersonated CONTRACT address (a keeper, the position manager) is not automined by this anvil: measured on 9562
   *   (it stays pending until evm_mine). After 2 s without a receipt, one block is mined. */
  let r = null; for (let i = 0; i < 240 && !r; i++) { try { r = await fork('eth_getTransactionReceipt', [h]); } catch (_) { r = null; } if (!r) { if (i === 8) await fork('evm_mine'); await new Promise((ok) => setTimeout(ok, 250)); } }
  assert.ok(r, 'no receipt for ' + h); return r;
}
const forkTime = async () => parseInt((await fork('eth_getBlockByNumber', ['latest', false])).timestamp, 16) * 1000;
const usd = (raw) => (Number(raw) / 1e6).toFixed(2);
const appel = (to, data) => fork('eth_call', [{ to, data }, 'latest']);
let codeQ = null;
const appelDevis = (to, data) => (String(to).toLowerCase() === QUOTEUR_AERODROME_CL ? fork('eth_call', [{ to, data }, 'latest', overrideQuoteur(codeQ)]) : appel(to, data));
async function serverVerdict(admise) {
  const r = await routeAction({ appel, adr: ADR });
  assert.equal(r.etat, 'OK', 'our route not read: ' + r.pourquoi);
  const servi = routeServie(r);
  const cN = await coterVenueCL({ appel, appelDevis, venue: 'aero-new', adr: ADR });
  assert.equal(cN.etat, 'OK', 'aero-new not read: ' + cN.pourquoi);
  Object.assign(servi, venuesServies({ route: servi, coteNeuve: cN, admise }));
  return servi;
}
/** the CL position key: keccak256(abi.encodePacked(owner, int24 tickLower, int24 tickUpper)) */
function positionKey({ owner, tl, tu }) {
  const t24 = (x) => (BigInt(x) & 0xffffffn).toString(16).padStart(6, '0');
  return keccakPacked(owner.toLowerCase().slice(2) + t24(tl) + t24(tu));
}
const depsFor = async (verdict) => ({ rpc: fork, chaine: 8453, maintenant: await forkTime(), venueAction: () => verdict });

const out = { lu: new Date().toISOString(), sym: SYM, adr: ADR, etapes: {} };
const info = await fork('anvil_nodeInfo');
assert.ok(info && info.forkConfig, 'FORK is not an anvil fork');
assert.equal(await fork('eth_chainId'), '0x2105');
const forkBlock = Number(info.forkConfig.forkBlockNumber);
out.fork = { url: FORK, forkBlock, head: parseInt(await fork('eth_blockNumber'), 16) };
codeQ = await lireCodeQuoteurNouvelle(fork);
assert.ok(codeQ, 'patched quoter code not built');

/* 1. entry proof: the creation tx READ from the factory's log */
let creation = null;
for (let b = forkBlock; b > 49_000_000 && !creation; b -= 50_000) {
  const logs = await pub('eth_getLogs', [{ address: FACTORY_B20, topics: [TOPIC_CREATED, '0x' + ADR.slice(2).padStart(64, '0')], fromBlock: '0x' + Math.max(49_000_000, b - 49_999).toString(16), toBlock: '0x' + b.toString(16) }]);
  if (logs.length) creation = logs[0];
}
assert.ok(creation, 'no B20Created log for ' + SYM);
const proof = await prouverAction({ rpc: fork, adr: ADR, tx: creation.transactionHash });
assert.equal(proof.etat, 'PROUVE', 'entry proof: ' + proof.code + ' ' + proof.pourquoi);
assert.equal(String(await fork('eth_getCode', [ADR, 'latest'])).toLowerCase(), '0xef');
assert.equal(estDeviseConnue(ADR), true);
out.etapes.preuve = { etat: proof.etat, symbole: proof.symbole, nom: proof.nom, decimales: proof.decimales, bloc: proof.bloc, createur: proof.createur, tx: creation.transactionHash };
console.log('1. entry proof:', proof.etat, proof.symbole, '«' + proof.nom + '»', 'block', proof.bloc, 'tx', creation.transactionHash.slice(0, 12) + '…', '· code 0xef');

const snap = await fork('evm_snapshot');
try {
  /* 2. the server's verdict */
  const avant = await serverVerdict(false);
  const apres = await serverVerdict(estDeviseConnue(ADR));
  const vN = apres.venues['aero-new'];
  out.etapes.verdictServeur = { avant: { notreRoute: avant.code, aeroNew: avant.venues['aero-new'].code }, apres: { notreRoute: apres.code, meilleure: apres.meilleure, aeroNew: vN }, poolUsdc: String(await balance(USDC, vN.pool)) };
  console.log('2. server verdict: our route', apres.code, '· aero-new before', avant.venues['aero-new'].code, '-> after', vN.code || 'passes', 'chosen', apres.meilleure,
    '· pool', vN.pool, 'ts', vN.tickSpacing, '· USDC', usd(out.etapes.verdictServeur.poolUsdc), '· usable', usd(vN.usdcUtilisable), '· $10 cost', vN.ecartBps, 'bps · round trip', vN.perteBps, 'bps');
  assert.equal(avant.venues['aero-new'].code, 'HORS_REGISTRE');
  assert.equal(apres.meilleure, 'aero-new', 'after the change aero-new must be chosen on this fork: ' + JSON.stringify(vN));

  /* 3. two buys */
  for (const a of [PM, TESTER]) { await fork('anvil_impersonateAccount', [a]); await fork('anvil_setBalance', [a, '0x8ac7230489e80000']); }
  assert.equal((await send(PM, { to: USDC, data: selecteur('transfer(address,uint256)') + w(TESTER) + n(200_000_000n) })).status, '0x1');
  const achats = [];
  for (const montant of [10_000_000n, 100_000_000n]) {
    const etapes = [];
    let p = await planRail({ de: USDC, vers: ADR, montant: String(montant), compte: TESTER }, await depsFor(apres));
    etapes.push(p.etat);
    if (p.etat === 'APPROBATIONS') {
      assert.equal(p.via, 'planVenueNeuve');
      assert.equal((await send(TESTER, p.aSigner[0])).status, '0x1');
      p = await planRail({ de: USDC, vers: ADR, montant: String(montant), compte: TESTER }, await depsFor(apres));
      etapes.push(p.etat);
    }
    assert.equal(p.etat, 'PRET', '$' + Number(montant) / 1e6 + ': ' + p.pourquoi);
    assert.equal(p.via, 'planVenueNeuve'); assert.equal(p.aSigner[0].to, ROUTEUR_AERO_NOUVEAU);
    const avM = await balance(ADR, TESTER), avF = await balance(ADR, FEE_WALLET), avU = await balance(USDC, TESTER);
    const r = await send(TESTER, p.aSigner[0]);
    assert.equal(r.status, '0x1', 'swap reverted');
    const recu = (await balance(ADR, TESTER)) - avM, frais = (await balance(ADR, FEE_WALLET)) - avF, paye = avU - (await balance(USDC, TESTER));
    assert.equal(paye, montant); assert.ok(recu >= BigInt(p.resume.recoitAuMoins), 'received less than the minimum shown'); assert.ok(frais > 0n, 'no fee');
    const x = { usdc: Number(montant) / 1e6, etapes: etapes.join('>'), paye: String(paye), recu: String(recu), recoitAuMoins: p.resume.recoitAuMoins, impactBps: p.resume.impactBps, frais: String(frais), gaz: parseInt(r.gasUsed, 16), tx: r.transactionHash };
    achats.push(x);
    console.log('3. $' + x.usdc, x.etapes, '· paid', usd(paye), 'USDC · received', (Number(recu) / 1e8).toFixed(8), SYM, '(min', (Number(p.resume.recoitAuMoins) / 1e8).toFixed(8) + ') · fee',
      (Number(frais) / 1e8).toFixed(8), SYM, '· impact', p.resume.impactBps, 'bps · gas', x.gaz);
  }
  out.etapes.achats = achats;

  /* 4. the pool drained by its own position owners: every (owner, tickLower, tickUpper) of the pool's Mint logs over ~1M blocks before the
   *   fork block (public node), its liquidity read on the fork (pool.positions), then burned FROM THE OWNER'S OWN ADDRESS (impersonated —
   *   a keeper contract or the position manager) and collected, until the plan-time gate refuses */
  const MINT = topic('Mint(address,address,int24,int24,uint128,uint256,uint256)');
  const i24 = (x) => (BigInt(x) < 0n ? (1n << 256n) + BigInt(x) : BigInt(x)).toString(16).padStart(64, '0');
  const positions = new Map();
  for (let b = forkBlock; b > forkBlock - 1_000_000; b -= 50_000) {
    const logs = await pub('eth_getLogs', [{ address: vN.pool, topics: [MINT], fromBlock: '0x' + (b - 49_999).toString(16), toBlock: '0x' + b.toString(16) }]);
    for (const l of logs) {
      const owner = '0x' + l.topics[1].slice(26), tl = Number(BigInt.asIntN(24, BigInt(l.topics[2]))), tu = Number(BigInt.asIntN(24, BigInt(l.topics[3])));
      positions.set(owner + '|' + tl + '|' + tu, { owner, tl, tu });
    }
  }
  assert.ok(positions.size, 'no Mint log of this pool in the 1M blocks before the fork block');
  let retirees = 0, porte = await porteAchatNeuve({ rpc: fork, action: ADR, verdict: vN });
  const max = (1n << 128n) - 1n;
  for (const p of positions.values()) {
    if (porte.etat === 'REFUSE') break;
    await fork('anvil_impersonateAccount', [p.owner]); await fork('anvil_setBalance', [p.owner, '0x8ac7230489e80000']);
    let liq = null;
    try {
      const key = '0x' + (await fork('eth_call', [{ to: vN.pool, data: selecteur('positions(bytes32)') + positionKey(p) }, 'latest'])).slice(2, 66);
      liq = BigInt(key);
    } catch (_) { liq = null; }
    if (!liq) continue;
    const burn = { to: vN.pool, data: selecteur('burn(int24,int24,uint128)') + i24(p.tl) + i24(p.tu) + n(liq) };
    try { await fork('eth_call', [{ from: p.owner, ...burn }, 'latest']); } catch (e) { console.log('   burn of', p.owner, p.tl, p.tu, 'refused in simulation:', String(e.message).slice(0, 80)); continue; }
    const r1 = await send(p.owner, burn);
    if (r1.status !== '0x1') continue;
    await send(p.owner, { to: vN.pool, data: selecteur('collect(address,int24,int24,uint128,uint128)') + w(p.owner) + i24(p.tl) + i24(p.tu) + n(max) + n(max) });
    retirees += 1;
    porte = await porteAchatNeuve({ rpc: fork, action: ADR, verdict: vN });
  }
  const tokens = positions;
  porte = await porteAchatNeuve({ rpc: fork, action: ADR, verdict: vN });
  const pStale = await planRail({ de: USDC, vers: ADR, montant: '10000000', compte: TESTER }, await depsFor(apres));
  const frais = await serverVerdict(true);
  out.etapes.retrait = { positionsLues: tokens.size, positionsRetirees: retirees, poolUsdcApres: String(await balance(USDC, vN.pool)), porte,
    planRailVerdictPerime: { etat: pStale.etat, via: pStale.via, codePorte: pStale.codePorte, pourquoi: pStale.pourquoi }, verdictFrais: frais.venues['aero-new'] };
  console.log('4. drained by its own owners:', retirees, 'of', tokens.size, 'position(s) removed · pool USDC', usd(out.etapes.retrait.poolUsdcApres), '· gate', porte.etat, porte.code || '',
    '· planRail (stale verdict)', pStale.etat, 'via', pStale.via, '· fresh verdict', frais.venues['aero-new'].code);
  assert.equal(porte.etat, 'REFUSE', 'the gate must refuse the drained pool');
  assert.equal(pStale.via, 'porteAchatNeuve'); assert.notEqual(pStale.etat, 'PRET'); assert.notEqual(pStale.etat, 'APPROBATIONS');
  assert.notEqual(frais.meilleure, 'aero-new');
} finally {
  out.revert = await fork('evm_revert', [snap]);
}
fs.mkdirSync('mesures', { recursive: true });
fs.writeFileSync('mesures/stocks-routes-fork-' + SYM + '-20261119.json', JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? String(v) : v), 1));
console.log('done · revert', out.revert);
