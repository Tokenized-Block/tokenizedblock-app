// 2026-12-07: the Spore card's owner buttons as one MCP tool (mcp-spore-manage.js, tblock_plan_spore).
// Pins: the calls are the Spore page's own planners' bytes (planStart / planPause / planTopUp / planRevive, withdrawAll for the brake);
// a wallet that is not an owner is refused, a child Spore (owned by its parent Spores) is refused, a moved Spore points to its new
// address; USDC actions check the wallet balance; without an approve every call is simulated from the wallet and a revert is REFUSE.
// Bound: a fake node; the real chain is exercised by the live probe after the deploy (only reads and eth_call, nothing sent).
import { readFileSync } from 'node:fs';
import { planSpore, ACTIONS } from './mcp-spore-manage.js';
import { planStart, planTopUp, planRevive, SEL_PURSE, SEL_PAYEE, SEL_PER_DAY, USDC, X402_DAY } from './spore-setup.js';
import { spData, SP_SEL } from './spore.js';
import { SPORE_TOOLS } from './spore-tools.js';
import { OUTILS, validerArguments } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const W = '0x' + '5'.repeat(40), X = '0x' + '6'.repeat(40), S = '0x' + 'a'.repeat(40), PU = '0x' + 'b'.repeat(40), CH = '0x' + 'c'.repeat(40), S2 = '0x' + 'd'.repeat(40);
const w64 = (v) => '0x' + BigInt(v).toString(16).padStart(64, '0');
const spore = (o = {}) => ({ address: S, owners: [W], revealed: true, picks: [1, 2], grown: 2, betAdmitted: false, solo: null, principal: '5000000',
  vaults: [{ address: '0x' + '1'.repeat(40) }, { address: '0x' + '2'.repeat(40) }], ...o });
const api = (sp, extra = []) => ({ ok: true, features: { solo: true }, spores: [sp, ...extra] });
const fake = ({ bal = 10_000_000n, purse = PU, listed = [], perDay = 0n, revert = null } = {}) => {
  const seen = [];
  const rpc = async (m, [c]) => {
    if (c.from) { seen.push(c); if (revert && c.data.startsWith(revert)) throw new Error('execution reverted'); return '0x'; }
    if (c.to === S && c.data === SEL_PURSE) return w64(BigInt(purse || 0));
    if (c.to === PU && c.data === SEL_PER_DAY) return w64(perDay);
    if (c.to === PU && c.data.startsWith(SEL_PAYEE)) return w64(listed.includes('0x' + c.data.slice(-40)) ? 1 : 0);
    if (c.to === USDC && c.data.startsWith(SP_SEL.balanceOf)) { if (bal === null) throw new Error('down'); return w64(bal); }
    throw new Error('unexpected read ' + c.to + ' ' + c.data.slice(0, 10));
  };
  rpc.seen = seen; return rpc;
};

// start
let rpc = fake();
let p = await planSpore({ api: api(spore()), rpc, spore: S, wallet: W, action: 'start' });
const ref = planStart(spore(), { soloAvailable: true, purse: PU, payeesMissing: SPORE_TOOLS.map((x) => x.payTo), purseBudget: 0n });
t('start: PRET, simulated from the wallet', p.ok && p.etat === 'PRET' && rpc.seen.length === p.calls.length && rpc.seen.every((c) => c.from === W));
t('start: the Spore page\'s planStart bytes, bets + solo + every tool + the budget', JSON.stringify(p.calls.map((c) => c.data)) === JSON.stringify(ref.calls.map((c) => c.data))
  && p.calls[0].data === spData.setBetting(100000n, 500000n) && p.calls.length === 2 + SPORE_TOOLS.length + 1);
t('start already playing, purse all listed, budget set -> REFUSE', (await planSpore({ api: api(spore({ betAdmitted: true, solo: { perDay: '1' } })),
  rpc: fake({ listed: SPORE_TOOLS.map((x) => x.payTo), perDay: X402_DAY }), spore: S, wallet: W, action: 'start' })).etat === 'REFUSE');
t('start while playing, only a tool missing -> REFUSE (the page never offers a tools-only signature)', (await planSpore({ api: api(spore({ betAdmitted: true, solo: { perDay: '1' } })),
  rpc: fake({ perDay: X402_DAY }), spore: S, wallet: W, action: 'start' })).pourquoi.includes('already playing'));
t('start, a setter reverts in simulation -> REFUSE', (await planSpore({ api: api(spore()), rpc: fake({ revert: SP_SEL.setSolo }), spore: S, wallet: W, action: 'start' })).etat === 'REFUSE');
t('start on a Spore still growing -> REFUSE', (await planSpore({ api: api(spore({ grown: 1 })), rpc: fake(), spore: S, wallet: W, action: 'start' })).etat === 'REFUSE');

// guards
t('not an owner -> REFUSE, owners named', (await planSpore({ api: api(spore()), rpc: fake(), spore: S, wallet: X, action: 'pause' })).pourquoi.includes(W));
const enfant = spore({ address: CH, owners: [S, S2] });
t('a child (owned by its parent Spores) -> REFUSE with why', (await planSpore({ api: api(spore(), [enfant, spore({ address: S2 })]), rpc: fake(), spore: CH, wallet: W, action: 'brake' })).pourquoi.includes('parent Spores'));
t('moved -> REFUSE naming the new address', (await planSpore({ api: api(spore({ movedTo: S2 })), rpc: fake(), spore: S, wallet: W, action: 'pause' })).pourquoi.includes(S2));
t('not in the colony -> NON_MESURE', (await planSpore({ api: api(spore()), rpc: fake(), spore: S2, wallet: W, action: 'pause' })).etat === 'NON_MESURE');
t('colony unread -> NON_MESURE', (await planSpore({ api: { ok: true }, rpc: fake(), spore: S, wallet: W, action: 'pause' })).etat === 'NON_MESURE');
t('unknown action -> REFUSE', (await planSpore({ api: api(spore()), rpc: fake(), spore: S, wallet: W, action: 'sell' })).etat === 'REFUSE');
t('owner compared in lower case', (await planSpore({ api: api(spore({ owners: [W.toUpperCase().replace('0X', '0x')] })), rpc: fake(), spore: S, wallet: W, action: 'brake' })).ok);

// pause / brake
t('pause while betting -> setBetting(0,0) and setSolo(0,0), PRET', (p = await planSpore({ api: api(spore({ betAdmitted: true, solo: { perDay: '3900000' } })), rpc: fake(), spore: S, wallet: W, action: 'pause' })).etat === 'PRET'
  && p.calls[0].data === spData.setBetting(0n, 0n) && p.calls[1].data === spData.setSolo(0n, 0n));
t('pause while not betting -> REFUSE', (await planSpore({ api: api(spore()), rpc: fake(), spore: S, wallet: W, action: 'pause' })).etat === 'REFUSE');
t('brake = withdrawAll on the Spore, PRET', (p = await planSpore({ api: api(spore()), rpc: fake(), spore: S, wallet: W, action: 'brake' })).etat === 'PRET'
  && p.calls.length === 1 && p.calls[0].to === S && p.calls[0].data === SP_SEL.withdrawAll);
t('brake already braked -> REFUSE', (await planSpore({ api: api(spore({ principal: '0' })), rpc: fake(), spore: S, wallet: W, action: 'brake' })).etat === 'REFUSE');
t('brake refused by the chain -> REFUSE', (await planSpore({ api: api(spore()), rpc: fake({ revert: SP_SEL.withdrawAll }), spore: S, wallet: W, action: 'brake' })).etat === 'REFUSE');

// topup / revive
p = await planSpore({ api: api(spore()), rpc: fake(), spore: S, wallet: W, action: 'topup', amount: '2000000' });
t('topup: APPROBATIONS, planTopUp bytes (exact approve 2 USDC + topUp)', p.etat === 'APPROBATIONS' && JSON.stringify(p.calls.map((c) => c.data)) === JSON.stringify(planTopUp(spore(), 2000000n).calls.map((c) => c.data)) && p.amount === '2000000');
t('topup default = 5 USDC', (await planSpore({ api: api(spore()), rpc: fake(), spore: S, wallet: W, action: 'topup' })).amount === '5000000');
t('topup over the balance -> REFUSE', (await planSpore({ api: api(spore()), rpc: fake({ bal: 1_000_000n }), spore: S, wallet: W, action: 'topup' })).etat === 'REFUSE');
t('topup balance unread -> NON_MESURE', (await planSpore({ api: api(spore()), rpc: fake({ bal: null }), spore: S, wallet: W, action: 'topup' })).etat === 'NON_MESURE');
t('revive a living Spore -> REFUSE', (await planSpore({ api: api(spore()), rpc: fake(), spore: S, wallet: W, action: 'revive' })).etat === 'REFUSE');
p = await planSpore({ api: api(spore({ principal: '0' })), rpc: fake(), spore: S, wallet: W, action: 'revive' });
t('revive a braked Spore: planRevive bytes, APPROBATIONS', p.etat === 'APPROBATIONS' && JSON.stringify(p.calls.map((c) => c.data)) === JSON.stringify(planRevive(spore({ principal: '0' }), 5000000n).calls.map((c) => c.data)));

// MCP surface
const o = OUTILS.find((x) => x.name === 'tblock_plan_spore');
t('listed, read-only, action enum = ACTIONS', o && o.annotations.readOnlyHint === true && JSON.stringify(o.inputSchema.properties.action.enum) === JSON.stringify(ACTIONS));
t('arguments: spore + wallet + action required, a bad action refused', validerArguments(o, { spore: S, wallet: W, action: 'brake' }) === null
  && validerArguments(o, { spore: S, wallet: W }) !== null && validerArguments(o, { spore: S, wallet: W, action: 'sell' }) !== null);
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server wires it under the plan budget on the tblock_spores colony read', s.includes("tblock_plan_spore: avecBudget((a) => (SPORE_FACTORY_ADR ? planSpore({ api: corpsSporesApi(), rpc: rpcRails, spore: a.spore, wallet: a.wallet, action: a.action, amount: a.amount })"));
/* 2026-12-07: topup (approve + topUp) as one eth_simulateV1 sequence (mcp-sim.js) */
{ const { avecSim } = await import('./test-sim-fake.mjs');
  const r = avecSim(fake()); const x = await planSpore({ api: api(spore()), rpc: r, spore: S, wallet: W, action: 'topup', amount: '2000000' });
  t('sim: topup sequence simulated from the owner -> PRET', x.etat === 'PRET' && x.simule === true && r.log.length === 1 && r.log[0].length === x.calls.length && x.calls.length >= 2
    && r.log[0].every((c) => c.from === W));
  const y = await planSpore({ api: api(spore()), rpc: avecSim(fake(), { revertAt: 1 }), spore: S, wallet: W, action: 'topup', amount: '2000000' });
  t('sim: topUp reverts after its approve -> REFUSE at step 2', y.etat === 'REFUSE' && /step 2 of/.test(y.pourquoi) && y.calls.length === 0); }
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
