/* deployer-predict-pay.js -- deployer-predict-pay.html. The Spore v1.4 pack, FOUR contract creations signed by the connected wallet, in
 *   order (predict-pay-kit.js, generated from the compiled artifacts): 1. TblockPayRouter, 2. PredictionPayGame (router of step 1, the
 *   LIVE sandbox: read from /api/prediction/sandbox, then checked on chain to be the operator of the live game), 3. VaultBuyGame (hatch
 *   fees -> TBLOCK for the holders' vault; the vault and the hearts price source read from the live sandbox), 4. SporeFactory v1.4
 *   (FactoryConfig; the live game and its VAULT_FACTORY read on chain). Each step: sha256 of the code recomputed here, the created address
 *   from the receipt or computed (CREATE rule) and kept only if code is there, every argument read back. A step's address field lets a
 *   reloaded page resume: a pasted address is checked to BE that contract (review 4: identity by several fields, never one).
 *   This file never signs. */
import { PREDICT_PAY_KIT as K } from './predict-pay-kit.js';
import { selecteur } from './keccak.js';
import { adresseCreate } from './create-address.js';

const $ = (s) => document.querySelector(s);
const low = (x) => String(x == null ? '' : x).toLowerCase();
const ADR = /^0x[0-9a-f]{40}$/;
const pad = (x) => low(x).replace(/^0x/, '').padStart(64, '0');
const u = (v) => BigInt(v).toString(16).padStart(64, '0');
const eth = window.ethereum;
const li = (box, t, ok) => { const e = document.createElement('li'); e.textContent = t; if (ok !== undefined) e.className = ok ? 'ok' : 'ko'; $(box).append(e); return ok; };
const read = (to, sig) => eth.request({ method: 'eth_call', params: [{ to, data: selecteur(sig) }, 'latest'] });
const adr = (x) => ('0x' + String(x).slice(26)).toLowerCase();
const word = (x, i) => BigInt('0x' + (low(x).replace(/^0x/, '').slice(64 * i, 64 * (i + 1)) || '0'));
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const hasCode = async (a) => { const c = await eth.request({ method: 'eth_getCode', params: [a, 'latest'] }); return !!c && c.length > 2; };
const RA = K.router.args;

for (const [k, v] of Object.entries(RA)) { const e = document.createElement('li'); const b = document.createElement('b'); b.textContent = k; const c = document.createElement('code'); c.textContent = ' ' + v; e.append(b, c); $('#args1').append(e); }
for (const [k, v] of Object.entries(K.factory.args)) { const e = document.createElement('li'); const b = document.createElement('b'); b.textContent = k; const c = document.createElement('code'); c.textContent = ' ' + v; e.append(b, c); $('#args4').append(e); }
$('#price').textContent = (Number(K.game.priceUsdc) / 1e6).toFixed(2);
const shaOk = (await sha(K.router.data)) === K.router.sha256 && (await sha(K.game.code)) === K.game.sha256 && (await sha(K.fee.code)) === K.fee.sha256 && (await sha(K.factory.code)) === K.factory.sha256;
li('#checks0', 'The four creation codes: sha256 recomputed in this page', shaOk);
if (!eth) $('#msg0').textContent = 'No wallet in this browser.';

let me = null;
async function connect() {
  if (me) return me;
  [me] = await eth.request({ method: 'eth_requestAccounts' }); me = low(me);
  let id = parseInt(await eth.request({ method: 'eth_chainId' }), 16);
  if (id !== K.chaine) { try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] }); } catch (_) { /* said below */ } id = parseInt(await eth.request({ method: 'eth_chainId' }), 16); }
  if (id !== K.chaine) { me = null; throw new Error('switch your wallet to Base (8453): nothing was sent'); }
  return me;
}
/** one contract creation, then its address (receipt, else CREATE rule), kept only if code is there */
async function create(data, box, label, maxGas) {
  const from = await connect();
  const gas = BigInt(await eth.request({ method: 'eth_estimateGas', params: [{ from, data }] }));
  if (!li(box, label + ': gas estimated ' + gas, gas < maxGas)) throw new Error('gas above ' + maxGas + ': refused, nothing was sent');
  const tx = await eth.request({ method: 'eth_sendTransaction', params: [{ from, data, value: '0x0' }] });
  li(box, 'Sent: ' + tx, true);
  let r = null; for (let i = 0; i < 90 && !r; i++) { await new Promise((o) => setTimeout(o, 2000)); r = await eth.request({ method: 'eth_getTransactionReceipt', params: [tx] }); }
  if (!r) throw new Error('not confirmed yet: do NOT send again. Tx ' + tx);
  if (!li(box, 'Receipt status ' + r.status, r.status === '0x1')) throw new Error('the creation reverted: tx ' + tx);
  let a = r.contractAddress ? low(r.contractAddress) : null;
  if (!a) { const t = await eth.request({ method: 'eth_getTransactionByHash', params: [tx] }); if (t && t.to == null && t.from) a = adresseCreate(t.from, t.nonce); }
  if (!li(box, label + ' code found at ' + a, !!a && await hasCode(a))) throw new Error('no contract found: tx ' + tx + ' (do NOT send again; tell Claude the tx)');
  return { a, tx, block: parseInt(r.blockNumber, 16) };
}
const fail = (box, e) => { $(box).textContent = (e && e.code === 4001) ? 'You declined in your wallet: nothing was sent.' : 'Not done: ' + String((e && e.message) || e).slice(0, 180); };
const done = {};

/** the live sandbox and game from the server, checked on chain: the sandbox is the game's operator and takes the router's TBLOCK */
async function live() {
  const s = await fetch('/api/prediction/sandbox', { cache: 'no-store' }).then((x) => x.json());
  const sb = low(s && s.sandbox), market = low(s && s.game);
  if (!ADR.test(sb) || !ADR.test(market)) throw new Error('the server names no prediction sandbox');
  if (adr(await read(market, 'operator()')) !== sb) throw new Error('the sandbox is not the operator of the live game: nothing was sent');
  if (adr(await read(sb, 'TBLOCK()')) !== RA.TBLOCK) throw new Error('the sandbox takes another TBLOCK: nothing was sent');
  return { sb, market, vault: adr(await read(sb, 'VAULT()')), likes: adr(await read(sb, 'LIKES()')) };
}
/** a pasted / step-1 address IS this router: several fields, not one (the sandbox also answers TBLOCK()) */
async function isRouter(a) {
  if (!ADR.test(a) || !(await hasCode(a))) return false;
  try {
    return adr(await read(a, 'TBLOCK()')) === RA.TBLOCK && adr(await read(a, 'POOL_MANAGER()')) === RA.POOL_MANAGER && low(await read(a, 'V4_POOL_ID()')) === RA.V4_POOL_ID
      && BigInt(await read(a, 'MAX_USDC_PER_PAY()')) === BigInt(RA.MAX_USDC_PER_PAY) && adr(await read(a, 'AERO_POOL()')) === RA.AERO_POOL;
  } catch (_) { return false; }
}
/** a pasted / step-2 address IS the prediction game of THIS router and THE live sandbox */
async function isPredictGame(a, router, L) {
  if (!ADR.test(a) || !(await hasCode(a))) return false;
  try {
    const sp = await read(a, 'USDC_SPLIT()');
    return adr(await read(a, 'ROUTER()')) === router && adr(await read(a, 'SANDBOX()')) === L.sb && adr(await read(a, 'VAULT()')) === L.vault
      && BigInt(await read(a, 'PRICE_USDC()')) === BigInt(K.game.priceUsdc) && word(sp, 1) === 0n && adr(await read(a, 'TBLOCK()')) === RA.TBLOCK;
  } catch (_) { return false; }
}
/** a pasted / step-3 address IS the fee game of THIS router, paying THE holders' vault, floored by THE hearts price */
async function isFeeGame(a, router, L) {
  if (!ADR.test(a) || !(await hasCode(a))) return false;
  try {
    const sp = await read(a, 'USDC_SPLIT()');
    return adr(await read(a, 'ROUTER()')) === router && adr(await read(a, 'VAULT()')) === L.vault && adr(await read(a, 'LIKES()')) === L.likes
      && BigInt(await read(a, 'PRICE_USDC()')) === BigInt(K.fee.chunkUsdc) && BigInt(await read(a, 'MAX_PRICE_AGE()')) === BigInt(K.fee.maxPriceAge)
      && BigInt(await read(a, 'SLACK_BPS()')) === BigInt(K.fee.slackBps) && ('0x' + low(sp).replace(/^0x/, '').slice(24, 64)) === low(K.fee.DEV)
      && word(sp, 1) === BigInt(K.fee.devBps) && adr(await read(a, 'TBLOCK()')) === RA.TBLOCK;
  } catch (_) { return false; }
}

/* 1. the router: every constructor word read back, the five guards included */
$('#go1').onclick = async () => {
  $('#go1').disabled = true;
  try {
    if (!shaOk) throw new Error('the code sha256 does not match: nothing was sent');
    const { a, tx } = await create(K.router.data, '#checks1', 'TblockPayRouter', 4000000n);
    $('#router').value = a; done.r1 = tx;
    for (const [sig, want] of [['USDC()', RA.USDC], ['WTCOIN()', RA.WTCOIN], ['TBLOCK()', RA.TBLOCK], ['AERO_POOL()', RA.AERO_POOL], ['POOL_MANAGER()', RA.POOL_MANAGER]]) {
      const v = adr(await read(a, sig)); li('#checks1', sig + ' = ' + v, v === want); }
    const pid = low(await read(a, 'V4_POOL_ID()')); li('#checks1', 'V4_POOL_ID() = ' + pid.slice(0, 18) + '…', pid === RA.V4_POOL_ID);
    for (const [sig, want] of [['MAX_USDC_PER_PAY()', RA.MAX_USDC_PER_PAY], ['MAX_V4_IMPACT_TICKS()', RA.MAX_V4_IMPACT_TICKS], ['MAX_HOOK_PPM()', RA.MAX_HOOK_PPM],
      ['MIN_OUT_PPM()', String(1000000n - BigInt(RA.MIN_OUT_BUDGET_PPM))], ['MAX_AERO_IMPACT_BPS()', RA.MAX_AERO_IMPACT_BPS], ['MAX_AERO_FEE_PPM()', RA.MAX_AERO_FEE_PPM]]) {
      const v = BigInt.asIntN(256, BigInt(await read(a, sig))); li('#checks1', sig + ' = ' + v, v === BigInt(want)); }
    $('#msg1').textContent = 'Step 1 done. Tx ' + tx;
  } catch (e) { fail('#msg1', e); $('#go1').disabled = false; }
};

/* 2. the prediction game: the router of step 1 and the LIVE sandbox */
$('#go2').onclick = async () => {
  $('#go2').disabled = true;
  try {
    const router = low($('#router').value.trim());
    if (!(await isRouter(router))) throw new Error('step 1 first: that address is not this router');
    const L = await live();
    li('#checks2', 'The live sandbox ' + L.sb + ' operates the live game and takes the router TBLOCK', true);
    const data = K.game.code + pad(router) + pad(L.sb) + u(K.game.priceUsdc) + pad('0x0') + u(0);
    const { a, tx } = await create(data, '#checks2', 'PredictionPayGame', 2000000n);
    $('#game').value = a; done.r2 = tx;
    li('#checks2', 'ROUTER / SANDBOX / VAULT / PRICE_USDC / TBLOCK / no dev share read back', await isPredictGame(a, router, L));
    $('#msg2').textContent = 'Step 2 done. Tx ' + tx;
  } catch (e) { fail('#msg2', e); $('#go2').disabled = false; }
};

/* 3. (v1.4) the fee game: the hatch fees buy TBLOCK for the holders' vault, floored by the hearts price (review 4), 10 % dev in USDC */
$('#go3').onclick = async () => {
  $('#go3').disabled = true;
  try {
    const router = low($('#router').value.trim());
    if (!(await isRouter(router))) throw new Error('step 1 first: that address is not this router');
    const L = await live();
    li('#checks3', 'Holders vault ' + L.vault + ' and hearts price ' + L.likes + ' (read from the live sandbox)', ADR.test(L.vault) && await hasCode(L.vault) && ADR.test(L.likes) && await hasCode(L.likes));
    const data = K.fee.code + pad(router) + pad(L.vault) + u(K.fee.chunkUsdc) + pad(K.fee.DEV) + u(K.fee.devBps) + pad(L.likes) + u(K.fee.maxPriceAge) + u(K.fee.slackBps);
    const { a, tx } = await create(data, '#checks3', 'VaultBuyGame', 2000000n);
    $('#feeGame').value = a; done.r3 = tx;
    li('#checks3', 'ROUTER / VAULT / LIKES / PRICE_USDC / MAX_PRICE_AGE / SLACK_BPS / dev split / TBLOCK read back', await isFeeGame(a, router, L));
    $('#msg3').textContent = 'Step 3 done. Tx ' + tx;
  } catch (e) { fail('#msg3', e); $('#go3').disabled = false; }
};

/* 4. the Spore factory v1.4: any deposit, fees -> TBLOCK (step 3), predictions (step 2), bets on the LIVE game (its VAULT_FACTORY read on chain) */
$('#go4').onclick = async () => {
  $('#go4').disabled = true;
  try {
    const router = low($('#router').value.trim()), pgame = low($('#game').value.trim()), fgame = low($('#feeGame').value.trim());
    if (!(await isRouter(router))) throw new Error('step 1 first: that address is not this router');
    const L = await live();
    if (!(await isPredictGame(pgame, router, L))) throw new Error('step 2 first: that address is not the prediction game of this router and the live sandbox');
    if (!(await isFeeGame(fgame, router, L))) throw new Error('step 3 first: that address is not the fee game of this router and the holders vault');
    const betR7 = adr(await read(L.market, 'VAULT_FACTORY()'));
    li('#checks4', 'Live game ' + L.market + ', its VAULT_FACTORY (agents are admitted through it) ' + betR7, ADR.test(betR7) && await hasCode(betR7));
    const A = K.factory.args;
    const data = K.factory.code + pad(A.USDC) + pad(A.R7) + pad(betR7) + pad(L.market) + pad(pgame) + pad(fgame) + pad(A.DEV) + pad(A.KEEPER) + u(A.MIN_DEPOSIT) + u(A.MAX_DEPOSIT) + u(A.FEE_BPS);
    const { a, tx, block } = await create(data, '#checks4', 'SporeFactory v1.5', 12000000n);
    for (const k of ['USDC', 'R7', 'DEV', 'KEEPER']) { const v = adr(await read(a, k + '()')); li('#checks4', k + '() = ' + v, v === A[k]); }
    for (const [k, want] of [['BET_R7()', betR7], ['GAME()', L.market], ['PREDICT()', pgame], ['FEE_GAME()', fgame]]) { const v = adr(await read(a, k)); li('#checks4', k + ' = ' + v, v === want); }
    for (const k of ['MIN_DEPOSIT', 'MAX_DEPOSIT', 'FEE_BPS', 'FLUSH_GAP']) { const v = BigInt(await read(a, k + '()')); li('#checks4', k + '() = ' + v, v === BigInt(k === 'FLUSH_GAP' ? 600 : A[k])); }
    li('#checks4', 'DEPLOYER().CREATOR() = the factory', adr(await read(adr(await read(a, 'DEPLOYER()')), 'CREATOR()')) === a);
    /* v1.5 (solo bets): the factory makes solo desks: deskOf(0x0) answers address(0) (a v1.4 factory has no deskOf: the read reverts) */
    { let ok15 = false; try { const r = await eth.request({ method: 'eth_call', params: [{ to: a, data: selecteur('deskOf(address)') + '0'.repeat(64) }, 'latest'] }); ok15 = BigInt(r) === 0n; } catch (_) { ok15 = false; }
      li('#checks4', 'deskOf() answers: this factory makes solo desks (v1.5)', ok15); }
    $('#msg4').textContent = 'Done. Give Claude these 4 tx (it switches SPORE_FACTORY to ' + a + ', block ' + block + '): ' + [done.r1, done.r2, done.r3, tx].filter(Boolean).join(' · ');
  } catch (e) { fail('#msg4', e); $('#go4').disabled = false; }
};
