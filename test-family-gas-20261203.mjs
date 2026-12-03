/* test-family-gas-20261203.mjs -- the family gas accounts: who pays (spore-gas.js), what the keeper may send (family-gas.js), the amounts the page signs.
 *   DOES NOT PROVE: the contract (forge-spore tests), a live charge, a wallet's signature. */
import { readFileSync } from 'node:fs';
import { createSporeGas, GAS_RULES as R } from './spore-gas.js';
import { createFamilyGas, chargeData, verifyCharge, chargedIn, CHARGED, FG } from './family-gas.js';
import { weiOf, ethText, suggest } from './family-gas-panel.js';
import { adresseDe } from './signeur-secp256k1.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + String(d ?? '')); } };
const A = (c) => '0x' + c.repeat(40), D = 86400000, G = 10n ** 13n;   /* 0.00001 ETH */
const mk = (tanks = {}, o = {}) => { const c = { t: 20789 * D, disk: null }; return { c, g: createSporeGas({ now: () => c.t, read: () => c.disk && JSON.parse(c.disk), write: (x) => { c.disk = JSON.stringify(x); }, tank: (p) => tanks[p] || 0n, ...o }) }; };
const agent = (o = {}) => ({ body: null, family: A('a'), kind: 'trade', wei: G, ...o }), doIt = (g, a) => { const r = g.check(a); if (r === null) g.spend(a); return r; };
const wide = { rules: { lifeDay: 10n ** 18n } };
/* an agent with no Spore */
{ const { c, g } = mk({}, wide); let n = 0; while (doIt(g, agent()) === null && n < 99) n++;
  t('an agent with no Spore: its starter credit, then it waits, and why is read', n === 30 && /starter gas is used/.test(g.check(agent())) && /starter/.test(g.waitOf(A('a')).why), n);
  t('a bet of its 24/7 vault too', g.check(agent({ kind: 'vaultBet' })) !== null); t('its claims and sales never by their kind', g.check(agent({ kind: 'claim' })) === null && g.check(agent({ kind: 'soloSell' })) === null);
  t('another person is not touched', g.check(agent({ family: A('b') })) === null); c.t += 99 * D; t('the credit never comes back', g.check(agent()) !== null && g.starterLeft(A('a')) === 0n); }
/* a reserve */
{ const T = { [A('a')]: 20n * G }, { c, g } = mk(T, wide); let n = 0; for (let i = 0; i < 20; i++) if (doIt(g, agent()) === null) n++;
  t('the reserve pays first: nothing on the starter credit', n === 20 && g.tankOwed(A('a')) >= 19n * G && g.starterLeft(A('a')) >= R.starter - G, g.tankOwed(A('a')) + ' ' + g.starterLeft(A('a')));
  const o = g.tankOwed(A('a')); t('kept on the disk', mk(T, { read: () => JSON.parse(c.disk) }).g.tankOwed(A('a')) === o);
  t('what it owes counts as used: it cannot spend it twice', g.check(agent({ wei: R.starter + G })) !== null);
  g.tankPaid([[A('a'), 10n * G]]); t('a charge lowers what it owes', g.tankOwed(A('a')) === o - 10n * G); }
{ const T = { [A('a')]: 100n * G }, { g } = mk(T, wide); g.spend(agent()); g.spend(agent({ wei: -4n * G / 10n, at: 20789 * D })); t('the receipt corrects the reserve, not the credit', g.tankOwed(A('a')) === 6n * G / 10n && g.starterLeft(A('a')) === R.starter);
  T[A('a')] = 0n; g.spend(agent()); t('emptied before the charge: it still owes, the next goes on its credit', g.tankOwed(A('a')) === 6n * G / 10n && g.starterLeft(A('a')) === R.starter - G);
  T[A('a')] = 100n * G; g.spend(agent({ wei: -G, at: 20789 * D })); t('a correction goes where its send went', g.tankOwed(A('a')) === 6n * G / 10n && g.starterLeft(A('a')) === R.starter); }
/* two people, one family */
{ const { g } = mk({ [A('a')]: 100n * G, [A('b')]: 100n * G }, wide); g.spend({ body: A('3'), family: A('a') + '+' + A('b'), kind: 'bet', wei: 2n * G }); t('two people with gas: half each', g.tankOwed(A('a')) === G && g.tankOwed(A('b')) === G && g.starterLeft(A('a') + '+' + A('b')) === R.starter); }
{ const { g } = mk({ [A('a')]: 100n * G }, wide); g.spend(agent({ family: A('b') })); t('never the gas of another person', g.tankOwed(A('a')) === 0n); g.spend({ body: null, family: 'platform', kind: 'trade', wei: G }); t('the platform has no reserve', g.tankOwed().length === 0); }
/* a Spore whose purse pays: the reserve only takes over when the purse is late */
{ const T = { [A('a')]: 1000n * G }, { g } = mk(T, { rules: { lifeDay: 10n ** 18n, birthDay: 10n ** 18n } }), b = { body: A('1'), family: A('a'), value: 10n ** 12n, kind: 'grow', wei: 10n * G, bill: true };
  let n = 0; while (g.owed(A('1')) + b.wei <= R.owedMax) { g.spend(b); n++; } t('the purse owes first', n === 6 && g.tankOwed(A('a')) === 0n, n);
  t('late, the reserve carries it: it goes on', g.check(b) === null); g.spend(b); t('on the reserve, the purse owes no more', g.tankOwed(A('a')) === b.wei && g.owed(A('1')) === R.owedMax);
  T[A('a')] = 0n; t('without it, it waits', g.check(b) !== null); }
{ const { g } = mk({ [A('a')]: 10n ** 18n }, { rules: { lifeDay: 10n ** 18n } }); let n = 0; while (doIt(g, agent({ wei: 10n * G })) === null && n < 99) n++; t('what is not given back yet is bounded a day', n === 30, n);
  g.tankPaid([[A('a'), 300n * G]]); t('given back: the day goes on', g.check(agent()) === null); }
{ const { g } = mk({ [A('a')]: 5n * G }, wide); for (let i = 0; i < 9; i++) g.spend(agent()); t('it never owes more than the reserve holds', g.tankOwed(A('a')) <= 5n * G && g.starterLeft(A('a')) <= R.starter - 4n * G, g.tankOwed(A('a'))); }
{ const { g } = mk({ [A('a')]: 1000n * G }, wide), b = { body: A('1'), family: A('a'), value: 10n ** 12n, kind: 'grow', bill: true }; g.spend({ ...b, wei: 55n * G }); g.spend({ ...b, wei: 10n * G }); t('a cost the reserve carries is not also owed by the purse', g.owed(A('1')) === 55n * G && g.tankOwed(A('a')) === 10n * G); }
{ const { g } = mk({ [A('a')]: 100n * G, [A('b')]: 100n * G }, wide), b = { body: A('1'), family: A('a'), kind: 'breed', wei: 10n * G, sharers: A('a') + '+' + A('b') }; g.spend(b); t('a child between two families: their two reserves share its birth', g.tankOwed(A('a')) === 5n * G && g.tankOwed(A('b')) === 5n * G && g.check(b) === null);
  t('the keeper names the people of both parents', readFileSync('spore-keeper.js', 'utf8').includes("sharers: familyOf(prevu.a, lus) + '+' + familyOf(prevu.b, lus)")); }
/* what is sent */
const L = [[A('a'), 5n * G], [A('b'), 7n]], C = A('c'), tx = (o = {}) => ({ to: C, value: 0n, chainId: 8453, data: chargeData(L), gas: 100000n, maxFeePerGas: 10n ** 7n, ...o }), V = (x, o = {}) => { try { return verifyCharge(x, { contract: C, chainId: 8453, list: L, owed: () => 10n * G, ...o }); } catch (_) { return false; } };
t('the planned charge passes', V(tx()));
t('anything else throws', [tx({ to: A('d') }), tx({ value: 1n }), tx({ chainId: 1 }), tx({ data: chargeData([[A('a'), 6n * G], L[1]]) }), tx({ gas: FG.gasMax + 1n }), tx({ maxFeePerGas: FG.maxFeeWei + 1n })].every((x) => !V(x)) && !V(tx(), { owed: () => G }) && !V(tx({ data: chargeData([L[0], L[0]]) }), { list: [L[0], L[0]] }) && !V(tx({ data: chargeData([]) }), { list: [] }));
t('the calldata is the ABI of (address[],uint256[])', chargeData(L).length === 10 + 64 * 8 && BigInt('0x' + chargeData(L).slice(74, 138)) === 160n);
const logOf = (p, w, a = C) => ({ address: a, topics: [CHARGED, '0x' + p.slice(2).padStart(64, '0')], data: '0x' + BigInt(w).toString(16).padStart(64, '0') });
t('only our contract\'s events count, never a reverted one', chargedIn({ status: '0x1', logs: [logOf(A('a'), 5), logOf(A('b'), 9, A('d'))] }, C).length === 1 && chargedIn({ status: '0x0', logs: [logOf(A('a'), 5)] }, C).length === 0);
/* a round, with a made-up node and a made-up key */
{ const key = '0x' + '1'.repeat(64), me = adresseDe(key).toLowerCase(), c = { t: 20789 * D, sent: [], code: '0x', rec: null, nonce: 4, bal: 100n * G }; let disk = null;
  const kit = { address: C, runtime: '0x' + 'ab'.repeat(40) }; let F = null;
  const g = createSporeGas({ now: () => c.t, read: () => disk, write: (x) => { disk = JSON.parse(JSON.stringify(x)); }, tank: (p) => F.tank(p) });
  const rpc = async (m, p) => m === 'eth_getCode' ? c.code : m === 'eth_call' ? '0x' + (p[0].data.length < 12 ? me.slice(2).padStart(64, '0') : c.bal.toString(16).padStart(64, '0')) : m === 'eth_getBlockByNumber' ? { baseFeePerGas: '0x4c4b40' } : m === 'eth_estimateGas' ? '0x15f90' : m === 'eth_maxPriorityFeePerGas' ? '0x1' : m === 'eth_getTransactionCount' ? '0x' + c.nonce.toString(16) : m === 'eth_getTransactionReceipt' ? c.rec : m === 'eth_sendRawTransaction' ? (c.sent.push(p[0]), '0x1') : null;
  F = createFamilyGas({ kit, key, rpc, ledger: () => g, now: () => c.t });
  await F.round(); t('no contract yet: off, no reserve, nothing sent', F.state().state === 'OFF' && F.tank(A('a')) === 0n && !(await F.account(A('a'))).live);
  c.code = '0xdeadbeefdeadbeefdeadbeef'; await F.round(); t('another code there: never used', F.state().state === 'OFF');
  c.code = kit.runtime; g.spend(agent({ wei: 1n })); await F.round(); t('created: on by itself, the reserve is read', F.state().state === 'ON' && F.tank(A('a')) === c.bal);
  g.spend(agent({ wei: 5n * G })); t('one charge is sent, written first', (await F.round()) === 'sent' && c.sent.length === 1 && disk.tankPay && disk.tankPay.nonce === '4');
  t('no second one while it is not read', (await F.round()) === 'waiting' && c.sent.length === 1);
  c.t += 700000; t('its nonce not used: still waiting', (await F.round()) === 'waiting');
  c.rec = { status: '0x1', logs: [logOf(A('a'), 3n * G)] }; const before = g.tankOwed(A('a')); t('paid = the event, not the amount asked', (await F.round()) === 'read' && g.tankOwed(A('a')) === before - 3n * G && g.tankCharge() === null && F.state().takenWei === String(3n * G));
  c.rec = null; c.bal = 0n; t('nothing to take: nothing sent', (await F.round()) === null && c.sent.length === 1);
  c.bal = 100n * G; g.spend(agent({ wei: 5n * G })); await F.round(); c.nonce = 5; c.t += 700000; await F.round(); t('its nonce used by another: still owed, asked again', g.tankCharge() === null && g.tankOwed(A('a')) === 2n * G);
  for (let i = 0; i < 40 && F.state().state === 'ON'; i++) { c.rec = null; await F.round(); c.rec = { status: '0x0', logs: [] }; await F.round(); } const n = c.sent.length; await F.round();
  t('reverts in a row: it stops, sends no more, and no reserve is counted on', F.state().state === 'STOPPED' && c.sent.length === n && F.tank(A('a')) === 0n, F.state().state);
  const other = createFamilyGas({ kit, key: '0x' + '2'.repeat(64), rpc, ledger: () => g }); await other.round(); t('another key: off', other.state().state === 'OFF'); }
/* the page */
t('amounts: 0.0001 to 0.05 ETH, a comma is read', weiOf('0.001') === 10n ** 15n && weiOf('0,001') === 10n ** 15n && [weiOf('0.00001'), weiOf('1'), weiOf('x'), weiOf('-1'), weiOf('')].every((x) => x === null)); t('shown', ethText(10n ** 15n) === '0.001' && ethText(0) === '0' && ethText(5n * 10n ** 14n) === '0.0005');
t('the amount offered fits the wallet', suggest(10n ** 18n) === '0.001' && suggest(6n * 10n ** 14n) === '0.0005' && suggest(10n ** 14n) === null && suggest(0n) === null);
{ const s = readFileSync('serveur-web.js', 'utf8'), b = readFileSync('betvault-keeper.js', 'utf8'); t('server: the ledger asks the reserves; both bet keepers are counted', s.includes('createSporeGas({ rules: SPORE_GAS_LIVE_RULES /* game831: no starter credit */, tank: (p) => familyGas.tank(p)') && s.split('gaz: { check: (x) => gazSpores.check(x)').length === 3);
  t('bet keeper: asked only for a bet, before the signature', b.indexOf("if (g && prevu.kind === 'bet')") > 0 && b.indexOf("if (g && prevu.kind === 'bet')") < b.indexOf('signerEip1559(tx, cle)')); }
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
