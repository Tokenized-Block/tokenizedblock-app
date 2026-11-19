/* codehash-blockslotsv3.mjs — the RUNTIME code hash (extcodehash) a BlockSlotsV3 will have for given constructor arguments: the value
 * TBlockVaultV3 pins in reserved1CodeHash (its slot 1) at its own deploy, before the slots machine exists.
 * HOW: the runtime bytecode of the compiled artifact has a 32-byte hole at each use of an immutable (immutableReferences); the
 * constructor fills each hole with that immutable's value, left-padded to 32 bytes. This fills the same holes with the values the
 * constructor WILL write, then keccak256. Nothing else in the runtime code depends on the deploy: not the deployer, not the nonce,
 * not the address (BlockSlotsV3 keeps no address(this) in an immutable) — test/BlockSlotsV3.t.sol test_codehash_is_args_not_address.
 * THE HASH DEPENDS ON: the exact source bytes of src/BlockSlotsV3.sol (the CBOR metadata tail hashes them: a changed comment changes
 *   it), solc 0.8.24, optimizer 200 runs, evm cancun (foundry.toml), and the nine immutables: USDC and TBLOCK (as the router answers
 *   them), ROUTER, DEST (= the PREDICTED TBlockVaultV3 address: CREATE(vault deployer, its nonce)), DEV_WALLET, DEV_BPS, SPIN_PRICE,
 *   POT_SHARE_BPS and SHARE_TABLE (the 16 shares packed, share k in bits 16k..16k+15).
 * Usage (from contracts/): forge build --ast   (the artifact must carry its AST: it names each immutable's hole)
 *   node codehash-blockslotsv3.mjs args.json [out/BlockSlotsV3.sol/BlockSlotsV3.json]
 *   args.json: { "router", "devWallet", "dest", "tblock", "usdc", "spinPrice", "devBps", "potShareBps", "shareBps": [16] }
 * Pure computation; reads two files; nothing is signed or sent. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { keccak256Hex } from '../keccak.js';

const ADR = /^0x[0-9a-fA-F]{40}$/;
const word = (v) => { const b = BigInt(v); if (b < 0n || b >= (1n << 256n)) throw new Error('out of range: ' + v); return b.toString(16).padStart(64, '0'); };
const adrWord = (a, k) => { if (!ADR.test(String(a))) throw new Error(k + ': a whole address is required'); return String(a).slice(2).toLowerCase().padStart(64, '0'); };

/** SHARE_TABLE as the constructor packs it; throws on a table the constructor would refuse */
export function packShares(shareBps) {
  if (!Array.isArray(shareBps) || shareBps.length !== 16) throw new Error('shareBps: 16 entries');
  let p = 0n;
  for (let k = 0; k < 16; k++) {
    const s = BigInt(shareBps[k]);
    if (s < 0n || s > 0xffffn || (k > 0 && s < BigInt(shareBps[k - 1]))) throw new Error('shareBps: non-decreasing uint16');
    p |= s << BigInt(16 * k);
  }
  if (BigInt(shareBps[15]) === 0n || BigInt(shareBps[15]) > 5000n) throw new Error('shareBps[15]: 1 .. 5000');
  return p;
}

/** the 32-byte value of each immutable, by name */
export function immutableWords(a) {
  return {
    USDC: adrWord(a.usdc, 'usdc'), TBLOCK: adrWord(a.tblock, 'tblock'), ROUTER: adrWord(a.router, 'router'), DEST: adrWord(a.dest, 'dest'),
    DEV_WALLET: adrWord(a.devWallet, 'devWallet'), DEV_BPS: word(a.devBps), SPIN_PRICE: word(a.spinPrice),
    POT_SHARE_BPS: word(a.potShareBps), SHARE_TABLE: word(packShares(a.shareBps)),
  };
}

/** the immutable name of each AST id of the artifact (needs `forge build --ast`) */
function namesById(ast) {
  const m = new Map();
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.nodeType === 'VariableDeclaration' && n.mutability === 'immutable') m.set(String(n.id), n.name);
    for (const k of Object.keys(n)) walk(n[k]);
  };
  walk(ast);
  return m;
}

/** { codehash, runtime } for these arguments, from a forge artifact of BlockSlotsV3 (parsed JSON) */
export function codehashBlockSlotsV3(artifact, args) {
  if (!artifact || !artifact.ast) throw new Error('the artifact has no AST: run forge build --ast');
  const refs = artifact.deployedBytecode.immutableReferences || {};
  const names = namesById(artifact.ast);
  const vals = immutableWords(args);
  let hex = String(artifact.deployedBytecode.object).replace(/^0x/, '');
  if (/__\$/.test(hex)) throw new Error('unlinked library placeholder in the runtime code');
  const filled = new Set();
  for (const [id, spots] of Object.entries(refs)) {
    const name = names.get(id);
    if (!name || !(name in vals)) throw new Error('immutable ' + id + ' (' + name + ') has no value');
    for (const { start, length } of spots) {
      if (length !== 32) throw new Error('unexpected immutable length ' + length);
      const at = 2 * start;
      if (!/^0{64}$/.test(hex.slice(at, at + 64))) throw new Error('the hole of ' + name + ' is not empty: not an unfilled artifact');
      hex = hex.slice(0, at) + vals[name] + hex.slice(at + 64);
    }
    filled.add(name);
  }
  for (const k of Object.keys(vals)) if (!filled.has(k)) throw new Error('immutable ' + k + ' is never read in the runtime code');
  return { codehash: keccak256Hex(Uint8Array.from(hex.match(/../g).map((b) => parseInt(b, 16)))), runtime: '0x' + hex };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ici = path.dirname(fileURLToPath(import.meta.url));
  const [argsPath, artPath = path.join(ici, 'out/BlockSlotsV3.sol/BlockSlotsV3.json')] = process.argv.slice(2);
  if (!argsPath) { console.error('usage: node codehash-blockslotsv3.mjs args.json [artifact.json]'); process.exit(2); }
  const args = JSON.parse(readFileSync(argsPath, 'utf8'));
  const art = JSON.parse(readFileSync(artPath, 'utf8'));
  console.log(codehashBlockSlotsV3(art, args).codehash);
}
