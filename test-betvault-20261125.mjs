/* test-betvault-20261125.mjs -- the 24/7 BetVault (D:\tmp\forge-betvault, NOT DEPLOYED), app side:
 *   (A) betvault.js pure: selectors computed from signatures, calldata, caps rules, the env gate;
 *   (B) planBet: the side and amount the keeper may bet for one vault on one market (or why it skips);
 *   (C) verifierEnvoiBetVault: only the planned placeBet to a known vault, or claimFor(id, known vault) to the game;
 *   (D) the keeper: OFF (zero RPC calls) without BETVAULT_FACTORY / key / block; ON: discovers vaults, simulates, sends ONE placeBet,
 *       claims a payout after a settle, never twice; budget and caps from prediction-keeper.js;
 *   (E) the server wiring (env-gated, same key and lock as the prediction keeper); (F) the page card (hidden without a factory).
 * DOES NOT PROVE: a real deploy, a real bet on Base (see the forge fork tests), the look in a browser. */
import { readFileSync } from 'node:fs';
import { selecteur, topic } from './keccak.js';
import { adresseDe } from './signeur-secp256k1.js';
import * as G from './prediction.js';
import * as PK from './prediction-keeper.js';
import * as B from './betvault.js';
import * as K from './betvault-keeper.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + JSON.stringify(d, (k, v) => (typeof v === 'bigint' ? v.toString() : v)).slice(0, 300) : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const aw = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const thrown = (f) => { try { f(); return false; } catch (_) { return true; } };

/* ===================== (A) pure ===================== */
console.log('(A) betvault.js');
t('placeBet selector = keccak(placeBet(uint256,uint8,uint256))', B.BV_SEL.placeBet === selecteur('placeBet(uint256,uint8,uint256)').toLowerCase());
t('create selector = keccak(create(address,uint64,uint64,uint8))', B.BV_SEL.create === selecteur('create(address,uint64,uint64,uint8)').toLowerCase());
t('claimFor selector = keccak(claimFor(uint256,address))', B.BV_SEL.claimFor === selecteur('claimFor(uint256,address)').toLowerCase());
t('VaultCreated topic computed', B.BV_TOPIC.VaultCreated === topic('VaultCreated(address,address,address,uint64,uint64,uint8)').toLowerCase());
const V = '0x' + 'ab'.repeat(20), O = '0x' + 'cd'.repeat(20), KP = '0x' + 'ef'.repeat(20), MK = '0x' + '77'.repeat(20), F = '0x' + '66'.repeat(20);
t('placeBet calldata = sel + id + side + amount', B.bvData.placeBet(5, 1, 2500000n) === B.BV_SEL.placeBet + w(5) + w(1) + w(2500000));
t('placeBet refuses side 2 and amount 0', thrown(() => B.bvData.placeBet(1, 2, 1n)) && thrown(() => B.bvData.placeBet(1, 0, 0n)));
t('create calldata = sel + keeper + perBet + perDay + style', B.bvData.create(KP, 5000000n, 20000000n, 1) === B.BV_SEL.create + aw(KP) + w(5000000) + w(20000000) + w(1));
t('claimFor calldata = sel + id + better', B.bvData.claimFor(9, V) === B.BV_SEL.claimFor + w(9) + aw(V));
t('withdrawAll / setPaused / setKeeper(0) calldata', B.bvData.withdrawAll() === B.BV_SEL.withdrawAll && B.bvData.setPaused(true) === B.BV_SEL.setPaused + w(1)
  && B.bvData.setKeeper('0x' + '0'.repeat(40)) === B.BV_SEL.setKeeper + w(0));
t('HARD_DAY_CAP = 100 USDC (the contract constant), styles none/follow/fade/balance', B.HARD_DAY_CAP === 100000000n && B.STYLES.join() === 'none,follow,fade,balance');
t('capsCheck: perDay <= 100 USDC, perBet <= perDay, perBet >= 0.10, style 0..3', B.capsCheck({ perBet: 5000000n, perDay: 20000000n, style: 1 }) === null
  && B.capsCheck({ perBet: 1000000n, perDay: 100000001n, style: 1 }) !== null && B.capsCheck({ perBet: 30000000n, perDay: 20000000n, style: 1 }) !== null
  && B.capsCheck({ perBet: 99999n, perDay: 20000000n, style: 1 }) !== null && B.capsCheck({ perBet: 1000000n, perDay: 2000000n, style: 4 }) !== null);
t('factoryFromEnv: an address (lowercased) or null; absent / garbage / zero = null', B.factoryFromEnv(F.toUpperCase().replace('0X', '0x')) === F && B.factoryFromEnv(undefined) === null
  && B.factoryFromEnv('') === null && B.factoryFromEnv('0x123') === null && B.factoryFromEnv('0x' + '0'.repeat(40)) === null);
{
  const log = { topics: [B.BV_TOPIC.VaultCreated, '0x' + aw(O), '0x' + aw(V)], data: '0x' + aw(KP) + w(5000000) + w(20000000) + w(2) };
  const d = B.decodeVaultCreated(log);
  t('decodeVaultCreated: owner, vault, keeper, caps, style', d && d.owner === O && d.vault === V && d.keeper === KP && d.perBet === 5000000n && d.style === 2, d);
  t('decodeVaultCreated: another topic = null', B.decodeVaultCreated({ ...log, topics: ['0x' + '1'.repeat(64), ...log.topics.slice(1)] }) === null);
}

/* ===================== (B) planBet ===================== */
console.log('(B) planBet');
const NOW = 1795627902, END = (Math.floor(NOW / 3600) + 3) * 3600;
const mkt = (o = {}) => ({ id: 3, asset: 0, kind: 0, mode: 0, state: 1, outcome: 0, obsEnd: END, cap: 5000000n, strike: 10000000000n, pot: [0n, 0n], ...o });
const vs = (o = {}) => ({ address: V, owner: O, keeper: KP, paused: false, style: 1, perBet: 5000000n, perDay: 20000000n, leftToday: 20000000n, admitted: true, stopped: false,
  agentPerBet: 5000000n, agentLeft: 20000000n, ...o });
const pb = (o = {}) => B.planBet({ vault: vs(o.v), me: KP, market: mkt(o.m), nowS: o.now ?? NOW, priceE8: 'price' in o ? o.price : 10100000000n, stake: o.stake ?? [0n, 0n], ownerSide: o.os ?? [0n, 0n] });
t('follow, price above K: YES, amount = min(perBet, left, side room, owner room) = cap/4 = 1.25', pb().side === 0 && pb().amount === 1250000n, pb());
t('fade, price above K: NO', pb({ v: { style: 2 } }).side === 1);
t('style none: skip', pb({ v: { style: 0 } }).skip !== undefined);
t('not this keeper / paused / not admitted / stopped: skip', pb({ v: { keeper: '0x' + '9'.repeat(40) } }).skip && pb({ v: { paused: true } }).skip && pb({ v: { admitted: false } }).skip && pb({ v: { stopped: true } }).skip);
t('betting closed (obsEnd - 1 h - 2 min): skip', pb({ now: END - 3600 - 60 }).skip !== undefined && pb({ now: END - 3600 - 200 }).side === 0);
t('already bet on this market: skip', pb({ stake: [100000n, 0n] }).skip !== undefined);
t('inside the refund band: skip', pb({ price: 10002000000n }).skip !== undefined);
t('price not read: skip', pb({ price: null }).skip !== undefined);
t('left today 0.05 < minimum stake: skip', pb({ v: { leftToday: 50000n } }).skip !== undefined);
t('left today 0.30 caps the amount', pb({ v: { leftToday: 300000n } }).amount === 300000n);
t('market agent caps cap the amount too', pb({ v: { agentLeft: 200000n } }).amount === 200000n && pb({ v: { agentPerBet: 150000n } }).amount === 150000n);
t('side room: pot YES 2.40 of cap 5 -> room 0.10', pb({ m: { pot: [2400000n, 0n] } }).amount === 100000n);
t('owner room used: skip', pb({ os: [1250000n, 0n] }).skip !== undefined);
t('market not open: skip', pb({ m: { state: 2 } }).skip !== undefined);

/* ===================== (C) verifierEnvoiBetVault ===================== */
console.log('(C) verifierEnvoiBetVault');
const vaults = new Set([V]);
const prevuBet = { kind: 'bet', vault: V, id: 3, side: 0, amount: 1250000n };
const okBet = { to: V, data: B.bvData.placeBet(3, 0, 1250000n), value: 0n, chainId: 8453, gas: 300000n, maxFeePerGas: 1000n };
const ve = (tx, prevu = prevuBet) => { try { return K.verifierEnvoiBetVault(tx, { vaults, marche: MK, chainId: 8453, prevu }); } catch (_) { return false; } };
t('the planned placeBet to a known vault passes', ve(okBet) === true);
t('another amount / side / market than planned: refused', !ve({ ...okBet, data: B.bvData.placeBet(3, 0, 1250001n) }) && !ve({ ...okBet, data: B.bvData.placeBet(3, 1, 1250000n) }) && !ve({ ...okBet, data: B.bvData.placeBet(4, 0, 1250000n) }));
t('an unknown vault: refused', !ve({ ...okBet, to: '0x' + '12'.repeat(20) }, { ...prevuBet, vault: '0x' + '12'.repeat(20) }));
t('withdrawAll / setKeeper / approve to the vault: refused', !ve({ ...okBet, data: B.bvData.withdrawAll() }) && !ve({ ...okBet, data: B.bvData.setKeeper(KP) }) && !ve({ ...okBet, data: G.data.approve(KP, 1n) }));
t('value, chain, gas cap, fee cap: refused (same bounds as the prediction keeper)', !ve({ ...okBet, value: 1n }) && !ve({ ...okBet, chainId: 1 })
  && !ve({ ...okBet, gas: PK.BORNES_DEFAUT.gasMaxParTx + 1n }) && !ve({ ...okBet, maxFeePerGas: PK.BORNES_DEFAUT.maxFeeWei + 1n }));
const prevuClaim = { kind: 'claim', vault: V, id: 3 };
t('claimFor(id, known vault) to the game passes; to a vault, or for an unknown better: refused', ve({ ...okBet, to: MK, data: B.bvData.claimFor(3, V) }, prevuClaim) === true
  && !ve({ ...okBet, to: V, data: B.bvData.claimFor(3, V) }, prevuClaim) && !ve({ ...okBet, to: MK, data: B.bvData.claimFor(3, KP) }, { kind: 'claim', vault: KP, id: 3 }));
t('a bet / settle straight to the game: refused', !ve({ ...okBet, to: MK, data: G.data.bet(3, 0, 1250000n) }) && !ve({ ...okBet, to: MK, data: G.data.settle(3) }));

/* ===================== (D) keeper ===================== */
console.log('(D) keeper');
const KEY = '0x' + '42'.repeat(32), KADR = adresseDe(KEY).toLowerCase();
let rpcCalls = 0; const countRpc = async () => { rpcCalls++; throw new Error('no'); };
const base = { cle: KEY, keeperAttendu: KADR, marche: MK, factory: F, factoryBlock: 100, rpc: countRpc, lireMarches: async () => [], lireParis: async () => [] };
t('OFF without BETVAULT_FACTORY (absent = no-op), zero RPC calls', /BETVAULT_FACTORY/.test(K.creerKeeperBetVault({ ...base, factory: undefined }).etat().pourquoi) && rpcCalls === 0);
t('OFF with a malformed factory', K.creerKeeperBetVault({ ...base, factory: '0x12' }).etat().etat === 'OFF');
t('OFF without a key / without the factory block / with a key that is not the keeper', /key/.test(K.creerKeeperBetVault({ ...base, cle: null }).etat().pourquoi)
  && /BLOCK/.test(K.creerKeeperBetVault({ ...base, factoryBlock: null }).etat().pourquoi) && K.creerKeeperBetVault({ ...base, keeperAttendu: '0x' + '9'.repeat(40) }).etat().etat === 'OFF');
t('OFF in trial mode; an OFF keeper never starts', K.creerKeeperBetVault({ desactive: 'trial' }).etat().etat === 'OFF' && K.creerKeeperBetVault({ ...base, factory: null }).demarrer() === false && rpcCalls === 0);
{
  /* a fake chain: one vault created for O with this keeper; one open market; the vault admitted; price above K */
  const st = { sent: [], receipt: null, mstate: 1, payout: 0n, stake: [0n, 0n], logsAsked: 0 };
  const word = (hex, i) => hex.slice(10 + 64 * i, 10 + 64 * (i + 1));
  const mkWords = () => '0x' + [0, 0, 0, st.mstate, st.mstate === 2 ? 1 : 0, 1, END, 5000000, 10000000000, 0, 0, 0, 0, 0, 0].map(w).join('');
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + NOW.toString(16), baseFeePerGas: '0x3b9aca0', number: '0x' + (200).toString(16) };
    if (m === 'eth_getLogs') { st.logsAsked++; return low(p[0].address) === F && p[0].topics[0] === B.BV_TOPIC.VaultCreated
      ? [{ topics: [B.BV_TOPIC.VaultCreated, '0x' + aw(O), '0x' + aw(V)], data: '0x' + aw(KADR) + w(5000000) + w(20000000) + w(1), blockNumber: '0x96' }] : []; }
    if (m === 'eth_call') {
      const { to, data: d } = p[0];
      if (low(to) === V) {
        if (d === B.bvRead.keeper()) return '0x' + aw(KADR);
        if (d === B.bvRead.paused()) return '0x' + w(0);
        if (d === B.bvRead.style()) return '0x' + w(1);
        if (d === B.bvRead.perBet()) return '0x' + w(5000000);
        if (d === B.bvRead.perDay()) return '0x' + w(20000000);
        if (d === B.bvRead.leftToday()) return '0x' + w(20000000);
        if (d.startsWith(B.BV_SEL.placeBet)) return '0x';
      }
      if (low(to) === MK) {
        if (d.startsWith(G.SEL.market)) return mkWords();
        if (d.startsWith(G.SEL.agents)) return '0x' + aw(O) + aw(F) + w(5000000) + w(20000000) + w(0);
        if (d.startsWith(G.SEL.spentOnDay)) return '0x' + w(0);
        if (d.startsWith(G.SEL.stakeOf)) return '0x' + w(st.stake[0]) + w(st.stake[1]);
        if (d.startsWith(G.SEL.ownerSideOf)) return '0x' + w(0) + w(0);
        if (d.startsWith(B.BV_SEL.poolPriceAt) || d.startsWith(B.BV_SEL.twoFamilyAt)) return '0x' + w(1) + w(10100000000n) + w(0);
        if (d.startsWith(G.SEL.payoutOf)) return '0x' + w(st.payout);
        if (d.startsWith(B.BV_SEL.claimFor)) return '0x' + w(st.payout);
      }
      throw new Error('unexpected call ' + to + ' ' + d.slice(0, 10));
    }
    if (m === 'eth_estimateGas') return '0x30d40';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x5';
    if (m === 'eth_sendRawTransaction') { st.sent.push(p[0]); return '0x' + 'e'.repeat(64); }
    if (m === 'eth_getTransactionReceipt') return st.receipt;
    throw new Error('unexpected ' + m);
  };
  const low = (x) => String(x).toLowerCase();
  const markets = [{ id: 3, asset: 0, kind: 0, mode: 0, state: 1, obsEnd: END, cap: 5000000n, strike: 10000000000n, pot: [0n, 0n] }];
  let paris = [];
  const kp = K.creerKeeperBetVault({ ...base, rpc, lireMarches: async () => markets, lireParis: async () => paris });
  t('ON with a factory, its block, the keeper key', kp.etat().etat === 'ON' && kp.etat().adresse === KADR, kp.etat());
  const r1 = await kp.tour();
  t('tour 1: the vault is discovered from VaultCreated and ONE placeBet(3, YES, 1.25) is sent to it', r1.fait === true && st.sent.length === 1 && kp.etat().vaults === 1 && /bet market 3/.test(r1.quoi), { r1, e: kp.etat() });
  const r2 = await kp.tour();
  t('tour 2 (in flight): nothing sent', r2.fait === false && st.sent.length === 1);
  st.receipt = { status: '0x1' }; st.stake = [1250000n, 0n];
  const r3 = await kp.tour();
  t('tour 3 (mined, the vault has a stake): no second bet on the same market', r3.fait === false && st.sent.length === 1, r3);
  /* the market settles, YES won: the vault has a payout; the reader saw the vault's bet */
  st.mstate = 2; st.payout = 2425000n; markets[0].state = 2; paris = [{ id: '3', agent: V, owner: O, side: 0 }];
  const r4 = await kp.tour();
  t('after the settle: claimFor(3, vault) is sent to the game', r4.fait === true && st.sent.length === 2 && /claim market 3/.test(r4.quoi), r4);
  st.payout = 0n;
  const r5 = await kp.tour(); const r6 = await kp.tour();
  t('the claim is never sent twice', st.sent.length === 2, { r5, r6 });
  const e = kp.etat();
  t('the published state: address, vault count, counters; never the key', e.compteurs.envois === 2 && !JSON.stringify(e, (k, v) => (typeof v === 'bigint' ? v.toString() : v)).includes(KEY.slice(2)));
}

{
  /* second-pass review 2026-11-25 (griefing): an owner who pauses / withdraws / revokes between the keeper's simulation and the inclusion
   *   makes the bet revert. 5 such reverts in a row used to stop the keeper for EVERY vault. Now a reverted bet quarantines only that vault
   *   for the UTC day and does not count toward the global stop. */
  const st = { sent: [], receipt: null };
  const mk = (id) => '0x' + [0, 0, 0, 1, 0, 1, END, 5000000, 10000000000, 0, 0, 0, 0, 0, 0].map(w).join('');
  const low = (x) => String(x).toLowerCase();
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + NOW.toString(16), baseFeePerGas: '0x3b9aca0', number: '0x' + (200).toString(16) };
    if (m === 'eth_getLogs') return low(p[0].address) === F ? [{ topics: [B.BV_TOPIC.VaultCreated, '0x' + aw(O), '0x' + aw(V)], data: '0x' + aw(KADR) + w(5000000) + w(20000000) + w(1), blockNumber: '0x96' }] : [];
    if (m === 'eth_call') {
      const { to, data: d } = p[0];
      if (low(to) === V) {
        if (d === B.bvRead.keeper()) return '0x' + aw(KADR);
        if (d === B.bvRead.paused()) return '0x' + w(0);
        if (d === B.bvRead.style()) return '0x' + w(1);
        if (d === B.bvRead.perBet() || d === B.bvRead.perDay() || d === B.bvRead.leftToday()) return '0x' + w(d === B.bvRead.perBet() ? 5000000 : 20000000);
        if (d.startsWith(B.BV_SEL.placeBet)) return '0x';
      }
      if (low(to) === MK) {
        if (d.startsWith(G.SEL.market)) return mk();
        if (d.startsWith(G.SEL.agents)) return '0x' + aw(O) + aw(F) + w(5000000) + w(20000000) + w(0);
        if (d.startsWith(G.SEL.spentOnDay) || d.startsWith(G.SEL.payoutOf)) return '0x' + w(0);
        if (d.startsWith(G.SEL.stakeOf) || d.startsWith(G.SEL.ownerSideOf)) return '0x' + w(0) + w(0);
        if (d.startsWith(B.BV_SEL.poolPriceAt) || d.startsWith(B.BV_SEL.twoFamilyAt)) return '0x' + w(1) + w(10100000000n) + w(0);
      }
      throw new Error('unexpected call ' + to + ' ' + d.slice(0, 10));
    }
    if (m === 'eth_estimateGas') return '0x30d40';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x' + (5 + st.sent.length).toString(16);
    if (m === 'eth_sendRawTransaction') { st.sent.push(p[0]); return '0x' + (st.sent.length.toString(16)).padStart(64, 'e'); }
    if (m === 'eth_getTransactionReceipt') return st.receipt;
    throw new Error('unexpected ' + m);
  };
  const markets = [3, 4, 5, 6, 7, 8].map((id) => ({ id, asset: 0, kind: 0, mode: 0, state: 1, obsEnd: END, cap: 5000000n, strike: 10000000000n, pot: [0n, 0n] }));
  const kq = K.creerKeeperBetVault({ ...base, rpc, lireMarches: async () => markets, lireParis: async () => [] });
  const q1 = await kq.tour();
  st.receipt = { status: '0x0' };
  const q2 = await kq.tour(); const q3 = await kq.tour();
  const e = kq.etat();
  t('a reverted bet quarantines that vault for the day: no stop, no failure streak, no other bet from it today',
    q1.fait === true && e.etat === 'ON' && e.echecsSuite === 0 && e.compteurs.reverts === 1 && e.quarantaine === 1 && st.sent.length === 1 && q2.fait === false && q3.fait === false, { q1, q2, q3, e });
}

/* ===================== (E) server ===================== */
console.log('(E) server wiring');
const S = lire('serveur-web.js');
t('the keeper is created only from process.env.BETVAULT_FACTORY (absent = null, nothing runs)', /factoryFromEnv\(process\.env\.BETVAULT_FACTORY\)/.test(S) && /BETVAULT_FACTORY_ADR\s*&&\s*!ESSAI_SRV\.actif/.test(S));
t('same key name and lock as the prediction keeper (BUYBACK_KEEPER_KEY, verrouCleKeeper), never .env read', /creerKeeperBetVault\(\{[^}]*cle: process\.env\.BUYBACK_KEEPER_KEY/.test(S) && /creerKeeperBetVault\([\s\S]{0,900}exclusif: verrouCleKeeper/.test(S) && !/readFileSync\([^)]*\.env/.test(S));
t('the read route answers only while the factory is set', /BETVAULT_FACTORY_ADR && chemin === '\/api\/prediction\/betvault'/.test(S));
t('/sante shows the keeper state only when present', /\.\.\.\(keeperBetVault \? \{ betVaultKeeper: keeperBetVault\.etat\(\) \} : \{\}\)/.test(S));
/* found by the fork preview 2026-11-25: the card's modules were 404 (not in the static list), so the card never showed */
t('the page modules are served: betvault.js and betvault-page.js are in the static list', /'betvault\.js'/.test(S) && /'betvault-page\.js'/.test(S));
t('the fork-preview keeper address (BETVAULT_ESSAI_KEEPER) is honoured only in trial mode (TB_RPC_TEST)', /const BETVAULT_ESSAI_KEEPER = ESSAI_SRV\.actif && /.test(S) && /k\.etat === 'ON' \? k\.adresse : BETVAULT_ESSAI_KEEPER/.test(S));

/* ===================== (F) page ===================== */
console.log('(F) page');
const H = lire('prediction.html'), J = lire('betvault-page.js');
t('the 24/7 card is in the page, hidden by default, and its script is loaded', /<div class="card" id="bvCard" hidden>/.test(H) && /<script type="module" src=".\/betvault-page.js"><\/script>/.test(H));
t('the card stays hidden unless the server names a factory (no factory = return before any wallet call)', /if \(!cfg \|\| !cfg\.factory\) return;/.test(J) && J.indexOf('if (!cfg || !cfg.factory) return;') < J.indexOf('eth_requestAccounts'));
t('create = offer (setAgent to the predicted vault) then factory create', /data\.setAgent\(pred/.test(J) && /bvData\.create\(/.test(J));
t('deposit: approve the exact amount only when the allowance is short, then deposit', /approveNeeded\(/.test(J) && /bvData\.deposit\(/.test(J));
t('withdraw, pause, revoke, style are offered', /bvData\.withdrawAll\(\)/.test(J) && /bvData\.setPaused\(/.test(J) && /bvData\.setKeeper\(ZERO\)/.test(J) && /bvData\.setCaps\(/.test(J));
t('every send is simulated first (eth_call from the owner)', (J.match(/await simulate\(/g) || []).length >= 1 && /async function send\([\s\S]{0,300}await simulate\(/.test(J));
t('no HTML from data (no innerHTML), no address written as text', !/innerHTML/.test(J));
/* found by the fork preview 2026-11-25: a refused simulation showed 'custom error 0x749b5939', and a finished action kept 'sent, waiting for the chain' */
t('vault errors are shown as words (selectors from the contract: NotOwner 0x30cd7471, BadAmount 0x749b5939, PerDayCap 0x50b21cf2, NotKeeper 0xf512b278)', typeof B.bvErrorText === 'function' && /nothing to move/.test(B.bvErrorText('execution reverted: custom error 0x749b5939') || '') && /owner/.test(B.bvErrorText('reverted 0x30cd7471') || '') && /daily cap/.test(B.bvErrorText('0x50b21cf2') || '') && /keeper/.test(B.bvErrorText('0xf512b278') || '') && B.bvErrorText('custom error 0x12345678') === null);
t('the page translates refusals and says done after the receipt', /bvErrorText\(/.test(J) && /await receipt\(h\);\s*say\(label \+ ': done\.'/.test(J) /* 2026-11-27: the done line also carries the transaction link (Flow Rail) */);

/* ===================== (G) the card's states (Phil's live test 2026-11-25, game685) ===================== */
/* found live: after create the dashboard showed the same inputs again (amount, style) with no clear "your agent exists" summary, and after
 *   Pause the button did not offer Resume (the re-read right after the receipt can come from a wallet node that has not seen the block yet) */
console.log('(G) card states');
t('read tag: wait while the wallet node is behind the last receipt, then read AT the newest block', typeof B.bvReadTag === 'function' && B.bvReadTag('0x10', 0n) === '0x10' && B.bvReadTag('0x10', 0x12n) === null && B.bvReadTag('0x12', 0x12n) === '0x12' && B.bvReadTag('0x20', 0x12n) === '0x20' && B.bvReadTag('junk', 0n) === null);
const cs0 = { keeper: KP, paused: false, style: 2, perBet: 500000n, perDay: 10000000n, left: 10000000n, bal: 0n, admitted: true, stopped: false };
const vRun = typeof B.bvView === 'function' ? B.bvView({ ...cs0, bal: 5000000n }, KP) : null;
t('view: running -> status running 24/7, button "Pause betting", no deposit step', !!vRun && vRun.status === 'running' && vRun.pauseLabel === 'Pause betting' && vRun.needDeposit === false, vRun);
const vPau = typeof B.bvView === 'function' ? B.bvView({ ...cs0, paused: true }, KP) : null;
t('view: paused -> status paused, button "Resume betting" and says how to restart', !!vPau && vPau.status === 'paused' && vPau.pauseLabel === 'Resume betting' && /Resume betting/.test(vPau.statusText), vPau);
t('view: empty vault -> the next step is the deposit ("Add USDC", 2026-11-27 wording)', !!vPau && vPau.needDeposit === true && /add USDC/i.test(vPau.next || ''), vPau);
const vOff = typeof B.bvView === 'function' ? B.bvView({ ...cs0, keeper: '0x' + '0'.repeat(40) }, KP) : null;
t('view: server stopped -> "Turn 24/7 back on" (reversible, said in words)', !!vOff && vOff.status === 'server stopped' && vOff.keeperLabel === 'Turn 24/7 back on' && /back on/.test(vOff.keeperNote), vOff);
t('view: server on -> "Turn off 24/7" says it can be undone', !!vRun && vRun.keeperLabel === 'Turn off 24/7' && /undo|back on/i.test(vRun.keeperNote), vRun);
const vGame = typeof B.bvView === 'function' ? B.bvView({ ...cs0, stopped: true }, KP) : null;
t('view: stopped in the game -> offers "Restart in the game"', !!vGame && vGame.status === 'stopped in the game' && vGame.gameRestart === true && vRun.gameRestart === false, vGame);
t('view: rows show balance, left today, caps and style in words', !!vRun && vRun.rows.some((r) => r[0] === 'In the vault' && r[1] === '5.00 USDC') && vRun.rows.some((r) => r[0] === 'Style' && /Fade/.test(r[1])) && vRun.rows.some((r) => r[0] === 'Left today'), vRun && vRun.rows);
t('settled: the read must show what the last transaction wrote', typeof B.bvSettled === 'function' && B.bvSettled({ ...cs0, paused: true }, { paused: true }) && !B.bvSettled(cs0, { paused: true }) && B.bvSettled(cs0, null) && B.bvSettled(cs0, {}));
t('vault from the create receipt (VaultCreated of this owner, from the factory)', typeof B.bvVaultFromReceipt === 'function' && B.bvVaultFromReceipt({ logs: [{ address: F, topics: [B.BV_TOPIC.VaultCreated, '0x' + aw(O), '0x' + aw(V)], data: '0x' + aw(KP) + w(1) + w(2) + w(1) }] }, F, O) === V && B.bvVaultFromReceipt({ logs: [{ address: MK, topics: [B.BV_TOPIC.VaultCreated, '0x' + aw(O), '0x' + aw(V)], data: '0x' + aw(KP) + w(1) + w(2) + w(1) }] }, F, O) === null && B.bvVaultFromReceipt(null, F, O) === null);
t('bets of this vault from the markets feed', typeof B.bvVaultBets === 'function' && B.bvVaultBets([{ agent: V, amount: '0.10', side: 0, id: '3' }, { agent: O, amount: '1', side: 1, id: '3' }, { agent: V.toUpperCase().replace('0X', '0x'), amount: '0.20', side: 1, id: '4' }], V).count === 2 && B.bvVaultBets(null, V).count === 0);
const J2 = lire('betvault-page.js'), H2 = lire('prediction.html');
t('page: a send returns its receipt and remembers its block; reads wait for that block (no stale re-read)', /minBlock = /.test(J2) && /bvReadTag\(/.test(J2) && /return r;\s*\}/.test(J2) && /eth_blockNumber/.test(J2));
t('page: after create the vault comes from the receipt and the dashboard waits for it (never the setup again)', /bvVaultFromReceipt\(/.test(J2) && /return \{ vault: made \}/.test(J2));
t('page: pause / resume expect the new state', /refresh\(\{ paused: !was \}\)|expect: \{ paused/.test(J2) || /\{ paused: !was \}/.test(J2));
/* found by the card e2e on the fork with a lagging wallet node: approve went through, then the deposit simulation read 'latest' before the approve -> 'transfer failed' */
t('page: the simulation before a send also waits for the block of the last receipt (approve then deposit)', /async function simulate\([^)]*\) \{[^}]*await freshTag\(\)/.test(J2));
t('page: reload keeps the dashboard (eth_accounts, no popup)', /eth_accounts/.test(J2));
t('page: renders through bvView; restart in the game uses setAgentStopped(vault, false)', /bvView\(/.test(J2) && /data\.setAgentStopped\(vault, false\)/.test(J2));
t('card: status rows, a deposit step, Resume wording, style change folded away', /id="bvRows"/.test(H2) && /id="bvNext"/.test(H2) && /id="bvGameRestart"/.test(H2) && /<details[^>]*id="bvStyleBox"/.test(H2) && /id="bvRail"/.test(H2) && /Create my agent/.test(H2));

/* ===================== (H) change limits (Phil t1024u, game687: "manque juste change de max per bet") ===================== */
console.log('(H) change limits');
const AV = '0x' + '12'.repeat(20);
const curL = { perBet: 500000n, perDay: 10000000n, style: 2, agentVault: AV, agentPerBet: 500000n, agentPerDay: 10000000n };
const pl = typeof B.bvLimitsPlan === 'function' ? B.bvLimitsPlan(curL, 2000000n, 20000000n) : null;
t('limits: raise both -> vault setCaps (style kept) then the game caps (setAgent, same agent vault)', !!pl && !pl.why && pl.vault === true && pl.market === true, pl);
const pl2 = typeof B.bvLimitsPlan === 'function' ? B.bvLimitsPlan({ ...curL, agentPerBet: 2000000n, agentPerDay: 20000000n }, 2000000n, 20000000n) : null;
t('limits: game caps already equal -> one signature (vault only)', !!pl2 && pl2.vault === true && pl2.market === false, pl2);
t('limits: unchanged -> nothing to sign', typeof B.bvLimitsPlan === 'function' && /unchanged/.test(B.bvLimitsPlan(curL, 500000n, 10000000n).why || ''));
t('limits: per day above 100 USDC refused before any signature (hard cap)', typeof B.bvLimitsPlan === 'function' && /100 USDC/.test(B.bvLimitsPlan(curL, 1000000n, 101000000n).why || ''));
t('limits: per bet above per day refused', typeof B.bvLimitsPlan === 'function' && /exceed/.test(B.bvLimitsPlan(curL, 30000000n, 20000000n).why || ''));
t('limits: no agent vault known -> refused (the game caps cannot be set)', typeof B.bvLimitsPlan === 'function' && !!B.bvLimitsPlan({ ...curL, agentVault: null, agentPerBet: 0n, agentPerDay: 0n }, 2000000n, 20000000n).why);
const J3 = lire('betvault-page.js'), H3 = lire('prediction.html');
t('page: Change limits sends setCaps(perBet, perDay, cur.style) and setAgent(vault, cur.agentVault, ...), expects the new caps', /bvLimitsPlan\(/.test(J3) && /bvData\.setCaps\(perBet, perDay, cur\.style\)/.test(J3) && /data\.setAgent\(vault, cur\.agentVault, perBet, perDay\)/.test(J3) && /return \{ perBet, perDay \}/.test(J3));
t('card: a "Change limits" section next to Change the style', /<details[^>]*id="bvLimitsBox"><summary>Change limits<\/summary>/.test(H3) && /id="bvNewPerBet"/.test(H3) && /id="bvNewPerDay"/.test(H3) && /id="bvSetLimits"/.test(H3));

const J4 = lire('betvault-page.js');
t('card (I): refreshes itself every 30 s, only visible, idle, limits form closed, read-only', /setInterval\(\(\) => \{\s*if \(!vault \|\| busy \|\| document\.visibilityState !== 'visible' \|\| \$\('#bvLimitsBox'\)\.open\) return;\s*refresh\(null\)/.test(J4) && /30000\)/.test(J4));
t('card (I): a feed without a bets list is never shown as "none yet"', /!Array\.isArray\(m\.bets\)/.test(J4) && /not readable right now/.test(J4));
t('card (I): the style select is not overwritten while focused', /document\.activeElement !== \$\('#bvStyle'\)/.test(J4));

{
  /* lot 22 (Phil 2026-11-26): the keeper prefers a market whose OTHER side already has stake (a matched bet is not refunded). ORDER ONLY. */
  const low = (x) => String(x).toLowerCase();
  const run = async (pots, kinds = {}, ends = {}) => {
    const st = { sent: [], placed: [] };
    const idOf = (d) => Number(BigInt('0x' + d.slice(10, 74)));
    const rpc = async (m, p) => {
      if (m === 'eth_chainId') return '0x2105';
      if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + NOW.toString(16), baseFeePerGas: '0x3b9aca0', number: '0x' + (200).toString(16) };
      if (m === 'eth_getLogs') return low(p[0].address) === F && p[0].topics[0] === B.BV_TOPIC.VaultCreated
        ? [{ topics: [B.BV_TOPIC.VaultCreated, '0x' + aw(O), '0x' + aw(V)], data: '0x' + aw(KADR) + w(5000000) + w(20000000) + w(1), blockNumber: '0x96' }] : [];
      if (m === 'eth_call') {
        const { to, data: d } = p[0];
        if (low(to) === V) {
          if (d === B.bvRead.keeper()) return '0x' + aw(KADR);
          if (d === B.bvRead.paused()) return '0x' + w(0);
          if (d === B.bvRead.style()) return '0x' + w(1);
          if (d === B.bvRead.perBet()) return '0x' + w(500000);
          if (d === B.bvRead.perDay()) return '0x' + w(20000000);
          if (d === B.bvRead.leftToday()) return '0x' + w(20000000);
          if (d.startsWith(B.BV_SEL.placeBet)) return '0x';
        }
        if (low(to) === MK) {
          if (d.startsWith(G.SEL.market)) { const pt = pots[idOf(d)]; return '0x' + [0, kinds[idOf(d)] || 0, 0, 1, 0, 1, END, 5000000, 10000000000, 0, 0, pt[0], pt[1], 0, 0].map(w).join(''); }
          if (d.startsWith(G.SEL.agents)) return '0x' + aw(O) + aw(F) + w(5000000) + w(20000000) + w(0);
          if (d.startsWith(G.SEL.spentOnDay)) return '0x' + w(0);
          if (d.startsWith(G.SEL.stakeOf)) return '0x' + w(0) + w(0);
          if (d.startsWith(G.SEL.ownerSideOf)) return '0x' + w(0) + w(0);
          if (d.startsWith(B.BV_SEL.poolPriceAt) || d.startsWith(B.BV_SEL.twoFamilyAt)) return '0x' + w(1) + w(10100000000n) + w(0);
          if (d.startsWith(G.SEL.payoutOf)) return '0x' + w(0);
        }
        throw new Error('unexpected call ' + to + ' ' + d.slice(0, 10));
      }
      if (m === 'eth_estimateGas') { if (p[0].data.startsWith(B.BV_SEL.placeBet)) st.placed.push(p[0].data); return '0x30d40'; }
      if (m === 'eth_maxPriorityFeePerGas') return '0x1';
      if (m === 'eth_getTransactionCount') return '0x5';
      if (m === 'eth_sendRawTransaction') { st.sent.push(p[0]); return '0x' + 'e'.repeat(64); }
      if (m === 'eth_getTransactionReceipt') return null;
      throw new Error('unexpected ' + m);
    };
    const markets = Object.keys(pots).map((id, i) => ({ id: Number(id), asset: 0, kind: kinds[id] || 0, mode: 0, state: 1, obsEnd: ends[id] ?? END + i, cap: 5000000n, strike: 10000000000n, pot: pots[id] }));
    const kp = K.creerKeeperBetVault({ ...base, rpc, lireMarches: async () => markets, lireParis: async () => [] });
    const r = await kp.tour();
    return { r, st, e: kp.etat() };
  };
  /* price above strike + Follow = YES (side 0): a bet is matched when the NO pot (index 1) is > 0 */
  const A = await run({ 3: [0n, 0n], 4: [0n, 1000000n], 5: [0n, 0n] });
  const idA = Number(BigInt('0x' + (A.st.placed[0] || '0x' + '0'.repeat(72)).slice(10, 74))), amtA = BigInt('0x' + (A.st.placed[0] || '').slice(10 + 128, 10 + 192) || '0');
  t('keeper (lot 22): market 3 is the soonest, but market 4 (NO already staked) is matched: the bet goes to 4, once', A.r.fait === true && A.st.sent.length === 1 && A.st.placed.length === 1 && idA === 4, { idA });
  t('keeper (lot 22): the amount stays within the vault perBet (0.50), the side is the style\'s (YES)', amtA > 0n && amtA <= 500000n && BigInt('0x' + A.st.placed[0].slice(10 + 64, 10 + 128)) === 0n, { amtA: String(amtA) });
  t('keeper (lot 22): one matched bet is counted, as a number', A.e.compteurs.parisApparies === 1 && A.e.compteurs.paris === 1);
  const Bn = await run({ 3: [0n, 0n], 4: [0n, 0n] });
  const idB = Number(BigInt('0x' + (Bn.st.placed[0] || '0x' + '0'.repeat(72)).slice(10, 74)));
  t('keeper (lot 22): no matched market -> the current behaviour: the soonest one (3), as Follow', Bn.r.fait === true && Bn.st.sent.length === 1 && idB === 3 && Bn.e.compteurs.parisApparies === 0, { idB });
  /* lot 26 (Phil t1028u): an UNMATCHED Daily (kind 1) / Weekly (kind 2) is skipped; a matched one is bet; the hourly fallback stays */
  const D1 = await run({ 3: [0n, 0n], 4: [0n, 0n] }, { 3: 1, 4: 2 });
  t('keeper (lot 26): only unmatched Daily / Weekly markets -> NO bet at all', D1.r.fait === false && D1.st.sent.length === 0 && D1.st.placed.length === 0, D1.r);
  const D2 = await run({ 3: [0n, 0n], 4: [0n, 1000000n] }, { 3: 0, 4: 1 });
  t('keeper (lot 28): when nothing is bet the round says why, in words (message only)', typeof D1.r.pourquoi === 'string' && /^nothing to bet \(\d+ Daily\/Weekly with no opponent yet\)$/.test(D1.r.pourquoi) && D1.st.sent.length === 0, D1.r);
/* lot 30 (Phil t1034u, game owner key lost): no bet on a market that settles on a known US market closure (the game would refund it) */
  const THX = 1795726800 /* 2026-11-26 21:00 UTC */, FRI = 1795813200 /* 2026-11-27 21:00 UTC, an ordinary day */;
  const H1 = await run({ 3: [0n, 1000000n] }, { 3: 1 }, { 3: THX }), H2 = await run({ 3: [0n, 1000000n] }, { 3: 1 }, { 3: FRI });
  t('keeper (lot 30): a MATCHED Daily that ends on Thanksgiving is NOT bet, and the round says so', H1.r.fait === false && H1.st.sent.length === 0 && /US market holiday/.test(H1.r.pourquoi), H1.r);
  t('keeper (lot 30): the same matched Daily ending the next ordinary day IS bet (the skip is the holiday only)', H2.r.fait === true && H2.st.sent.length === 1, H2.r);
t('keeper (lot 26): a MATCHED Daily is bet (market 4, YES, within perBet 0.50, counted matched)', D2.r.fait === true && D2.st.sent.length === 1 && Number(BigInt('0x' + D2.st.placed[0].slice(10, 74))) === 4 && BigInt('0x' + D2.st.placed[0].slice(10 + 128, 10 + 192)) <= 500000n && D2.e.compteurs.parisApparies === 1, D2.e.compteurs);
  const D3 = await run({ 3: [0n, 0n], 4: [0n, 0n] }, { 3: 2, 4: 0 });
  t('keeper (lot 26): an unmatched Weekly is skipped but the unmatched HOURLY fallback is kept (market 4)', D3.r.fait === true && D3.st.sent.length === 1 && Number(BigInt('0x' + D3.st.placed[0].slice(10, 74))) === 4 && D3.e.compteurs.parisApparies === 0);
  const D4 = await run({ 3: [1000000n, 0n] }, { 3: 2 });
  t('keeper (lot 26): a Weekly with stake only on the SAME side is not a match -> skipped', D4.st.sent.length === 0);
  const Cn = await run({ 3: [1000000n, 0n], 4: [0n, 0n] });
  const idC = Number(BigInt('0x' + (Cn.st.placed[0] || '0x' + '0'.repeat(72)).slice(10, 74)));
  t('keeper (lot 22): stake only on the SAME side (YES) is not a match for a YES bet: falls back to 3 only if it is the soonest, never counted as matched', Cn.st.sent.length === 1 && Cn.e.compteurs.parisApparies === 0 && idC === 3, { idC });
}

{
  const V9 = '0x' + 'a3'.repeat(20), X9 = '0x' + 'eb'.repeat(20);
  const bets = [{ id: '1', agent: V9, side: 0, amount: '0.10' }, { id: '2', agent: V9, side: 1, amount: '0.10' }, { id: '3', agent: V9, side: 0, amount: '0.10' }, { id: '4', agent: V9, side: 1, amount: '0.10' }, { id: '5', agent: V9, side: 0, amount: '0.10' }, { id: '6', agent: X9, side: 0, amount: '5.00' }];
  const history = [{ id: 1, result: 'YES won' }, { id: 2, result: 'YES won' }, { id: 3, result: 'Refunded' }, { id: 4, result: 'NO won' }];
  const h = B.bvHistory(bets, [{ id: 5 }], history, [{ agent: V9, pnl: '0.09' }], V9);
  t('history (lot 22): counts from the feed only, other agents ignored, unsettled = open', h.bets === 5 && h.won === 2 && h.lost === 1 && h.refunded === 1 && h.open === 1 && h.refundedUsdc === '0.10' && h.staked === '0.50' && h.pnl === '0.09', h);
  t('history (lot 22): the line states real numbers; waiting 0 / n is said as it is', /5 bets · 1 open · 2 won · 1 lost · 1 refunded \(0\.10 USDC back\)/.test(B.bvHistoryText(h, 0)) && /every settled payout is back/.test(B.bvHistoryText(h, 0)) && /2 payouts waiting/.test(B.bvHistoryText(h, 2)) && B.bvHistoryText({ bets: 0 }) === '');
  const J5 = lire('betvault-page.js'), H5 = lire('prediction.html');
  t('card (lot 22): a partial feed (complete !== true) is never shown as a count; the history line exists', /m\.complete !== true/.test(J5) && /id="bvHist"/.test(H5) && /read\.payoutOf\(id, vault\)/.test(J5));
  const run0 = { keeper: '0x' + '1'.repeat(40), admitted: true, stopped: false, paused: false, perDay: 10000000n, perBet: 100000n, left: 9000000n, style: 1 };
  t('card (lot 22): running with a free balance below 0.10 -> the waiting line; empty -> the deposit line; enough -> none', /Waiting for refunds or winnings; add USDC to keep betting/.test(B.bvView({ ...run0, bal: 94000n }, run0.keeper).next) && /Add USDC so your agent can bet/.test(B.bvView({ ...run0, bal: 0n }, run0.keeper).next) && B.bvView({ ...run0, bal: 500000n }, run0.keeper).next === '' && B.bvView({ ...run0, paused: true, bal: 94000n }, run0.keeper).next === '');
}

{
  /* lot 25 */
  t('bet line (lot 25): a NO bet when YES won is LOST, a YES bet is WON, refunds and the unknown stay as they were', G.betOutcomeText(1, 'YES won') === 'Lost (YES won)' && G.betOutcomeText(0, 'YES won') === 'Won (YES won)' && G.betOutcomeText(1, 'NO won') === 'Won (NO won)' && G.betOutcomeText(0, 'NO won') === 'Lost (NO won)'
    && G.betOutcomeText(0, 'Refunded', 'ONE_SIDED') === 'Refunded: nobody took the other side' && G.betOutcomeText(0, 'Refunded', 'UNKNOWN') === 'Refunded' && G.betOutcomeText(0, '', 'TIE') === 'TIE');
  const V9 = '0x' + 'a3'.repeat(20);
  const bets = [{ id: '1', agent: V9, side: 0, amount: '0.10' }, { id: '2', agent: V9, side: 1, amount: '0.10' }, { id: '3', agent: V9, side: 1, amount: '0.10' }, { id: '9', agent: V9, side: 0, amount: '0.10' }];
  const open = [{ id: 1, obsEnd: 2000, resultIn: '2h 00m', raw: { potYes: '100000', potNo: '200000' } }, { id: 2, obsEnd: 1000, resultIn: '0h 30m', raw: { potYes: '0', potNo: '100000' } }, { id: 3, obsEnd: 3000, resultIn: '5h 00m', raw: { potYes: '100000', potNo: '100000' } }];
  const h = B.bvHistory(bets, open, [], [], V9);
  t('card (lot 25): open bets = locked USDC, matched (the OTHER side has stake), next result = the soonest obsEnd; a market not in the feed is "not read yet", not open', h.open === 3 && h.lockedUsdc === '0.30' && h.matched === 2 && h.nextIn === '0h 30m' && h.unread === 1, h);
  t('card (lot 25): the open line and the unread note say the real numbers', /Open bets: 3 · 0\.30 USDC locked until their results · 2 matched .* · next result in 0h 30m\./.test(B.bvOpenText(h)) && /1 not read yet/.test(B.bvHistoryText(h, null)) && B.bvOpenText({ open: 0 }) === '');
  t('card (lot 25): the server line from the heartbeat; OFF / no action are said as they are', /^Server: running · last action 07:21 UTC \(bet\) · waiting for markets\.$/.test(B.bvServerText({ keeperState: 'ON', lastAt: '2026-11-26T07:21:25.177Z', lastKind: 'bet', waiting: 'nothing to bet' })) && /no action since its last restart/.test(B.bvServerText({ keeperState: 'ON' })) && B.bvServerText({ keeperState: 'OFF' }) === 'Server: OFF.' && B.bvServerText(null) === '');
  const J6 = lire('betvault-page.js'), H6 = lire('prediction.html'), S6 = lire('serveur-web.js');
  t('page (lot 25): the card writes the open and server lines; the bets list uses betOutcomeText; the route gives lastAt / lastKind / waiting, never the key or a vault', /bvOpenText\(hh\)/.test(J6) && /bvServerText\(c\)/.test(J6) && /id="bvOpen"/.test(H6) && /id="bvServer"/.test(H6) && /betOutcomeText\(x\.side, h\.result, h\.reason\)/.test(H6) && /lastAt: k && k\.dernier/.test(S6) && !/lastAt:[^\n]*quoi\b(?!\))/.test(S6.replace(/\/\^claim\/\.test\(k\.dernier\.quoi\)/, '')));
}
/* 2026-11-29 (Phil: "manual claim missing"): the owner pulls waiting payouts back into the VAULT (claimFor is permissionless, pays the vault) */
{ const pg = lire('betvault-page.js'), ph2 = lire('prediction.html');
  t('page: Claim payouts now = market.claimFor(id, vault) for the waiting ids only (payoutOf > 0), at most 10, to the game contract',
    ph2.includes('<button id="bvClaim" hidden>') && pg.includes('waitingIds = ids.filter((_, k) => ps[k] > 0n);') && pg.includes('await send(MARKET, bvData.claimFor(id, vault),') && pg.includes('waitingIds.slice(0, 10)'));
  t('page: connect asks the wallet to switch to Base before refusing', pg.indexOf('wallet_switchEthereumChain') > 0 && pg.indexOf('wallet_switchEthereumChain') < pg.indexOf("throw new Error('Switch your wallet to Base')")); }

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
