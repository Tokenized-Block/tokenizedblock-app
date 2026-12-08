/* mcp-spores.js -- the Spores in the MCP server (2026-12-01; Phil: "update our MCP on the app"). Two tools, same doctrine as the rest of
 *   mcp-tblock.js: READ, or PLAN unsigned calls the user's own wallet signs. Nothing here holds a key, signs or sends.
 *   - tblock_spores: the colony as /api/spores serves it (the Spore keepers' own reads, one source), or ONE Spore by address: its
 *     stage, value, vaults, genes and its recent on-chain moves.
 *   - tblock_plan_hatch: the unsigned calls to hatch a Spore with `amount` USDC: an exact approve when the allowance is short, then
 *     hatch(amount). The factory's bounds, the wallet's USDC and allowance are READ on chain first; out of bounds or short = REFUSE.
 *     When no approve is needed the hatch is simulated (eth_call from the wallet) and its verdict is given; otherwise it cannot be
 *     simulated before the approve exists (APPROBATIONS: sign in order). */
import { spData, spRead, SP_SEL } from './spore.js';
import { FROZEN_NOTE, FROZEN_EMPTY_NOTE } from './spore-look.js';

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const big = (x) => { try { return BigInt(x || 0); } catch (_) { return 0n; } };
const usd = (raw) => (Number(big(raw)) / 1e6).toFixed(2);
const mot = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };

/** pure: one Spore as an agent reads it (raw units as strings, plus USDC text) */
export function resumeSpore(c) {
  const vaults = (c.vaults || []).map((v) => ({ address: v.address, status: v.status, value: String(v.value ?? '0'), usdc: String(v.usdc ?? '0'),
    inStock: String(big(v.value) > big(v.usdc) ? big(v.value) - big(v.usdc) : 0n),
    /* 2026-12-07: refused by its contract's anchor gate (spore-keeper.js -> agent-vault.js anchorFreeze); null = not read by this keeper */
    frozen: typeof v.frozen === 'boolean' ? v.frozen : null,
    ...(v.frozen === true ? { frozenWhy: big(v.value) > 0n || big(v.usdc) > 0n ? FROZEN_NOTE : FROZEN_EMPTY_NOTE } : {}) }));
  const value = vaults.reduce((s, v) => s + big(v.value), 0n) + big(c.cash);
  return {
    address: low(c.address), factory: c.factory ? low(c.factory) : null, owners: (c.owners || []).map(low), isChild: !!c.isChild, stage: c.stage || null,
    revealed: !!c.revealed, temperament: c.temperamentName || null, asleep: !!c.asleep, movedTo: c.movedTo || null,
    value: String(value), valueUsdc: usd(value), principal: String(c.principal ?? '0'), cash: String(c.cash ?? '0'),
    genes: c.genome || null, picks: c.picks || null, vaults,
    bets: { admitted: !!c.betAdmitted, perBet: String(c.betPerBet ?? '0') }, solo: c.solo ? { perBet: c.solo.perBet, perDay: c.solo.perDay, busy: !!c.solo.busy } : null,
    purse: c.purse ? { address: c.purse.address || null, balance: String(c.purse.balance ?? '0') } : null,
  };
}

/** pure: the tblock_spores answer from the /api/spores body. spore = an address (one Spore, its moves) or null (the colony) */
export function etatSpores(api, spore = null) {
  if (!api || api.ok !== true || !Array.isArray(api.spores)) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the colony is not read on this server yet: retry in a minute' };
  const vivants = api.spores.filter((c) => !c.movedTo);
  if (spore) {
    const s = low(spore), c = api.spores.find((x) => low(x.address) === s);
    if (!c) return { ok: false, etat: 'REFUSE', pourquoi: 'no Spore at this address in the colony this server reads' };
    const moves = (api.feed || []).filter((f) => low(f.body) === s || low(f.to) === s).slice(0, 20);
    return { ok: true, etat: 'PRET', factory: api.factory || null, spore: resumeSpore(c), moves, readAt: api.now || null };
  }
  return { ok: true, etat: 'PRET', factory: api.factory || null, keeper: api.keeper || null, count: vivants.length,
    spores: vivants.map((c) => { const r = resumeSpore(c); return { address: r.address, stage: r.stage, temperament: r.temperament, valueUsdc: r.valueUsdc, isChild: r.isChild, owners: r.owners }; }),
    moves: (api.feed || []).slice(0, 20), readAt: api.now || null };
}

/** reads the chain, plans the hatch. rpc(method, params) -> result; factory / usdc: addresses served by this server */
export async function planHatch({ rpc, factory, usdc, wallet, amount }) {
  const w = low(wallet), f = low(factory), u = low(usdc);
  if (!ADR.test(f)) return { ok: false, etat: 'REFUSE', pourquoi: 'no Spore factory is served on this server' };
  if (!ADR.test(w)) return { ok: false, etat: 'REFUSE', pourquoi: 'wallet must be a whole address' };
  const amt = big(amount);
  const call = async (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
  const [mn, mx, fee] = [mot(await call(f, spRead.MIN_DEPOSIT())), mot(await call(f, spRead.MAX_DEPOSIT())), mot(await call(f, spRead.FEE_BPS()))];
  if (mn === null || mx === null || fee === null) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the factory bounds were not read' };
  if (amt < mn || amt > mx) return { ok: false, etat: 'REFUSE', pourquoi: 'amount must be between ' + usd(mn) + ' and ' + usd(mx) + ' USDC (raw ' + mn + ' to ' + mx + ')', min: String(mn), max: String(mx) };
  const bal = mot(await call(u, spRead.balanceOf(w))), allow = mot(await call(u, spData.allowance(w, f)));
  if (bal === null || allow === null) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the wallet USDC balance or allowance was not read' };
  /* 2026-12-08: the refusal names the next step (a fresh wallet probed live had no way on from here) */
  if (bal < amt) return { ok: false, etat: 'REFUSE', pourquoi: 'the wallet holds ' + usd(bal) + ' USDC on Base and this needs ' + usd(amt) + ': get USDC with tblock_plan_swap (from ETH to ' + u + ')' };
  const calls = [];
  if (allow < amt) calls.push({ to: u, data: spData.approve(f, amt), value: '0x0', what: 'approve exactly ' + usd(amt) + ' USDC to the Spore factory' });
  calls.push({ to: f, data: spData.hatchAmount(amt), value: '0x0', what: 'hatch a Spore with ' + usd(amt) + ' USDC' });
  const feeRaw = (amt * fee) / 10000n;
  const base = { wallet: w, factory: f, amount: String(amt), split: { holdersVaultTblock: String(feeRaw), spore: String(amt - feeRaw) }, calls,
    note: 'Sign in order with the wallet (or one wallet_sendCalls batch). The DNA is read from a Base block mined after the hatch; then the Spore grows its stock vaults by itself. It can lose money.' };
  if (calls.length > 1) return { ok: true, etat: 'APPROBATIONS', pourquoi: 'the approve comes first: the hatch is simulated once it exists', ...base };
  try { await rpc('eth_call', [{ from: w, to: f, data: calls[0].data }, 'latest']); }
  catch (e) { return { ok: false, etat: 'REFUSE', pourquoi: 'the hatch simulation is refused: ' + String((e && e.message) || e).slice(0, 120), ...base }; }
  return { ok: true, etat: 'PRET', pourquoi: 'simulated from this wallet: it passes now', ...base };
}

export const SEL_HATCH = SP_SEL.hatchAmount;
