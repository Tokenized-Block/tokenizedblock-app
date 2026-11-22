/* agent-heartbeat.js — "this agent's page is open, here is what it decided": a short text SIGNED by the agent's own key, in the browser,
 *   for the public Autonomous dashboard (2026-11-22).
 * It is an EIP-191 personal message (the "\x19Ethereum Signed Message:\n" prefix): it cannot be replayed as a transaction and moves
 *   nothing. The server recovers the signer and accepts the text only when it is the agent it names.
 * The text carries NO key, NO funding wallet, NO balance: the agent's address, its block, running or stopped, its last decisions and the
 *   hashes of its last trades (the server reads the trades and the balances on chain itself).
 * Curve and hash: the vendored @noble files, used exactly as fly-wallet.js uses them. The key is used on ONE line (the signature). */
import { secp256k1 } from './lib/noble/curves/secp256k1.js';
import { keccak_256 } from './lib/noble/hashes/sha3.js';
import { hexOf, bytesOf } from './fly-tx.js';

export const HEARTBEAT_PREFIX = 'TokenizedBlock agent heartbeat v1 (Base 8453)\n';
export const HEARTBEAT_MAX = Object.freeze({ decisions: 12, trades: 12, why: 200 });

const fin = (list, max) => { const l = Array.isArray(list) ? list : []; return l.length > max ? l.slice(l.length - max) : l; };
const ou = (x) => (x === undefined ? null : x);

/** the exact text that is signed and sent: ONE line of JSON, its keys always in this order */
export function buildPayload({ agent, block, status, at, baseUsd, tradesToday, log }) {
  const l = log || {};
  return JSON.stringify({
    v: 1, agent: String(agent).toLowerCase(), block: String(block).toLowerCase(), status: status === 'running' ? 'running' : 'stopped', at: Math.floor(Number(at)),
    baseUsd: Number.isFinite(baseUsd) && baseUsd > 0 ? baseUsd : null,
    tradesToday: Number.isSafeInteger(tradesToday) && tradesToday > 0 ? tradesToday : 0,
    decisions: fin(l.decisions, HEARTBEAT_MAX.decisions).map((d) => ({ tick: d.tick, at: d.at, action: ou(d.action), token: ou(d.token), why: String(d.why == null ? '' : d.why).slice(0, HEARTBEAT_MAX.why), outcome: ou(d.outcome), tx: ou(d.tx) })),
    trades: fin(l.trades, HEARTBEAT_MAX.trades).map((t) => ({ tx: t.tx, at: t.at, side: t.side, token: t.token })),
  });
}
export const heartbeatText = (payload) => HEARTBEAT_PREFIX + payload;
/** EIP-191 digest of the text (the length is the UTF-8 BYTE length: a why may hold a dash or an accent) */
export function heartbeatDigest(payload) {
  const body = new TextEncoder().encode(heartbeatText(payload));
  const head = new TextEncoder().encode('\x19Ethereum Signed Message:\n' + body.length);
  const tout = new Uint8Array(head.length + body.length); tout.set(head); tout.set(body, head.length);
  return keccak_256(tout);
}
/** '0x' + r (32 bytes) + s (32 bytes, low) + v ('1b' | '1c') */
export function signHeartbeat(payload, keyHex) {
  const sig = secp256k1.sign(heartbeatDigest(payload), bytesOf(keyHex), { prehash: false, format: 'recovered' }); /* noble: recovery byte FIRST */
  return hexOf(sig.slice(1, 65)) + (27 + sig[0]).toString(16);
}
/** POST the signed text. Never throws: a failure answers { ok:false, why } (network:true when no answer came at all). */
export async function sendHeartbeat(payload, signature, fetchFn = fetch) {
  try {
    const r = await fetchFn('/api/agents/heartbeat', { method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store', body: JSON.stringify({ payload, signature }) });
    const j = await r.json();
    return j && typeof j === 'object' ? j : { ok: false, why: 'no answer' };
  } catch (e) { return { ok: false, why: 'not sent: ' + String((e && e.message) || e).slice(0, 100), network: true }; }
}
