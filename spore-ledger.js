/* spore-ledger.js -- 2026-12-02 (Phil's 1 USDC sent straight to a Spore looked like a gain). One honest account per Spore, from the USDC Transfer
 *   logs of Base: what people put in and took out, gifts inside the family, tools, bets, reads sold; the RESULT is what it is worth now minus
 *   what it was given. Trades are not listed: they are inside the Spore (its vaults), the result carries them.
 * Read only, one window of logs at a time; a window that cannot be read is never skipped (`complete` stays false until the end is reached).
 * NE PROUVE PAS: why somebody sent USDC (an unknown sender counts as "put in": never as a gain). Stocks are valued by the vaults' own TWAP. */
const low = (x) => String(x == null ? '' : x).toLowerCase(), ADR = /^0x[0-9a-f]{40}$/;
export const USDC_LEDGER = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const pad = (a) => '0x' + low(a).slice(2).padStart(64, '0'), big = (x) => { try { return BigInt(x || 0); } catch (_) { return 0n; } };
/** every address that IS this Spore */
export function partsOf(sp) { return [sp.address, sp.purse && sp.purse.address, sp.solo && sp.solo.desk, ...((sp.vaults || []).map((v) => v.address)), ...((sp.solo && sp.solo.vaults) || [])].map(low).filter((a) => ADR.test(a) && !/^0x0{40}$/.test(a)); }
/** the addresses whose logs are needed (money enters and leaves a Spore through its body, its purse and its desk) */
export const doorsOf = (sp) => [sp.address, sp.purse && sp.purse.address, sp.solo && sp.solo.desk].map(low).filter((a) => ADR.test(a) && !/^0x0{40}$/.test(a));

/** pure: the account of one Spore. rows = [{ tx, li, from, to, v }]; spores = every Spore; games, payees = Sets; sales = Set of tx hashes */
export function ledgerOf(sp, rows, { spores = [], games = new Set(), payees = new Set(), sales = new Set() } = {}) {
  const me = new Set(partsOf(sp)), kin = new Set(); for (const s of spores) if (low(s.address) !== low(sp.address)) for (const a of partsOf(s)) kin.add(a);
  const o = { putIn: 0n, takenOut: 0n, giftsIn: 0n, giftsOut: 0n, tools: 0n, betsOut: 0n, betsBack: 0n, sold: 0n, otherOut: 0n };
  const owners = new Set((sp.owners || []).map(low));
  for (const r of rows) {
    const i = me.has(r.to), q = me.has(r.from), v = big(r.v);
    if (i === q) continue;
    const other = i ? r.from : r.to;
    if (games.has(other)) { if (i) o.betsBack += v; else o.betsOut += v; } else if (kin.has(other)) { if (i) o.giftsIn += v; else o.giftsOut += v; }
    else if (i) { if (sales.has(r.tx)) o.sold += v; else o.putIn += v; } else if (payees.has(other)) o.tools += v; else if (owners.has(other)) o.takenOut += v; else o.otherOut += v;
  }
  let worth = big(sp.cash) + big(sp.engaged) + big(sp.purse && sp.purse.balance);
  for (const v of sp.vaults || []) worth += big(v.priced ? v.value : v.usdc);
  const result = worth - o.putIn + o.takenOut - o.giftsIn + o.giftsOut;
  return { ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])), worth: String(worth), result: String(result), resultBps: o.putIn + o.giftsIn > 0n ? Number((result * 10000n) / (o.putIn + o.giftsIn)) : null };
}

/** the index: avancer(rpc, spores) reads at most `windows` windows. lire / ecrire = the volume. */
export function creerRegistre({ from, step = 1900, lag = 1500, windows = 8, back = 30000, max = 40000, lire = () => null, ecrire = () => {} } = {}) {
  const st = { cursor: Number(from), known: [], todo: [], rows: [], done: false, error: null };
  try { const r = lire(); if (r && Number.isInteger(r.cursor) && r.from === Number(from) && Array.isArray(r.rows)) Object.assign(st, { cursor: r.cursor, known: r.known || [], todo: r.todo || [], rows: r.rows }); } catch (_) { /* read again from the start */ }
  const seen = new Set(st.rows.map((r) => r.tx + r.li));
  const win = async (rpc, a, b, set) => {
    const t = set.map(pad), base = { address: USDC_LEDGER, fromBlock: '0x' + a.toString(16), toBlock: '0x' + b.toString(16) };
    const L = [...await rpc('eth_getLogs', [{ ...base, topics: [T, t] }]), ...await rpc('eth_getLogs', [{ ...base, topics: [T, null, t] }])];
    for (const l of L) { const k = low(l.transactionHash) + l.logIndex; if (seen.has(k) || !l.topics || l.topics.length !== 3) continue; seen.add(k);
      st.rows.push({ tx: low(l.transactionHash), li: l.logIndex, from: '0x' + low(l.topics[1]).slice(26), to: '0x' + low(l.topics[2]).slice(26), v: String(BigInt(l.data)) }); }
  };
  async function avancer(rpc, spores) {
    const doors = [...new Set((spores || []).flatMap(doorsOf))].filter((a) => !st.known.includes(a));
    /* a Spore, purse or desk first seen after the cursor passed its birth: its own logs are read again a little further back */
    if (doors.length) { if (st.cursor > Number(from)) st.todo.push({ set: doors, at: Math.max(Number(from), st.cursor - back), end: st.cursor }); st.known.push(...doors); }
    if (!st.known.length) return;
    try {
      const head = parseInt(await rpc('eth_blockNumber', []), 16) - lag;
      for (let i = 0; i < windows; i++) {
        const j = st.todo[0];
        if (j) { const b = Math.min(j.at + step - 1, j.end); await win(rpc, j.at, b, j.set); j.at = b + 1; if (j.at > j.end) st.todo.shift(); continue; }
        if (st.cursor > head) break;
        const b = Math.min(st.cursor + step - 1, head); await win(rpc, st.cursor, b, st.known); st.cursor = b + 1;
      }
      st.done = !st.todo.length && st.cursor > head; st.error = null;
    } catch (e) { st.error = String((e && e.message) || e).slice(0, 100); st.done = false; }
    if (st.rows.length > max) { st.error = 'too many rows'; st.done = false; return; }
    try { ecrire({ from: Number(from), cursor: st.cursor, known: st.known, todo: st.todo, rows: st.rows }); } catch (_) { /* next time */ }
  }
  return { avancer, rows: () => st.rows, etat: () => ({ cursor: st.cursor, complete: st.done, rows: st.rows.length, addresses: st.known.length, error: st.error }) };
}
