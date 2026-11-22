/* banc-agent-neuve-fork-20261122.mjs — AN AGENT WALLET BUYS THEN SELLS A STOCK THAT IS BUYABLE ONLY THROUGH THE NEWER AERODROME FACTORY,
 *   on a DEDICATED local fork (base-anvil), with a THROWAWAY key made in memory by fly-wallet.js (never printed, never written).
 * What is exercised, end to end, with the repo's own code:
 *   1. the server's verdict of the stock at the fork head — routeAction (the app's own router) + coterVenueCL('aero-new') + venuesServies,
 *      exactly as serveur-web.js builds what it serves — and the `actionsChaine.liste` row it would serve;
 *   2. the page's perimeter on that row: agent-bloc.js achetablesMarche (the Market's own verdict) and filtreCout (the owner's cost cap) —
 *      and the OLD agent rule (`route === 'ACHETABLE' && table === true`) on the same row, which must say NO (that is the stock's point);
 *   3. the plan the agent page asks: planRail({ mouche: true, agent: true }) — the calldata the page signs is this plan's, byte for byte
 *      (it goes through JSON, as the server sends it);
 *   4. THE PAGE'S GUARD, in the page's order: amount paid, interface fee exactly "0", fly-guard checkPlanCalls with the page's closed
 *      list, then the page's OWN refusPlan — its source is cut out of agent-page.js and run as it is;
 *   5. each call signed by the throwaway key (fly-wallet.js signTx, the page's signer) and sent RAW to the fork: receipt status 0x1;
 *   6. controls: the same plan with one field tampered is refused by the guard; the request without `agent` (the fly's) is not routed
 *      through the newer factory for a table stock.
 * Fork only. Funding the throwaway wallet uses anvil_setBalance and an impersonated USDC holder ON THE FORK. Nothing touches mainnet.
 * Usage: FOUNDRY_BASE=true base-anvil --base --fork-url https://mainnet.base.org --port 9887
 *        FORK=http://127.0.0.1:9887 [SYMS=HIMSc,NFLXc] node banc-agent-neuve-fork-20261122.mjs   (output mesures/agent-neuve-fork-20261122.json) */
import fs from 'node:fs';
import { strict as assert } from 'node:assert';
import { planRail } from './rails-api.js';
import { routeAction, routeServie } from './actions-chaine.js';
import { coterVenueCL, venuesServies, lireCodeQuoteurNouvelle, overrideQuoteur, ROUTEUR_AERO_NOUVEAU } from './liquidite-actions.js';
import { QUOTEUR_AERODROME_CL } from './rolls-en-action.js';
import { estDeviseConnue } from './pool-sans-hook.js';
import { ACTIONS_COINBASE } from './paires.js';
import { POOLS_ACTIONS_AERODROME, ALLER_RETOUR_REFUSES } from './pools-actions-aerodrome.js';
import { achetablesMarche, filtreCout, COUT_MAX_DEFAUT_BPS } from './agent-bloc.js';
import { checkPlanCalls, KNOWN, exactInputSingleDe, ROUTEUR_AERO_NEUF } from './fly-guard.js';
import './noble-node-resolve.mjs';
/* dynamic: the @noble resolve hook must be registered before fly-wallet.js is linked (as banc-fly-wallet-fork does) */
const { newKeyHex, addressOf, signTx } = await import('./fly-wallet.js');
import { DESCRIPTEUR_7030 } from './hook-7030-descripteur.js';
import { FEE_WALLET } from './frais-creation.js';
import { selecteur } from './keccak.js';

const FORK = process.env.FORK || 'http://127.0.0.1:9887';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const PM = '0x498581ff718922c3f8e6a244956af099b2652b2b'; /* Uniswap v4 PoolManager: holds USDC, impersonated on the fork only */
const BUDGET = 20_000_000n, ACHAT = 5_000_000n;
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
const envoyerImpersonne = async (from, c) => recu(await fork('eth_sendTransaction', [{ from, to: c.to, data: c.data, value: c.value || '0x0', gas: '0x7a1200' }]));

/* ── the page's own code, cut out of agent-page.js and run as it is ── */
const page = fs.readFileSync(new URL('./agent-page.js', import.meta.url), 'utf8');
const srcRefus = page.slice(page.indexOf('function refusPlan('), page.indexOf('/* TBLOCK\'s USD price'));
assert.ok(srcRefus.startsWith('function refusPlan(') && srcRefus.length > 1500, 'refusPlan not found in agent-page.js');
const cst = (re) => { const m = re.exec(page); assert.ok(m, 'constant not found: ' + re); return m[1]; };
const EXTRAS = [cst(/const TBLOCK_HOOK_BASESTONK = '(0x[0-9a-f]{40})'/), cst(/const WTCOIN = '(0x[0-9a-f]{40})'/), low(DESCRIPTEUR_7030.adresse)];
const PERTE_MAX_PCT = Number(cst(/const PERTE_MAX_PCT = (\d+);/)), FRAIS_TBLOCK_BPS = Number(cst(/const FRAIS_TBLOCK_BPS = (\d+);/));
const refusPlan = new Function('KNOWN', 'USDC_BASE', 'FRAIS_TBLOCK_BPS', 'PERTE_MAX_PCT', 'decimalesDe', 'exactInputSingleDe', 'ROUTEUR_AERO_NEUF', srcRefus + '; return refusPlan;')(
  KNOWN, USDC, FRAIS_TBLOCK_BPS, PERTE_MAX_PCT, () => 8, exactInputSingleDe, ROUTEUR_AERO_NEUF);
assert.ok(/mouche: '1', agent: '1' \}\);/.test(page), 'the page no longer asks its plan with mouche=1&agent=1');
/** the page's checks on one plan round, IN THE PAGE'S ORDER (heure()): null = signable, else the reason */
function gardePage(p, { side, de, vers, montant, agent, prix, nowSec }) {
  if (!p || !p.ok) return 'no order (' + String((p && p.etat) || '?') + ': ' + String((p && p.pourquoi) || '') + ')';
  if (!p.resume || String(p.resume.paye) !== montant) return 'the plan does not pay the amount asked';
  const bps = p.resume.fraisBps;
  if (!((typeof bps === 'string' || typeof bps === 'number') && String(bps) === '0')) return 'this route states an interface fee above what the agent accepts';
  const refus = checkPlanCalls({ calls: p.aSigner, fly: agent, pay: de, receive: vers, amount: montant, nowSec, known: { ...KNOWN, extras: EXTRAS } });
  if (refus) return 'the agent refused to sign: ' + refus.why;
  if (p.etat !== 'APPROBATIONS') { const no = refusPlan(p, { side, montant, prix, jeton: side === 'buy' ? vers : de, tblock: false, agent, nowSec }); if (no) return 'not signed — ' + no; }
  return null;
}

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

/** the server's verdict of one stock at the fork head, built the way serveur-web.js builds what it serves */
async function verdictServeur(adr) {
  const cachePools = new Map();
  const v = await routeAction({ appel, adr, cachePools });
  if (v.etat !== 'OK') return { servi: null, pourquoi: 'route not read: ' + (v.pourquoi || v.etat) };
  const servi = routeServie(v);
  const cN = await coterVenueCL({ appel, appelDevis, venue: 'aero-new', adr, cachePools });
  if (cN.etat === 'OK') Object.assign(servi, venuesServies({ route: servi, coteNeuve: cN, admise: estDeviseConnue(adr) }));
  const vn = servi.venues && servi.venues['aero-new'];
  /* the row of /api/trending's actionsChaine.liste (serveur-web.js), the fields the agent page reads */
  const ligne = { adr, table: table.has(adr), route: servi.achetable ? 'ACHETABLE' : servi.code, meilleure: servi.meilleure === 'aero-new' ? 'aero-new' : null,
    perteBps: servi.perteBps !== undefined ? servi.perteBps : null, perteNeuveBps: servi.meilleure === 'aero-new' && vn && vn.perteBps !== null && Number.isFinite(Number(vn.perteBps)) ? Number(vn.perteBps) : null };
  return { servi, ligne, vn };
}

const demandes = (process.env.SYMS || 'HIMSc,LITEc,CRWVc,ANTc,NFLXc,AMDc,AVGOc,ORCLc,HOODc,LLYc,TTWOc,BEc,MUc,PLTRc').split(',').map((s) => s.trim()).filter(Boolean);
/* two cases wanted: a stock OUTSIDE the pool table, and a TABLE stock whose table pool does not pass — both buyable only through the newer factory */
const choisis = { horsTable: null, tableQuiEchoue: null };
for (const sym of demandes) {
  if (choisis.horsTable && choisis.tableQuiEchoue) break;
  const st = ACTIONS_COINBASE.find((s) => s.symbole === sym); if (!st) { console.log('  ' + sym + ': not in the app\'s stock list'); continue; }
  const adr = low(st.adr), sorte = table.has(adr) ? 'tableQuiEchoue' : 'horsTable';
  if (choisis[sorte]) continue;
  let v; try { v = await verdictServeur(adr); } catch (e) { console.log('  ' + sym + ': not read (' + String(e.message).slice(0, 80) + ')'); continue; }
  if (!v.servi) { console.log('  ' + sym + ': ' + v.pourquoi); continue; }
  const ancienne = v.ligne.route === 'ACHETABLE' && v.ligne.table === true;
  console.log('  ' + sym + (table.has(adr) ? ' (table)' : ' (not in the table)') + ': app router ' + v.ligne.route + ' · newer factory ' + (v.vn ? (v.vn.passe ? 'PASS' : v.vn.code) : 'not read') + ' · venue served ' + (v.ligne.meilleure || 'none')
    + ' · old agent rule ' + (ancienne ? 'buyable' : 'NOT buyable'));
  if (v.ligne.meilleure === 'aero-new' && !ancienne) choisis[sorte] = { sym, adr, ...v };
}
assert.ok(choisis.horsTable || choisis.tableQuiEchoue, 'no stock buyable only through the newer factory at this fork block among: ' + demandes.join(', '));

const key = newKeyHex(), AGENT = low(addressOf(key)); /* a throwaway key, in memory only */
const snap = await fork('evm_snapshot');
try {
  await fork('anvil_setBalance', [AGENT, '0x2386f26fc10000']); /* 0.01 ETH of gas, on the fork */
  await fork('anvil_impersonateAccount', [PM]); await fork('anvil_setBalance', [PM, '0x8ac7230489e80000']);
  assert.equal((await envoyerImpersonne(PM, { to: USDC, data: selecteur('transfer(address,uint256)') + w(AGENT) + n(BUDGET) })).status, '0x1');
  await fork('anvil_stopImpersonatingAccount', [PM]);
  assert.equal(await balance(USDC, AGENT), BUDGET);
  assert.equal(await fork('eth_getCode', [AGENT, 'latest']), '0x', 'the agent wallet is a plain account');
  console.log('agent wallet (throwaway, fork only):', AGENT, '· funded 20 USDC + gas on the fork');

  /** one call signed by the agent's key with the page's signer, sent RAW; returns its receipt */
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
  /** the page's rounds: plan, guard, sign each call; again while the plan asks approvals (3 rounds at most) */
  async function echanger({ side, stock, montant, prix, servi }) {
    const de = side === 'buy' ? USDC : stock, vers = side === 'buy' ? stock : USDC, txs = [], etapes = [];
    const demander = async () => JSON.parse(JSON.stringify(await planRail({ de, vers, montant, compte: AGENT, mouche: true, agent: true },
      { rpc: fork, chaine: 8453, maintenant: await forkTime(), venueAction: () => servi })));
    let p = await demander(), dernier = null;
    for (let round = 0; round < 3; round++) {
      etapes.push(p.etat);
      const refus = gardePage(p, { side, de, vers, montant, agent: AGENT, prix, nowSec: Math.floor((await forkTime()) / 1000) });
      assert.equal(refus, null, side + ' round ' + round + ': the page\'s guard refused: ' + refus);
      for (const c of p.aSigner) { assert.equal(BigInt(c.value || '0x0'), 0n); const r = await signerEtEnvoyer(c); assert.equal(r.status, '0x1', side + ': a call reverted: ' + r.transactionHash); txs.push({ nom: String(c.nom || c.role || 'call').slice(0, 60), to: low(c.to), hash: r.transactionHash, status: r.status, gas: parseInt(r.gasUsed, 16), swap: p.etat !== 'APPROBATIONS' }); }
      if (p.etat !== 'APPROBATIONS') { dernier = p; break; }
      p = await demander();
    }
    assert.ok(dernier, side + ': still asking for approvals after 3 rounds');
    return { p: dernier, txs, etapes };
  }

  for (const [sorte, c] of Object.entries(choisis)) {
    if (!c) { console.log('\n— case "' + sorte + '": no such stock at this fork block among the candidates (not run)'); out.cas.push({ sorte, run: false }); continue; }
    console.log('\n— case "' + sorte + '": ' + c.sym + ' ' + c.adr);
    const dec = Number(BigInt(await appel(c.adr, selecteur('decimals()'))));
    assert.equal(dec, 8, c.sym + ' decimals');
    /* 2. the page's perimeter */
    const achats = achetablesMarche([c.ligne], { table: tableAgent, registre });
    assert.deepEqual(achats.get(c.adr) && achats.get(c.adr).via, 'aero-new', 'the page does not see ' + c.sym + ' as buyable through the newer factory');
    assert.ok(!(c.ligne.route === 'ACHETABLE' && c.ligne.table === true), 'the old rule already bought it: not the case this bench is about');
    const { ok: abordables, trop } = filtreCout(achats, COUT_MAX_DEFAUT_BPS);
    assert.ok(abordables.has(c.adr), c.sym + ' is above the default cost cap: ' + JSON.stringify([...trop]));
    console.log('  page: buyable via', achats.get(c.adr).via, '· measured round trip', achats.get(c.adr).coutBps, 'bps (cap', COUT_MAX_DEFAUT_BPS + ') · old rule: not buyable');
    /* the market price the page would hold: here the pool's own $10 quote (the page reads the Market row's price) */
    const prix = 10 / (Number(c.vn.achat) / 10 ** dec);
    /* 6a. control BEFORE anything is sent: the fly's request (mouche alone) is not taken through the newer factory for a table stock, and
     *   outside the table it carries the app's 0.10 % fee, which the page's fee check refuses */
    const pFly = JSON.parse(JSON.stringify(await planRail({ de: USDC, vers: c.adr, montant: String(ACHAT), compte: AGENT, mouche: true }, { rpc: fork, chaine: 8453, maintenant: await forkTime(), venueAction: () => c.servi })));
    if (table.has(c.adr)) assert.notEqual(pFly.via, 'planVenueNeuve', 'the fly\'s plan changed route');
    else assert.ok(pFly.via === 'planVenueNeuve' && String(pFly.resume.fraisBps) === '10' && /interface fee/.test(gardePage(pFly, { side: 'buy', de: USDC, vers: c.adr, montant: String(ACHAT), agent: AGENT, prix, nowSec: Math.floor((await forkTime()) / 1000) }) || ''), 'without agent=1 the plan should keep the 0.10 % fee and be refused by the page');
    console.log('  control: without agent=1 ->', pFly.etat, 'via', pFly.via, '· fee', pFly.resume ? pFly.resume.fraisBps : '-', 'bps', table.has(c.adr) ? '(the table pool, as before)' : '(refused by the page\'s fee check)');

    /* 3-5. BUY */
    const u0 = await balance(USDC, AGENT), s0 = await balance(c.adr, AGENT), f0u = await balance(USDC, FEE_WALLET), f0s = await balance(c.adr, FEE_WALLET);
    const achat = await echanger({ side: 'buy', stock: c.adr, montant: String(ACHAT), prix, servi: c.servi });
    const x = exactInputSingleDe(achat.p.aSigner[achat.p.aSigner.length - 1].data);
    assert.equal(achat.p.via, 'planVenueNeuve'); assert.equal(low(achat.p.aSigner[0].to), ROUTEUR_AERO_NOUVEAU); assert.equal(String(achat.p.resume.fraisBps), '0');
    assert.ok(x && x.recipient === AGENT && x.amountIn === ACHAT && String(x.amountOutMinimum) === String(achat.p.resume.recoitAuMoins) && low(x.tokenIn) === USDC && low(x.tokenOut) === c.adr);
    const paye = u0 - (await balance(USDC, AGENT)), recuStock = (await balance(c.adr, AGENT)) - s0;
    assert.equal(paye, ACHAT, 'paid'); assert.ok(recuStock >= BigInt(achat.p.resume.recoitAuMoins) && recuStock > 0n, 'received less than the minimum');
    assert.equal((await balance(USDC, FEE_WALLET)) - f0u, 0n, 'a fee went out in USDC'); assert.equal((await balance(c.adr, FEE_WALLET)) - f0s, 0n, 'a fee went out in stock');
    console.log('  BUY ', achat.etapes.join('>'), '· paid', (Number(paye) / 1e6).toFixed(2), 'USDC · received', (Number(recuStock) / 1e8).toFixed(8), c.sym, '(min', (Number(achat.p.resume.recoitAuMoins) / 1e8).toFixed(8) + ') · fee wallet +0');
    for (const t of achat.txs) console.log('       ' + (t.swap ? 'swap   ' : 'approve') + ' ' + t.hash + ' status ' + t.status + ' gas ' + t.gas + ' to ' + t.to);

    /* 6b. control: the SAME kind of plan, one field tampered, is refused by the page's guard (nothing is sent) */
    const pSain = JSON.parse(JSON.stringify(achat.p)), dernierAppel = pSain.aSigner[pSain.aSigner.length - 1];
    const ctxG = { side: 'buy', de: USDC, vers: c.adr, montant: String(ACHAT), agent: AGENT, prix, nowSec: Math.floor((await forkTime()) / 1000) };
    const avec = (data, resume = {}) => ({ ...pSain, resume: { ...pSain.resume, ...resume }, aSigner: [...pSain.aSigner.slice(0, -1), { ...dernierAppel, data }] });
    const voleur = '0x' + '5a'.repeat(20), d0 = dernierAppel.data;
    const controles = {
      sain: gardePage(pSain, ctxG),
      autreDestinataire: gardePage(avec(d0.replace(AGENT.slice(2), voleur.slice(2))), ctxG),
      minimumAbaisse: gardePage(avec(d0.slice(0, 10 + 64 * 6) + n(1n) + d0.slice(10 + 64 * 7)), ctxG),
      minimumAbaisseEtResume: gardePage(avec(d0.slice(0, 10 + 64 * 6) + n(1n) + d0.slice(10 + 64 * 7), { recoitAuMoins: '1' }), ctxG),
      fraisAnnonce: gardePage({ ...pSain, resume: { ...pSain.resume, fraisBps: '10' } }, ctxG),
      autreRouteur: gardePage({ ...pSain, aSigner: [{ ...dernierAppel, to: voleur }] }, ctxG),
      transfertAjoute: gardePage({ ...pSain, aSigner: [...pSain.aSigner, { to: USDC, data: selecteur('transfer(address,uint256)') + w(voleur) + n(1000n), value: '0x0' }] }, ctxG),
    };
    assert.equal(controles.sain, null, 'the untampered plan must pass the guard');
    for (const k of Object.keys(controles).filter((k) => k !== 'sain')) assert.ok(typeof controles[k] === 'string' && controles[k].length > 0, 'tampered plan "' + k + '" passed the guard');
    console.log('  controls (nothing sent): untampered passes;', Object.entries(controles).filter(([k]) => k !== 'sain').map(([k, v]) => k + ' -> refused').join('; '));

    /* 3-5. SELL everything it holds of that stock (the page sends the raw balance) */
    const aVendre = await balance(c.adr, AGENT), u1 = await balance(USDC, AGENT);
    const vente = await echanger({ side: 'sell', stock: c.adr, montant: String(aVendre), prix, servi: c.servi });
    const y = exactInputSingleDe(vente.p.aSigner[vente.p.aSigner.length - 1].data);
    assert.equal(String(vente.p.resume.fraisBps), '0');
    const recuUsdc = (await balance(USDC, AGENT)) - u1, reste = await balance(c.adr, AGENT);
    assert.equal(reste, 0n, 'stock left'); assert.ok(recuUsdc >= BigInt(vente.p.resume.recoitAuMoins) && recuUsdc > 0n, 'received less than the minimum');
    assert.equal((await balance(USDC, FEE_WALLET)) - f0u, 0n, 'a fee went out in USDC on the sale');
    if (vente.p.via === 'planVenueNeuve') assert.ok(y && y.recipient === AGENT && y.amountIn === aVendre && low(y.tokenIn) === c.adr && low(y.tokenOut) === USDC);
    console.log('  SELL', vente.etapes.join('>'), 'via', vente.p.via, '· sold', (Number(aVendre) / 1e8).toFixed(8), c.sym, '· received', (Number(recuUsdc) / 1e6).toFixed(6), 'USDC (min', (Number(vente.p.resume.recoitAuMoins) / 1e6).toFixed(6) + ') · round trip', ((1 - Number(recuUsdc) / Number(ACHAT)) * 10000).toFixed(1), 'bps of the $5');
    for (const t of vente.txs) console.log('       ' + (t.swap ? 'swap   ' : 'approve') + ' ' + t.hash + ' status ' + t.status + ' gas ' + t.gas + ' to ' + t.to);
    assert.ok(achat.txs.concat(vente.txs).every((t) => t.status === '0x1'));
    out.cas.push({ sorte, run: true, sym: c.sym, adr: c.adr, table: table.has(c.adr), ligne: c.ligne, pool: c.vn.pool, coutBps: achats.get(c.adr).coutBps,
      achat: { via: achat.p.via, etapes: achat.etapes.join('>'), paye: String(paye), recu: String(recuStock), recoitAuMoins: achat.p.resume.recoitAuMoins, fraisBps: achat.p.resume.fraisBps, txs: achat.txs },
      vente: { via: vente.p.via, etapes: vente.etapes.join('>'), vendu: String(aVendre), recu: String(recuUsdc), recoitAuMoins: vente.p.resume.recoitAuMoins, fraisBps: vente.p.resume.fraisBps, txs: vente.txs },
      allerRetourBps: Number(((ACHAT - recuUsdc) * 10000n) / ACHAT), controles: Object.fromEntries(Object.entries(controles).map(([k, v]) => [k, v === null ? 'passes' : v.slice(0, 160)])), sansAgent: { via: pFly.via || null, etat: pFly.etat, fraisBps: pFly.resume ? pFly.resume.fraisBps : null } });
  }
} finally {
  out.revert = await fork('evm_revert', [snap]);
}
fs.mkdirSync('mesures', { recursive: true });
fs.writeFileSync('mesures/agent-neuve-fork-20261122.json', JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? String(v) : v), 1));
console.log('\ndone ·', out.cas.filter((c) => c.run).length, 'case(s) run · every transaction status 0x1 · evm_revert', out.revert);
