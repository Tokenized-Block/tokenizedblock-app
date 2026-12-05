/* test-spore-gasdesk-20261203.mjs -- what a Spore owes for its network fees and how its purse pays it: ledger, plan, guard. Pure.
 *   DOES NOT PROVE: the desk contract (forge tests), the live round (rehearsal on a fork), the pool's real price. */
import { readFileSync } from 'node:fs';
import { createSporeGas, GAS_RULES as R } from './spore-gas.js';
import { deskStep, deskData, deskSel, deskFromEnv, deskTopic, amountDue, usdcOf, DESK } from './spore-gasdesk.js';
import { XP_SEL, xpData, X402 } from './x402-purse-client.js';
import { verifierEnvoiSpore } from './spore-keeper.js';
import { feedLine } from './spore-family.js';
import { ledgerOf, storyOf } from './spore-ledger.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + String(d ?? '')); } };
const A = (c) => '0x' + c.repeat(40), W = (n) => '0x' + BigInt(n).toString(16).padStart(64, '0'), N = '0x' + 'ab'.repeat(32), NOW = 1796256000;
const BODY = A('1'), PURSE = A('2'), DSK = A('3'), POOL = A('4'), KEEP = A('5'), OWN = A('9');
/* 1,650 USDC an ETH: price = 1650e6 / 1e18 raw USDC a wei; sqrt(price) * 2^96 */
const SQ = BigInt(Math.round(Math.sqrt(1650e6 / 1e18) * 2 ** 64)) << 32n;
t('price: 0.0001 ETH is about 0.165 USDC', (() => { const v = usdcOf(10n ** 14n, SQ); return v > 164000n && v < 166000n; })(), String(usdcOf(10n ** 14n, SQ)));
t('an absurd or unread price = null', usdcOf(1n, null) === null && usdcOf(1n, 1n << 96n) === null);
t('due: at least 0.05, at most 0.10, half of the daily budget, what the purse holds', amountDue({ owedUsdc: 49999n, perDay: 1000000n, left: 1000000n, balance: 1000000n }) === 0n
  && amountDue({ owedUsdc: 900000n, perDay: 1000000n, left: 1000000n, balance: 1000000n }) === DESK.max && amountDue({ owedUsdc: 900000n, perDay: 100000n, left: 100000n, balance: 1000000n }) === 50000n
  && amountDue({ owedUsdc: 900000n, perDay: 100000n, left: 97000n, balance: 1000000n }) === 47000n && amountDue({ owedUsdc: 900000n, perDay: 100000n, left: 60000n, balance: 1000000n }) === 0n && amountDue({ owedUsdc: 900000n, perDay: 1000000n, left: 1000000n, balance: 60000n }) === 60000n);
/* the ledger */
const mk = () => { const c = { disk: null }; const g = createSporeGas({ now: () => NOW * 1000, read: () => c.disk && JSON.parse(c.disk), write: (x) => { c.disk = JSON.stringify(x); } });
  return { c, g, again: () => createSporeGas({ now: () => NOW * 1000, read: () => JSON.parse(c.disk) }) }; };
const cost = (kind, wei, o = {}) => ({ body: BODY, family: OWN, kind, wei, bill: true, ...o });
{ const { g, again } = mk(); g.spend(cost('grow', 10n ** 14n)); g.spend(cost('trade', 10n ** 13n)); g.spend(cost('soloSell', 10n ** 13n)); g.spend(cost('soloSell', -(10n ** 12n)));
  t('births, trades and sales are all owed, at their receipt', g.owed(BODY) === 119n * 10n ** 12n, g.owed(BODY));
  g.spend({ ...cost('bet', 10n ** 13n), bill: false }); t('no desk: nothing is owed', g.owed(BODY) === 119n * 10n ** 12n);
  g.spend(cost('bet', 10n ** 13n, { body: null })); t('no Spore: nothing is owed', g.state().owedWei === String(119n * 10n ** 12n));
  g.payment({ body: BODY, wei: '5' }); t('a restart keeps what is owed and the payment in progress', again().owed(BODY) === g.owed(BODY) && again().payment().wei === '5');
  g.paid(BODY, 19n * 10n ** 12n); t('a payment lowers it', g.owed(BODY) === 10n ** 14n); g.paid(BODY, 10n ** 18n); t('never under 0', g.owed(BODY) === 0n);
  g.spend(cost('grow', 10n ** 18n)); t('a bound on what one Spore can owe', g.owed(BODY) === R.owedMax); }
/* the steps */
const chain = (o = {}) => {
  const m = { KEEPER: W(KEEP), used: W(0), pool: W(POOL), slot: W(SQ), deskBal: W(0), purseBal: W(200000), payee: W(0), payable: W(1), perDay: W(200000), day: W(0), spent: W(0), roots: W(32) + W(1).slice(2) + W(OWN).slice(2), ...o };
  return async (to, d) => {
    if (to === X402.usdc) return d.startsWith(deskSel.used) ? m.used : d.startsWith(XP_SEL.DOMAIN_SEPARATOR) ? W(1) : d === xpData.balanceOf(DSK) ? m.deskBal : m.purseBal;
    if (to === DSK) return d === deskSel.KEEPER ? m.KEEPER : m.pool;
    if (to === POOL) return m.slot;
    for (const [k, s] of [['roots', deskSel.rootsOf], ['payee', XP_SEL.payee], ['payable', XP_SEL.payable_], ['perDay', XP_SEL.perDay], ['day', XP_SEL.day], ['spent', XP_SEL.spentToday]]) if (d.startsWith(s)) return m[k];
    throw new Error('unexpected read');
  };
};
const E = (o = {}) => ({ address: BODY, cash: 1000000n, purse: { address: PURSE, balance: 200000n }, ...o });
const pause = new Map(), T = (c) => W(c);
/* the logs of USDC: used = the nonce's own event, transfers = what the purse paid the desk */
const LOGS = (o = {}) => async (f) => { if (o.fail) throw new Error('429'); const isUsed = f.topics[0] === deskTopic.used; if (f.address !== X402.usdc || f.topics[1] !== T(PURSE) || f.topics[2] !== (isUsed ? N : T(DSK))) return [];
  return isUsed ? (o.used === undefined ? [{ transactionHash: '0xaa' }] : o.used) : (o.paid === undefined ? [{ transactionHash: '0xaa', data: W(100000) }] : o.paid); };
/* the receipt of the transaction that used the nonce */
const REC = (o = {}) => async (h) => (o.late ? null : { status: '0x1', logs: (o.paid === undefined ? [{ data: W(100000) }] : o.paid).map((l) => ({ address: X402.usdc, topics: [deskTopic.transfer, W(PURSE), W(DSK)], ...l })) });
const go = (g, o = {}, e = E(), nowS = NOW, l = {}, spores = new Set([BODY])) => deskStep({ desk: DSK, keeper: KEEP, ledger: g, bodies: [e], call: chain(o), logs: LOGS(l), receipt: REC(l), nowS, nonce: N, block: 1000, pause, spores });
const owing = (wei = 10n ** 14n) => { const x = mk(); x.g.spend(cost('grow', wei)); return x.g; };
{ const g = owing(), s = await go(g);
  t('it owes 0.165: its purse allows 0.10 to the desk', s && s.kind === 'payGas' && s.value === 100000n && s.purse === PURSE && s.desk === DSK && s.wei > 60n * 10n ** 12n && s.wei < 61n * 10n ** 12n, JSON.stringify(s, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
  g.payment({ body: BODY, purse: PURSE, value: String(s.value), validBefore: s.validBefore, nonce: N, block: 900, wei: String(s.wei) });
  const c = await go(g); t('then it is taken, exactly', c.kind === 'collect' && c.value === s.value && c.nonce === N);
  t('unread: nothing moves', (await go(g, { used: '0x' })) === null && g.payment() !== null);
  t('taken (by anyone): counted once, no second payment', (await go(g, { used: W(1) })) === null && g.payment() === null && g.owed(BODY) === 10n ** 14n - s.wei); }
{ const g = owing(); g.payment({ body: BODY, purse: PURSE, value: '1', validBefore: NOW - 100, nonce: N, wei: '9' }); await go(g); t('never taken in time: still owed, asked again in a day', g.payment() === null && g.owed(BODY) === 10n ** 14n && (await go(g)) === null && pause.get(BODY) === NOW + 86400); pause.clear(); }
{ const P = () => ({ body: BODY, purse: PURSE, value: '100000', validBefore: NOW + 500, nonce: N, block: 900, wei: '9' }), u = { used: W(1) };
  for (const [m, l] of [['no transfer', { paid: [] }], ['another amount', { paid: [{ data: W(1) }] }], ['to someone else', { paid: [{ data: W(100000), topics: [deskTopic.transfer, W(PURSE), W(A('8'))] }] }], ['another token', { paid: [{ data: W(100000), address: A('8') }] }]]) {
    const g = owing(); g.payment(P()); await go(g, u, E(), NOW, l); t('D3: nonce used, ' + m + ': still owed, that Spore waits a day', g.payment() === null && g.owed(BODY) === 10n ** 14n && pause.has(BODY)); pause.clear(); }
  for (const l of [{ fail: true }, { used: [] }, { late: true }]) { const g = owing(); g.payment(P()); await go(g, u, E(), NOW, l).catch(() => {}); t('logs not read: it stays in progress', g.payment() !== null && g.owed(BODY) === 10n ** 14n); } }
t('D6: a root that is itself a Spore, or no root read: never billed', (await go(owing(), { roots: W(32) + W(2).slice(2) + W(OWN).slice(2) + W(A('6')).slice(2) }, E(), NOW, {}, new Set([BODY, A('6')]))) === null && (await go(owing(), { roots: '0x' })) === null);
t('nothing owed, nothing held: nothing to do', (await go(mk().g)) === null);
t('too little owed: it waits', (await go(owing(10n ** 13n))) === null);
t('a desk that pays another keeper: never', (await go(owing(), { KEEPER: W(A('7')) })) === null && (await go(owing(), { KEEPER: W(A('7')), deskBal: W(5000000) })) === null);
t('its owner said no: never', (await go(owing(), { payable: W(0) })) === null);
t('asleep: never', (await go(owing(), {}, E({ asleep: true }))) === null);
{ const g = mk().g; g.spend(cost('breed', 10n ** 14n, { bill: [BODY, A('6')] })); t('a birth: half to each parent', g.owed(BODY) === 5n * 10n ** 13n && g.owed(A('6')) === 5n * 10n ** 13n); }
t('braked, moved or no purse: never', (await go(owing(), {}, E({ braked: true }))) === null && (await go(owing(), {}, E({ moved: true }))) === null && (await go(owing(), {}, E({ purse: null }))) === null);
t('no price, no payment', (await go(owing(), { slot: W(0) })) === null);
{ const s = await go(owing(), { purseBal: W(10000) }); t('a short purse is refilled from its cash', s && s.kind === 'fundPurse' && s.amount === 90000n, s && s.amount);
  t('not with its last cash', (await go(owing(), { purseBal: W(10000) }, E({ cash: 150000n }))) === null); }
{ const s = await go(mk().g, { deskBal: W(1000000) }); t('1 USDC in the desk: turned into gas for the keeper', s && s.kind === 'convert'); }
/* the guard */
const bornes = { gasMaxParTx: 8000000, maxFeeWei: 10n ** 12n }, vb = NOW + 540;
const purses = () => ({ byBody: new Map([[BODY, { purse: PURSE, balance: 200000n }]]), x402: new Map([[BODY, { purse: PURSE, payees: new Set([DSK, A('8')]), serviceLeft: 200000n }]]) });
const guard = (tx, prevu, desk = DSK) => { try { verifierEnvoiSpore({ chainId: 8453, gas: 400000n, maxFeePerGas: 1n, value: 0n, ...tx }, { spores: new Set([BODY]), factory: A('f'), chainId: 8453, bornes, prevu, desk, purses: purses() }); return 'ok'; } catch (e) { return e.message; } };
const pg = { kind: 'payGas', body: BODY, to: DSK, value: 80000n, validBefore: vb, nonce: N }, ptx = (to = DSK, v = 80000n) => ({ to: PURSE, data: xpData.approvePayment(to, v, vb, N) });
t('guard: network fees to the desk', guard(ptx(), pg) === 'ok', guard(ptx(), pg));
t('guard: not another payee, not over the budget, not without a desk, not another amount', guard(ptx(A('8')), { ...pg, to: A('8') }) !== 'ok' && guard(ptx(DSK, 200001n), { ...pg, value: 200001n }) !== 'ok' && guard(ptx(), pg, null) !== 'ok' && guard(ptx(DSK, 90000n), pg) !== 'ok');
const co = { kind: 'collect', body: BODY, purse: PURSE, value: 80000n, validBefore: vb, nonce: N }, ctx = { to: DSK, data: deskData.collect(PURSE, 80000n, vb, N) };
t('guard: collect exactly, on the desk', guard(ctx, co) === 'ok', guard(ctx, co));
t('guard: collect elsewhere, from another purse, with value, other data, no desk: refused', [guard({ ...ctx, to: A('6') }, co), guard(ctx, { ...co, purse: A('6') }), guard({ ...ctx, value: 1n }, co), guard({ ...ctx, data: deskData.collect(PURSE, 1n, vb, N) }, co), guard(ctx, co, null)].every((x) => x !== 'ok'));
t('guard: convert only on the desk', guard({ to: DSK, data: deskData.convert() }, { kind: 'convert' }) === 'ok' && guard({ to: A('6'), data: deskData.convert() }, { kind: 'convert' }) !== 'ok' && guard({ to: DSK, data: deskData.convert() }, { kind: 'convert' }, null) !== 'ok');
t('env: an address or nothing', deskFromEnv(undefined) === null && deskFromEnv('0x12') === null && deskFromEnv(A('0')) === null && deskFromEnv(DSK) === DSK);
t('family feed: in plain words', /paid 0\.08 USDC for its network fees/.test(feedLine({ kind: 'collect', body: BODY, amount: '80000' })) && /set aside 0\.08 USDC/.test(feedLine({ kind: 'payGas', body: BODY, amount: '80000' })), feedLine({ kind: 'collect', body: BODY, amount: '80000' }));
{ const sp = { address: BODY, owners: [OWN], cash: '0', engaged: '0', purse: { address: PURSE, balance: '0' }, vaults: [] }, rows = [{ b: 1, tx: '0x1', li: '0x0', from: OWN, to: BODY, v: '5000000' }, { b: 2, tx: '0x2', li: '0x0', from: PURSE, to: DSK, v: '80000' }];
  const l = ledgerOf(sp, rows, { desk: DSK.toUpperCase().replace('0X', '0x') }); t('account: network fees on their own line, inside its result', l.fees === '80000' && l.otherOut === '0' && l.result === '-5000000', JSON.stringify(l));
  t('story: it pays its network fees', storyOf([sp], rows, { desk: DSK })[0].kind === 'fees' && storyOf([sp], rows)[0].kind === 'out'); }
{ const at = 1796885877, v = DSK + '@' + at; t('env: address@time is off before it, on from it; a bad time is no desk', deskFromEnv(v, at - 1) === null && deskFromEnv(v, at) === DSK && deskFromEnv(v, Infinity) === DSK && deskFromEnv(DSK + '@soon', Infinity) === null && deskFromEnv(DSK + '@', Infinity) === null); }
{ const g = mk().g, other = A('5'), p = { desk: other, body: BODY, purse: PURSE, value: '80000', validBefore: 1000, nonce: '0x' + '77'.repeat(32), block: 1, wei: '5' }, rec = async () => ({ status: '0x1', logs: [{ address: X402.usdc, topics: [deskTopic.transfer, W(PURSE), W(other)], data: W(80000) }] });
  const run = (used, nowS) => { g.payment(p); return deskStep({ desk: DSK, keeper: A('9'), ledger: g, bodies: [], call: async () => W(used), logs: async () => [{ transactionHash: '0xaa' }], receipt: rec, nowS, nonce: '0x', block: 10 }); };
  const pause = await run(0, 10); t('N2: allowed for another desk: never collected by the new one', pause === null && g.payment() !== null);
  g.spend({ body: BODY, family: 'f', kind: 'grow', wei: 100n, bill: true }); const o = g.owed(BODY); await run(1, 10); t('N2: paid to the desk it was allowed for: counted', g.owed(BODY) === o - 5n && g.payment() === null, String(g.owed(BODY))); }
{ const g = mk().g; g.spend({ body: BODY, family: 'f', kind: 'breed', wei: 10n ** 14n, bill: [null, A('6')] }); t('a birth where one parent does not accept the desk: the other still owes only its half', g.owed(A('6')) === 5n * 10n ** 13n && g.owed(BODY) === 0n); }
{ const s = await go(owing(), { purseBal: W(10000) }, E({ purse: { address: PURSE, balance: 10000n, fundCap: 60000n } })); t('a refill never goes over what the purse may hold', s && s.kind === 'fundPurse' && s.amount === 50000n, s && s.amount);
  for (const c of [0n, 15000n]) t('a purse that may hold only ' + c + ': no refill asked', (await go(owing(), { purseBal: W(10000) }, E({ purse: { address: PURSE, balance: 10000n, fundCap: c } }))) === null); }
{ const g = owing(); g.payment({ body: BODY, purse: PURSE, value: '100000', validBefore: NOW - 86401, nonce: N, block: 900, wei: '9' }); await go(g, { used: W(1) }, E(), NOW, { fail: true }).catch(() => {});
  t('logs that fail for a day: it ends, counted as paid (never billed twice)', g.payment() === null && g.owed(BODY) === 10n ** 14n - 9n); }
{ let writes = []; const g = createSporeGas({ now: () => NOW * 1000, write: (x) => writes.push(JSON.parse(JSON.stringify(x))) }); g.spend(cost('grow', 10n ** 14n)); g.payment({ body: BODY, purse: PURSE, value: '100000', validBefore: NOW + 500, nonce: N, block: 900, wei: '9' }); writes = []; await go(g, { used: W(1) });
  t('a payment is counted and closed in one write', writes.length === 1 && writes[0].pay === null && writes[0].owe[BODY] === String(10n ** 14n - 9n), JSON.stringify(writes)); }
{ const big = { kind: 'payGas', body: BODY, to: DSK, value: DESK.max + 1n, validBefore: NOW + 500, nonce: N }, at = (v) => { try { verifierEnvoiSpore({ to: PURSE, data: xpData.approvePayment(DSK, v, NOW + 500, N), value: 0n, chainId: 8453, gas: 300000n, maxFeePerGas: 1n }, { spores: new Set([BODY]), factory: A('f'), chainId: 8453, bornes: { gasMaxParTx: 8000000, maxFeeWei: 10n ** 12n }, desk: DSK, prevu: { ...big, value: v }, purses: { byBody: new Map([[BODY, { purse: PURSE, balance: 0n, fundCap: 1n, budgetLeft: 0n }]]), x402: new Map([[BODY, { purse: PURSE, payees: new Set([DSK]), serviceLeft: 10n ** 9n }]]) } }); return null; } catch (e) { return e.message; } };
  t('guard: at most 0.10 USDC of network fees a payment', at(DESK.max) === null && /over the most/.test(at(DESK.max + 1n)), at(DESK.max)); }
const kp = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8');
t('keeper: a desk revert never puts a Spore aside; a refused collect waits 20 s; a refused step lets the next Spore go', kp.includes("!['payGas', 'collect', 'convert'].includes(v.kind)") && kp.includes("prevu.kind === 'collect' ? 20000") && kp.includes('bureauPause.set(s.body, ts + 3600)'));
const sv = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server: the v1.9, v1.10 and v1.11 keepers only (game832, 05/12), off when the variable is absent', sv.split('gasDesk: process.env.SPORE_GAS_DESK || null').length === 4);
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
