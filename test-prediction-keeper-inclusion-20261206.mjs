/* test-prediction-keeper-inclusion-20261206.mjs -- the settle keeper must not call a MINED tx "not included".
 *   Live case: settle 515 on V2 (tx 0xbb50a44e...) was mined with status 1, yet /sante showed "not included": the receipt read failed
 *   and each failure was read as "no receipt". Here: a failing read keeps waiting; past the window the account nonce decides; the second
 *   RPC (the send one) is asked too; a really dropped tx is still reported (negative witness).
 *   DOES NOT PROVE: the live node's behaviour (only the keeper's reading of its answers), a replacement tx by another sender. */
import * as G from './prediction.js';
import * as K from './prediction-keeper.js';
import { adresseDe } from './signeur-secp256k1.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + JSON.stringify(d, (k, v) => (typeof v === 'bigint' ? v.toString() : v)).slice(0, 300) : '')); } };
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const mk = (o) => ({ id: 7, asset: 1, kind: 0, mode: 1, state: 1, outcome: 0, venues: 1, obsEnd: 1800000000, cap: 44000000n, strike: 2300000000n, price: 0n, fee: 0n, pot: [0n, 0n], paid: 0n, claimedStake: 0n, ...o });
const enc = (m) => '0x' + [m.asset, m.kind, m.mode, m.state, m.outcome, m.venues, m.obsEnd, m.cap, m.strike, m.price, m.fee, m.pot[0], m.pot[1], m.paid, m.claimedStake].map(w).join('');
const KEY = '0x' + '42'.repeat(32), KADR = adresseDe(KEY).toLowerCase(), CON = '0x' + '7'.repeat(40);
const M = mk({});

/* one scenario: the receipt read answers `recu(age)` (a value, or throws), `latest` is the account nonce once mined */
function chain({ recu, latest = () => '0x5', recuEnvoi = null }) {
  let clock = 1_000_000, sent = 0;
  const now = M.obsEnd + 60;
  const base = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + now.toString(16), baseFeePerGas: '0x3b9aca0', number: '0x10' };
    if (m === 'eth_call' && p[0].data.startsWith(G.SEL.market)) return enc(mk({ state: sent ? 2 : 1 }));
    if (m === 'eth_call') return '0x';
    if (m === 'eth_estimateGas') return '0x30d40';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return p[1] === 'pending' ? '0x5' : latest();
    if (m === 'eth_sendRawTransaction') { sent++; return '0x' + 'e'.repeat(64); }
    throw new Error('unexpected ' + m);
  };
  const rpc = async (m, p) => (m === 'eth_getTransactionReceipt' ? recu() : base(m, p));
  const rpcEnvoi = recuEnvoi ? async (m, p) => (m === 'eth_getTransactionReceipt' ? recuEnvoi() : base(m, p)) : null;
  const kp = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc, rpcEnvoi, lireMarches: async () => (sent ? [] : [M]), maintenant: () => clock });
  return { kp, avance: (ms) => { clock += ms; }, sent: () => sent };
}
const KO = () => { throw new Error('429 Too Many Requests'); };

{ /* (1) the read fails for 3 minutes (past the 2-minute window), then answers status 1 */
  let fail = true;
  const c = chain({ recu: () => (fail ? KO() : { status: '0x1' }) });
  await c.kp.tour();
  t('(1) the settle is sent once', c.sent() === 1);
  let js = null; try { js = JSON.stringify(c.kp.etat()); } catch (_) { js = null; }
  t('(1) the state with a tx in flight stays JSON (it is served by /sante): no BigInt in it', js !== null && /"nonce":"5"/.test(js), js);
  c.avance(180_000); await c.kp.tour();
  const e = c.kp.etat();
  t('(1) 3 min of failed reads: NO "not included", no failure counted, still waiting', e.compteurs.nonInclus === 0 && e.erreurs.length === 0 && e.compteurs.lecturesRatees >= 1, e);
  fail = false; c.avance(10_000); await c.kp.tour();
  t('(1) the receipt answers: included, counted once', c.kp.etat().compteurs.inclus === 1 && c.kp.etat().compteurs.nonInclus === 0);
}
{ /* (2) the read fails for 11 minutes, the account nonce moved past ours: mined, not a failure */
  const c = chain({ recu: KO, latest: () => '0x6' });
  await c.kp.tour(); c.avance(660_000); await c.kp.tour();
  const e = c.kp.etat();
  t('(2) reads failing past the hard cap, nonce 5 used on chain (latest 6): not "not included", no failure', e.compteurs.nonInclus === 0 && e.erreurs.length === 0 && e.etat === 'ON', e);
}
{ /* (3) the read node answers null, the send node has the receipt */
  const c = chain({ recu: () => null, recuEnvoi: () => ({ status: '0x1' }) });
  await c.kp.tour(); c.avance(5_000); await c.kp.tour();
  t('(3) receipt absent on the read node, present on the send node: included', c.kp.etat().compteurs.inclus === 1 && c.kp.etat().compteurs.nonInclus === 0);
}
{ /* (4) NEGATIVE WITNESS: no receipt anywhere and the nonce never used: the tx was dropped, it must still be reported */
  const c = chain({ recu: () => null, latest: () => '0x5' });
  await c.kp.tour(); c.avance(130_000); await c.kp.tour();
  const e = c.kp.etat();
  t('(4) dropped tx (null receipt, latest nonce = ours): still reported "not included"', e.compteurs.nonInclus === 1 && /not included/.test(e.erreurs.map((x) => x.t).join(' ')), e);
}
{ /* (5) a null receipt inside the window is just pending */
  const c = chain({ recu: () => null });
  await c.kp.tour(); c.avance(60_000); await c.kp.tour();
  t('(5) null receipt at 1 min: pending, nothing reported', c.kp.etat().compteurs.nonInclus === 0 && c.kp.etat().erreurs.length === 0);
}
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
