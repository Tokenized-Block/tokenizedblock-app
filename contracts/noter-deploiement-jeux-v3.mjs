/* contracts/noter-deploiement-jeux-v3.mjs — writes THE RECORDS of the two router games of the holders vault V3 pack, BlockRollsV3 (slot 0)
 *   and BlockSlotsV3 (slot 1), from the CHAIN, read on TWO nodes, never typed: rolls-v3-deploiement.js and slots-v3-deploiement.js.
 *   Usage: node contracts/noter-deploiement-jeux-v3.mjs [--check]   (--check: reads and compares to the written records, writes nothing)
 * The frozen pack (economie-v3-pack-deploiement.js PACK_V3.slots) names, per slot, the CREATE2 deployer proxy, the salt, the initcode, the
 *   predicted address, the runtime code hash and the constructor args. For each game, on EACH node, this script reads: the runtime code
 *   (its keccak = the pack's codehash), the CREATE2 deploy tx (the first block with code, found by bisection; in it, the tx to the proxy
 *   whose input is salt + initcode, byte for byte; its receipt status 0x1; tx.from = the pack's deployer) and every public getter the
 *   app and the keeper rely on (equal to the pack's args). Both nodes must give the SAME answer. Anything else: nothing is written.
 * `construireFiches()` is pure (pack + the reads of each node -> the records or a refusal): tested with stubs and mutants
 *   (test-jeux-v3-fiches-20261120.mjs). Nothing here signs or sends. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { selecteur, keccak256Hex } from '../keccak.js';

const bas = (x) => String(x || '').toLowerCase();
const ADR = /^0x[0-9a-f]{40}$/;
export const PROXY_CREATE2 = '0x4e59b44847b379578588920ca78fbf26c0b4956c';
export const NOEUDS = Object.freeze(['https://base-rpc.publicnode.com', 'https://mainnet.base.org']);

const mot = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return /^[0-9a-f]{64}$/i.test(m) ? BigInt('0x' + m) : null; };
const motAdr = (h, i = 0) => { const m = mot(h, i); return m === null ? null : '0x' + m.toString(16).padStart(40, '0'); };

/** the getters read on each game (name -> decoder); `shareTable()` is 16 words */
export const LECTURES_ROLLS = Object.freeze(['ROUTER()', 'TBLOCK()', 'USDC()', 'DEST()', 'DEV_WALLET()', 'DEV_BPS()', 'ROLL_PRICE()', 'PASS_PRICE()', 'PASS_ROLLS()',
  'PASS_WINDOW()', 'POT_SHARE_BPS()', 'PRIZE5_BPS()', 'PRIZE4_BPS()', 'PRIZE3_BPS()', 'PRIZE2_BPS()', 'MIN_SCORE()', 'ROLL_PORT()', 'PASS_PORT()', 'SETTLE_WINDOW()',
  'SWEEP_IDLE()', 'DRAW_BOUNTY_BPS()', 'VAULT()']);
export const LECTURES_SLOTS = Object.freeze(['ROUTER()', 'TBLOCK()', 'USDC()', 'DEST()', 'DEV_WALLET()', 'DEV_BPS()', 'SPIN_PRICE()', 'PRICE_USDC()', 'POT_SHARE_BPS()',
  'SETTLE_WINDOW()', 'SWEEP_IDLE()', 'VAULT()', 'USDC_SPLIT()', 'shareTable()']);
/** on each port of the rolls: its price, its dev split, its core (the game) and its router */
export const LECTURES_PORT = Object.freeze(['PRICE_USDC()', 'USDC_SPLIT()', 'CORE()', 'ROUTER()']);

/**
 * pure. pack = PACK_V3; lus = [ per node: { chaine, BlockRollsV3: L, BlockSlotsV3: L } ] with
 *   L = { code, tx: { hash, from, to, input, blockNumber }, recu: { status, blockNumber }, premierBloc, getters: { 'SIG()': hex }, ports?: { roll: {..}, pass: {..} } }.
 * -> { ok: true, rolls, slots } | { ok: false, pourquoi }
 */
export function construireFiches({ pack, lus }) {
  const refus = (p) => ({ ok: false, pourquoi: p });
  if (!pack || !Array.isArray(pack.slots) || pack.slots.length !== 2) return refus('the pack has no two reserved slots');
  if (!Array.isArray(lus) || lus.length < 2) return refus('two nodes are required');
  const [sR, sS] = pack.slots;
  if (sR.nom !== 'BlockRollsV3' || sS.nom !== 'BlockSlotsV3' || sR.indice !== 0 || sS.indice !== 1) return refus('the pack slots are not BlockRollsV3 (0) and BlockSlotsV3 (1)');
  const fiches = [];
  for (const l of lus) {
    if (!l || Number(l.chaine) !== 8453) return refus('a node does not serve Base (8453)');
    const f = {};
    for (const s of [sR, sS]) {
      const L = l[s.nom];
      const p = (x) => refus(s.nom + ': ' + x);
      if (!L || !/^0x[0-9a-f]+$/i.test(String(L.code)) || String(L.code).length <= 2) return p('no code at ' + s.adresse);
      const ch = keccak256Hex(Uint8Array.from(String(L.code).slice(2).match(/../g).map((x) => parseInt(x, 16))));
      if (ch !== bas(s.codehash)) return p('its runtime code hash ' + ch + ' is not the pack\'s ' + s.codehash);
      if (bas(s.deployeur) !== PROXY_CREATE2 || s.mode !== 'create2') return p('the pack does not deploy it through the CREATE2 proxy');
      const tx = L.tx, rc = L.recu;
      if (!tx || !rc) return p('its deploy transaction was not read');
      if (bas(tx.to) !== PROXY_CREATE2) return p('the deploy tx is not sent to the CREATE2 proxy');
      if (bas(tx.input) !== bas('0x' + String(s.salt).replace(/^0x/, '') + String(s.initcode).replace(/^0x/, ''))) return p('the deploy tx input is not salt + initcode, byte for byte');
      if (rc.status !== '0x1') return p('the deploy receipt is not status 0x1');
      const bloc = parseInt(rc.blockNumber, 16);
      if (!Number.isSafeInteger(bloc) || bloc <= 0 || parseInt(tx.blockNumber, 16) !== bloc || L.premierBloc !== bloc) return p('the deploy block is not the first block with code');
      if (!ADR.test(bas(tx.from)) || bas(tx.from) !== bas(pack.deployeur)) return p('the deploy tx was not sent by the pack deployer ' + pack.deployeur);
      if (!/^0x[0-9a-f]{64}$/.test(bas(tx.hash))) return p('the deploy tx has no hash');
      const g = L.getters || {}, a = s.args || {};
      const eqA = (sig, v) => motAdr(g[sig]) === bas(v), eqU = (sig, v) => mot(g[sig]) !== null && mot(g[sig]) === BigInt(v);
      const comm = [['ROUTER()', eqA, a.router], ['TBLOCK()', eqA, a.expectedTblock], ['USDC()', eqA, a.expectedUsdc], ['DEST()', eqA, a.dest], ['VAULT()', eqA, a.dest],
        ['DEV_WALLET()', eqA, a.devWallet], ['DEV_BPS()', eqU, a.devBps], ['POT_SHARE_BPS()', eqU, a.potShareBps], ['SETTLE_WINDOW()', eqU, 8000], ['SWEEP_IDLE()', eqU, 2592000]];
      for (const [sig, eq, v] of comm) if (v === undefined || !eq(sig, v)) return p(sig + ' read on chain is not the pack\'s ' + v);
      const base = { chaine: 8453, game: bas(s.adresse), bloc, tx: bas(tx.hash), deployeur: bas(tx.from), create2: PROXY_CREATE2, codehash: bas(s.codehash),
        router: bas(a.router), tblock: bas(a.expectedTblock), usdc: bas(a.expectedUsdc), dest: bas(a.dest), devWallet: bas(a.devWallet),
        devBps: Number(a.devBps), potShareBps: Number(a.potShareBps), settleWindow: 8000, sweepIdleS: 2592000 };
      if (s.nom === 'BlockRollsV3') {
        const r = [['ROLL_PRICE()', a.rollPrice], ['PASS_PRICE()', a.passPrice], ['PASS_ROLLS()', a.passRolls], ['PASS_WINDOW()', a.passWindow], ['PRIZE5_BPS()', a.prize5Bps],
          ['PRIZE4_BPS()', a.prize4Bps], ['PRIZE3_BPS()', a.prize3Bps], ['PRIZE2_BPS()', a.prize2Bps], ['MIN_SCORE()', a.minScore], ['DRAW_BOUNTY_BPS()', 50]];
        for (const [sig, v] of r) if (v === undefined || !eqU(sig, v)) return p(sig + ' read on chain is not the pack\'s ' + v);
        const rollPort = motAdr(g['ROLL_PORT()']), passPort = motAdr(g['PASS_PORT()']);
        if (!rollPort || !passPort || rollPort === passPort || rollPort === '0x' + '0'.repeat(40)) return p('ROLL_PORT() / PASS_PORT() not read');
        for (const [port, nom, prix] of [[rollPort, 'roll', a.rollPrice], [passPort, 'pass', a.passPrice]]) {
          const P = (L.ports || {})[nom] || {};
          if (motAdr(P['CORE()']) !== bas(s.adresse)) return p('the ' + nom + ' port ' + port + ' does not name this game as its CORE');
          if (motAdr(P['ROUTER()']) !== bas(a.router)) return p('the ' + nom + ' port does not name the pay router');
          if (mot(P['PRICE_USDC()']) !== BigInt(prix)) return p('the ' + nom + ' port price is not the pack\'s ' + prix);
          if (motAdr(P['USDC_SPLIT()'], 0) !== bas(a.devWallet) || mot(P['USDC_SPLIT()'], 1) !== BigInt(a.devBps)) return p('the ' + nom + ' port dev split is not the pack\'s');
        }
        f.rolls = Object.freeze({ ...base, rollPort, passPort, rollPrice: String(a.rollPrice), passPrice: String(a.passPrice), passRolls: Number(a.passRolls), passWindowS: Number(a.passWindow),
          prize5Bps: Number(a.prize5Bps), prize4Bps: Number(a.prize4Bps), prize3Bps: Number(a.prize3Bps), prize2Bps: Number(a.prize2Bps), minScore: Number(a.minScore), drawBountyBps: 50 });
      } else {
        if (!eqU('SPIN_PRICE()', a.spinPrice) || !eqU('PRICE_USDC()', a.spinPrice)) return p('SPIN_PRICE() / PRICE_USDC() read on chain is not the pack\'s ' + a.spinPrice);
        if (motAdr(g['USDC_SPLIT()'], 0) !== bas(a.devWallet) || mot(g['USDC_SPLIT()'], 1) !== BigInt(a.devBps)) return p('USDC_SPLIT() is not the pack\'s');
        const t = String(g['shareTable()'] || '');
        if (t.length !== 2 + 16 * 64) return p('shareTable() not read');
        const table = Array.from({ length: 16 }, (_, k) => Number(mot(t, k)));
        if (!Array.isArray(a.shareBps) || a.shareBps.length !== 16 || a.shareBps.some((x, k) => Number(x) !== table[k])) return p('shareTable() is not the pack\'s');
        f.slots = Object.freeze({ ...base, spinPrice: String(a.spinPrice), shareBps: Object.freeze(table) });
      }
    }
    fiches.push(f);
  }
  const j = (x) => JSON.stringify(x);
  for (const f of fiches.slice(1)) if (j(f.rolls) !== j(fiches[0].rolls) || j(f.slots) !== j(fiches[0].slots)) return refus('the two nodes do not give the same records');
  return { ok: true, rolls: fiches[0].rolls, slots: fiches[0].slots };
}

const ENTETE_ROLLS = `/* rolls-v3-deploiement.js — GENERATED by contracts/noter-deploiement-jeux-v3.mjs from the chain (two nodes). DO NOT EDIT BY HAND.
 *   THE RECORD of the deployed BlockRollsV3 (contracts/src/BlockRollsV3.sol, slot 0 of the holders vault V3): paid rolls through the
 *   TBLOCK payment router (ROLL_PORT). The week pass exists in the contract (PASS_PORT) but the app never offers it.
 *   game / codehash / args = the frozen pack (economie-v3-pack-deploiement.js), each one read back on chain; bloc / tx / deployeur = the
 *   CREATE2 deploy tx through the proxy, read with its receipt. The server serves it only once read on chain again (rolls-v3-pay.js
 *   sonderRollsV3). Nothing here signs or sends. */
`;
const ENTETE_SLOTS = `/* slots-v3-deploiement.js — GENERATED by contracts/noter-deploiement-jeux-v3.mjs from the chain (two nodes). DO NOT EDIT BY HAND.
 *   THE RECORD of the deployed BlockSlotsV3 (contracts/src/BlockSlotsV3.sol, slot 1 of the holders vault V3), the slots machine paid
 *   through the TBLOCK payment router. game / codehash / args = the frozen pack (economie-v3-pack-deploiement.js), each one read back on
 *   chain; bloc / tx / deployeur = the CREATE2 deploy tx through the proxy, read with its receipt.
 *   The server still serves it ONLY after reading the contract on chain (code and code hash, ROUTER, PRICE_USDC, USDC_SPLIT, POT_SHARE_BPS,
 *   SETTLE_WINDOW, SWEEP_IDLE and shareTable() equal to this record: spin-actif.js sonderV3). Nothing here signs or sends. */
`;
export const texteFiche = (nom, fiche) => (nom === 'rolls' ? ENTETE_ROLLS + 'export const ROLLS_V3_DEPLOIEMENT = Object.freeze(' : ENTETE_SLOTS + 'export const SLOTS_V3_DEPLOIEMENT = Object.freeze(')
  + JSON.stringify(fiche, null, 2).replace(/"([A-Za-z0-9_]+)":/g, '$1:').replace(/"/g, '\'') + ');\n';

/* ---------------------------------------------------------------- CLI: read two nodes, write (or --check) the two records */
function faireRpc(url) {
  let id = 1;
  return async (method, params) => {
    for (let i = 0; ; i++) {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }) }).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (j && !j.error && 'result' in j) return j.result;
      if (i >= 4) throw new Error(url + ' ' + method + ': ' + JSON.stringify(j && j.error));
      await new Promise((o) => setTimeout(o, 1000 * (i + 1)));
    }
  };
}
async function lireNoeud(url, pack) {
  const rpc = faireRpc(url);
  /* the first block with code: bisection over the last 200 000 blocks — an archive read: publicnode refuses deep history, so the
   *   bisection runs on mainnet.base.org; EACH node then reads the block, the tx and the receipt itself */
  const rpcB = faireRpc(NOEUDS[1]);
  const call = (to, sig) => rpc('eth_call', [{ to, data: selecteur(sig) }, 'latest']);
  const hex = (n) => '0x' + n.toString(16);
  const out = { chaine: parseInt(await rpc('eth_chainId', []), 16) };
  const tete = parseInt(await rpcB('eth_blockNumber', []), 16);
  for (const s of pack.slots) {
    const L = (out[s.nom] = { code: await rpc('eth_getCode', [s.adresse, 'latest']), getters: {} });
    for (const sig of s.nom === 'BlockRollsV3' ? LECTURES_ROLLS : LECTURES_SLOTS) L.getters[sig] = await call(s.adresse, sig);
    if (s.nom === 'BlockRollsV3') {
      L.ports = {};
      for (const [nom, sig] of [['roll', 'ROLL_PORT()'], ['pass', 'PASS_PORT()']]) {
        const port = motAdr(L.getters[sig]); L.ports[nom] = {};
        for (const g of LECTURES_PORT) L.ports[nom][g] = await call(port, g);
      }
    }
    let lo = tete - 200000, hi = tete;
    if ((await rpcB('eth_getCode', [s.adresse, hex(lo)])) !== '0x') throw new Error(s.nom + ': code already present 200 000 blocks ago');
    while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if ((await rpcB('eth_getCode', [s.adresse, hex(m)])) === '0x') lo = m; else hi = m; }
    L.premierBloc = hi;
    const b = await rpc('eth_getBlockByNumber', [hex(hi), true]);
    const want = bas('0x' + String(s.salt).replace(/^0x/, '') + String(s.initcode).replace(/^0x/, ''));
    const tx = (b.transactions || []).find((t) => bas(t.to) === PROXY_CREATE2 && bas(t.input) === want) || null;
    L.tx = tx ? { hash: tx.hash, from: tx.from, to: tx.to, input: tx.input, blockNumber: tx.blockNumber } : null;
    L.recu = tx ? await rpc('eth_getTransactionReceipt', [tx.hash]) : null;
  }
  return out;
}

const ici = path.dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { PACK_V3 } = await import('../economie-v3-pack-deploiement.js');
  const lus = [];
  for (const url of NOEUDS) lus.push(await lireNoeud(url, PACK_V3));
  const r = construireFiches({ pack: PACK_V3, lus });
  if (!r.ok) { console.error('REFUSED: ' + r.pourquoi); process.exit(1); }
  const fR = path.join(ici, '..', 'rolls-v3-deploiement.js'), fS = path.join(ici, '..', 'slots-v3-deploiement.js');
  const tR = texteFiche('rolls', r.rolls), tS = texteFiche('slots', r.slots);
  if (process.argv.includes('--check')) {
    const okR = fs.existsSync(fR) && fs.readFileSync(fR, 'utf8') === tR, okS = fs.readFileSync(fS, 'utf8') === tS;
    console.log('rolls-v3-deploiement.js ' + (okR ? 'EQUAL' : 'DIFFERENT') + ' to the chain; slots-v3-deploiement.js ' + (okS ? 'EQUAL' : 'DIFFERENT'));
    process.exit(okR && okS ? 0 : 1);
  }
  fs.writeFileSync(fR, tR); fs.writeFileSync(fS, tS);
  console.log(JSON.stringify({ rolls: r.rolls, slots: r.slots }, null, 1));
}
