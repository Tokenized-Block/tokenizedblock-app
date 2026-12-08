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
/** the addresses whose logs are needed: its body, its purse, its desk, and its vaults (what they trade, for the story) */
export const vaultsOf = (sp) => [...(sp.vaults || []).map((v) => v.address), ...((sp.solo && sp.solo.vaults) || [])].map(low);
export const doorsOf = (sp) => [sp.address, sp.purse && sp.purse.address, sp.solo && sp.solo.desk, ...vaultsOf(sp)].map(low).filter((a) => ADR.test(a) && !/^0x0{40}$/.test(a));

/** pure: the account of one Spore. rows = [{ tx, li, from, to, v }]; spores = every Spore; games, payees = Sets; sales = Set of tx hashes */
/* 08/12: `savings` = the Spores' savings vault and its Morpho market. USDC a purse lends there stays the Spore's (purse.lent): a move with it
 *   is inner, never "out", and a withdrawal is never "put in". Before this, 2 Spores read ~1.5 USDC poorer than they were. */
export function ledgerOf(sp, rows, { spores = [], games = new Set(), payees = new Set(), sales = new Set(), desk = null, savings = new Set() } = {}) {
  const me = new Set(partsOf(sp)), kin = new Set(); for (const s of spores) if (low(s.address) !== low(sp.address)) for (const a of partsOf(s)) kin.add(a);
  const o = { putIn: 0n, takenOut: 0n, giftsIn: 0n, giftsOut: 0n, tools: 0n, fees: 0n, betsOut: 0n, betsBack: 0n, sold: 0n, otherOut: 0n };
  const owners = new Set((sp.owners || []).map(low)), vts = new Set(vaultsOf(sp));
  for (const r of rows) {
    const i = me.has(r.to), q = me.has(r.from), v = big(r.v);
    if (i === q) continue;
    const other = i ? r.from : r.to;
    if (vts.has(i ? r.to : r.from)) continue;   /* a vault's door opens only on its pool: a trade, carried by what the Spore is worth */
    if (savings.has(other)) continue;            /* lent or brought back: still its money, carried by purse.lent */
    if (games.has(other)) { if (i) o.betsBack += v; else o.betsOut += v; } else if (kin.has(other)) { if (i) o.giftsIn += v; else o.giftsOut += v; }
    else if (i) { if (sales.has(r.tx)) o.sold += v; else o.putIn += v; } else if (desk && other === low(desk)) o.fees += v; else if (payees.has(other)) o.tools += v; else if (owners.has(other)) o.takenOut += v; else o.otherOut += v;
  }
  let worth = big(sp.cash) + big(sp.engaged) + big(sp.purse && sp.purse.balance) + big(sp.purse && sp.purse.lent);
  for (const v of sp.vaults || []) worth += big(v.priced ? v.value : v.usdc);
  const result = worth - o.putIn + o.takenOut - o.giftsIn + o.giftsOut;
  return { ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])), worth: String(worth), result: String(result), resultBps: o.putIn + o.giftsIn > 0n ? Number((result * 10000n) / (o.putIn + o.giftsIn)) : null };
}

/** pure: what happened, newest first, for people: { b, tx, spore, kind, usdc, with, i }. Kinds: born (its first money), putIn, takenOut, gift, tool, bet,
 *  betBack, buy / sell (one of its stocks, i = which), soloBuy / soloSell, sold. Inner moves between its own parts are not told. */
export function storyOf(spores, rows, { games = new Set(), payees = new Map(), sales = new Set(), max = 300, desk = null, savings = new Set() } = {}) {
  const whose = new Map(), role = new Map();
  for (const s of spores) { for (const a of partsOf(s)) whose.set(a, low(s.address)); (s.vaults || []).forEach((v, i) => role.set(low(v.address), i)); for (const v of (s.solo && s.solo.vaults) || []) role.set(low(v), 'solo'); }
  const out = [], born = new Set(), P = new Map(spores.map((s) => [low(s.address), new Set((s.owners || []).map(low))]));
  for (const r of [...rows].sort((x, y) => (x.b - y.b) || (parseInt(x.li, 16) - parseInt(y.li, 16)))) {
    const a = whose.get(r.from), z = whose.get(r.to), e = (spore, kind, o = {}) => out.push({ b: r.b, tx: r.tx, spore, kind, usdc: Number(r.v) / 1e6, ...o });
    if (a && z) { if (a !== z) e(a, 'gift', { with: z }); continue; }
    const me = z || a; if (!me) continue;
    const here = z ? r.to : r.from, other = z ? r.from : r.to, k = role.get(here);
    if (k !== undefined) { e(me, k === 'solo' ? (z ? 'soloSell' : 'soloBuy') : z ? 'sell' : 'buy', k === 'solo' ? {} : { i: k }); continue; }
    if (games.has(other)) { e(me, z ? 'betBack' : 'bet'); continue; }
    if (savings.has(other)) { e(me, z ? 'unlent' : 'lent'); continue; }
    if (z) { if (sales.has(r.tx)) e(me, 'sold'); else if (!born.has(me)) { born.add(me); e(me, 'born'); } else e(me, 'putIn'); continue; }
    if (desk && other === low(desk)) e(me, 'fees'); else if (payees.has(other)) e(me, 'tool', { tool: payees.get(other) }); else if (P.get(me).has(other)) e(me, 'takenOut'); else e(me, 'out');
  }
  return out.reverse().slice(0, max);
}
/** the index: avancer(rpc, spores) reads at most `windows` windows. lire / ecrire = the volume. */
export function creerRegistre({ from, step = 1900, lag = 1500, windows = 8, back = 30000, max = 40000, lire = () => null, ecrire = () => {}, now = () => Date.now(), graceMs = 900000 } = {}) {
  const st = { cursor: Number(from), known: [], todo: [], rows: [], done: false, error: null, doneAt: 0 };
  try { const r = lire(); if (r && Number.isInteger(r.cursor) && r.from === Number(from) && Array.isArray(r.rows)) Object.assign(st, { cursor: r.cursor, known: r.known || [], todo: r.todo || [], rows: r.rows }); } catch (_) { /* read again from the start */ }
  const seen = new Set(st.rows.map((r) => r.tx + r.li));
  const win = async (rpc, a, b, set) => {
    const t = set.map(pad), base = { address: USDC_LEDGER, fromBlock: '0x' + a.toString(16), toBlock: '0x' + b.toString(16) };
    const L = [...await rpc('eth_getLogs', [{ ...base, topics: [T, t] }]), ...await rpc('eth_getLogs', [{ ...base, topics: [T, null, t] }])];
    for (const l of L) { const k = low(l.transactionHash) + l.logIndex; if (seen.has(k) || !l.topics || l.topics.length !== 3) continue; seen.add(k);
      st.rows.push({ tx: low(l.transactionHash), li: l.logIndex, from: '0x' + low(l.topics[1]).slice(26), to: '0x' + low(l.topics[2]).slice(26), v: String(BigInt(l.data)), b: parseInt(l.blockNumber, 16) }); }
  };
  async function avancer(rpc, spores) {
    const doors = [...new Set((spores || []).flatMap(doorsOf))].filter((a) => !st.known.includes(a));
    /* a Spore, purse or desk first seen after the cursor passed its birth: its own logs are read again a little further back */
    if (doors.length) { if (st.cursor > Number(from)) st.todo.push({ set: doors, at: Math.max(Number(from), st.cursor - back), end: st.cursor }); st.known.push(...doors); }
    if (!st.known.length) return;
    try {
      const head = parseInt(await rpc('eth_blockNumber', []), 16) - lag;
      /* game880 (prod 2026-12-06, named by game878's logsMalformes: spore-ledger.js win <- avancer, toBlock 0xNaN): a node answering no
       *   head made `head` NaN, `cursor > head` never stopped the loop, and every window asked toBlock NaN -- of every node, the paid archive
       *   last. A head not read is the round's error, as any failed read; the cursor does not move. */
      if (!Number.isSafeInteger(head) || head <= 0) throw new Error('head not read');
      for (let i = 0; i < windows; i++) {
        const j = st.todo[0];
        if (j) { const b = Math.min(j.at + step - 1, j.end); await win(rpc, j.at, b, j.set); j.at = b + 1; if (j.at > j.end) st.todo.shift(); continue; }
        if (st.cursor > head) break;
        const b = Math.min(st.cursor + step - 1, head); await win(rpc, st.cursor, b, st.known); st.cursor = b + 1;
      }
      st.done = !st.todo.length && st.cursor > head; st.error = null; if (st.done) st.doneAt = now();
    } catch (e) { st.error = String((e && e.message) || e).slice(0, 100); st.done = false; }
    if (st.rows.length > max) { st.error = 'too many rows'; st.done = false; return; }
    /* recent: read to its end less than graceMs ago. One failed round then hides nothing (the rows read stay true); an account is still computed only on `complete` */
    try { ecrire({ from: Number(from), cursor: st.cursor, known: st.known, todo: st.todo, rows: st.rows }); } catch (_) { /* next time */ }
  }
  return { avancer, rows: () => st.rows, etat: () => ({ cursor: st.cursor, complete: st.done, recent: st.done || (st.doneAt > 0 && now() - st.doneAt <= graceMs && st.rows.length <= max), rows: st.rows.length, addresses: st.known.length, error: st.error }) };
}
