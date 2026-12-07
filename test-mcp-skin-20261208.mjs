/* test-mcp-skin-20261208.mjs — tblock_plan_skin (mcp-skin.js): the block panel's Skin mint in TBLOCK, for an agent's wallet.
 *   Fake node + fake eth_simulateV1. Live proof (local, Base 2026-12-08, scratchpad skin-probe.mjs): W -> PRET 2 calls, $1 = quote read
 *   on chain; fresh wallet -> REFUSE; unborn B20 -> REFUSE. This file proves the logic and the bytes, not the chain. */
import { planSkin, recetteDeTeintes, skinsEnVenteCorps } from './mcp-skin.js';
import * as STB from './skins-tblock.js';
import { packRecette } from './blockskins.js';
import { avecSim } from './test-sim-fake.mjs';

let ok = 0, ko = 0;
const t = (nom, v) => { if (v) ok++; else { ko++; console.log('KO', nom); } };
const K = STB.SKINS_TBLOCK_ADDRESS, TB = '0x' + '7b'.repeat(20), W = '0x' + '55'.repeat(20), DEST = '0x' + 'de'.repeat(20);
const BLK = '0xb200000000000000000000' + 'cd'.repeat(9), UNBORN = '0xb200000000000000000000' + 'ef'.repeat(9);
const Q = 250n * 10n ** 21n, HUES = [210, 10, 50, 330, 10, 10, 10];
const w = (x) => '0x' + BigInt(x).toString(16).padStart(64, '0');
const noeud = ({ bal = Q, allow = 0n, prixKo = false, tbAutre = false, fee = 1000n, lireKo = false } = {}) => async (m, [c]) => {
  if (m === 'eth_getCode') return String(c).toLowerCase() === UNBORN ? '0x' : '0xef';
  if (m !== 'eth_call') throw new Error('unexpected ' + m);
  const to = String(c.to).toLowerCase(), sel = c.data.slice(2, 10);
  if (to === K) {
    if (lireKo) throw new Error('429');
    if (sel === STB.SEL_TB.TBLOCK) return w(BigInt(tbAutre ? '0x' + '99'.repeat(20) : TB));
    if (sel === STB.SEL_TB.FEE_BPS) return w(fee);
    if (sel === STB.SEL_TB.DEST) return w(BigInt(DEST));
    if (sel === STB.SEL_TB.MINT_USD_E18) return w(10n ** 18n);
    if (sel === STB.SEL_TB.mintPrice) { if (prixKo) throw new Error('execution reverted: StalePrice'); return w(Q); }
  }
  if (to === TB && sel === '70a08231') return w(bal);
  if (to === TB && sel === STB.SEL_TB.allowance) return w(allow);
  throw new Error('unexpected call ' + to + ' ' + sel);
};
const run = (o = {}, a = {}) => planSkin({ rpc: o.rpc || avecSim(noeud(o)), tblock: TB }, { block: BLK, wallet: W, hues: HUES, ...a });

/* 1. PRET: exact approve of quote + 2 %, then mint(block, packed hues, max) — the bytes */
{ const log = []; const r = await run({ rpc: avecSim(noeud(), { log }) });
  const max = (Q * 10200n) / 10000n;
  t('pret', r.etat === 'PRET' && r.calls.length === 2);
  t('approve exact max to K', r.calls[0].to === TB && r.calls[0].data === '0x' + STB.SEL_TB.approve + K.slice(2).padStart(64, '0') + max.toString(16).padStart(64, '0'));
  t('mint bytes', r.calls[1].to === K && r.calls[1].data === '0x' + STB.SEL_TB.mint + BLK.slice(2).padStart(64, '0') + packRecette(recetteDeTeintes(HUES)).toString(16).padStart(64, '0') + max.toString(16).padStart(64, '0'));
  t('simulated once, from the wallet', log.length === 1 && log[0].length === 2 && log[0].every((c) => c.from === W));
  t('price and split', r.priceUsd === '1' && r.quoteTblockRaw === Q.toString() && r.split.toTokenizedBlockRaw === (Q / 10n).toString() && r.split.dest === DEST); }
/* 2. allowance already covers: the mint alone */
{ const r = await run({ allow: Q * 2n }); t('allowance covers -> mint only', r.etat === 'PRET' && r.calls.length === 1 && r.calls[0].to === K); }
/* 3. balance short */
{ const r = await run({ bal: Q - 1n }); t('short -> refuse, no calls', r.etat === 'REFUSE' && r.calls.length === 0 && /buy TBLOCK/.test(r.pourquoi)); }
/* 4. balance covers the price but not the +2 % cap: allowed (the page's rule) */
{ const r = await run({ bal: Q }); t('balance = price -> pret', r.etat === 'PRET'); }
/* 5. mints paused */
{ const r = await run({ prixKo: true }); t('paused -> non mesure', r.etat === 'NON_MESURE' && r.calls.length === 0 && /paused/.test(r.pourquoi)); }
/* 6. contract on another token, or a fee above 20 % */
{ const r = await run({ tbAutre: true }); t('other token -> no calls', r.etat === 'NON_MESURE' && r.calls.length === 0); }
{ const r = await run({ fee: 2001n }); t('fee > 20 % -> no calls', r.etat === 'NON_MESURE' && r.calls.length === 0); }
/* 7. unborn block, non-B20, bad hues */
{ const r = await run({}, { block: UNBORN }); t('unborn -> refuse', r.etat === 'REFUSE' && /birth first/.test(r.pourquoi)); }
{ const r = await run({}, { block: '0x' + 'be'.repeat(20) }); t('non B20 -> refuse', r.etat === 'REFUSE' && /B20/.test(r.pourquoi)); }
{ const r = await run({}, { hues: [1, 2, 3, 4, 5, 6, 360] }); t('hue 360 -> refuse', r.etat === 'REFUSE' && /0 to 359/.test(r.pourquoi)); }
{ const r = await run({}, { hues: [1, 2, 3] }); t('3 hues -> refuse', r.etat === 'REFUSE'); }
/* 8. the chain refuses the mint; the node silent */
{ const r = await run({ rpc: avecSim(noeud(), { revertAt: 1 }) }); t('revert -> refuse, no calls', r.etat === 'REFUSE' && r.calls.length === 0); }
{ const r = await run({ rpc: async (m, p) => { if (m === 'eth_simulateV1') throw new Error('down'); return noeud()(m, p); } });
  t('silent sim -> approbations, said unsimulated', r.etat === 'APPROBATIONS' && r.simule === false && r.calls.length === 2); }
{ const r = await run({ lireKo: true }); t('contract unread -> non mesure', r.etat === 'NON_MESURE' && r.calls.length === 0); }
/* 9. the on-sale body of /api/skins/prix */
{ const b = skinsEnVenteCorps(TB); t('on sale body', b && b.format === 'tblock' && b.contract === K && b.token === TB && b.mcp === 'tblock_plan_skin'); }
/* 10. the panel's packing, hue i at bit 9*i */
{ const p = packRecette(recetteDeTeintes(HUES)); t('packing', HUES.every((h, i) => Number((p >> BigInt(9 * i)) & 0x1ffn) === h)); }

/* 11. THROUGH the MCP argument check (live 2026-12-08, game918: the 7 hues were refused as "an array of objects" — the cases above
 *   called planSkin directly and never met the validator) */
{ const { OUTILS, validerArguments } = await import('./mcp-tblock.js');
  const o = OUTILS.find((x) => x.name === 'tblock_plan_skin');
  const v = (h) => validerArguments(o, { block: BLK, wallet: W, hues: h });
  t('validator takes 7 hues', o && v(HUES) === null);
  t('validator refuses 360', /whole numbers from 0 to 359/.test(String(v([1, 2, 3, 4, 5, 6, 360]))));
  t('validator refuses 6 items', /fewer than 7/.test(String(v([1, 2, 3, 4, 5, 6]))));
  t('validator refuses a float', v([1, 2, 3, 4, 5, 6, 1.5]) !== null);
  const objets = { inputSchema: { type: 'object', properties: { lines: { type: 'array', maxItems: 5 } } } };
  t('validator still wants objects in an untyped array (Bank lines)', /array of objects/.test(String(validerArguments(objets, { lines: [1] }))) && validerArguments(objets, { lines: [{ a: 1 }] }) === null); }

console.log('test-mcp-skin', ok, 'OK', ko, 'KO');
process.exit(ko ? 1 : 0);
