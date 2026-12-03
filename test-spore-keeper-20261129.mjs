/* test-spore-keeper-20261129.mjs -- spore-keeper.js: the send guard (only the planned body call to a known Spore, or breed to the factory),
 *   OFF without its env, and ONE full round on a scripted chain: discovery from Hatched -> body read -> the brain's reveal -> simulated ->
 *   signed by the keeper key -> sent, then the receipt. A throw-away key generated here (never a real key). NE PROUVE PAS: a real node,
 *   the contract itself (forge-spore tests do), the page. */
import { createSporeGas } from './spore-gas.js';
import { randomBytes } from 'node:crypto';
import { adresseDe } from './signeur-secp256k1.js';
import { verifierEnvoiSpore, creerKeeperSpore } from './spore-keeper.js';
import { SP_SEL, SP_TOPIC, spData, spRead, decideBody } from './spore.js';
import { BORNES_DEFAUT } from './prediction-keeper.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const F = '0x' + 'f'.repeat(40), B = '0x' + 'b'.repeat(40), B2 = '0x' + 'c'.repeat(40), X = '0x' + 'e'.repeat(40), U = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const base = { chainId: 8453, value: 0n, gas: 300000n, maxFeePerGas: 1000000n };
const g = (tx, prevu) => { try { verifierEnvoiSpore({ ...base, ...tx }, { spores: new Set([B, B2]), factory: F, chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu }); return null; } catch (e) { return e.message; } };

/* (A) the guard */
t('reveal / grow / sleep / wake to a known Spore, as planned: allowed', ['reveal', 'grow', 'sleep', 'wake'].every((k) => g({ to: B, data: spData[k]() }, { kind: k, body: B }) === null));
t('feed / pull exactly as planned: allowed; another amount or index: refused', g({ to: B, data: spData.feed(1, 5n) }, { kind: 'feed', body: B, i: 1, amount: 5n }) === null
  && g({ to: B, data: spData.feed(1, 6n) }, { kind: 'feed', body: B, i: 1, amount: 5n }) !== null && g({ to: B, data: spData.pull(0, 5n) }, { kind: 'pull', body: B, i: 1, amount: 5n }) !== null);
t('an unknown address: refused, even with a planned call', g({ to: X, data: spData.reveal() }, { kind: 'reveal', body: X }) !== null);
t('a call the brain did not plan (grow planned, sleep sent): refused', g({ to: B, data: spData.sleep() }, { kind: 'grow', body: B }) !== null);
t('no plan: refused', g({ to: B, data: spData.reveal() }, null) !== null);
t('breed only to the factory, for two known Spores, exactly as planned', g({ to: F, data: spData.breed(B, B2, 2n, 3n) }, { kind: 'breed', a: B, b: B2, fromA: 2n, fromB: 3n }) === null
  && g({ to: B, data: spData.breed(B, B2, 2n, 3n) }, { kind: 'breed', a: B, b: B2, fromA: 2n, fromB: 3n }) !== null
  && g({ to: F, data: spData.breed(B, X, 2n, 3n) }, { kind: 'breed', a: B, b: X, fromA: 2n, fromB: 3n }) !== null
  && g({ to: F, data: spData.breed(B, B2, 9n, 3n) }, { kind: 'breed', a: B, b: B2, fromA: 2n, fromB: 3n }) !== null);
t('value, chain, gas, fee caps', g({ to: B, data: spData.reveal(), value: 1n }, { kind: 'reveal', body: B }) !== null && g({ to: B, data: spData.reveal(), chainId: 1 }, { kind: 'reveal', body: B }) !== null
  && g({ to: B, data: spData.reveal(), gas: 9000000n }, { kind: 'reveal', body: B }) !== null && g({ to: B, data: spData.reveal(), maxFeePerGas: 3000000000n }, { kind: 'reveal', body: B }) !== null);
t('the guard has no path to a token transfer or to ETH (selectors outside the list are refused)', g({ to: B, data: '0xa9059cbb' + '0'.repeat(128) }, { kind: 'reveal', body: B }) !== null);

/* (B) OFF */
let calls = 0;
const off = creerKeeperSpore({ factory: null, rpc: async () => { calls++; } });
t('no SPORE_FACTORY: OFF and zero RPC call', off.etat().etat === 'OFF' && (await off.tour()).fait === false && calls === 0);
t('a malformed factory, no block, no key, a key that is not the keeper: OFF', creerKeeperSpore({ factory: 'nope', rpc: async () => {} }).etat().etat === 'OFF'
  && creerKeeperSpore({ factory: F, factoryBlock: 0, rpc: async () => {} }).etat().etat === 'OFF'
  && creerKeeperSpore({ factory: F, factoryBlock: 5, usdc: U, rpc: async () => {} }).etat().etat === 'OFF'
  && creerKeeperSpore({ factory: F, factoryBlock: 5, usdc: U, cle: '0x' + '1'.padStart(64, '0'), keeperAttendu: X, rpc: async () => {} }).etat().etat === 'OFF');

/* (C) one full round on a scripted chain: a Spore hatched, its DNA block past -> the keeper reveals it */
const cle = '0x' + randomBytes(32).toString('hex'), moi = adresseDe(cle).toLowerCase();
const word = (x) => BigInt(x).toString(16).padStart(64, '0');
const sent = [];
const rpc = async (m, p) => {
  if (m === 'eth_chainId') return '0x2105';
  if (m === 'eth_getBlockByNumber') return { number: '0x64', timestamp: '0x6900000', baseFeePerGas: '0x100000' };
  if (m === 'eth_getLogs') return p[0].fromBlock === '0xa' ? [{ topics: [SP_TOPIC.Hatched, '0x' + word('0x' + '9'.repeat(40))], data: '0x' + word(B) + word(15000000) }] : [];
  if (m === 'eth_call') {
    const { to, data, from } = p[0], d = data.toLowerCase();
    if (to === F && d === SP_SEL.KEEPER) return '0x' + word(moi);
    if (from && d === SP_SEL.reveal) return '0x';                       /* the simulation passes */
    if (to === U) return '0x' + word(13500000);
    if (to === B) {
      if (d === SP_SEL.dna) return '0x' + word(0);
      if (d === SP_SEL.commitBlock) return '0x' + word(50);               /* the head is 100: past */
      if (d === SP_SEL.picks) return '0x' + word(32) + word(0);
      if (d === SP_SEL.keeper) return '0x' + word(moi);
      if (d === SP_SEL.principal) return '0x' + word(13500000);
      return '0x' + word(0);
    }
    return '0x' + word(0);
  }
  if (m === 'eth_estimateGas') return '0x30000';
  if (m === 'eth_maxPriorityFeePerGas') return '0x1';
  if (m === 'eth_getTransactionCount') return '0x0';
  if (m === 'eth_sendRawTransaction') { sent.push(p[0]); return '0x' + 'ab'.repeat(32); }
  if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
  throw new Error('unexpected ' + m);
};
const k = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc });
const r1 = await k.tour();
t('round 1: the Spore is found from Hatched, its DNA block is past -> reveal() is simulated, signed by the keeper, sent', r1.fait === true && sent.length === 1 && /reveal/.test(r1.quoi), JSON.stringify(r1));
t('the signed bytes carry reveal() to that Spore (the selector is in the raw transaction)', sent.length === 1 && sent[0].toLowerCase().includes(SP_SEL.reveal.replace(/^0x/, '')) && sent[0].toLowerCase().includes(B.replace(/^0x/, '')));
const r2 = await k.tour();
t('round 2: the receipt is read (status 1), nothing sent twice in flight', k.etat().compteurs.inclus === 1 && sent.length <= 2, JSON.stringify(k.etat().compteurs));
t('the keeper reports what it read for the page (no key, strings only)', k.corps().length === 1 && k.corps()[0].address === B && !JSON.stringify(k.corps()).includes(cle.slice(2)));

/* (C2) 2026-12-03: the same round with the shared gas ledger: asked with the wallet's balance, counted, corrected by the receipt; a refusal sends nothing */
{
  const O = '0x' + '9'.repeat(40), seen = [], rpcG = async (m, p) => m === 'eth_getBalance' ? '0x2386f26fc10000' : m === 'eth_getTransactionReceipt' ? { status: '0x1', gasUsed: '0x10000', effectiveGasPrice: '0x100000', l1Fee: '0x7' }
    : m === 'eth_call' && p[0].to === B && String(p[0].data).startsWith(SP_SEL.owners) ? '0x' + word(BigInt(p[0].data.slice(-64) === word(0) ? O : 0)) : rpc(m, p);
  const g = createSporeGas({ now: () => 0x6900000 * 1000 }), n0 = sent.length;
  const kg = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc: rpcG, maintenant: () => 0x6900000 * 1000, gaz: { ...g, check: (a) => { seen.push(a); return g.check(a); } } });
  await kg.tour();
  t('gas: asked once with the family and the balance, then sent', sent.length === n0 + 1 && seen.length === 1 && seen[0].family === O && seen[0].balance === 10000000000000000n && seen[0].kind === 'reveal', JSON.stringify(seen, (_, v) => typeof v === 'bigint' ? String(v) : v));
  t('gas: the estimate is counted at the send', g.state().totalWei === String(0x30000n * (0x100000n + 1n)), g.state().totalWei);
  const before = BigInt(g.state().totalWei), one = 0x10000n * 0x100000n + 7n; await kg.tour();
  t('gas: the receipt replaces it', [one, one + before].includes(BigInt(g.state().totalWei)), g.state().totalWei);
  const n1 = sent.length, kn = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc: rpcG, gaz: { check: () => 'no gas', spend: () => { throw new Error('never'); }, waitOf: () => null } });
  const rn = await kn.tour();
  t('gas: refused = nothing signed, nothing sent, the round ends normally', sent.length === n1 && rn.fait === false && kn.etat().compteurs.rythme === 1 && kn.etat().etat === 'ON' && !kn.etat().erreurs.length, JSON.stringify(rn));
}

/* (C2b) 2026-12-03: a desk is set, this Spore's purse does not accept it: counted, never billed */
{ const sp = [], kb = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc: (m, p) => (m === 'eth_getBalance' ? '0x2386f26fc10000' : rpc(m, p)), gasDesk: '0x' + 'd'.repeat(40), gaz: { check: () => null, spend: (x) => sp.push(x), waitOf: () => null, payment: () => null, owed: () => 0n } });
  await kb.tour(); t('gas desk set, purse not accepting it: no bill', sp.length === 1 && !sp[0].bill && kb.corps()[0].paysGas === false, JSON.stringify(sp, (_, v) => (typeof v === 'bigint' ? String(v) : v))); }
/* (C3) review N1: an optional read the node failed is not "this Spore has no such function": the Spore is left out of the round */
for (const name of ['betAdmitted', 'soloDesk', 'PREDICT']) for (const [why, sends] of [['internal error', 0], ['execution reverted', 1]]) {
  const n0 = sent.length, kx = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc: async (m, p) => { if (m === 'eth_call' && p[0].to === B && p[0].data === spRead[name]()) throw new Error(why); return rpc(m, p); } });
  await kx.tour(); t('N1: ' + name + ' ' + why + ' -> ' + sends + ' sent', sent.length - n0 === sends && kx.etat().compteurs.lecturesRatees === 1 - sends, JSON.stringify(kx.etat().compteurs));
}
{ const b = { address: B, revealed: true, dna: 1n, commitBlock: 1, picks: [0], pickCount: 1, grownCount: 1, vaults: [], weightsBps: [10000], principal: 5000000n, cash: 1000000n, engaged: 0n, asleep: false };
  t('N1: stakes not read -> never put to sleep; read -> as before', decideBody({ ...b, stakesUnread: true }, 100).kind !== 'sleep' && decideBody(b, 100).kind === 'sleep', decideBody(b, 100).kind + ' ' + decideBody(b, 100).why); }

/* (D) 2026-11-30 (first live Spore): a reveal sent -> short rounds follow at once, not the 120 s round (blockhash reaches ~51 s on Base) */
{
  const avant = sent.length;
  const k2 = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc, bornes: { intervalleMs: 3600000, reveleMs: 20 } });
  k2.demarrer();
  const r = await k2.tour();
  await new Promise((ok) => setTimeout(ok, 400));
  const c = k2.etat().compteurs;
  k2.arreter();
  t('after a reveal, short rounds run without waiting the long round: the receipt is read and the follow-up reveal is sent', r.fait === true && c.tours >= 3 && c.inclus >= 1 && sent.length - avant >= 2, JSON.stringify(c));
  await new Promise((ok) => setTimeout(ok, 100));
  const t1 = k2.etat().compteurs.tours;
  await new Promise((ok) => setTimeout(ok, 200));
  t('stopped: no short round runs after arreter()', k2.etat().compteurs.tours === t1);
  const k3 = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc, bornes: { intervalleMs: 3600000, reveleMs: 20 } });
  await k3.tour(); await new Promise((ok) => setTimeout(ok, 150));
  t('not started (tests, scripts): a reveal arms no timer', k3.etat().compteurs.tours === 1);
}

/* (F) 2026-11-30: started, the first round runs within seconds (not after the whole long round) */
{
  const k5 = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc, bornes: { intervalleMs: 3600000, premierMs: 20, reveleMs: 3600000 } });
  k5.demarrer(); await new Promise((ok) => setTimeout(ok, 200)); const n5 = k5.etat().compteurs.tours; k5.arreter();
  t('demarrer(): a first round runs at once, without waiting intervalleMs', n5 >= 1, String(n5));
}

/* (E) 2026-11-30: after a restart the first round reads Hatched up to the head (a deploy hid the live Spore for minutes) */
{
  const fromBlocks = [];
  const rpcLoin = async (m, p) => {
    if (m === 'eth_getBlockByNumber') return { number: '0x' + (10 + 9000 * 40).toString(16), timestamp: '0x6900000', baseFeePerGas: '0x100000' };
    if (m === 'eth_getLogs') { fromBlocks.push(p[0].fromBlock); return []; }
    return rpc(m, p);
  };
  const k4 = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc: rpcLoin, fenetresParTour: 2 });
  await k4.tour();
  t('first round: 41 windows read up to the head (not 2), then the per-round budget again', fromBlocks.length === 41 && k4.etat().curseur > 10 + 9000 * 40, String(fromBlocks.length));
  await k4.tour();
  t('second round: at most fenetresParTour windows', fromBlocks.length <= 43, String(fromBlocks.length));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
