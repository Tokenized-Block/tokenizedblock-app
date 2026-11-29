/* create-address.js -- 2026-11-29. The address a plain CREATE gives: last 20 bytes of keccak(rlp([sender, nonce])). Same code as
 *   deployer-sandbox.js adresseCreate (checked there against 3 real creations of 0x805b...3880 and the classic vectors), as a module of
 *   its own so a page can import it without running another page. */
import { keccak256Hex } from './keccak.js';

export function adresseCreate(from, nonce) {
  const n = BigInt(nonce); const nb = []; for (let v = n; v > 0n; v >>= 8n) nb.unshift(Number(v & 0xffn));
  const nEnc = n === 0n ? [0x80] : (nb.length === 1 && nb[0] < 0x80 ? nb : [0x80 + nb.length, ...nb]);
  const a = String(from).toLowerCase().replace(/^0x/, '').match(/../g).map((x) => parseInt(x, 16));
  const payload = [0x94, ...a, ...nEnc];
  return ('0x' + keccak256Hex(new Uint8Array([0xc0 + payload.length, ...payload])).slice(-40)).toLowerCase();
}
