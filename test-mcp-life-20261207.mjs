// 2026-12-07: the Game of Life as MCP tools (mcp-life.js): tblock_life_state + tblock_plan_life.
// Pins: the plan is the page's own two calls (approve exact price to the right contract, then enter(block, price)), entry vs revive picked
// from the season, the final-phase and balance refusals, unread chain = NON_MESURE; selectors cross-checked with `cast sig` on 07/12
// (enter 0x7e348b7d, entryPrice 0xf745adfc, approve 0x095ea7b3); the tools are listed and wired.
// Bound: a fake node; does not prove the live contracts accept it (the page's pay() uses the same calls).
import { readFileSync } from 'node:fs';
import { etatLife, planLife, LIFE_SEL } from './mcp-life.js';
import { OUTILS, validerArguments } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const A = (n) => '0x' + String(n).repeat(40).slice(0, 40);
const TB = A(7), LE = A(1), LR = A(2), W = A(9), IN = A(3), OUT = A(4);
const live = (chain) => ({ ok: true, season: { id: 's1', de: 1000, end: 2000, waiting: [] },
  world: { chainBlock: chain, gen: 5, crown: 0, blocks: [{ adr: IN, sym: 'IN', nom: 'In', action: true }] }, history: [{ winner: 'X' }] });
const prix = 2n * 10n ** 18n;
const rpc = (bal) => async (m, [c]) => {
  if (c.data === LIFE_SEL.entryPrice) return '0x' + prix.toString(16);
  if (c.data.startsWith(LIFE_SEL.balanceOf)) return '0x' + bal.toString(16);
  throw new Error('unexpected ' + c.data);
};

t('selectors = cast sig', LIFE_SEL.enter === '0x7e348b7d' && LIFE_SEL.entryPrice === '0xf745adfc' && LIFE_SEL.approve === '0x095ea7b3');
const e = etatLife(live(1500));
t('state: season, crown, players', e.ok && e.season === 's1' && e.blocksLeft === 500 && e.crown.adr === IN && e.players === 1 && e.finalPhase === false);
t('state: no season -> NON_MESURE', etatLife(null).etat === 'NON_MESURE');
/* LIFE.state() serves a JSON STRING: the first live call read NON_MESURE because this test only passed objects */
t('state: the live JSON string is read', etatLife(JSON.stringify(live(1500))).ok === true);
t('plan: the live JSON string is read', (await planLife({ rpc: rpc(prix), live: JSON.stringify(live(1500)), tblock: TB, le: LE, lr: LR, block: OUT, wallet: W })).etat === 'PRET');

const p = await planLife({ rpc: rpc(prix), live: live(1500), tblock: TB, le: LE, lr: LR, block: OUT, wallet: W });
t('entry: PRET, 2 calls', p.ok && p.etat === 'PRET' && p.mode === 'entry' && p.calls.length === 2);
t('entry: approve exactly the price to the ENTRY contract', p.calls[0].to === TB && p.calls[0].data === LIFE_SEL.approve + LE.slice(2).padStart(64, '0') + prix.toString(16).padStart(64, '0'));
t('entry: enter(block, price) on the entry contract', p.calls[1].to === LE && p.calls[1].data === LIFE_SEL.enter + OUT.slice(2).padStart(64, '0') + prix.toString(16).padStart(64, '0'));
const r = await planLife({ rpc: rpc(prix), live: live(1500), tblock: TB, le: LE, lr: LR, block: IN, wallet: W });
t('a block in the season -> revive on the REVIVE contract', r.ok && r.mode === 'revive' && r.calls[1].to === LR && r.calls[0].data.includes(LR.slice(2)));
t('entry forced on a playing block -> REFUSE', (await planLife({ rpc: rpc(prix), live: live(1500), tblock: TB, le: LE, lr: LR, block: IN, wallet: W, mode: 'entry' })).etat === 'REFUSE');
t('final 10% -> REFUSE', (await planLife({ rpc: rpc(prix), live: live(1950), tblock: TB, le: LE, lr: LR, block: OUT, wallet: W })).etat === 'REFUSE');
const pauvre = await planLife({ rpc: rpc(prix - 1n), live: live(1500), tblock: TB, le: LE, lr: LR, block: OUT, wallet: W });
t('too little TBLOCK -> REFUSE, calls still shown, swap named', pauvre.etat === 'REFUSE' && pauvre.calls.length === 2 && /tblock_plan_swap/.test(pauvre.pourquoi));
t('unread price -> NON_MESURE', (await planLife({ rpc: async () => { throw new Error('x'); }, live: live(1500), tblock: TB, le: LE, lr: LR, block: OUT, wallet: W })).etat === 'NON_MESURE');
t('bad addresses refused', (await planLife({ rpc: rpc(prix), live: live(1500), tblock: TB, le: LE, lr: LR, block: 'x', wallet: W })).etat === 'REFUSE');

const o1 = OUTILS.find((o) => o.name === 'tblock_life_state'), o2 = OUTILS.find((o) => o.name === 'tblock_plan_life');
t('both tools listed, read-only', o1 && o2 && o1.annotations.readOnlyHint && o2.annotations.readOnlyHint);
t('plan args validated', validerArguments(o2, { block: OUT, wallet: W }) === null && validerArguments(o2, { block: OUT }) !== null && validerArguments(o2, { block: OUT, wallet: W, mode: 'x' }) !== null);
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server wires both, plan under the plan budget, LIFE may be off', s.includes('tblock_life_state: async () => etatLife(LIFE ? LIFE.state() : null),')
  && s.includes('tblock_plan_life: avecBudget((a) => planLife({ rpc: rpcRails, live: LIFE ? LIFE.state() : null, tblock: TBLOCK_JETON,'));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
