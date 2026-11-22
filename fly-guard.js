/* fly-guard.js — what the fly's OWN key may sign, checked IN THE BROWSER before every signature (security review 2026-11-08, H1).
 * The server plans the calls; it must not be able to make the fly sign a transfer of its money elsewhere (a compromised deploy, a
 * planner bug, a lying node). PURE: no network. Every call of a plan must be one of:
 *   approve(spender, amount)            on the token paid, spender = a known router or Permit2, amount ≤ the amount paid;
 *   Permit2.approve(token, spender, …)  token = the token paid, spender = a known router, amount ≤ paid, expiry ≤ 2 h from now;
 *   transfer(feeWallet, amount)         on the token paid, to the app's own fee wallet, amount ≤ 1% of the amount paid;
 *   a call to a known router            in which EVERY address found in the calldata is one of: the fly itself, the two tokens of
 *                                       the trade, a known router, Permit2, WETH, the fee wallet.
 * Never ETH attached. Anything else: refused, and the fly stops. The addresses are copied from the repo's own constants and a test
 * checks they still match them (test-fly-guard). A route through an unknown contract (a Uniswap v4 hook, say) is refused: fail-closed. */
export const KNOWN = Object.freeze({
  usdc: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  weth: '0x4200000000000000000000000000000000000006',
  permit2: '0x000000000022d473030f116ddee9f6b43ac78ba3',
  routers: Object.freeze(['0x9ee35bf1bd69a03c6f0393582030fce8bb93d418' /* Aerodrome, newer factory */, '0x698cb2b6dd822994581fea6ea4fc755d1363a92f' /* Aerodrome CL */,
    '0x6ff5693b99212da76ad316178a184ab56d299b43' /* Uniswap Universal Router */]),
  feeWallet: '0xa6cf99d35949c6cb911adb910078f4ca46f0f5d4',
});
/** the router of Aerodrome's newer pool factory (the first of KNOWN.routers; test-agent-page checks it EQUALS liquidite-actions.js
 *  ROUTEUR_AERO_NOUVEAU) — named so the agent page can single out the calls that go to it */
export const ROUTEUR_AERO_NEUF = KNOWN.routers[0];
const SEL = { approve: '0x095ea7b3', permit2Approve: '0x87517c45', transfer: '0xa9059cbb' };
const MAX_FEE_BPS = 100n, MAX_PERMIT_S = 7200n;
const word = (d, k) => BigInt('0x' + d.slice(10 + 64 * k, 10 + 64 * (k + 1)));
const addrAt = (d, k) => '0x' + d.slice(10 + 64 * k + 24, 10 + 64 * (k + 1));
/* Calls that carry other calls (or router inputs) in a bytes[]: the selector -> the argument index of that bytes[], and whether each
 * element starts with its own 4-byte selector. Computed with keccak.js selecteur() and checked by test-fly-guard. */
const NESTED = Object.freeze({
  '0xac9650d8': { arg: 0, selector: true },   /* multicall(bytes[]) */
  '0x5ae401dc': { arg: 1, selector: true },   /* multicall(uint256,bytes[]) */
  '0x3593564c': { arg: 1, selector: false },  /* execute(bytes,bytes[],uint256) — Universal Router inputs */
  '0x24856bc3': { arg: 1, selector: false },  /* execute(bytes,bytes[]) */
});
const ADDR_MIN = 1n << 100n; /* an address-sized word: amounts, deadlines, fee rates and offsets are far below */
/** Every address-like word of a call's arguments, read on the ABI's own 32-byte grid, recursing into the bytes[] of a multicall or a
 *  Universal Router execute. A word counts when its 12 top bytes are zero and its value is ≥ 2^100. Malformed nesting throws. */
export function addressesIn(data, depth = 0) {
  const h = String(data).toLowerCase().replace(/^0x/, ''), out = new Set();
  if (depth > 3) throw new Error('nested too deep');
  const sel = '0x' + h.slice(0, 8), args = h.slice(8), nWords = Math.floor(args.length / 64);
  const W = (k) => BigInt('0x' + args.slice(64 * k, 64 * k + 64));
  for (let k = 0; k < nWords; k++) {
    const w = args.slice(64 * k, 64 * k + 64);
    if (w.startsWith('000000000000000000000000') && BigInt('0x' + w) >= ADDR_MIN) out.add('0x' + w.slice(24));
  }
  const nest = NESTED[sel];
  if (nest) {
    const base = Number(W(nest.arg)) * 2, len = Number(BigInt('0x' + args.slice(base, base + 64)));
    if (!(base >= 0 && base + 64 <= args.length && len <= 64)) throw new Error('malformed bytes[]');
    for (let e = 0; e < len; e++) {
      const at = base + 64 + Number(BigInt('0x' + args.slice(base + 64 + 64 * e, base + 128 + 64 * e))) * 2;
      const n = Number(BigInt('0x' + args.slice(at, at + 64))) * 2, body = args.slice(at + 64, at + 64 + n);
      if (body.length !== n) throw new Error('malformed bytes[] element');
      for (const a of addressesIn(nest.selector ? '0x' + body : '0x00000000' + body, depth + 1)) out.add(a);
    }
  }
  return out;
}
/** 2026-11-22 (the block agent's TBLOCK leg): true when a Universal Router execute(bytes,bytes[],uint256) is ONLY V4_SWAP commands
 *  (0x10) whose actions are ONLY SWAP_EXACT_IN_SINGLE (0x06), SETTLE_ALL (0x0c), TAKE_ALL (0x0f) — codes copied from pool.js
 *  ACTIONS_V4 and multipool.js CMD. TAKE_ALL has no recipient: the router pays msg.sender, i.e. the signer itself. Anything else:
 *  false (the swap must then name the signer, as before). Malformed: false. */
export function v4PaieLAppelant(data) {
  try {
    const h = String(data).toLowerCase().replace(/^0x/, '');
    if (h.slice(0, 8) !== '3593564c') return false;
    const a = h.slice(8), W = (s, k) => Number(BigInt('0x' + s.slice(64 * k, 64 * k + 64)));
    const octets = (s, off) => { const n = Number(BigInt('0x' + s.slice(off, off + 64))); const b = s.slice(off + 64, off + 64 + n * 2); if (b.length !== n * 2) throw new Error('short'); return b; };
    const cmds = octets(a, W(a, 0) * 2);
    if (!cmds.length || !/^(10)+$/.test(cmds)) return false;
    const base = W(a, 1) * 2, len = Number(BigInt('0x' + a.slice(base, base + 64)));
    if (len !== cmds.length / 2) return false;
    for (let e = 0; e < len; e++) {
      const at = base + 64 + Number(BigInt('0x' + a.slice(base + 64 + 64 * e, base + 128 + 64 * e))) * 2;
      const inp = octets(a, at);
      const acts = octets(inp, W(inp, 0) * 2);
      if (!acts.length || !/^(06|0c|0f)+$/.test(acts) || !/(0f)$/.test(acts) || acts.length % 2) return false;
      for (let i = 0; i < acts.length; i += 2) if (!['06', '0c', '0f'].includes(acts.slice(i, i + 2))) return false;
    }
    return true;
  } catch (_) { return false; }
}
/** 2026-11-22 (the agents' trades on the newer Aerodrome factory): the fields of a BARE Aerodrome CL
 *  exactInputSingle((address tokenIn, address tokenOut, int24 tickSpacing, address recipient, uint256 deadline, uint256 amountIn,
 *  uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) — selector 0xa026383e, computed by keccak.js and checked by test-fly-guard —
 *  or null when the data is anything else (another selector, a multicall, a wrong length, a dirty address word). Pure. The agent page
 *  uses it to prove that the swap it signs pays ITSELF, spends exactly the amount, and carries the minimum the plan's summary states. */
export const SEL_EXACT_INPUT_SINGLE_CL = '0xa026383e';
export function exactInputSingleDe(data) {
  const d = String(data || '').toLowerCase();
  if (!/^0x[0-9a-f]+$/.test(d) || d.length !== 10 + 64 * 8 || d.slice(0, 10) !== SEL_EXACT_INPUT_SINGLE_CL) return null;
  const mot = (k) => d.slice(10 + 64 * k, 10 + 64 * (k + 1)), adr = (k) => (mot(k).startsWith('000000000000000000000000') ? '0x' + mot(k).slice(24) : null);
  const tokenIn = adr(0), tokenOut = adr(1), recipient = adr(3);
  if (!tokenIn || !tokenOut || !recipient) return null;
  return { tokenIn, tokenOut, tickSpacing: BigInt('0x' + mot(2)), recipient, deadline: BigInt('0x' + mot(4)), amountIn: BigInt('0x' + mot(5)),
    amountOutMinimum: BigInt('0x' + mot(6)), sqrtPriceLimitX96: BigInt('0x' + mot(7)) };
}
/** the Aerodrome CL (Slipstream) router, the second of KNOWN.routers: the "table" route of the agents' stocks (planAerodromeSegment) */
export const ROUTEUR_AERO_CL = KNOWN.routers[1];
/** 2026-11-22 (fork simulation: on the table route the agent checked the SUMMARY's minimum, not the calldata's): the fields of a BARE
 *  Aerodrome CL exactInput((bytes path, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum)) — selector
 *  0xc04b8d59 — with path = token (20 bytes) then, per hop, tickSpacing (int24, 3 bytes) + token (20 bytes), at most 4 hops. Strict ABI:
 *  the tuple at offset 0x20, the path at 0xa0, the exact length, zero padding, a clean address word; anything else is null. Pure. */
export const SEL_EXACT_INPUT_CL = '0xc04b8d59';
export function exactInputDe(data) {
  const d = String(data || '').toLowerCase();
  if (!/^0x[0-9a-f]+$/.test(d) || d.slice(0, 10) !== SEL_EXACT_INPUT_CL || d.length < 10 + 64 * 7) return null;
  const mot = (k) => d.slice(10 + 64 * k, 10 + 64 * (k + 1)), n = (k) => BigInt('0x' + mot(k));
  if (n(0) !== 0x20n || n(1) !== 0xa0n || !mot(2).startsWith('0'.repeat(24))) return null;
  const L = n(6);
  if (L < 43n || (L - 20n) % 23n !== 0n || L > 20n + 23n * 4n) return null;
  const octets = Number(L), mots = Math.ceil(octets / 32);
  if (d.length !== 10 + 64 * (7 + mots)) return null;
  const debut = 10 + 64 * 7, chemin = d.slice(debut, debut + 2 * octets);
  if (/[^0]/.test(d.slice(debut + 2 * octets))) return null;
  const tokens = [], tickSpacings = [];
  for (let i = 0; ; i += 46) {
    tokens.push('0x' + chemin.slice(i, i + 40));
    if (i + 40 === chemin.length) break;
    tickSpacings.push(BigInt.asIntN(24, BigInt('0x' + chemin.slice(i + 40, i + 46))));
  }
  return { tokens, tickSpacings, tokenIn: tokens[0], tokenOut: tokens[tokens.length - 1], recipient: '0x' + mot(2).slice(24),
    deadline: n(3), amountIn: n(4), amountOutMinimum: n(5) };
}
/** null if every call may be signed, else { index, why }. `pay` and `receive`: the two tokens of the trade; `amount`: raw units paid. */
export function checkPlanCalls({ calls, fly, pay, receive, amount, nowSec, known = KNOWN }) {
  if (!Array.isArray(calls) || !calls.length) return { index: -1, why: 'no call to sign' };
  const lc = (x) => String(x || '').toLowerCase(), F = lc(fly), P = lc(pay), R = lc(receive), A = BigInt(amount), routers = new Set(known.routers.map(lc));
  /* 2026-11-22: `known.extras` — a CLOSED list a caller may add (the block agent: the BaseStonk hook and wtCOIN for TBLOCK, the 7030
   *   hook for blocks). The fly passes none: for it nothing changes (still fail-closed on any v4 hook). */
  const allowed = new Set([F, P, R, lc(known.permit2), lc(known.weth), lc(known.feeWallet), ...routers, ...(Array.isArray(known.extras) ? known.extras.map(lc) : [])]);
  /* 2026-11-22: `known.pivots` — { token: maxRaw } a caller may add for a two-leg route (the block agent's USDC -> wtCOIN -> TBLOCK):
   *   an approve / Permit2 approval of THAT intermediate token, to a known router or Permit2, of at most maxRaw (the caller bounds it
   *   from the market price). The fly passes none. */
  const pivots = new Map(Object.entries(known.pivots && typeof known.pivots === 'object' ? known.pivots : {}).map(([k, v]) => [lc(k), BigInt(v)]));
  const borne = (tok) => (tok === P ? A : pivots.has(tok) ? pivots.get(tok) : null);
  for (let i = 0; i < calls.length; i++) {
    const c = calls[i], to = lc(c.to), d = lc(c.data);
    const no = (why) => ({ index: i, why: 'call ' + (i + 1) + ' refused: ' + why });
    if (!/^0x[0-9a-f]{40}$/.test(to) || !/^0x([0-9a-f]{2})*$/.test(d) || d.length < 10) return no('malformed');
    let v; try { v = BigInt(c.value || '0x0'); } catch (_) { return no('malformed value'); }
    if (v !== 0n) return no('ETH attached');
    const sel = d.slice(0, 10);
    if (sel === SEL.approve) {
      if (borne(to) === null || d.length !== 138) return no('an approve that is not on the token paid');
      if (!routers.has(addrAt(d, 0)) && addrAt(d, 0) !== lc(known.permit2)) return no('approve to an unknown spender ' + addrAt(d, 0));
      if (word(d, 1) > borne(to)) return no('approves more than the amount paid');
      continue;
    }
    if (sel === SEL.permit2Approve) {
      if (to !== lc(known.permit2) || d.length !== 266) return no('not Permit2');
      if (borne(addrAt(d, 0)) === null || !routers.has(addrAt(d, 1))) return no('Permit2 approval of another token or to an unknown spender');
      if (word(d, 2) > borne(addrAt(d, 0))) return no('Permit2 approval above the amount paid');
      if (word(d, 3) > BigInt(nowSec) + MAX_PERMIT_S) return no('Permit2 approval lasting more than 2 hours');
      continue;
    }
    if (sel === SEL.transfer) {
      if (to !== P || d.length !== 138 || addrAt(d, 0) !== lc(known.feeWallet)) return no('a transfer that is not the app fee on the token paid');
      if (word(d, 1) * 10000n > A * MAX_FEE_BPS) return no('a fee above 1% of the amount paid');
      continue;
    }
    if (!routers.has(to)) return no('a call to an unknown contract ' + to);
    let found; try { found = addressesIn(d); } catch (e) { return no('calldata not readable (' + e.message + ')'); }
    for (const a of found) if (!allowed.has(a)) return no('the swap names an unknown address ' + a + ' (only the fly, the two tokens, known routers and the fee wallet may appear)');
    /* the fly passes no `v4TakeAll`: for it, unchanged. The agent: a pure v4 swap that TAKE_ALLs to msg.sender pays the signer by
     *   construction (and names no other recipient: every address in it was checked just above) */
    if (!found.has(F) && !(known.v4TakeAll === true && v4PaieLAppelant(d))) return no('the swap does not pay the fly itself');
  }
  return null;
}
