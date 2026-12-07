// 2026-12-07: the roll and the spin an agent plans are the app's V4 games (mcp-jeux-v4.js), paid in TBLOCK — found that day:
// tblock_plan_roll still sent agents to the RETIRED V3 router roll. Pins: only offertALaVente() games; unit = rollPrice()/spinPrice() read
// now; cap = due + 2 % (jeux-v4.js capTblock); exact approve of the cap only when the allowance is short; the page's bytes (planJeuTblock);
// too little TBLOCK points to tblock_plan_swap; a stale price is said; the whole sequence is simulated (a play after its approve).
// Bound: a fake node (its eth_simulateV1 carries the allowance call to call); the live chain by the probe after the deploy.
import { readFileSync } from 'node:fs';
import * as JV4 from './jeux-v4.js';
import { planJeuV4Agent } from './mcp-jeux-v4.js';
import { OUTILS, validerArguments, MCP_INSTRUCTIONS } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const W = '0x' + '5'.repeat(40), TB = '0x' + 'b'.repeat(40), UNIT = 10n ** 21n;
const w = (v) => BigInt(v).toString(16).padStart(64, '0');
const fake = (o = {}) => {
  const st = { unit: UNIT, stale: false, bal: 10n ** 24n, allow: 0n, simDown: false, revert: null, seen: [], ...o };
  const f = async (m, p) => {
    if (m === 'eth_simulateV1') {
      if (st.simDown) throw new Error('method not found');
      const calls = p[0].blockStateCalls[0].calls; st.seen.push(calls);
      let allow = st.allow;
      return [{ calls: calls.map((c) => {
        if (c.from !== W || (st.revert && c.data.startsWith(st.revert))) return { status: '0x0', error: { message: 'execution reverted' } };
        if (c.data.startsWith('0x' + JV4.SEL_V4.approve)) { allow = BigInt('0x' + c.data.slice(74, 138)); return { status: '0x1' }; }
        /* a play pulls what is due: unit x n; it needs that allowance */
        const n = c.data.startsWith('0x' + JV4.SEL_V4.spin) ? BigInt('0x' + c.data.slice(10, 74)) : 1n;
        return st.unit * n <= allow ? { status: '0x1' } : { status: '0x0', error: { message: 'execution reverted: insufficient allowance' } };
      }) }];
    }
    const d = p[0].data;
    if (d === '0x' + JV4.SEL_V4.rollPrice || d === '0x' + JV4.SEL_V4.spinPrice) { if (st.stale) throw new Error('execution reverted: StalePrice()'); return '0x' + w(st.unit); }
    if (p[0].to === TB && d.startsWith('0x' + JV4.SEL_V4.balanceOf)) return '0x' + w(st.bal);
    if (p[0].to === TB && d.startsWith('0x' + JV4.SEL_V4.allowance)) return '0x' + w(st.allow);
    throw new Error('unexpected ' + d.slice(0, 10));
  };
  f.st = st; return f;
};
const spin = (o, a = {}, jeu = JV4.SLOTS_V4) => { const r = fake(o); return planJeuV4Agent({ rpc: r, jeu, tblock: TB }, { genre: 'spin', wallet: W, ...a }).then((x) => Object.assign(x, { _r: r })); };
const roll = (o, a = {}) => planJeuV4Agent({ rpc: fake(o), jeu: JV4.ROLLS_V4, tblock: TB }, { genre: 'roll', wallet: W, guesses: [[0, 4, 5, 7, 2]], ...a });

let p = await spin({}, { n: 3 });
const due = 3n * UNIT, cap = JV4.capTblock(due);
t('spin x3: approve exactly the cap (due + 2 %) to the slots game, then spin(3, cap) — the page\'s bytes', p.etat === 'PRET' && p.calls.length === 2
  && p.calls[0].to === TB && p.calls[0].data === '0x' + JV4.SEL_V4.approve + w(BigInt(JV4.SLOTS_V4)) + w(cap)
  && p.calls[1].to === JV4.SLOTS_V4 && p.calls[1].data === JV4.appelSpin(JV4.SLOTS_V4, 3, cap).data && p.capRaw === String(cap) && p.dueRaw === String(due));
t('the sequence simulated from the wallet, in order', p.simule === true && p._r.st.seen.length === 1 && p._r.st.seen[0].length === 2 && p._r.st.seen[0][1].data === p.calls[1].data);
t('split: 10 % fee, the rest half pot half holders vault', p.split.feeRaw === String(due / 10n) && BigInt(p.split.potRaw) + BigInt(p.split.holdersVaultRaw) + BigInt(p.split.feeRaw) === due);
t('allowance enough -> the spin alone, PRET', ((x) => x.etat === 'PRET' && x.calls.length === 1)(await spin({ allow: 10n ** 30n })));
t('the spin reverts after its approve -> REFUSE at step 2', ((x) => x.etat === 'REFUSE' && /step 2 of 2/.test(x.pourquoi) && x.calls.length === 0)(await spin({ revert: '0x' + JV4.SEL_V4.spin })));
t('node without eth_simulateV1 -> APPROBATIONS said NOT simulated', ((x) => x.etat === 'APPROBATIONS' && x.simule === false && /NOT simulated/.test(x.pourquoi))(await spin({ simDown: true })));
t('too little TBLOCK -> REFUSE pointing to tblock_plan_swap', (await spin({ bal: 1n })).pourquoi.includes('tblock_plan_swap'));
t('stale on-chain price -> REFUSE said as such', /not fresh/.test((await spin({ stale: true })).pourquoi));
/* the gate: a retired V3 game, or any other address, is never planned */
t('a RETIRED V3 game -> REFUSE, nothing planned', JV4.RETIRES_V3.length > 0 && ((x) => x.etat === 'REFUSE' && x.calls.length === 0)(await spin({}, {}, JV4.RETIRES_V3[0])));
t('no game served -> NON_MESURE', (await spin({}, {}, null)).etat === 'NON_MESURE');
t('11 spins -> REFUSE', (await spin({}, { n: 11 })).etat === 'REFUSE');

p = await roll({}, { n: 2 });
t('roll x2 on one guess: approve the cap to the roll game, then rollMany (the page\'s bytes)', p.etat === 'PRET' && p.calls[1].to === JV4.ROLLS_V4
  && p.calls[1].data === JV4.appelRollMany(JV4.ROLLS_V4, [[0, 4, 5, 7, 2], [0, 4, 5, 7, 2]], JV4.capTblock(2n * UNIT)).data);
t('roll x1: roll(guess, cap)', ((x) => x.calls[1].data === JV4.appelRoll(JV4.ROLLS_V4, [0, 4, 5, 7, 2], JV4.capTblock(UNIT)).data)(await roll({})));
t('a guess out of range -> REFUSE', (await roll({}, { guesses: [[6, 0, 0, 0, 0]] })).etat === 'REFUSE');
t('a roll without a guess -> REFUSE', (await roll({}, { guesses: [] })).etat === 'REFUSE');

/* the published surface */
const os = OUTILS.find((x) => x.name === 'tblock_plan_spin'), orr = OUTILS.find((x) => x.name === 'tblock_plan_roll');
t('tblock_plan_spin listed read-only; schema refuses 11 spins', os && os.annotations.readOnlyHint && validerArguments(os, { wallet: W, spins: '11' }) !== null && validerArguments(os, { wallet: W, spins: '3' }) === null);
t('nothing published still sells the USDC / BlockRolls roll', !/0\.50 USDC|BlockRolls|NOT simulated/.test(JSON.stringify(OUTILS) + MCP_INSTRUCTIONS) && /TBLOCK/.test(orr.description));
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server: roll and spin on the V4 games once served, settle refused for them', s.includes("tblock_plan_spin: avecBudget((a) => planJeuV4Agent({ rpc: rpcRails, jeu: jeuxV4Servis() ? JV4.SLOTS_V4 : null, tblock: PACK_V4_TBLOCK },")
  && s.includes('tblock_plan_roll: avecBudget((a) => jeuxV4Servis() ? planJeuV4Agent({ rpc: rpcRails, jeu: JV4.ROLLS_V4, tblock: PACK_V4_TBLOCK },')
  && /tblock_plan_settle: avecBudget\(\(a\) => jeuxV4Servis\(\) \? \{ ok: false, etat: 'REFUSE'/.test(s));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
