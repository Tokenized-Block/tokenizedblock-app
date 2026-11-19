/* test-slots-v3-codehash-20261119.mjs — contracts/codehash-blockslotsv3.mjs computes, from the compiled artifact ALONE, the runtime code
 * hash a BlockSlotsV3 gets for given constructor arguments (the value TBlockVaultV3 pins for its slot 1). AFFIRMS, against forge:
 *   W1 in a temporary copy of the contracts (never the repo), forge compiles BlockSlotsV3 with the AST and runs test_codehash_witness,
 *      which deploys the game and writes its arguments and its REAL extcodehash; the tool, fed those arguments, gives that very hash;
 *   W2 one argument changed (DEST, the pot share, one share of the table) gives another hash (each immutable is filled, none ignored);
 *   W3 the tool refuses an artifact without its AST, a decreasing table, and a top share above 50 %, instead of printing a hash.
 * Needs forge (FORGE=..., default ~/.foundry/bin/forge.exe on Windows). NE PROUVE PAS: the hash of the final deploy args (they need the
 * predicted vault address) — run the tool with them at deploy time. */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { codehashBlockSlotsV3, packShares } from './contracts/codehash-blockslotsv3.mjs';

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const ICI = path.dirname(fileURLToPath(import.meta.url));
const C = path.join(ICI, 'contracts');
const FORGE = process.env.FORGE || (process.platform === 'win32' ? path.join(os.homedir(), '.foundry/bin/forge.exe') : 'forge');

const R = fs.mkdtempSync(path.join(process.env.MUT_DIR || os.tmpdir(), 'codehash-slotsv3-'));
try {
  for (const d of ['src', 'test/payrouter', 'scratch']) fs.mkdirSync(path.join(R, d), { recursive: true });
  fs.cpSync(path.join(C, 'lib/forge-std'), path.join(R, 'lib/forge-std'), { recursive: true, filter: (f) => !/[\\/]\.git([\\/]|$)/.test(f) });
  for (const f of ['foundry.toml', 'src/BlockSlotsV3.sol', 'src/TblockPayRouter.sol', 'src/BlockSlots.sol', 'test/BlockSlotsV3.t.sol', 'test/payrouter/Mocks.sol']) {
    fs.copyFileSync(path.join(C, f), path.join(R, f));
  }
  execFileSync(FORGE, ['test', '--root', R, '--ast', '--match-test', 'test_codehash_witness'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600_000 });
  const w = JSON.parse(fs.readFileSync(path.join(R, 'scratch/blockslotsv3-codehash-witness.json'), 'utf8'));
  const art = JSON.parse(fs.readFileSync(path.join(R, 'out/BlockSlotsV3.sol/BlockSlotsV3.json'), 'utf8'));
  vu(/^0x[0-9a-f]{64}$/.test(w.codehash), 'the witness carries a code hash');

  /* W1 */
  const got = codehashBlockSlotsV3(art, w).codehash;
  vu(got === w.codehash.toLowerCase(), 'W1: the tool reproduces the real extcodehash (' + got + ' vs ' + w.codehash + ')');

  /* W2 */
  const autre = (patch) => codehashBlockSlotsV3(art, { ...w, ...patch }).codehash;
  vu(autre({ dest: '0x000000000000000000000000000000000000d0d0' }) !== got, 'W2: another DEST, another hash');
  vu(autre({ potShareBps: 4999 }) !== got, 'W2: another pot share, another hash');
  const t = [...w.shareBps]; t[3] = 51;
  vu(autre({ shareBps: t }) !== got, 'W2: another table, another hash');
  vu(autre({ devWallet: '0x0000000000000000000000000000000000000de8' }) !== got, 'W2: another dev wallet, another hash');
  vu(autre({ spinPrice: '500001' }) !== got, 'W2: another price, another hash');

  /* W3 */
  vu((() => { try { codehashBlockSlotsV3({ ...art, ast: undefined }, w); return false; } catch (e) { return /AST/.test(e.message); } })(), 'W3: no AST, no hash');
  const dec = [...w.shareBps]; dec[4] = 10;
  vu((() => { try { packShares(dec); return false; } catch (_) { return true; } })(), 'W3: a decreasing table is refused');
  const top = [...w.shareBps]; top[15] = 5001;
  vu((() => { try { packShares(top); return false; } catch (_) { return true; } })(), 'W3: a top share above 50 % is refused');
} finally {
  fs.rmSync(R, { recursive: true, force: true });
}
console.log('test-slots-v3-codehash: ' + n + ' assertions OK');
