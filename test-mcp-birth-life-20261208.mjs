/* test-mcp-birth-life-20261208.mjs — birth + Game of Life entry in ONE atomic batch (mcp-birth-life.js). Fake rpc + fake simulator:
 *   proves the batch shape, that unsimulated or refused calls are never handed out, and that only ETH is ever assumed. Live proof: the
 *   7-call sequence passed eth_simulateV1 on Base 2026-12-08 (scratchpad one-sig.mjs); this file cannot prove the chain, only the logic. */
import { planBirthLife } from './mcp-birth-life.js';
import { LIFE_SEL } from './mcp-life.js';

let ok = 0, ko = 0;
const t = (nom, v) => { if (v) ok++; else { ko++; console.log('KO', nom); } };
const W = '0x' + '55'.repeat(20), TB = '0x' + '7b'.repeat(20), LE = '0x' + '1e'.repeat(20);
const NEW = '0xb200000000000000000000' + 'ab'.repeat(9);
const DUE = 250n * 10n ** 21n;
const live = (fin = false) => ({ ok: true, season: { id: 7, de: 1000, end: 2000 }, world: { chainBlock: fin ? 1950 : 1200, gen: 3, blocks: [] } });
const birth = (o = {}) => ({ ok: true, etat: 'PRET', pourquoi: null, block: { adresse: NEW }, cout: { totalEthWei: '1000000000000000' },
  aSigner: [1, 2, 3, 4, 5].map((i) => ({ to: '0x' + String(i).repeat(40), data: '0x0' + i, value: '0x0', role: 'r' + i })), ...o });
const rpcDe = ({ bal = DUE, prixKo = false } = {}) => async (m, [c]) => {
  if (m !== 'eth_call') throw new Error('unexpected ' + m);
  if (c.data.startsWith('0x' + LIFE_SEL.entryPrice.replace(/^0x/, ''))) { if (prixKo) throw new Error('429'); return '0x' + DUE.toString(16); }
  if (c.to === TB) return '0x' + bal.toString(16);
  throw new Error('unexpected call');
};
const simDe = (etat = 'ACCEPTE', log = []) => async (o) => { log.push(o); return etat === 'ACCEPTE' ? { etat } : { etat, pourquoi: 'step 6 of 7 would fail: x' }; };
const run = (o) => planBirthLife({ rpc: rpcDe(o.rpc), live: 'live' in o ? o.live : live(), tblock: TB, le: LE, wallet: W, birth: o.birth || birth(), simuler: o.sim || simDe() });

/* 1. PRET birth, TBLOCK held, batch accepted */
{ const log = []; const r = await run({ sim: simDe('ACCEPTE', log) });
  t('pret', r.etat === 'PRET' && r.ok === true);
  t('7 calls', r.aSigner.length === 7 && r.aSigner[5].role === 'life-approve' && r.aSigner[6].role === 'life-enter');
  t('enter names the NEW block', r.aSigner[6].to === LE && r.aSigner[6].data.includes(NEW.slice(2)));
  t('approve exactly the price', r.aSigner[5].to === TB && r.aSigner[5].data.endsWith(DUE.toString(16).padStart(64, '0')));
  t('whole batch simulated once', log.length === 1 && log[0].appels.length === 7 && log[0].surcharges === null);
  t('atomic stated', /atomicRequired/.test(r.ordre) && /one by one/.test(r.borne));
  t('atomic as a flag a client can read', r.atomicRequired === true);
  t('price in cout', r.cout.lifeEntryTblockRaw === DUE.toString()); }
/* 2. birth short of ETH only: ETH assumed (never TBLOCK), calls kept because the batch passed */
{ const log = []; const r = await run({ birth: birth({ ok: false, etat: 'REFUSE', fondsManquants: true }), sim: simDe('ACCEPTE', log) });
  t('eth short -> refuse', r.etat === 'REFUSE' && r.manques.length === 1 && /^ETH/.test(r.manques[0]));
  t('eth assumed', log[0].surcharges && log[0].surcharges[W] && BigInt(log[0].surcharges[W].balance) > 10n ** 15n);
  t('sound plan keeps its calls', r.aSigner.length === 7 && /sound/.test(r.pourquoi)); }
/* 3. TBLOCK short: not simulated, nothing to sign */
{ const log = []; const r = await run({ rpc: { bal: DUE - 1n }, sim: simDe('ACCEPTE', log) });
  t('tblock short -> refuse', r.etat === 'REFUSE' && r.manques.some((m) => /^TBLOCK/.test(m)));
  t('tblock short -> no calls', r.aSigner.length === 0 && log.length === 0 && r.enterLife.etat === 'NON_SIMULE'); }
/* 4. chain refuses the batch */
{ const r = await run({ sim: simDe('REFUSE') }); t('refused batch -> no calls', r.etat === 'REFUSE' && r.aSigner.length === 0 && /step 6/.test(r.pourquoi)); }
/* 5. node silent */
{ const r = await run({ sim: simDe('NON_MESURE') }); t('silent node -> non mesure', r.etat === 'NON_MESURE' && r.aSigner.length === 0); }
/* 6. final phase */
{ const r = await run({ live: live(true) }); t('final phase -> refuse', r.etat === 'REFUSE' && r.aSigner.length === 0 && /final phase/.test(r.pourquoi)); }
/* 7. birth refused for another cause: untouched */
{ const b = birth({ ok: false, etat: 'REFUSE', fondsManquants: false, aSigner: [], pourquoi: 'the chain would refuse this birth: x' });
  const r = await run({ birth: b }); t('unsound birth untouched', r.etat === 'REFUSE' && r.pourquoi === b.pourquoi && r.aSigner.length === 0 && r.enterLife.etat === 'NON_PLANIFIE'); }
/* 8. price unread */
{ const r = await run({ rpc: { prixKo: true } }); t('price unread -> non mesure', r.etat === 'NON_MESURE' && r.aSigner.length === 0); }
/* 9. season not running */
{ const r = await run({ live: null }); t('no season -> non mesure', r.etat === 'NON_MESURE' && r.aSigner.length === 0); }
/* 10. a refused birth that still carries calls (not "ETH only") is never extended: the guard itself, not the empty list */
{ const log = []; const b = birth({ ok: false, etat: 'REFUSE', fondsManquants: false });
  const r = await run({ birth: b, sim: simDe('ACCEPTE', log) }); t('refused birth with calls untouched', r.aSigner.length === 5 && log.length === 0 && r.enterLife.etat === 'NON_PLANIFIE'); }

console.log('test-mcp-birth-life', ok, 'OK', ko, 'KO');
process.exit(ko ? 1 : 0);
