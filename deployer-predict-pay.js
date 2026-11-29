/* deployer-predict-pay.js -- deployer-predict-pay.html. The Spore v1.3 pack, THREE contract creations signed by the connected wallet, in
 *   order (predict-pay-kit.js, generated from the compiled artifacts): 1. TblockPayRouter, 2. PredictionPayGame (router of step 1, the
 *   LIVE sandbox: read from /api/prediction/sandbox, then checked on chain to be the operator of the live game), 3. SporeFactory v1.3
 *   (the game of step 2). Each step: sha256 of the code recomputed here, the created address from the receipt or computed (CREATE rule)
 *   and kept only if code is there, every argument read back. A step's address field lets a reloaded page resume. This file never signs. */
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
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const hasCode = async (a) => { const c = await eth.request({ method: 'eth_getCode', params: [a, 'latest'] }); return !!c && c.length > 2; };

for (const [k, v] of Object.entries(K.router.args)) { const e = document.createElement('li'); const b = document.createElement('b'); b.textContent = k; const c = document.createElement('code'); c.textContent = ' ' + v; e.append(b, c); $('#args1').append(e); }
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

/* 1. the router */
$('#go1').onclick = async () => {
  $('#go1').disabled = true;
  try {
    if (!shaOk) throw new Error('the code sha256 does not match: nothing was sent');
    const { a, tx } = await create(K.router.data, '#checks1', 'TblockPayRouter', 4000000n);
    $('#router').value = a; done.r1 = tx;
    for (const [sig, want] of [['USDC()', K.router.args.USDC], ['WTCOIN()', K.router.args.WTCOIN], ['TBLOCK()', K.router.args.TBLOCK], ['AERO_POOL()', K.router.args.AERO_POOL], ['POOL_MANAGER()', K.router.args.POOL_MANAGER]]) {
      const v = adr(await read(a, sig)); li('#checks1', sig + ' = ' + v, v === want); }
    const pid = low(await read(a, 'V4_POOL_ID()')); li('#checks1', 'V4_POOL_ID() = ' + pid.slice(0, 18) + '…', pid === K.router.args.V4_POOL_ID);
    const mx = BigInt(await read(a, 'MAX_USDC_PER_PAY()')); li('#checks1', 'MAX_USDC_PER_PAY() = ' + mx, mx === BigInt(K.router.args.MAX_USDC_PER_PAY));
    $('#msg1').textContent = 'Step 1 done. Tx ' + tx;
  } catch (e) { fail('#msg1', e); $('#go1').disabled = false; }
};

/* 2. the prediction game: the router of step 1 and the LIVE sandbox */
$('#go2').onclick = async () => {
  $('#go2').disabled = true;
  try {
    const router = low($('#router').value.trim());
    if (!ADR.test(router) || !(await hasCode(router))) throw new Error('step 1 first: the router address (it must have code)');
    if (adr(await read(router, 'TBLOCK()')) !== K.router.args.TBLOCK) throw new Error('that address is not this router');
    const s = await fetch('/api/prediction/sandbox', { cache: 'no-store' }).then((x) => x.json());
    const sb = low(s && s.sandbox), market = low(s && s.game);
    if (!ADR.test(sb) || !ADR.test(market)) throw new Error('the server names no prediction sandbox');
    const op = adr(await read(market, 'operator()'));
    if (!li('#checks2', 'The live game ' + market + ' has operator ' + op + (op === sb ? ' = the sandbox' : ' (NOT the sandbox ' + sb + ')'), op === sb)) throw new Error('the sandbox is not the operator of the live game: nothing was sent');
    if (!li('#checks2', 'Sandbox TBLOCK() = the router TBLOCK', adr(await read(sb, 'TBLOCK()')) === K.router.args.TBLOCK)) throw new Error('two different TBLOCK: nothing was sent');
    const data = K.game.code + pad(router) + pad(sb) + u(K.game.priceUsdc) + pad('0x0') + u(0);
    const { a, tx } = await create(data, '#checks2', 'PredictionPayGame', 2000000n);
    $('#game').value = a; done.r2 = tx;
    li('#checks2', 'ROUTER() = ' + adr(await read(a, 'ROUTER()')), adr(await read(a, 'ROUTER()')) === router);
    li('#checks2', 'SANDBOX() = ' + adr(await read(a, 'SANDBOX()')), adr(await read(a, 'SANDBOX()')) === sb);
    li('#checks2', 'VAULT() = ' + adr(await read(a, 'VAULT()')) + ' (read from the sandbox)', adr(await read(a, 'VAULT()')) === adr(await read(sb, 'VAULT()')));
    li('#checks2', 'PRICE_USDC() = ' + BigInt(await read(a, 'PRICE_USDC()')), BigInt(await read(a, 'PRICE_USDC()')) === BigInt(K.game.priceUsdc));
    $('#msg2').textContent = 'Step 2 done. Tx ' + tx;
  } catch (e) { fail('#msg2', e); $('#go2').disabled = false; }
};

/* 3. (v1.4) the fee game: the hatch fees buy TBLOCK for the holders' vault (the vault read from the live sandbox), 10 % dev in USDC */
$('#go3').onclick = async () => {
  $('#go3').disabled = true;
  try {
    const router = low($('#router').value.trim());
    if (!ADR.test(router) || !(await hasCode(router)) || adr(await read(router, 'TBLOCK()')) !== K.router.args.TBLOCK) throw new Error('step 1 first: the router address');
    const s = await fetch('/api/prediction/sandbox', { cache: 'no-store' }).then((x) => x.json());
    const sb = low(s && s.sandbox); if (!ADR.test(sb)) throw new Error('the server names no prediction sandbox');
    const vault = adr(await read(sb, 'VAULT()'));
    li('#checks3', 'Holders vault (read from the live sandbox): ' + vault, ADR.test(vault) && await hasCode(vault));
    const data = K.fee.code + pad(router) + pad(vault) + u(K.fee.chunkUsdc) + pad(K.fee.DEV) + u(K.fee.devBps);
    const { a, tx } = await create(data, '#checks3', 'VaultBuyGame', 2000000n);
    $('#feeGame').value = a; done.r3 = tx;
    li('#checks3', 'ROUTER() = ' + adr(await read(a, 'ROUTER()')), adr(await read(a, 'ROUTER()')) === router);
    li('#checks3', 'VAULT() = ' + adr(await read(a, 'VAULT()')), adr(await read(a, 'VAULT()')) === vault);
    li('#checks3', 'PRICE_USDC() = ' + BigInt(await read(a, 'PRICE_USDC()')), BigInt(await read(a, 'PRICE_USDC()')) === BigInt(K.fee.chunkUsdc));
    $('#msg3').textContent = 'Step 3 done. Tx ' + tx;
  } catch (e) { fail('#msg3', e); $('#go3').disabled = false; }
};

/* 4. the Spore factory v1.4: any deposit, fees -> TBLOCK (step 3), predictions (step 2), bets on the LIVE game (its VAULT_FACTORY read on chain) */
$('#go4').onclick = async () => {
  $('#go4').disabled = true;
  try {
    const pgame = low($('#game').value.trim()), fgame = low($('#feeGame').value.trim());
    if (!ADR.test(pgame) || !(await hasCode(pgame)) || BigInt(await read(pgame, 'PRICE_USDC()')) !== BigInt(K.game.priceUsdc)) throw new Error('step 2 first: the prediction game address');
    if (!ADR.test(fgame) || !(await hasCode(fgame)) || BigInt(await read(fgame, 'PRICE_USDC()')) !== BigInt(K.fee.chunkUsdc)) throw new Error('step 3 first: the fee game address');
    const s = await fetch('/api/prediction/sandbox', { cache: 'no-store' }).then((x) => x.json());
    const market = low(s && s.game); if (!ADR.test(market) || adr(await read(market, 'operator()')) !== low(s.sandbox)) throw new Error('the live game is not the one the sandbox operates');
    const betR7 = adr(await read(market, 'VAULT_FACTORY()'));
    li('#checks4', 'Live game ' + market + ', its VAULT_FACTORY (agents are admitted through it) ' + betR7, ADR.test(betR7) && await hasCode(betR7));
    const A = K.factory.args;
    const data = K.factory.code + pad(A.USDC) + pad(A.R7) + pad(betR7) + pad(market) + pad(pgame) + pad(fgame) + pad(A.DEV) + pad(A.KEEPER) + u(A.MIN_DEPOSIT) + u(A.MAX_DEPOSIT) + u(A.FEE_BPS);
    const { a, tx, block } = await create(data, '#checks4', 'SporeFactory v1.4', 12000000n);
    for (const k of ['USDC', 'R7', 'DEV', 'KEEPER']) { const v = adr(await read(a, k + '()')); li('#checks4', k + '() = ' + v, v === A[k]); }
    for (const [k, want] of [['BET_R7()', betR7], ['GAME()', market], ['PREDICT()', pgame], ['FEE_GAME()', fgame]]) { const v = adr(await read(a, k)); li('#checks4', k + ' = ' + v, v === want); }
    for (const k of ['MIN_DEPOSIT', 'MAX_DEPOSIT', 'FEE_BPS']) { const v = BigInt(await read(a, k + '()')); li('#checks4', k + '() = ' + v, v === BigInt(A[k])); }
    $('#msg4').textContent = 'Done. Give Claude these 4 tx (it switches SPORE_FACTORY to ' + a + ', block ' + block + '): ' + [done.r1, done.r2, done.r3, tx].filter(Boolean).join(' · ');
  } catch (e) { fail('#msg4', e); $('#go4').disabled = false; }
};
