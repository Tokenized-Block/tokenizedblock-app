/* family-gas.js -- 2026-12-03 (Phil: "each family feeds its own keeper"): the family gas accounts, server side (contract: forge-spore FamilyGas.sol).
 *   A person's own ETH reserve pays the network fees the keeper already paid for THEIR Spores and THEIR agents. The births, trades and bets stay
 *   the keeper's work; only who pays changes. This module:
 *   - is OFF until the chain holds exactly the kit's code at the kit's one address (nothing to set anywhere);
 *   - reads what the keeper may take from each person (chargeable), kept a few minutes: tank(person) answers spore-gas.js at once, 0 when not read;
 *   - ONLY EVER sends charge(people, amounts) to that contract, value 0: each amount is what the ledger says that person owes (real receipts),
 *     never over what the chain allows. What was paid = the Charged events of OUR transaction's receipt, never the amounts asked.
 *   - one charge at a time, written in the ledger's file before the send, so a restart never charges twice. */
import { selecteur, topic } from './keccak.js';
import { adresseDe } from './signeur-secp256k1.js';
import { signerEip1559 } from './tx-eip1559.js';
const low = (x) => String(x == null ? '' : x).toLowerCase(), ADR = /^0x[0-9a-f]{40}$/, pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0'), u = (n) => BigInt(n).toString(16).padStart(64, '0');
const word = (h, i = 0) => { const x = low(h).replace(/^0x/, '').slice(i * 64, i * 64 + 64); return /^[0-9a-f]{64}$/.test(x) ? BigInt('0x' + x) : null; };
export const FG = Object.freeze({ min: 10000000000000n /* 0.00001 ETH owed: under that the charge itself would weigh */, people: 20, gasMax: 2500000n, maxFeeWei: 2000000000n, prioWeiMax: 1000000n, keepMs: 300000, roundMs: 120000, failuresMax: 5 });
export const fgSel = Object.freeze(Object.fromEntries(['charge(address[],uint256[])', 'chargeable(address)', 'balanceOf(address)', 'capOf(address)', 'fund(address)', 'withdraw(uint256,address)', 'setCap(uint256)', 'KEEPER()'].map((s) => [s.split('(')[0], low(selecteur(s))])));
export const CHARGED = low(topic('Charged(address,uint256)'));
export const chargeData = (list) => fgSel.charge + u(64) + u(96 + 32 * list.length) + u(list.length) + list.map(([p]) => pad(p)).join('') + u(list.length) + list.map(([, w]) => u(w)).join('');
/** throws BEFORE the signature unless tx is exactly the planned charge */
export function verifyCharge(tx, { contract, chainId, list, owed }) {
  if (!ADR.test(low(contract)) || low(tx.to) !== low(contract)) throw new Error('family gas: wrong destination');
  if (BigInt(tx.value || 0) !== 0n || Number(tx.chainId) !== Number(chainId)) throw new Error('family gas: value 0 on Base only');
  if (!list.length || list.length > FG.people || new Set(list.map(([p]) => low(p))).size !== list.length) throw new Error('family gas: people');
  for (const [p, w] of list) if (!ADR.test(low(p)) || BigInt(w) <= 0n || BigInt(w) > BigInt(owed(p))) throw new Error('family gas: more than this person owes');
  if (low(tx.data) !== chargeData(list)) throw new Error('family gas: only the planned charge is sent');
  if (BigInt(tx.gas) > FG.gasMax || BigInt(tx.maxFeePerGas) > FG.maxFeeWei) throw new Error('family gas: gas above the cap');
  return true;
}
/** what OUR transaction's receipt says was taken: [[person, wei]] */
export const chargedIn = (receipt, contract) => (String(receipt.status) !== '0x1' ? [] : (receipt.logs || []).filter((l) => low(l.address) === low(contract) && low((l.topics || [])[0]) === CHARGED && l.topics.length === 2)
  .map((l) => ['0x' + low(l.topics[1]).slice(-40), word(l.data) || 0n]));

/** ledger = () => the spore-gas.js ledger (made after this); kit = family-gas-kit.js (null: off) */
export function createFamilyGas({ kit = null, key = null, rpc = null, rpcSend = null, ledger = () => null, exclusive = (f) => f(), log = () => {}, now = () => Date.now(), chainId = 8453, off = null } = {}) {
  const C = kit ? low(kit.address) : null, send = rpcSend || rpc, cache = new Map(), wanted = new Set();
  const st = { state: 'OFF', why: off || (!kit ? 'no family gas contract yet' : 'not created on Base yet'), failures: 0, charges: 0, takenWei: 0n, last: null, errors: [] };
  let me = null, busy = false, timer = null;
  try { if (key) me = low(adresseDe(key)); } catch (_) { me = null; }
  const fail = (t) => { st.failures += 1; st.errors.push(new Date(now()).toISOString() + ' ' + t); if (st.errors.length > 10) st.errors.shift(); log('[family-gas] ' + t); if (st.failures >= FG.failuresMax) { st.state = 'STOPPED'; st.why = FG.failuresMax + ' failures in a row: stopped until a restart'; } };
  const call = (data) => rpc('eth_call', [{ to: C, data }, 'latest']);
  async function readOne(p) { const v = word(await call(fgSel.chargeable + pad(p))); if (v === null) throw new Error('chargeable not read'); cache.set(p, { v, at: now() }); while (cache.size > 5000) cache.delete(cache.keys().next().value); return v; }
  /** what the keeper may take from this person now, at once (0 until read; asked again in the next round) */
  const tank = (p) => { const x = low(p), c = cache.get(x); if (!c || now() - c.at > FG.keepMs) { if (wanted.size < 500) wanted.add(x); } return c && st.state === 'ON' && now() - c.at < 3 * FG.keepMs ? c.v : 0n; };
  async function created() {
    const code = low(await rpc('eth_getCode', [C, 'latest']));
    if (!/^0x[0-9a-f]{20,}$/.test(code)) return false;
    if (code !== low(kit.runtime)) { st.why = 'unexpected code at the kit address: never used'; return false; }
    if (!me) { st.why = 'no keeper key'; return false; }
    if ('0x' + low(await call(fgSel.KEEPER)).slice(-40) !== me) { st.why = 'its keeper is not this key'; return false; }
    return true;
  }
  async function round() {
    if (off || !kit || !rpc || busy || st.state === 'STOPPED') return null;
    busy = true;
    try {
      if (st.state !== 'ON') { if (!(await created())) return null; st.state = 'ON'; st.why = null; log('[family-gas] on at ' + C); }
      const L = ledger(); if (!L) return null;
      for (const p of L.people()) tank(p);
      for (const p of [...wanted].slice(0, 30)) { wanted.delete(p); try { await readOne(p); } catch (_) { wanted.add(p); break; } }
      const t = L.tankCharge();
      if (t) {
        const r = await rpc('eth_getTransactionReceipt', [t.hash]).catch(() => null);
        if (r) {
          const got = chargedIn(r, C); L.tankPaid(got, true);
          for (const [p, w] of got) { st.takenWei += w; const c = cache.get(p); if (c) c.v = c.v > w ? c.v - w : 0n; wanted.add(p); }
          if (String(r.status) === '0x1') { st.failures = 0; st.charges += 1; st.last = { hash: t.hash, at: new Date(now()).toISOString() }; } else fail('charge ' + t.hash + ' reverted');
          return 'read';
        }
        /* only gone when its nonce was used by another transaction, well after the send */
        if (now() - t.at > 600000 && BigInt(await rpc('eth_getTransactionCount', [me, 'latest'])) > BigInt(t.nonce)) { L.tankCharge(null); fail('charge ' + t.hash + ' never landed'); }
        return 'waiting';
      }
      const list = [];
      for (const [p, o] of L.tankOwed().filter(([, o]) => o >= FG.min).sort((a, b) => (b[1] > a[1] ? 1 : -1)).slice(0, FG.people)) { const c = await readOne(p); const w = o < c ? o : c; if (w >= FG.min) list.push([p, w]); }
      if (!list.length) return null;
      const data = chargeData(list), b = await rpc('eth_getBlockByNumber', ['latest', false]), base = BigInt(b.baseFeePerGas);
      let gas; try { gas = BigInt(await rpc('eth_estimateGas', [{ from: me, to: C, data }])) * 12n / 10n; } catch (e) { fail('charge refused by the simulation: ' + String((e && e.message) || e).slice(0, 120)); return null; }
      let prio = 0n; try { prio = BigInt(await rpc('eth_maxPriorityFeePerGas', [])); } catch (_) { prio = 0n; }
      if (prio > FG.prioWeiMax) prio = FG.prioWeiMax;
      if (base + prio > FG.maxFeeWei) return null;
      const max = 2n * base + prio > FG.maxFeeWei ? FG.maxFeeWei : 2n * base + prio;
      return await exclusive(async () => {
        const nonce = BigInt(await rpc('eth_getTransactionCount', [me, 'pending'])), tx = { chainId, nonce, maxPriorityFeePerGas: prio, maxFeePerGas: max, gas, to: C, value: 0n, data };
        verifyCharge(tx, { contract: C, chainId, list, owed: (p) => L.tankOwed(p) });
        const s = signerEip1559(tx, key); if (low(s.de) !== me) throw new Error('the signature does not recover the keeper');
        L.tankCharge({ hash: s.hash, nonce: String(nonce), at: now() });   /* written BEFORE the send */
        try { await send('eth_sendRawTransaction', [s.brut]); } catch (e) { if (!/already known|known transaction/i.test(String(e && e.message))) fail('send refused: ' + String((e && e.message) || e).slice(0, 120)); }   /* it may still land: kept until its nonce is used */
        return 'sent';
      });
    } catch (e) { st.errors.push(new Date(now()).toISOString() + ' round: ' + String((e && e.message) || e).slice(0, 120)); if (st.errors.length > 10) st.errors.shift(); return null; }
    finally { busy = false; }
  }
  return {
    tank, round, address: C,
    /** one person's account for a page, read now */
    async account(p) {
      const x = low(p), L = ledger(), base = { ok: true, live: st.state === 'ON', contract: st.state === 'ON' ? C : null, person: x, owedWei: String(L ? L.tankOwed(x) : 0n), starterLeftWei: String(L ? L.starterLeft(x) : 0n), wait: L ? L.waitOf(x) : null };
      if (st.state !== 'ON') return base;
      const [bal, cap] = await Promise.all([call(fgSel.balanceOf + pad(x)), call(fgSel.capOf + pad(x))]); await readOne(x);
      return { ...base, balanceWei: String(word(bal)), capWei: String(word(cap)) };
    },
    state: () => ({ state: st.state, why: st.why, contract: C, charges: st.charges, takenWei: String(st.takenWei), failures: st.failures, last: st.last, errors: st.errors.slice(-3) }),
    start() { if (off || !kit || !rpc) return false; const go = async () => { await round(); timer = setTimeout(go, FG.roundMs); timer.unref?.(); }; timer = setTimeout(go, 30000); timer.unref?.(); return true; },
    stop() { clearTimeout(timer); } };
}
