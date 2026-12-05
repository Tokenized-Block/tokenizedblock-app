/* parity-prediction-v3-defaultk-anvil-20261205.mjs -- prediction-keeper.js defaultStrikeAt (JS) == PredictionMarketV3.defaultStrikeAt (the
 *   compiled contract, forge-prediction-v3 deploy/creation-v3.hex) for every hour of the next N days, hourly / daily / weekly, the holidays
 *   read from the deployed contract itself. Runs ONLY on a local anvil fork (RPC env, default http://127.0.0.1:9579): the creation is sent by an
 *   anvil default (unlocked) account; nothing touches mainnet. Also: ouvrableV3 never plans a market the contract's openMarket refuses
 *   (simulated as the operator, impersonated on anvil).
 *   node parity-prediction-v3-defaultk-anvil-20261205.mjs [days=30]
 *   DOES NOT PROVE: the live V3 (not deployed), the server switch. */
import { readFileSync } from 'node:fs';
import { defaultStrikeAt, ouvrableV3, KIND_ID, isValidLongSettle, windowTouchesSession } from './prediction-keeper.js';
import { selecteur } from './keccak.js';

const RPC = process.env.RPC || 'http://127.0.0.1:9579';
const CREATION = process.env.CREATION || 'D:/tmp/forge-prediction-v3/deploy/creation-v3.hex';
const DAYS = Number(process.argv[2] || 30);
let id = 0;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }).then((x) => x.json()); if (r.error) throw new Error(method + ': ' + JSON.stringify(r.error).slice(0, 200)); return r.result; };
const u = (n) => BigInt(n).toString(16).padStart(64, '0');
if ((await rpc('eth_chainId', [])) !== '0x2105') throw new Error('not a Base fork');
const [from] = await rpc('eth_accounts', []);
const creation = readFileSync(CREATION, 'utf8').trim();
const h = await rpc('eth_sendTransaction', [{ from, data: creation, gas: '0x' + (20_000_000).toString(16) }]);
let rc = null; for (let i = 0; i < 60 && !rc; i++) { rc = await rpc('eth_getTransactionReceipt', [h]); if (!rc) await new Promise((r) => setTimeout(r, 500)); }   /* base-anvil mines a moment later */
if (!rc || rc.status !== '0x1') throw new Error('creation failed: ' + JSON.stringify(rc).slice(0, 300));
const C = rc.contractAddress.toLowerCase();
console.log('V3 deployed on the local fork at', C);
const SEL_D = selecteur('defaultStrikeAt(uint8,uint256)').toLowerCase(), SEL_H = selecteur('holiday(uint256)').toLowerCase();
const SEL_OPEN = selecteur('openMarket(uint256,uint8,uint256)').toLowerCase(), SEL_OP = selecteur('operator()').toLowerCase();
const call = async (data, f) => rpc('eth_call', [{ to: C, data, ...(f ? { from: f } : {}) }, 'latest']);
const blk = await rpc('eth_getBlockByNumber', ['latest', false]);
const now = Number(BigInt(blk.timestamp)), h0 = Math.ceil(now / 3600) * 3600;
/* holidays as the contract knows them (local day numbers) */
const d0 = Math.floor(now / 86400) - 20, fer = new Set();
for (let d = d0; d <= d0 + DAYS + 40; d++) if (BigInt(await call(SEL_H + u(d))) === 1n) fer.add(d);
const ferie = (d) => fer.has(d);
let n = 0, same = 0; const diffs = [];
for (let t = h0; t <= h0 + DAYS * 86400; t += 3600) for (const k of [0, 1, 2]) {
  const js = defaultStrikeAt(k, t, ferie), sol = Number(BigInt(await call(SEL_D + u(k) + u(t))));
  n++; if (js === sol) same++; else if (diffs.length < 8) diffs.push({ kind: k, obsEnd: t, js, sol });
}
console.log('defaultStrikeAt parity:', same + '/' + n, diffs.length ? JSON.stringify(diffs) : '');
/* ouvrableV3 -> the contract's openMarket accepts (simulated from its operator); hourlies of asset 0 and daily / weekly closes */
const op = '0x' + (await call(SEL_OP)).slice(-40);
await rpc('anvil_impersonateAccount', [op]); await rpc('anvil_setBalance', [op, '0x' + (10n ** 18n).toString(16)]);
/* only BadTime() is the planner's business (a cap, a feed or a price refusal is the asset's, the same for V2) */
const BADTIME = selecteur('BadTime()').toLowerCase();
const tryOpen = async (a, k, t) => { try { await rpc('eth_call', [{ from: op, to: C, data: SEL_OPEN + u(a) + u(k) + u(t) }, 'latest']); return 'ok'; } catch (e) { return String(e.message).toLowerCase().includes(BADTIME.slice(2)) ? 'badtime' : 'other'; } };
let planned = 0, accepted = 0, refusedByUs = 0, wouldPass = 0, other = 0; const bad = [];
for (let t = h0 + 3600; t <= h0 + 4 * 86400; t += 3600) for (const k of [0, 1, 2]) {
  if (k === KIND_ID.HOURLY && t > now + 86400) continue;
  if (k !== KIND_ID.HOURLY && !isValidLongSettle(t, k, ferie)) continue;
  const two = k !== KIND_ID.HOURLY || windowTouchesSession(t - 3600, t, ferie);
  const r = await tryOpen(1, k, t);
  const mine = ouvrableV3(now, k, t, two, ferie, 0) !== null;
  if (r === 'other') { other++; continue; }
  if (mine) { planned++; if (r === 'ok') accepted++; else if (bad.length < 6) bad.push({ kind: k, obsEnd: t }); }
  else { refusedByUs++; if (r === 'ok') wouldPass++; }
}
console.log('ouvrableV3 -> openMarket (asset 1): planned', planned, 'accepted', accepted, '| refused for another reason than time', other, '| not planned', refusedByUs, '(of which the contract would accept', wouldPass + ')', bad.length ? 'REFUSED: ' + JSON.stringify(bad) : '');
const ok = same === n && accepted === planned && planned > 0;
console.log(ok ? 'PARITY GREEN' : 'PARITY RED'); process.exit(ok ? 0 : 1);
