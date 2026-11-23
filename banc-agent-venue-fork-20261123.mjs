/* banc-agent-venue-fork-20261123.mjs — ON A DEDICATED LOCAL FORK (base-anvil), with a THROWAWAY key made in memory (never printed, never
 *   written): (1) an agent's BUY of a TABLE stock whose two venues pass goes to the venue whose round trip is the lowest at its amount,
 *   passes the page's guard in the page's order, is signed and mined; the same stock bought through the request WITHOUT agent=1 (the
 *   fly's, unchanged) stays on its table pool — both are then sold back and the REALISED round trips are compared;
 *   (2) BUY AND HOLD (agent-bloc.js ordreGarde), played with real plans: it buys its budget in chunks, holds whatever the value does
 *   short of the stop, and at the owner's loss limit sells everything and stops.
 * With the repo's own code: the server's verdict (routeAction + coterVenueCL('aero-new') + venuesServies, as serveur-web.js builds it),
 *   the row it serves, the page's perimeter (achetablesMarche, filtreCout), the plan (planRail), the page's guard — fly-guard
 *   checkPlanCalls, agent-bloc.js refusCoutVenue, and refusPlan CUT OUT of agent-page.js and run as it is — and fly-wallet.js signTx.
 * Fork only. Funding the throwaway wallet uses anvil_setBalance and an impersonated USDC holder ON THE FORK. Nothing touches mainnet.
 * Usage: FOUNDRY_BASE=true base-anvil --base --fork-url https://mainnet.base.org --port 9565
 *        FORK=http://127.0.0.1:9565 [SYMS=AAPLc,NVDAc] node banc-agent-venue-fork-20261123.mjs  (output mesures/agent-venue-fork-20261123.json) */
import fs from 'node:fs';
import { strict as assert } from 'node:assert';
import { planRail } from './rails-api.js';
import { routeAction, routeServie } from './actions-chaine.js';
import { coterVenueCL, venuesServies, lireCodeQuoteurNouvelle, overrideQuoteur, ROUTEUR_AERO_NOUVEAU } from './liquidite-actions.js';
import { QUOTEUR_AERODROME_CL } from './rolls-en-action.js';
import { estDeviseConnue } from './pool-sans-hook.js';
import { ACTIONS_COINBASE } from './paires.js';
import { POOLS_ACTIONS_AERODROME, ALLER_RETOUR_REFUSES } from './pools-actions-aerodrome.js';
import { achetablesMarche, filtreCout, COUT_MAX_DEFAUT_BPS, refusCoutVenue, ordreGarde } from './agent-bloc.js';
import { reserveTrade, reserveVolume } from './fly-day.js';
import { checkPlanCalls, KNOWN, exactInputSingleDe, ROUTEUR_AERO_NEUF, exactInputDe, ROUTEUR_AERO_CL } from './fly-guard.js';
import './noble-node-resolve.mjs';
const { newKeyHex, addressOf, signTx } = await import('./fly-wallet.js');
import { DESCRIPTEUR_7030 } from './hook-7030-descripteur.js';
import { FEE_WALLET } from './frais-creation.js';
import { selecteur } from './keccak.js';

const FORK = process.env.FORK || 'http://127.0.0.1:9565';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const PM = '0x498581ff718922c3f8e6a244956af099b2652b2b'; /* Uniswap v4 PoolManager: holds USDC, impersonated on the fork only (as banc-agent-neuve-fork) */
const BUDGET = 400_000_000n;
const low = (x) => String(x).toLowerCase();
let id = 1;
const fork = async (method, params = []) => {
  const r = await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error((j.error.message || 'error') + ' ' + JSON.stringify(j.error.data || ''));
  return j.result;
};
const w = (a) => low(a).slice(2).padStart(64, '0'), n = (x) => BigInt(x).toString(16).padStart(64, '0');
const balance = async (t, a) => BigInt('0x' + String(await fork('eth_call', [{ to: t, data: selecteur('balanceOf(address)') + w(a) }, 'latest'])).slice(2, 66));
const forkTime = async () => parseInt((await fork('eth_getBlockByNumber', ['latest', false])).timestamp, 16) * 1000;
const recu = async (h) => { let r = null; for (let i = 0; i < 240 && !r; i++) { try { r = await fork('eth_getTransactionReceipt', [h]); } catch (_) { r = null; } if (!r) { if (i === 8) await fork('evm_mine'); await new Promise((ok) => setTimeout(ok, 250)); } } assert.ok(r, 'no receipt for ' + h); return r; };

/* ── the page's own code, cut out of agent-page.js and run as it is ── */
const page = fs.readFileSync(new URL('./agent-page.js', import.meta.url), 'utf8');
const srcRefus = page.slice(page.indexOf('function refusPlan('), page.indexOf('/* TBLOCK\'s USD price'));
assert.ok(srcRefus.startsWith('function refusPlan(') && srcRefus.length > 1500, 'refusPlan not found in agent-page.js');
const cst = (re) => { const m = re.exec(page); assert.ok(m, 'constant not found: ' + re); return m[1]; };
const EXTRAS = [cst(/const TBLOCK_HOOK_BASESTONK = '(0x[0-9a-f]{40})'/), cst(/const WTCOIN = '(0x[0-9a-f]{40})'/), low(DESCRIPTEUR_7030.adresse)];
const PERTE_MAX_PCT = Number(cst(/const PERTE_MAX_PCT = (\d+);/)), FRAIS_TBLOCK_BPS = Number(cst(/const FRAIS_TBLOCK_BPS = (\d+);/));
const refusPlan = new Function('KNOWN', 'USDC_BASE', 'FRAIS_TBLOCK_BPS', 'PERTE_MAX_PCT', 'decimalesDe', 'exactInputSingleDe', 'ROUTEUR_AERO_NEUF', 'exactInputDe', 'ROUTEUR_AERO_CL', srcRefus + '; return refusPlan;')(
  KNOWN, USDC, FRAIS_TBLOCK_BPS, PERTE_MAX_PCT, () => 8, exactInputSingleDe, ROUTEUR_AERO_NEUF, exactInputDe, ROUTEUR_AERO_CL);
assert.ok(/mouche: '1', agent: '1' \}\);/.test(page), 'the page no longer asks its plan with mouche=1&agent=1');
assert.ok(page.includes('const no = refusCoutVenue(p.agentVenue, coutMax);'), 'the page no longer holds its cost cap against the venue taken');
/** the page's checks on one plan round, IN THE PAGE'S ORDER (heure()): null = signable, else the reason */
function gardePage(p, { side, de, vers, montant, agent, prix, nowSec, coutMax = COUT_MAX_DEFAUT_BPS }) {
  if (!p || !p.ok) return 'no order (' + String((p && p.etat) || '?') + ': ' + String((p && p.pourquoi) || '') + ')';
  if (!p.resume || String(p.resume.paye) !== montant) return 'the plan does not pay the amount asked';
  const bps = p.resume.fraisBps;
  if (!((typeof bps === 'string' || typeof bps === 'number') && String(bps) === '0')) return 'this route states an interface fee above what the agent accepts';
  const refus = checkPlanCalls({ calls: p.aSigner, fly: agent, pay: de, receive: vers, amount: montant, nowSec, known: { ...KNOWN, extras: EXTRAS } });
  if (refus) return 'the agent refused to sign: ' + refus.why;
  if (side === 'buy' && p.agentVenue !== undefined && p.agentVenue !== null) { const no = refusCoutVenue(p.agentVenue, coutMax); if (no) return 'not signed — ' + no; }
  if (p.etat !== 'APPROBATIONS') { const no = refusPlan(p, { side, montant, prix, jeton: side === 'buy' ? vers : de, tblock: false, agent, nowSec }); if (no) return 'not signed — ' + no; }
  return null;
}
const venueDe = (p) => { const tos = (p.aSigner || []).map((c) => low(c.to)); return tos.includes(ROUTEUR_AERO_NEUF) ? 'aero-new' : tos.includes(ROUTEUR_AERO_CL) ? 'table' : '?'; };

const out = { lu: new Date().toISOString(), cas: [] };
const info = await fork('anvil_nodeInfo');
assert.ok(info && info.forkConfig, 'FORK is not an anvil fork');
assert.equal(await fork('eth_chainId'), '0x2105');
out.fork = { url: FORK, forkBlock: Number(info.forkConfig.forkBlockNumber) };
console.log('fork', FORK, '· forked at block', out.fork.forkBlock);
const codeQ = await lireCodeQuoteurNouvelle(fork);
assert.ok(codeQ, 'patched quoter code not built');
const appel = (to, data) => fork('eth_call', [{ to, data }, 'latest']);
const appelDevis = (to, data) => (low(to) === low(QUOTEUR_AERODROME_CL) ? fork('eth_call', [{ to, data }, 'latest', overrideQuoteur(codeQ)]) : appel(to, data));
const table = new Set([...POOLS_ACTIONS_AERODROME.keys()].map(low)), refuses = new Set([...ALLER_RETOUR_REFUSES.keys()].map(low));
const tableAgent = new Set([...table].filter((a) => !refuses.has(a))), registre = new Set(ACTIONS_COINBASE.map((a) => low(a.adr)));

/** the server's verdict of one stock at the fork head, built the way serveur-web.js builds what it serves, and the row it serves */
async function verdictServeur(adr) {
  const cachePools = new Map();
  const v = await routeAction({ appel, adr, cachePools });
  if (v.etat !== 'OK') return { servi: null, pourquoi: 'route not read: ' + (v.pourquoi || v.etat) };
  const servi = routeServie(v);
  const cN = await coterVenueCL({ appel, appelDevis, venue: 'aero-new', adr, cachePools });
  if (cN.etat === 'OK') Object.assign(servi, venuesServies({ route: servi, coteNeuve: cN, admise: estDeviseConnue(adr) }));
  const vn = servi.venues && servi.venues['aero-new'];
  const lu = (x) => x !== null && x !== undefined && Number.isFinite(Number(x));
  const ligne = { adr, table: table.has(adr), route: servi.achetable ? 'ACHETABLE' : servi.code, meilleure: servi.meilleure === 'aero-new' ? 'aero-new' : null,
    perteBps: servi.perteBps !== undefined ? servi.perteBps : null, perteNeuveBps: servi.meilleure === 'aero-new' && vn && lu(vn.perteBps) ? Number(vn.perteBps) : null,
    neuvePasseBps: vn && vn.passe === true && lu(vn.perteBps) ? Number(vn.perteBps) : null };
  return { servi, ligne, vn };
}

const key = newKeyHex(), AGENT = low(addressOf(key)); /* a throwaway key, in memory only */
async function signerEtEnvoyer(c) {
  const [nonce, blk, gas] = await Promise.all([fork('eth_getTransactionCount', [AGENT, 'pending']), fork('eth_getBlockByNumber', ['latest', false]),
    fork('eth_estimateGas', [{ from: AGENT, to: c.to, data: c.data, value: '0x0' }])]);
  const prio = 1000000n, maxFee = BigInt(blk.baseFeePerGas) * 2n + prio;
  const s = signTx({ chainId: 8453, nonce: BigInt(nonce), maxPriorityFeePerGas: prio, maxFeePerGas: maxFee, gas: BigInt(gas) * 13n / 10n, to: c.to, value: 0n, data: c.data || '0x' }, key);
  const h = await fork('eth_sendRawTransaction', [s.raw]);
  assert.equal(low(h), low(s.hash), 'the node answered another hash');
  const r = await recu(h);
  const tx = await fork('eth_getTransactionByHash', [h]);
  assert.equal(low(tx.from), AGENT, 'the transaction was not sent by the agent wallet'); /* an event is not a transaction: the sender is read */
  return r;
}
/** the page's rounds: plan, guard, sign each call; again while the plan asks approvals (3 rounds at most). `agent: false` = the fly's request */
async function echanger({ side, stock, montant, prix, servi, agent = true }) {
  const de = side === 'buy' ? USDC : stock, vers = side === 'buy' ? stock : USDC, etapes = [];
  const demander = async () => JSON.parse(JSON.stringify(await planRail({ de, vers, montant, compte: AGENT, mouche: true, ...(agent ? { agent: true } : {}) },
    { rpc: fork, chaine: 8453, maintenant: await forkTime(), venueAction: () => servi })));
  let p = await demander(), dernier = null;
  for (let round = 0; round < 3; round++) {
    etapes.push(p.etat);
    const refus = gardePage(p, { side, de, vers, montant, agent: AGENT, prix, nowSec: Math.floor((await forkTime()) / 1000) });
    assert.equal(refus, null, side + ' round ' + round + ': the page\'s guard refused: ' + refus);
    for (const c of p.aSigner) { assert.equal(BigInt(c.value || '0x0'), 0n); const r = await signerEtEnvoyer(c); assert.equal(r.status, '0x1', side + ': a call reverted: ' + r.transactionHash); }
    if (p.etat !== 'APPROBATIONS') { dernier = p; break; }
    p = await demander();
  }
  assert.ok(dernier, side + ': still asking for approvals after 3 rounds');
  return { p: dernier, etapes };
}
/** buy `montant` then sell everything back, with or without agent=1 -> the venues taken and the REALISED round trip in bps */
async function allerRetour({ c, montant, prix, agent }) {
  const u0 = await balance(USDC, AGENT), f0 = await balance(USDC, FEE_WALLET), f0s = await balance(c.adr, FEE_WALLET);
  const achat = await echanger({ side: 'buy', stock: c.adr, montant: String(montant), prix, servi: c.servi, agent });
  const tenu = await balance(c.adr, AGENT);
  assert.equal(u0 - (await balance(USDC, AGENT)), montant, 'paid'); assert.ok(tenu >= BigInt(achat.p.resume.recoitAuMoins) && tenu > 0n, 'received less than the minimum');
  const vente = await echanger({ side: 'sell', stock: c.adr, montant: String(tenu), prix, servi: c.servi, agent });
  const u1 = await balance(USDC, AGENT);
  assert.equal(await balance(c.adr, AGENT), 0n, 'stock left');
  assert.equal((await balance(USDC, FEE_WALLET)) - f0, 0n, 'a fee went out in USDC'); assert.equal((await balance(c.adr, FEE_WALLET)) - f0s, 0n, 'a fee went out in stock');
  return { achat: { venue: venueDe(achat.p), via: achat.p.via, etapes: achat.etapes.join('>'), agentVenue: achat.p.agentVenue || null, fraisBps: achat.p.resume.fraisBps },
    vente: { venue: venueDe(vente.p), via: vente.p.via, etapes: vente.etapes.join('>'), fraisBps: vente.p.resume.fraisBps }, realiseBps: Number(((u0 - u1) * 1000000n) / montant) / 100 };
}

const demandes = (process.env.SYMS || 'AAPLc,NVDAc').split(',').map((s) => s.trim()).filter(Boolean);
const snap0 = await fork('evm_snapshot');
try {
  await fork('anvil_setBalance', [AGENT, '0x2386f26fc10000']); /* 0.01 ETH of gas, on the fork */
  await fork('anvil_impersonateAccount', [PM]); await fork('anvil_setBalance', [PM, '0x8ac7230489e80000']);
  assert.equal((await recu(await fork('eth_sendTransaction', [{ from: PM, to: USDC, data: selecteur('transfer(address,uint256)') + w(AGENT) + n(BUDGET), value: '0x0', gas: '0x7a1200' }]))).status, '0x1');
  await fork('anvil_stopImpersonatingAccount', [PM]);
  assert.equal(await balance(USDC, AGENT), BUDGET);
  console.log('agent wallet (throwaway, fork only):', AGENT, '· funded', Number(BUDGET) / 1e6, 'USDC + gas on the fork');

  let pourGarde = null;
  for (const sym of demandes) {
    const adr = low([...POOLS_ACTIONS_AERODROME].find(([, v]) => v.symbole === sym)?.[0] || '');
    if (!table.has(adr)) { console.log('\n— ' + sym + ': not a stock of the pool table (not run)'); out.cas.push({ sym, run: false }); continue; }
    const c = { sym, adr, ...(await verdictServeur(adr)) };
    if (!c.servi || !(c.servi.achetable === true && c.vn && c.vn.passe === true)) { console.log('\n— ' + sym + ': its two venues do not both pass at this fork block (not run)'); out.cas.push({ sym, run: false, ligne: c.ligne || null }); continue; }
    console.log('\n— ' + sym + ' ' + adr + ' · served: table ACHETABLE (round trip ' + c.ligne.perteBps + ' bps at $10) · newer factory PASS (' + c.ligne.neuvePasseBps + ' bps at $10)');
    assert.equal(Number(BigInt(await appel(adr, selecteur('decimals()')))), 8, sym + ' decimals');
    /* the page's perimeter: via the table pool, the cost cap judged on the LOWER figure */
    const achats = achetablesMarche([c.ligne], { table: tableAgent, registre }), a = achats.get(adr);
    assert.ok(a && a.via === 'table' && a.coutBps === Math.min(Number(c.ligne.perteBps), c.ligne.neuvePasseBps) && a.coutTableBps === Number(c.ligne.perteBps), 'the page\'s perimeter: ' + JSON.stringify(a));
    assert.ok(filtreCout(achats, COUT_MAX_DEFAUT_BPS).ok.has(adr), sym + ' is above the default cost cap');
    console.log('  page: buyable, cost cap judged on', a.coutBps, 'bps (the cheaper venue at $10:', a.moinsCher + '; its table pool:', a.coutTableBps, 'bps)');
    const prix = 10 / (Number(c.vn.achat) / 1e8);
    const cas = { sym, adr, run: true, ligne: c.ligne, page: a, tailles: [] };
    for (const usd of [10, 100]) {
      const montant = BigInt(usd) * 1000000n;
      /* each on its own snapshot: the same pools, the same state */
      let s = await fork('evm_snapshot'); const agent = await allerRetour({ c, montant, prix, agent: true }); await fork('evm_revert', [s]);
      /* the request without agent=1 stays on the table pool — which may REFUSE this amount (seen: NVDAc at $100): then it is said, not hidden */
      s = await fork('evm_snapshot'); let mouche = null, moucheRefus = null;
      try { mouche = await allerRetour({ c, montant, prix, agent: false }); } catch (e) { moucheRefus = String(e.message).split('\n')[0].slice(0, 160); }
      await fork('evm_revert', [s]);
      const v = agent.achat.agentVenue;
      if (!mouche) {
        assert.ok(/the page's guard refused: no order \(REFUSE/.test(moucheRefus), 'the request without agent=1 failed for another reason: ' + moucheRefus);
        assert.equal(agent.achat.venue, 'aero-new');
        console.log('  $' + usd + ' · agent=1: BUY on ' + agent.achat.venue + ' (' + agent.achat.etapes + '; quoted round trips ' + JSON.stringify(v.allerRetourBps) + ', ' + v.raison + '), SELL on ' + agent.vente.venue
          + ' -> realised round trip ' + agent.realiseBps + ' bps · without agent=1: the table pool REFUSES this amount (' + moucheRefus.replace(/^.*no order /, '') + ')');
        cas.tailles.push({ usd, agent, sansAgent: { refuse: moucheRefus } });
        continue;
      }
      assert.ok(v && (v.choisie === 'aero-new' || v.choisie === 'aero-old'), 'the agent plan does not say what it measured');
      assert.equal(agent.achat.venue, v.choisie === 'aero-new' ? 'aero-new' : 'table', 'the swap is not on the venue the plan chose');
      if (v.choisie === 'aero-new') assert.ok(v.allerRetourBps['aero-new'] < v.allerRetourBps['aero-old'], 'the newer factory was taken without being cheaper');
      assert.equal(mouche.achat.venue, 'table', 'the fly\'s buy left the table pool'); assert.equal(mouche.achat.agentVenue, null, 'the fly\'s plan carries a venue measure');
      assert.equal(String(agent.achat.fraisBps), '0'); assert.equal(String(agent.vente.fraisBps), '0');
      console.log('  $' + usd + ' · agent=1: BUY on ' + agent.achat.venue + ' (' + agent.achat.etapes + '; quoted round trips ' + JSON.stringify(v.allerRetourBps) + ', ' + v.raison + '), SELL on ' + agent.vente.venue
        + ' -> realised round trip ' + agent.realiseBps + ' bps · without agent=1: BUY on ' + mouche.achat.venue + ', SELL on ' + mouche.vente.venue + ' -> ' + mouche.realiseBps + ' bps');
      cas.tailles.push({ usd, agent, sansAgent: mouche });
    }
    out.cas.push(cas);
    if (!pourGarde) pourGarde = { c, prix };
  }

  /* ── BUY AND HOLD, with real plans: $10, $4 a trade ── */
  if (pourGarde) {
    const { c, prix } = pourGarde, s = await fork('evm_snapshot');
    const caps = { parTrade: 4, tradesParJour: 10, volume24h: 100, stopPertePct: 15 }, budget = 10;
    /* the wallet holds more than this budget on the fork: the rule is given the budget it was "funded" with */
    let reste = budget, couts = {}, jour = {}, sortie = null, finis = []; const u0 = await balance(USDC, AGENT), dits = [], trades = [];
    const tenues = async () => { const q = Number(await balance(c.adr, AGENT)) / 1e8; return q > 0 ? { [c.adr]: q } : {}; };
    /* `f`: the market price the rule is GIVEN, as a factor of the price it paid (the pools of the fork do not move by themselves);
     *   the swaps themselves run at the fork's own prices */
    const decider = async (f = 1) => {
      const now = await forkTime(), today = new Date(now).toISOString().slice(0, 10), t = await tenues();
      const moyen = t[c.adr] ? (couts[c.adr] || 0) / t[c.adr] : prix, px = moyen * f, valeur = reste + (t[c.adr] || 0) * px;
      const r = ordreGarde({ cibles: [c.adr], stocks: new Set([c.adr]), tenues: t, couts, usdc: reste, jour, maintenant: now, today, caps, base: budget, valeur, sortie, finis, prix: { [c.adr]: px }, noms: { [c.adr]: c.sym } });
      sortie = r.sortie || null; finis = r.finis || finis; dits.push(r.pourquoi);
      if (r.ordre) {
        const montant = r.ordre.side === 'buy' ? String(Math.round(r.ordre.usdc * 1e6)) : String(await balance(c.adr, AGENT));
        const avant = await balance(USDC, AGENT);
        const e = await echanger({ side: r.ordre.side, stock: c.adr, montant, prix, servi: c.servi });
        const apres = await balance(USDC, AGENT);
        jour = reserveVolume(reserveTrade(jour, today), now, r.ordre.side === 'buy' ? r.ordre.usdc : Number(apres - avant) / 1e6);
        if (r.ordre.side === 'buy') { reste -= r.ordre.usdc; couts[c.adr] = (couts[c.adr] || 0) + r.ordre.usdc; } else { reste += Number(apres - avant) / 1e6; delete couts[c.adr]; }
        trades.push({ side: r.ordre.side, usdc: r.ordre.side === 'buy' ? r.ordre.usdc : Number(apres - avant) / 1e6, venue: venueDe(e.p) });
      }
      return r;
    };
    for (let k = 0; k < 3; k++) await decider();
    assert.deepEqual(trades.map((x) => [x.side, x.usdc]), [['buy', 4], ['buy', 4], ['buy', 2]], 'it did not buy its budget in chunks: ' + JSON.stringify(trades));
    assert.equal(u0 - (await balance(USDC, AGENT)), 10_000_000n, 'it did not spend exactly its budget');
    /* it holds between its two sell orders (the panel's proposals: -8 % and +15 % from the price it paid): the price paid, +14.9 %, -7.9 % — no order */
    for (const f of [1, 1.149, 0.921]) { const r = await decider(f); assert.equal(r.ordre, null, 'it traded while holding (price x' + f + '): ' + r.pourquoi); assert.ok(/^holds /.test(r.pourquoi) && /it sells at -8 % \(your sell-loss\) or \+15 % \(your take-profit\), then does not buy again$/.test(r.pourquoi), r.pourquoi); }
    assert.equal(trades.length, 3);
    /* its sell-loss: an actual SALE, mined */
    const rVente = await decider(0.919);
    assert.ok(rVente.ordre && rVente.ordre.side === 'sell' && /^sold .* at -8\.1 % \(your sell-loss\): back to USDC, it does not buy again until you press Start$/.test(rVente.pourquoi), 'the sell-loss did not sell: ' + rVente.pourquoi);
    assert.equal(await balance(c.adr, AGENT), 0n, 'stock left after the sell-loss sale');
    /* one cycle: the USDC is back, the price is back, and nothing is bought — it stops */
    const rFin = await decider(1);
    assert.ok(rFin.stop === true && rFin.ordre === null && trades.length === 4, 'it did not stop after its sale: ' + rFin.pourquoi);
    console.log('\n— Buy and hold on ' + c.sym + ' ($10, $4 a trade): ' + trades.map((x) => x.side.toUpperCase() + ' ' + x.usdc.toFixed(2) + ' on ' + x.venue).join(' · '));
    for (const d of dits) console.log('     ' + d);
    out.garde = { sym: c.sym, trades, dits };
    await fork('evm_revert', [s]);
  }
} finally {
  out.revert = await fork('evm_revert', [snap0]);
}
fs.mkdirSync('mesures', { recursive: true });
fs.writeFileSync('mesures/agent-venue-fork-20261123.json', JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? String(v) : v), 1));
console.log('\ndone ·', out.cas.filter((c) => c.run).length, 'stock(s) run · every transaction status 0x1 · evm_revert', out.revert);
