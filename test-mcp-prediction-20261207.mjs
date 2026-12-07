// 2026-12-07: the prediction game as MCP tools (mcp-prediction.js: tblock_prediction_markets, tblock_plan_prediction).
// Pins: bet uses the page's own checks (betRefusals: admitted key, caps, side cap, betting window) + the key's USDC, an exact approve
// only when the allowance is short; claim needs payoutOf > 0; settle / expire / lock_strike only when dueAction says so; offer_agent
// needs isFactoryVault(vault, owner); accept_agent needs the owner's offer; every single-call plan is simulated from the wallet and a
// revert is REFUSE; an unread input is NON_MESURE. Bytes = prediction.js data.*.
// Bound: a fake node (market struct encoded as the V3 contract's 16 words); the live chain by the probe after the deploy.
import { readFileSync } from 'node:fs';
import { planPrediction, etatPrediction, PRED_ACTIONS } from './mcp-prediction.js';
import { SEL, data, read } from './prediction.js';
import { OUTILS, validerArguments } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const C = '0x' + 'c'.repeat(40), U = '0x' + 'e'.repeat(40), K = '0x' + '5'.repeat(40), O = '0x' + '6'.repeat(40), V = '0x' + '7'.repeat(40);
const w = (v) => BigInt(v).toString(16).padStart(64, '0');
const aw = (x) => x.slice(2).padStart(64, '0');
const NOW = 1_800_000_000;
const marche = (o = {}) => { const m = { state: 1, obsEnd: NOW + 7200, cap: 5_000_000n, strike: 0n, potY: 0n, potN: 0n, strikeAt: NOW + 5400, ...o };
  return '0x' + [0, 0, 0, m.state, 0, 0, m.obsEnd, m.cap, m.strike, 0, 0, m.potY, m.potN, 0, 0, m.strikeAt].map(w).join(''); };
const agent = (owner = O, perBet = 1_000_000n, perDay = 5_000_000n, stopped = 0) => '0x' + aw(owner) + aw(V) + w(perBet) + w(perDay) + w(stopped);
const fake = (o = {}) => {
  const st = { mkt: marche(), ag: agent(), spent: 0n, paused: 0n, bal: 10_000_000n, allow: 0n, payout: 0n, fv: 1n, offer: agent(O), now: NOW, revert: null, ...o };
  const rpc = async (method, p) => {
    if (method === 'eth_getBlockByNumber') return { timestamp: '0x' + st.now.toString(16) };
    const c = p[0];
    if (c.from) { if (st.revert && c.data.startsWith(st.revert)) throw new Error('execution reverted'); return '0x'; }
    const d = c.data;
    if (d.startsWith(SEL.market)) return st.mkt;
    if (d.startsWith(SEL.agents)) return st.ag;
    if (d.startsWith(SEL.spentOnDay)) return '0x' + w(st.spent);
    if (d === SEL.paused) return '0x' + w(st.paused);
    if (d.startsWith(SEL.ownerSideOf)) return '0x' + w(0) + w(0);
    if (c.to === U && d.startsWith(SEL.balanceOf)) return '0x' + w(st.bal);
    if (c.to === U && d.startsWith(SEL.allowance)) return '0x' + w(st.allow);
    if (d.startsWith(SEL.payoutOf)) return '0x' + w(st.payout);
    if (d.startsWith(SEL.isFactoryVault)) return '0x' + w(st.fv);
    if (d.startsWith(SEL.offeredAgent)) return st.offer;
    throw new Error('unexpected ' + d.slice(0, 10));
  };
  return rpc;
};
const plan = (a, o) => planPrediction({ rpc: fake(o), contrat: C, usdc: U, a: { wallet: K, ...a } });

let p = await plan({ action: 'bet', market: '3', side: 'yes', amount: '500000' });
t('bet: approve exactly 0.50 then bet(3, YES, 0.50), APPROBATIONS', p.etat === 'APPROBATIONS' && p.calls.length === 2 && p.calls[0].to === U
  && p.calls[0].data === data.approve(C, 500000n) && p.calls[1].data === data.bet(3, 0, 500000n) && p.owner === O);
p = await plan({ action: 'bet', market: '3', side: 'no', amount: '500000' }, { allow: 10n ** 12n });
t('bet with enough allowance: bet NO only, simulated -> PRET', p.etat === 'PRET' && p.calls.length === 1 && p.calls[0].data === data.bet(3, 1, 500000n));
t('bet from a key not admitted -> REFUSE with the setup path', (p = await plan({ action: 'bet', market: '3', side: 'yes', amount: '500000' }, { ag: agent('0x' + '0'.repeat(40)) })).etat === 'REFUSE' && /offer_agent/.test(p.setup));
t('bet above the key\'s per-bet cap -> REFUSE', (await plan({ action: 'bet', market: '3', side: 'yes', amount: '2000000' })).pourquoi.includes('per-bet cap'));
t('bet under 0.10 -> REFUSE', (await plan({ action: 'bet', market: '3', side: 'yes', amount: '50000' })).pourquoi.includes('minimum'));
t('bet after betting closed -> REFUSE', (await plan({ action: 'bet', market: '3', side: 'yes', amount: '500000' }, { now: NOW + 5400 - 3600 })).pourquoi.includes('closed'));
t('bet with too little USDC on the key -> REFUSE', (await plan({ action: 'bet', market: '3', side: 'yes', amount: '500000' }, { bal: 1n })).pourquoi.includes('holds'));
t('bet on a full side -> REFUSE', (await plan({ action: 'bet', market: '3', side: 'yes', amount: '500000' }, { mkt: marche({ potY: 2_400_000n }) })).pourquoi.includes('full'));
t('bet with no side -> REFUSE', (await plan({ action: 'bet', market: '3', amount: '500000' })).etat === 'REFUSE');
t('bet refused by the chain -> REFUSE', (await plan({ action: 'bet', market: '3', side: 'yes', amount: '500000' }, { allow: 10n ** 12n, revert: SEL.bet })).etat === 'REFUSE');

t('claim with a payout -> PRET claim(3)', ((x) => x.etat === 'PRET' && x.calls[0].data === data.claim(3) && x.payoutRaw === '700000')(await plan({ action: 'claim', market: '3' }, { payout: 700000n })));
t('claim with nothing -> REFUSE', (await plan({ action: 'claim', market: '3' })).etat === 'REFUSE');
t('settle a market past its end, within grace -> PRET', (await plan({ action: 'settle', market: '3' }, { now: NOW + 7200 + 60 })).calls[0]?.data === data.settle(3));
t('settle too early -> REFUSE', (await plan({ action: 'settle', market: '3' })).etat === 'REFUSE');
t('settle when expire is due -> REFUSE naming expire', (await plan({ action: 'settle', market: '3' }, { now: NOW + 7200 + 1801 })).pourquoi.includes('expire'));
t('lock_strike in its window -> PRET', (await plan({ action: 'lock_strike', market: '3' }, { now: NOW + 5400 + 10 })).calls[0]?.data === data.lockStrike(3));
t('no market -> REFUSE', (await plan({ action: 'claim', market: '3' }, { mkt: marche({ state: 0 }) })).etat === 'REFUSE');
t('market unread -> NON_MESURE', (await planPrediction({ rpc: async (m) => { if (m === 'eth_getBlockByNumber') return { timestamp: '0x1' }; throw new Error('down'); }, contrat: C, usdc: U, a: { action: 'claim', wallet: K, market: '1' } })).etat === 'NON_MESURE');

p = await plan({ action: 'offer_agent', wallet: O, agent: K, vault: V, perBet: '1000000', perDay: '5000000' });
t('offer_agent: setAgent(key, vault, caps), PRET', p.etat === 'PRET' && p.calls[0].data === data.setAgent(K, V, 1000000n, 5000000n));
t('offer_agent with a vault not the owner\'s -> REFUSE', (await plan({ action: 'offer_agent', wallet: O, agent: K, vault: V, perBet: '1', perDay: '5' }, { fv: 0n })).etat === 'REFUSE');
t('offer_agent perBet > perDay -> REFUSE', (await plan({ action: 'offer_agent', wallet: O, agent: K, vault: V, perBet: '9', perDay: '5' })).etat === 'REFUSE');
t('accept_agent with an offer -> acceptAgent(owner), PRET', ((x) => x.etat === 'PRET' && x.calls[0].data === data.acceptAgent(O))(await plan({ action: 'accept_agent', owner: O })));
t('accept_agent without an offer -> REFUSE', (await plan({ action: 'accept_agent', owner: O }, { offer: agent('0x' + '0'.repeat(40)) })).etat === 'REFUSE');
t('no game served / bad action -> REFUSE', (await planPrediction({ rpc: fake(), contrat: null, usdc: U, a: { action: 'claim', wallet: K } })).etat === 'REFUSE' && (await plan({ action: 'swap' })).etat === 'REFUSE');

const body = { ok: true, address: C.toUpperCase().replace('0X', '0x'), nowS: 1, paused: false, open: [{ id: 88, sym: 'GOOGL', kind: 'Hourly', window: 'YES if ...', strike: '287.90', betting: false, closesAt: 5, obsEnd: 9, potYes: '0.00', potNo: '0.00', sideCap: '2.50', stock: '0xb2' }], due: null };
const e = etatPrediction(body);
t('markets trimmed, contract lower case', e.etat === 'PRET' && e.contract === C && e.open[0].stock === 'GOOGL' && e.open[0].question === 'YES if ...' && e.open[0].sideCapUsdc === '2.50');
t('markets unread -> NON_MESURE', etatPrediction(null).etat === 'NON_MESURE' && etatPrediction({ ok: false, why: 'x' }).pourquoi === 'x');

const tp = OUTILS.find((x) => x.name === 'tblock_plan_prediction');
t('listed read-only; enum = PRED_ACTIONS', tp && tp.annotations.readOnlyHint && JSON.stringify(tp.inputSchema.properties.action.enum) === JSON.stringify(PRED_ACTIONS)
  && OUTILS.find((x) => x.name === 'tblock_prediction_markets').annotations.readOnlyHint);
t('schema: a bad side refused', validerArguments(tp, { action: 'bet', wallet: K, market: '3', side: 'up', amount: '1' }) !== null && validerArguments(tp, { action: 'bet', wallet: K, market: '3', side: 'yes', amount: '100000' }) === null);
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server wiring: the page reader, the relay\'s game, under the plan budget', s.includes('tblock_prediction_markets: async () => etatPrediction(await lecteurPrediction.read().catch(() => null)),')
  && s.includes('tblock_plan_prediction: avecBudget((a) => planPrediction({ rpc: rpcRails, contrat: PREDICTION_ADR, usdc: USDC_BASE, a })),'));
/* 2026-12-07: approve + bet as one eth_simulateV1 sequence (mcp-sim.js) */
{ const { avecSim } = await import('./test-sim-fake.mjs');
  const BET = { wallet: K, action: 'bet', market: '3', side: 'yes', amount: '500000' };
  const r = avecSim(fake()); const x = await planPrediction({ rpc: r, contrat: C, usdc: U, a: BET });
  t('sim: bet sequence (approve, bet) simulated from the key -> PRET', x.etat === 'PRET' && x.simule === true && r.log.length === 1 && r.log[0].length === 2
    && r.log[0].every((c) => c.from === K) && r.log[0][0].data === x.calls[0].data && r.log[0][1].data === x.calls[1].data);
  const y = await planPrediction({ rpc: avecSim(fake(), { revertAt: 1 }), contrat: C, usdc: U, a: BET });
  t('sim: the bet reverts after its approve -> REFUSE at step 2, no calls', y.etat === 'REFUSE' && /step 2 of 2/.test(y.pourquoi) && y.calls.length === 0); }
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
