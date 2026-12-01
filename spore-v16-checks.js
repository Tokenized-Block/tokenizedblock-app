/* spore-v16-checks.js -- 2026-12-01. Pure checks the Spore v1.6 deploy page (deployer-spore.js) runs on code READ FROM THE CHAIN, shared
 *   with its test (test-spore-v16-kit-20261201.mjs). No network, no key.
 *   - the purse maker's runtime code, its immutables masked (DEPLOYER, USDC: their byte ranges come from the compiler's
 *     immutableReferences), must hash to the compiled artifact's: SECURITY_REVIEW R1-5 / R3-2, the maker DEV links is fully trusted
 *     (it makes every purse and its sweep() runs inside the brake);
 *   - fe9903d: the body's creation code is stored FIRST in two data contracts (steps 1a / 1b; runtime = 0x00 ++ chunk), each checked
 *     byte for byte, and, put back together, they must be the compiled SporeBody creation code before the factory (1c) names them. */
import { keccak256Hex, selecteur } from './keccak.js';

/** '0x..' hex -> bytes (throws on odd length or a non-hex character) */
export function octets(hex) {
  const h = String(hex == null ? '' : hex).toLowerCase().replace(/^0x/, '');
  if (h.length % 2 || /[^0-9a-f]/.test(h)) throw new Error('not hex');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}
/** the code with every [start, length] range set to zero (the immutables the constructor wrote) */
export function masquer(hex, ranges) {
  const b = octets(hex);
  for (const [s, n] of ranges || []) {
    if (!Number.isInteger(s) || !Number.isInteger(n) || s < 0 || n <= 0 || s + n > b.length) throw new Error('immutable range outside the code');
    b.fill(0, s, s + n);
  }
  return b;
}
/** keccak of the runtime code with its immutables masked; null for an empty code (no contract there) */
export function keccakMasque(hex, ranges) {
  const b = octets(hex);
  if (!b.length) return null;
  return keccak256Hex(masquer(hex, ranges));
}
/** the 32-byte word at `start` of the code, as an address (an immutable address is stored right-aligned) */
export function motAdresse(hex, start) {
  const b = octets(hex).subarray(start, start + 32);
  if (b.length !== 32 || b.subarray(0, 12).some((x) => x !== 0)) return null;
  return '0x' + [...b.subarray(12)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** SporeBodyDeployer's two SSTORE2 data contracts, put back together: keccak of (code1 without its 0x00 ++ code2 without its 0x00) */
export function keccakCorps(code1hex, code2hex) {
  const a = octets(code1hex), b = octets(code2hex);
  if (!a.length || !b.length || a[0] !== 0 || b[0] !== 0) return null;
  const all = new Uint8Array(a.length - 1 + b.length - 1);
  all.set(a.subarray(1), 0); all.set(b.subarray(1), a.length - 1);
  return keccak256Hex(all);
}
const hx = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
/** fe9903d: the runtime a chunk's data contract must hold, read from the kit's initcode = 0x61 ++ uint16(len) big-endian ++ 80600a3d393df3
 *  ++ runtime, runtime = 0x00 ++ chunk (forge-spore test/SporeKitT.sol). null if the initcode is not exactly that shape. */
export function runtimeChunk(initcode) {
  let b; try { b = octets(initcode); } catch (_) { return null; }
  if (b.length < 12 || b[0] !== 0x61 || hx(b.subarray(3, 10)) !== '80600a3d393df3') return null;
  const n = (b[1] << 8) | b[2];
  if (b.length !== 10 + n || b[10] !== 0) return null;
  return '0x' + hx(b.subarray(10));
}
/** the kit itself (no chain): both chunk initcodes well formed, chunk1 = the first floor(len/2) bytes of the body, chunk1 ++ chunk2 = the
 *  compiled SporeBody creation code (K.body.keccak, = K.factory.bodyKeccak) */
export function verifierKitChunks(K) {
  const r1 = runtimeChunk(K.chunk1.initcode), r2 = runtimeChunk(K.chunk2.initcode);
  if (!r1 || !r2 || K.body.keccak !== K.factory.bodyKeccak) return false;
  const n1 = (r1.length - 2) / 2 - 1, n2 = (r2.length - 2) / 2 - 1;
  return n1 === K.body.half && n1 === Math.floor(K.body.length / 2) && n1 + n2 === K.body.length && keccakCorps(r1, r2) === K.body.keccak;
}

/* ------------------------------------------------------------------ chain reads (eth = an EIP-1193 request function; read only) */
const low = (x) => String(x == null ? '' : x).toLowerCase();
const ADR = /^0x[0-9a-f]{40}$/;
const pad = (x) => low(x).replace(/^0x/, '').padStart(64, '0');
const lire = (eth, to, sig, arg = '') => eth({ method: 'eth_call', params: [{ to, data: selecteur(sig) + arg }, 'latest'] });
const adr = (x) => ('0x' + low(x).replace(/^0x/, '').padStart(64, '0').slice(24)).toLowerCase();
const code = (eth, a) => eth({ method: 'eth_getCode', params: [a, 'latest'] });

/** the v1.5 factory the app runs (its config is copied into v1.6): every kit constant must match it, and it must make solo desks */
export async function configV15(eth, f, K) {
  if (!ADR.test(low(f)) || low(await code(eth, f)).length <= 2) throw new Error('no contract at the v1.5 factory address');
  const A = K.args;
  for (const k of ['USDC', 'R7', 'DEV', 'KEEPER']) if (adr(await lire(eth, f, k + '()')) !== low(A[k])) throw new Error('the live factory ' + k + '() is not the kit\'s ' + A[k]);
  for (const k of ['MIN_DEPOSIT', 'MAX_DEPOSIT', 'FEE_BPS']) if (BigInt(await lire(eth, f, k + '()')) !== BigInt(A[k])) throw new Error('the live factory ' + k + '() is not the kit\'s ' + A[k]);
  if (BigInt(await lire(eth, f, 'deskOf(address)', pad('0x0'))) !== 0n) throw new Error('the live factory does not answer deskOf (not v1.5)');
  const out = {};
  for (const [k, sig] of [['betR7', 'BET_R7()'], ['game', 'GAME()'], ['predict', 'PREDICT()'], ['feeGame', 'FEE_GAME()']]) out[k] = adr(await lire(eth, f, sig));
  return out;
}
/** [label, ok] lines, steps 1a / 1b: does `a` hold EXACTLY chunk `i`'s runtime (0x00 ++ chunk), byte for byte? */
export async function verifierChunk(eth, a, K, i) {
  const want = runtimeChunk(K['chunk' + i].initcode);
  if (!ADR.test(low(a))) return [['chunk ' + i + ': ' + a + ' is not an address', false]];
  const got = low(await code(eth, a));
  return [['chunk ' + i + ' at ' + low(a) + ': code on chain (' + Math.max(0, (got.length - 2) / 2) + ' B) = 0x00 ++ chunk ' + i + ' exactly (' + K['chunk' + i].runtimeLength + ' B)', !!want && got === want]];
}
/** [label, ok] lines, before 1c: both chunks re-read from the chain, each exact, two distinct contracts, and put back together they are
 *  the compiled SporeBody creation code (keccak(chunk1 ++ chunk2) = K.body.keccak) */
export async function verifierChunks(eth, a1, a2, K) {
  const out = [...await verifierChunk(eth, a1, K, 1), ...await verifierChunk(eth, a2, K, 2)];
  out.push(['chunk 1 and chunk 2 are two different contracts', ADR.test(low(a1)) && ADR.test(low(a2)) && low(a1) !== low(a2)]);
  let h = null; try { h = ADR.test(low(a1)) && ADR.test(low(a2)) ? keccakCorps(await code(eth, a1), await code(eth, a2)) : null; } catch (_) { h = null; }
  out.push(['keccak(chunk 1 ++ chunk 2) read from the chain = the compiled SporeBody creation code (' + String(K.body.keccak).slice(0, 12) + '…)', h === K.body.keccak]);
  return out;
}
/** the v1.6 constructor (fe9903d): (FactoryConfig(usdc, r7, betR7, game, predict, feeGame, dev, keeper, minDeposit, maxDeposit, feeBps), code1, code2) */
export function donneesFactory(K, c, c1, c2) {
  if (!ADR.test(low(c1)) || !ADR.test(low(c2))) throw new Error('the two chunk addresses are needed (steps 1a and 1b)');
  const A = K.args, u = (v) => BigInt(v).toString(16).padStart(64, '0');
  return K.factory.code + pad(A.USDC) + pad(A.R7) + pad(c.betR7) + pad(c.game) + pad(c.predict) + pad(c.feeGame) + pad(A.DEV) + pad(A.KEEPER) + u(A.MIN_DEPOSIT) + u(A.MAX_DEPOSIT) + u(A.FEE_BPS) + pad(c1) + pad(c2);
}
/** [label, ok] lines: is `a` THE v1.6 factory of this kit (config `c` when given), with the compiled body stored in its chunks (the
 *  chunks named in `chunks` = [c1, c2] when given: DEPLOYER().CODE1() / CODE2() must be exactly those)? */
export async function verifierFactory(eth, a, K, c = null, chunks = null) {
  const out = [], A = K.args;
  if (!ADR.test(low(a)) || low(await code(eth, a)).length <= 2) return [['contract code at ' + a, false]];
  for (const k of ['USDC', 'R7', 'DEV', 'KEEPER']) { const v = adr(await lire(eth, a, k + '()')); out.push([k + '() = ' + v, v === low(A[k])]); }
  for (const k of ['MIN_DEPOSIT', 'MAX_DEPOSIT', 'FEE_BPS']) { const v = BigInt(await lire(eth, a, k + '()')); out.push([k + '() = ' + v, v === BigInt(A[k])]); }
  if (c) for (const [k, sig] of [['betR7', 'BET_R7()'], ['game', 'GAME()'], ['predict', 'PREDICT()'], ['feeGame', 'FEE_GAME()']]) { const v = adr(await lire(eth, a, sig)); out.push([sig + ' = ' + v + ' (as the live v1.5 factory)', v === low(c[k])]); }
  const dep = adr(await lire(eth, a, 'DEPLOYER()'));
  out.push(['DEPLOYER().CREATOR() = the factory', adr(await lire(eth, dep, 'CREATOR()')) === low(a)]);
  const [c1, c2] = [adr(await lire(eth, dep, 'CODE1()')), adr(await lire(eth, dep, 'CODE2()'))];
  if (chunks) out.push(['DEPLOYER().CODE1() = chunk 1 ' + low(chunks[0]) + ', CODE2() = chunk 2 ' + low(chunks[1]) + ' (read: ' + c1 + ', ' + c2 + ')', c1 === low(chunks[0]) && c2 === low(chunks[1])]);
  out.push(['the body code the deployer names (CODE1 ++ CODE2) is the compiled SporeBody', keccakCorps(await code(eth, c1), await code(eth, c2)) === K.factory.bodyKeccak]);
  let pm = null; try { pm = adr(await lire(eth, a, 'purseMaker()')); } catch (_) { pm = null; }
  out.push(['purseMaker() answers (v1.6): ' + pm, pm !== null]);
  return out;
}
/** [label, ok] lines, step 5 (factory.linkOldFactory): is `old` the LIVE v1.5 factory, i.e. the `factory` field /api/spores serves
 *  (`apiFactory`), a contract, that knows the Spore `sample` /api/spores lists (isSpore(sample) = true: the v1.6 factory's migrate()
 *  asks exactly that), and uses the kit's USDC (the same USDC as the v1.6 factory `f`, whose oldFactory() must still be 0)? */
export async function verifierOldFactory(eth, f, old, K, { apiFactory = null, sample = null } = {}) {
  const out = [];
  const o = low(old);
  out.push(['the address is the v1.5 factory /api/spores serves (' + (low(apiFactory) || 'not read') + ')', ADR.test(o) && o === low(apiFactory)]);
  out.push(['it is not the v1.6 factory itself', ADR.test(o) && o !== low(f)]);
  if (!ADR.test(o) || low(await code(eth, o)).length <= 2) { out.push(['contract code at ' + old, false]); return out; }
  out.push(['contract code at ' + o, true]);
  let known = null; try { known = ADR.test(low(sample)) ? BigInt(await lire(eth, o, 'isSpore(address)', pad(sample))) === 1n : null; } catch (_) { known = null; }
  out.push(['isSpore(' + (low(sample) || 'no Spore listed') + ') = true on it', known === true]);
  let u = null; try { u = adr(await lire(eth, o, 'USDC()')); } catch (_) { u = null; }
  let u16 = null; try { u16 = adr(await lire(eth, f, 'USDC()')); } catch (_) { u16 = null; }
  /* 70d9893: linkOldFactory reverts unless the old factory already has Spores (it snapshots sporeCount() as oldCount) */
  let n = null; try { n = BigInt(await lire(eth, o, 'sporeCount()')); } catch (_) { n = null; }
  out.push(['its sporeCount() = ' + n + ' (> 0: the link snapshots it as oldCount)', n !== null && n > 0n]);
  out.push(['its USDC() ' + u + ' = the kit\'s USDC = the v1.6 factory\'s USDC()', !!u && u === low(K.args.USDC) && u === u16]);
  let cur = null; try { cur = adr(await lire(eth, f, 'oldFactory()')); } catch (_) { cur = null; }
  out.push(['v1.6 factory oldFactory() is still 0 (it can be named once only)', cur === '0x' + '0'.repeat(40)]);
  return out;
}
/** [label, ok] lines: is `m` a maker running EXACTLY the compiled SporePurseMaker (immutables masked), its immutables being its own
 *  DEPLOYER() and the kit's USDC? (the masked words are checked one by one: each must be one of the two, and both must appear) */
export async function verifierMaker(eth, m, K) {
  const c = low(await code(eth, m));
  if (!ADR.test(low(m)) || c.length <= 2) return [['contract code at ' + m, false]];
  const out = [];
  out.push(['runtime code length ' + (c.length - 2) / 2 + ' B (compiled: ' + K.maker.runtimeLength + ' B)', (c.length - 2) / 2 === K.maker.runtimeLength]);
  let h = null; try { h = keccakMasque(c, K.maker.ranges); } catch (_) { h = null; }
  out.push(['runtime keccak, immutables masked = the compiled SporePurseMaker (' + String(K.maker.runtimeKeccak).slice(0, 12) + '…)', h === K.maker.runtimeKeccak]);
  const dep = adr(await lire(eth, m, 'DEPLOYER()')), usdc = adr(await lire(eth, m, 'USDC()'));
  out.push(['USDC() = ' + usdc, usdc === low(K.args.USDC)]);
  const mots = h === K.maker.runtimeKeccak ? K.maker.ranges.map(([s]) => motAdresse(c, s)) : [];
  out.push(['every immutable word is DEPLOYER() ' + dep + ' or USDC(), both present', mots.length > 0 && mots.every((x) => x === dep || x === usdc) && mots.includes(dep) && mots.includes(usdc)]);
  return out;
}
