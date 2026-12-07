/* mcp-spore-manage.js -- 2026-12-07 (Phil: "every app action through MCP"): the Spore card's owner buttons as ONE MCP tool,
 *   tblock_plan_spore {spore, wallet, action}. Same doctrine as mcp-spores.js: it READS, then returns UNSIGNED calls for the owner's own
 *   wallet. Nothing here holds a key, signs or sends.
 *   The calls come from the planners the Spore page already uses (spore-setup.js planStart / planPause / planTopUp / planRevive) and the
 *   brake from spore.js spData.withdrawAll(): one source, the page and the agent sign the same bytes.
 *   Guards: the Spore must be in the colony this server reads and not moved; the wallet must be one of its owners (a child's owners are its
 *   parent Spores: no wallet can sign for it); a USDC amount is checked against the wallet balance. Several calls are simulated in order
 *   as one eth_simulateV1 sequence (2026-12-07, mcp-sim.js); one call by eth_call; a refusal is REFUSE. A node without eth_simulateV1:
 *   APPROBATIONS said NOT simulated when an approve comes first, else each call by eth_call as before.
 *   NE PROUVE PAS: that the keeper acts on the Spore after. */
import { simulerPlan } from './mcp-sim.js';
import { spData, spRead } from './spore.js';
import { planStart, planPause, planTopUp, planRevive, START_POT, REVIVE_DEFAULT, SEL_PURSE, SEL_PAYEE, SEL_PER_DAY, USDC } from './spore-setup.js';
import { SPORE_TOOLS } from './spore-tools.js';

export const ACTIONS = Object.freeze(['start', 'pause', 'topup', 'revive', 'brake']);
const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const usd = (raw) => (Number(BigInt(raw)) / 1e6).toFixed(2);
const mot = (h) => { const m = String(h || '').replace(/^0x/, '').slice(0, 64); return m.length === 64 ? BigInt('0x' + m) : null; };
const WHAT = Object.freeze({ start: 'Start: bets, solo and its x402 tools on, as the Spore page sets them', pause: 'Pause: its bets stop, its pot stays',
  topup: 'Add USDC to its bet pot', revive: 'Revive a braked Spore: USDC in, wake, feed each stock vault', brake: 'Brake: its USDC and its stocks come back to the owner wallet' });

/** the purse inputs of Start, read on chain like the page does (unread: not offered) */
async function lirePurse(call, sp) {
  let purse = null, purseBudget = null; const payeesMissing = [];
  try {
    const pu = '0x' + String(await call(sp.address, SEL_PURSE)).slice(-40);
    if (ADR.test(pu) && !/^0x0{40}$/.test(pu)) { purse = pu; purseBudget = mot(await call(pu, SEL_PER_DAY)); }
  } catch (_) { purse = null; }
  if (purse) for (const t of SPORE_TOOLS) {
    try { if (mot(await call(purse, SEL_PAYEE + t.payTo.slice(2).padStart(64, '0'))) !== 1n) payeesMissing.push(t.payTo); } catch (_) { /* unread: not offered */ }
  }
  return { purse, purseBudget, payeesMissing };
}

/** api = the /api/spores body (corpsSporesApi()); rpc(method, params) -> result */
export async function planSpore({ api, rpc, spore, wallet, action, amount = null }) {
  const s = low(spore), w = low(wallet), act = low(action);
  if (!ACTIONS.includes(act)) return { ok: false, etat: 'REFUSE', pourquoi: 'action must be one of ' + ACTIONS.join(', ') };
  if (!ADR.test(s) || !ADR.test(w)) return { ok: false, etat: 'REFUSE', pourquoi: 'spore and wallet must be whole addresses' };
  if (!api || api.ok !== true || !Array.isArray(api.spores)) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the colony is not read on this server yet: retry in a minute' };
  const sp = api.spores.find((x) => low(x.address) === s);
  if (!sp) return { ok: false, etat: 'NON_MESURE', pourquoi: 'no Spore at this address in the colony this server reads (yet): retry in a minute' };
  if (sp.movedTo) return { ok: false, etat: 'REFUSE', pourquoi: 'this Spore moved to ' + sp.movedTo + ': act on that one' };
  const owners = (sp.owners || []).map(low);
  if (!owners.includes(w)) return { ok: false, etat: 'REFUSE', pourquoi: owners.length && owners.every((o) => api.spores.some((x) => low(x.address) === o))
    ? 'a child Spore is owned by its two parent Spores: no wallet signs for it' : 'this wallet is not an owner of this Spore (owners: ' + owners.join(', ') + ')', owners };
  const call = async (to, data) => rpc('eth_call', [{ to, data }, 'latest']);

  let plan, amt = null;
  if (act === 'start') {
    const p = await lirePurse(call, sp);
    plan = planStart(sp, { soloAvailable: !!(api.features && api.features.solo), ...p });
    /* the page's rule: a Spore already playing is never offered a tools-only signature */
    if (plan.ok && p.purse && plan.calls.every((c) => low(c.to) === low(p.purse))) plan = { ok: false, why: 'already playing: nothing to sign' };
  } else if (act === 'pause') plan = planPause(sp);
  else if (act === 'brake') plan = BigInt(sp.principal || 0) === 0n ? { ok: false, why: 'it is already braked: nothing in it to take back' }
    : { ok: true, calls: [{ to: sp.address, data: spData.withdrawAll(), value: '0x0' }] };
  else {
    try { amt = BigInt(amount == null ? (act === 'topup' ? START_POT : REVIVE_DEFAULT) : amount); } catch (_) { return { ok: false, etat: 'REFUSE', pourquoi: 'amount must be an integer in raw USDC units (6 decimals)' }; }
    plan = act === 'topup' ? planTopUp(sp, amt) : planRevive(sp, amt);
    if (plan.ok) {
      const bal = mot(await call(USDC, spRead.balanceOf(w)).catch(() => null));
      if (bal === null) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the wallet USDC balance was not read' };
      if (bal < amt) return { ok: false, etat: 'REFUSE', pourquoi: 'the wallet holds ' + usd(bal) + ' USDC on Base and this needs ' + usd(amt) };
    }
  }
  if (!plan.ok) return { ok: false, etat: 'REFUSE', pourquoi: plan.why || 'nothing to sign' };
  const calls = plan.calls.map((c) => ({ to: low(c.to), data: c.data, value: '0x0' }));
  const base = { spore: s, wallet: w, action: act, what: WHAT[act], ...(amt !== null ? { amount: String(amt) } : {}), ...(plan.steps ? { steps: plan.steps } : {}), calls,
    note: 'Sign in order with the owner wallet (or one wallet_sendCalls batch). A Spore can lose money; the brake takes everything back.' };
  let nonSimule = null;
  if (calls.length > 1) {
    /* 2026-12-07: every call in order as one eth_simulateV1 sequence from the owner (mcp-sim.js): the topup / revive after its approve */
    const sq = await simulerPlan({ rpc, wallet: w, base });
    if (!sq.nonMesure) return sq;
    nonSimule = sq.nonMesure;
  }
  if (calls.some((c) => c.data.startsWith('0x095ea7b3'))) return { ok: true, etat: 'APPROBATIONS', pourquoi: 'an exact USDC approve comes first; the sequence was NOT simulated (' + nonSimule + ')', simule: false, ...base };
  for (const c of calls) {
    try { await rpc('eth_call', [{ from: w, to: c.to, data: c.data }, 'latest']); }
    catch (e) { return { ok: false, etat: 'REFUSE', pourquoi: 'the simulation from this wallet is refused: ' + String((e && e.message) || e).slice(0, 120), ...base }; }
  }
  return { ok: true, etat: 'PRET', pourquoi: 'simulated from this wallet: it passes now', ...base };
}
