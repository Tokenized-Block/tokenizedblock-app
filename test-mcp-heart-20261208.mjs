/* test-mcp-heart-20261208.mjs — tblock_plan_heart (mcp-heart.js): the block panel's ♥ for an agent's wallet. Fake node + fake
 *   eth_simulateV1, and one case THROUGH the MCP argument check. Live (local, Base 2026-12-08, scratchpad heart-probe.mjs): W -> REFUSE,
 *   3,600,000 locked under minHold 3,796,346, and the chain agrees (heart-witness.mjs: like reverts at step 2). Logic and bytes only here. */
import { planHeart } from './mcp-heart.js';
import * as EP from './economie-pack.js';
import * as LK from './lock.js';
import { avecSim } from './test-sim-fake.mjs';
import { OUTILS, validerArguments } from './mcp-tblock.js';

let ok = 0, ko = 0;
const t = (nom, v) => { if (v) ok++; else { ko++; console.log('KO', nom); } };
const W = '0x' + '55'.repeat(20), BLK = '0xb200000000000000000000' + 'cd'.repeat(9), UNBORN = '0xb200000000000000000000' + 'ef'.repeat(9);
const P = 126n * 10n ** 21n, NEED = 3800n * 10n ** 21n;
const w = (x) => '0x' + BigInt(x).toString(16).padStart(64, '0');
const vu = (v) => v.to.toLowerCase() + v.data.toLowerCase();
const noeud = ({ bal = P * 10n, locked = NEED, prixKo = false, usdKo = false } = {}) => async (m, [c]) => {
  if (m === 'eth_getCode') return String(c).toLowerCase() === UNBORN ? '0x' : '0xef';
  if (m !== 'eth_call') throw new Error('unexpected ' + m);
  const k = c.to.toLowerCase() + c.data.toLowerCase();
  if (k === vu(EP.VIEW.balanceOf(EP.TBLOCK, W))) return w(bal);
  if (k === vu(LK.VIEW.activeLockedOf(W))) return w(locked);
  if (k === vu(EP.VIEW.likePrice())) { if (prixKo) throw new Error('429'); return w(P); }
  if (k === vu(EP.VIEW.minHold())) return w(NEED);
  if (k === vu(EP.VIEW.likeUsd())) { if (usdKo) throw new Error('429'); return w(5n * 10n ** 17n); }
  if (k === vu(EP.VIEW.holdUsd())) return w(15n * 10n ** 18n);
  throw new Error('unexpected call ' + k.slice(0, 60));
};
const run = (o = {}, a = {}) => planHeart({ rpc: o.rpc || avecSim(noeud(o)) }, { block: BLK, wallet: W, ...a });

/* 1. PRET, 1 heart: the panel's batch, byte for byte */
{ const log = []; const r = await run({ rpc: avecSim(noeud(), { log }) });
  const att = EP.likeBatch({ block: BLK, n: 1, likePrice: P });
  t('pret', r.etat === 'PRET' && r.calls.length === 2);
  t('bytes = the panel likeBatch', r.calls.every((c, i) => c.to === att[i].to && c.data === att[i].data));
  t('simulated once from the wallet', log.length === 1 && log[0].every((c) => c.from === W));
  t('rules from the contract', r.rules === '$0.50 of TBLOCK per heart at the contract price, burned from your wallet; it needs $15 of TBLOCK locked (tblock_plan_lock)'); }
/* 2. count 3: approve exactly 3 x price */
{ const r = await run({}, { count: '3' }); t('count 3 -> 3 x price', r.etat === 'PRET' && r.costTblockRaw === (3n * P).toString() && r.calls[0].data.endsWith((3n * P).toString(16).padStart(64, '0'))); }
/* 3. locked under minHold / balance short */
{ const r = await run({ locked: NEED - 1n }); t('locked short -> refuse, lock hint', r.etat === 'REFUSE' && r.calls.length === 0 && /tblock_plan_lock/.test(r.pourquoi)); }
{ const r = await run({ bal: P - 1n }); t('balance short -> refuse, swap hint', r.etat === 'REFUSE' && r.calls.length === 0 && /tblock_plan_swap/.test(r.pourquoi)); }
/* 4. bad inputs */
{ const r = await run({}, { block: UNBORN }); t('unborn -> refuse', r.etat === 'REFUSE' && /birth first/.test(r.pourquoi)); }
{ const r = await run({}, { block: '0x' + 'be'.repeat(20) }); t('non B20 -> refuse', r.etat === 'REFUSE' && /B20/.test(r.pourquoi)); }
{ const r = await run({}, { count: '1001' }); t('1001 -> refuse', r.etat === 'REFUSE' && /1 to 1000/.test(r.pourquoi)); }
{ const r = await run({}, { count: '0' }); t('0 -> refuse', r.etat === 'REFUSE'); }
/* 5. chain refuses; node silent; price unread; usd unread still plans */
{ const r = await run({ rpc: avecSim(noeud(), { revertAt: 1 }) }); t('revert -> refuse, no calls', r.etat === 'REFUSE' && r.calls.length === 0); }
{ const r = await run({ rpc: async (m, p) => { if (m === 'eth_simulateV1') throw new Error('down'); return noeud()(m, p); } });
  t('silent sim -> approbations, said unsimulated', r.etat === 'APPROBATIONS' && r.simule === false && r.calls.length === 2); }
{ const r = await run({ prixKo: true }); t('price unread -> non mesure', r.etat === 'NON_MESURE' && r.calls.length === 0); }
{ const r = await run({ usdKo: true }); t('usd unread -> still pret, rules null', r.etat === 'PRET' && r.rules === null); }
/* 6. THROUGH the MCP argument check */
{ const o = OUTILS.find((x) => x.name === 'tblock_plan_heart');
  t('validator takes block + wallet', o && validerArguments(o, { block: BLK, wallet: W }) === null);
  t('validator takes count "12"', validerArguments(o, { block: BLK, wallet: W, count: '12' }) === null);
  t('validator refuses count 12 (number)', validerArguments(o, { block: BLK, wallet: W, count: 12 }) !== null);
  t('validator refuses count "0"', validerArguments(o, { block: BLK, wallet: W, count: '0' }) !== null); }

console.log('test-mcp-heart', ok, 'OK', ko, 'KO');
process.exit(ko ? 1 : 0);
