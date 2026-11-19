/* muter-blockslotsv3.mjs — each money guard of BlockSlotsV3 (src/BlockSlotsV3.sol) is removed or falsified, one at a time, in a COPY;
 * BlockSlotsV3Test (through the real TblockPayRouter source on mock pools) must turn red. Never touches the repo.
 * Usage (from contracts/): node muter-blockslotsv3.mjs   [FORGE=path/to/forge] [MUT_DIR=folder for the copies]
 * NOT mutated, and why: the nonReentrant locks (no reentry path reaches them with the payrouter mocks: a TBLOCK reentry fires on the
 * router's transfer, before the game is entered); the return-data checks of _push / fund (the balance-delta check right after
 * catches the same failure: equivalent mutants); the `ok &&` / length parts of wired() and playCap() reads (the mock vault answers
 * well-formed data; a failing read is covered by the unreadable-hearts test through the whole condition).
 * Removed after the first run (79 mutants, 76 killed): the three survivors were EQUIVALENT and their code is gone: the expected-TBLOCK-0
 * check (a zero expected TBLOCK already fails tb != expectedTblock) and the two window clauses of settleMany (outside [t + 3, t + 256]
 * the EVM blockhash is 0, so the unreadable-hash skip already skips the spin: test_settleMany_window_edges_with_hashes_planted).
 * Review 2026-11-19 (M-1, M-1b, M-2): with the EIP-2935 history the too-LATE clause of settleMany is no longer equivalent (the history
 * serves hashes past target + 8000) and is back, with its mutant; too-early stays covered by hashOf(n >= block.number) = 0. NOT
 * mutated: hashOf's HISTORY_WINDOW line (the real EIP-2935 code, etched in the tests, reverts beyond 8191 itself: equivalent there; it
 * guards against a history contract that would answer further). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { muter } from './muter-routeur-commun.mjs';

const PAY_CHECK = 'if (usdcIn != SPIN_PRICE || tblockOut == 0 || payer == address(0)) revert BadPayment();';
const CTOR_DEV = 'if (c.devWallet == c.router || c.devWallet == c.dest || c.devWallet == tb || c.devWallet == usdc || c.devWallet == address(this)) revert BadConfig();';
const CTOR_DEST = 'if (c.dest == c.router || c.dest == tb || c.dest == usdc || c.dest == address(this)) revert BadConfig();';
const CTOR_BPS = 'if (c.devBps > MAX_DEV_BPS || c.potShareBps == 0 || c.potShareBps > MAX_POT_SHARE_BPS) revert BadConfig();';
const CTOR_TOP = 'if (c.shareBps[MAX_POINTS] == 0 || c.shareBps[MAX_POINTS] > MAX_PRIZE_BPS) revert BadConfig();';
const CTOR_TOK = 'if (tb != c.expectedTblock || usdc != c.expectedUsdc) revert BadConfig();';
const CTOR_ADR = 'if (c.router.code.length == 0 || c.dest == address(0) || c.devWallet == address(0)) revert BadConfig();';

const M = [
  /* who may pay, and for how much */
  ['pay: wired gate removed', '        if (!wired()) revert NotWired(); // never pay', '        // never pay'],
  ['pay: wired() always true', '        return ok && ret.length >= 32 && abi.decode(ret, (uint256)) == 1;', '        return true;'],
  ['pay: onPaid from anyone', '        if (msg.sender != ROUTER) revert NotRouter();\n', ''],
  ['pay: any amount', PAY_CHECK, 'if (tblockOut == 0 || payer == address(0)) revert BadPayment();'],
  ['pay: zero output', PAY_CHECK, 'if (usdcIn != SPIN_PRICE || payer == address(0)) revert BadPayment();'],
  ['pay: zero payer', PAY_CHECK, 'if (usdcIn != SPIN_PRICE || tblockOut == 0) revert BadPayment();'],
  ['pay: stale price accepted', 'if (cap == 0) revert StalePrice();', 'if (cap == type(uint256).max) revert StalePrice();'],
  ['pay: output not held accepted', '        if (_bal(TBLOCK, address(this)) < pot + tblockOut) revert BadPayment();\n', ''],
  ['pay: a gift counts as the output', 'if (_bal(TBLOCK, address(this)) < pot + tblockOut) revert BadPayment();', 'if (_bal(TBLOCK, address(this)) < tblockOut) revert BadPayment();'],
  ['pay: price read by the router + 1', '        return SPIN_PRICE;\n    }', '        return SPIN_PRICE + 1;\n    }'],
  ['pay: dev share 0', '        return (DEV_WALLET, DEV_BPS);', '        return (DEV_WALLET, 0);'],
  ['pay: dev share to the game', '        return (DEV_WALLET, DEV_BPS);', '        return (address(this), DEV_BPS);'],
  ['pay: VAULT() names the game', '        return DEST;\n    }', '        return address(this);\n    }'],
  /* the split */
  ['split: pot share = everything', '        toPot = tblockOut * POT_SHARE_BPS / BPS;', '        toPot = tblockOut;'],
  ['split: pot share = nothing', '        toPot = tblockOut * POT_SHARE_BPS / BPS;', '        toPot = 0;'],
  ['split: DEST gets the whole output', '        toDest = tblockOut - toPot;', '        toDest = tblockOut;'],
  ['split: pot not raised', '        pot += toPot;\n', ''],
  ['split: DEST part to the dev', '            _push(DEST, toDest);', '            _push(DEV_WALLET, toDest);'],
  ['split: DEST part never sent', '        if (toDest != 0) {', '        if (toDest == type(uint256).max) {'],
  ['split: arrival at DEST not checked', '            if (_bal(TBLOCK, DEST) - destBefore != toDest) revert TransferFailed();\n', ''],
  /* the spin */
  ['spin: recorded for the router', 'spins[spinId] = Spin({player: payer,', 'spins[spinId] = Spin({player: msg.sender,'],
  ['spin: target = this block', 'uint40 t = uint40(block.number + TARGET_DELAY);', 'uint40 t = uint40(block.number);'],
  /* the play recorded in DEST */
  ['play: cap ignored', 'uint256 rec = toDest < cap ? toDest : cap;', 'uint256 rec = toDest;'],
  ['play: the pot share counted', 'uint256 rec = toDest < cap ? toDest : cap;', 'uint256 rec = tblockOut < cap ? tblockOut : cap;'],
  ['play: recorded for the router', 'ISlotsV3Vault.recordPlay.selector, payer, rec', 'ISlotsV3Vault.recordPlay.selector, msg.sender, rec'],
  ['play: gas gate removed', '        if (gasleft() < PLAY_GAS + PLAY_GAS / 63 + 5_000) revert PlayGasTooLow();\n', ''],
  ['play: half the record gas', 'uint256 internal constant PLAY_GAS = 100_000;', 'uint256 internal constant PLAY_GAS = 50_000;'],
  ['cap: stale price accepted', '        if (block.timestamp > at && block.timestamp - at > MAX_PRICE_AGE) return 0;\n', ''],
  ['cap: 6 h exactly refused', 'block.timestamp - at > MAX_PRICE_AGE) return 0;', 'block.timestamp - at >= MAX_PRICE_AGE) return 0;'],
  ['cap: future stamp refused', 'if (block.timestamp > at && block.timestamp - at', 'if (block.timestamp - at'],
  ['cap: zero price not refused', 'if (!ok || r.length < 32 || p == 0) return 0;', 'if (!ok || r.length < 32) return 0;'],
  ['cap: dev cut counted', '        uint256 spend = usdcIn - usdcIn * DEV_BPS / BPS;', '        uint256 spend = usdcIn;'],
  ['cap: pot share counted', '        uint256 destSpend = spend * (BPS - POT_SHARE_BPS) / BPS;', '        uint256 destSpend = spend;'],
  ['cap: slack doubled', 'uint256 public constant RECORD_SLACK_BPS = 12_000;', 'uint256 public constant RECORD_SLACK_BPS = 24_000;'],
  /* the prize and the pot */
  ['prize: the whole pot', '        payout = pot * shareBpsFor(points) / BPS;', '        payout = shareBpsFor(points) == 0 ? 0 : pot;'],
  ['prize: pot not lowered', '        pot -= payout;\n        uint256 total', '        uint256 total'],
  ['prize: paid to the caller', '        if (payout != 0) _push(player, payout);', '        if (payout != 0) _push(msg.sender, payout);'],
  ['prize: tier k pays tier k+1', 'return uint16(SHARE_TABLE >> (16 * uint256(points)));', 'return uint16(SHARE_TABLE >> (16 * (uint256(points) + 1)));'],
  ['prize: wonOf not counted', '        wonOf[player] += payout;\n', ''],
  ['settle: a settled spin settles again', '        Spin storage s = spins[spinId];\n        if (s.status != Status.Pending) revert NotPending();\n        uint256 t = s.targetBlock;', '        Spin storage s = spins[spinId];\n        uint256 t = s.targetBlock;'],
  ['settle: status not closed', '        s.status = Status.Settled;\n', ''],
  ['settle: one block early', 'if (block.number <= t + (REELS - 1)) revert TooEarly();', 'if (block.number <= t + 1) revert TooEarly();'],
  ['settle: after the window', '        if (block.number > t + SETTLE_WINDOW) revert TooLate();\n', ''],
  ['settle: unread hash accepted', '        if (!lu) revert HashUnavailable();\n', ''],
  ['settleMany: settled spin not skipped', '            if (s.status != Status.Pending) continue;\n', ''],
  ['settleMany: after the window (M-2)', '            if (block.number > t + SETTLE_WINDOW) continue;\n', ''],
  ['settleMany: unread hash not skipped', '            if (!lu) continue;\n', ''],
  ['expire: inside the window', 'if (block.number <= uint256(s.targetBlock) + SETTLE_WINDOW) revert StillSettleable();', 'if (block.number <= uint256(s.targetBlock) + 2) revert StillSettleable();'],
  ['expire: a settled spin expired', '        if (s.status != Status.Pending) revert NotPending();\n        if (block.number <= uint256(s.targetBlock)', '        if (block.number <= uint256(s.targetBlock)'],
  ['fund: zero accepted', '        if (!wired()) revert NotWired();\n        if (amount == 0) revert ZeroAmount();\n', '        if (!wired()) revert NotWired();\n'],
  ['fund: before wiring (M-1)', '        if (!wired()) revert NotWired();\n        if (amount == 0) revert ZeroAmount();\n', '        if (amount == 0) revert ZeroAmount();\n'],
  ['fund: arrival not checked', '        if (_bal(TBLOCK, address(this)) - before != amount) revert TransferFailed();\n', ''],
  ['fund: pot not raised', '        pot += amount;\n', ''],
  /* review M-2: the history window */
  ['window: the live 256 blocks', 'uint256 public constant SETTLE_WINDOW = 8000;', 'uint256 public constant SETTLE_WINDOW = 256;'],
  ['window: the history never read', '        if (back <= 256) return blockhash(t);', '        return blockhash(t);'],
  ['window: this block read', '        if (t >= block.number) return bytes32(0);\n', ''],
  ['window: faces from blockhash only', '            h[r] = hashOf(t + r);', '            h[r] = blockhash(t + r);'],
  /* review M-1b: the sweep */
  ['sweep: before 30 days idle', 'if (block.timestamp < lastPaidAt + SWEEP_IDLE || block.number <= lastTarget + SETTLE_WINDOW) revert NotIdle();', 'if (block.number <= lastTarget + SETTLE_WINDOW) revert NotIdle();'],
  ['sweep: while a spin is settleable', 'if (block.timestamp < lastPaidAt + SWEEP_IDLE || block.number <= lastTarget + SETTLE_WINDOW) revert NotIdle();', 'if (block.timestamp < lastPaidAt + SWEEP_IDLE) revert NotIdle();'],
  ['sweep: a spin does not restart the clock', '        lastPaidAt = block.timestamp;\n        lastTarget = t;\n', '        lastTarget = t;\n'],
  ['sweep: last target not kept', '        lastPaidAt = block.timestamp;\n        lastTarget = t;\n', '        lastPaidAt = block.timestamp;\n'],
  ['sweep: idle from time 0', '        SHARE_TABLE = packed;\n        lastPaidAt = block.timestamp;\n', '        SHARE_TABLE = packed;\n'],
  ['sweep: pot not zeroed', '        amount = pot;\n        if (amount == 0) revert ZeroAmount();\n        pot = 0;\n', '        amount = pot;\n        if (amount == 0) revert ZeroAmount();\n'],
  ['sweep: empty pot accepted', '        amount = pot;\n        if (amount == 0) revert ZeroAmount();\n', '        amount = pot;\n'],
  ['sweep: to the caller', '        _push(DEST, amount);', '        _push(msg.sender, amount);'],
  ['sweep: arrival at DEST not checked', '        if (_bal(TBLOCK, DEST) - destBefore != amount) revert TransferFailed();\n', ''],
  /* the constructor bounds */
  ['ctor: router without code', CTOR_ADR, 'if (c.dest == address(0) || c.devWallet == address(0)) revert BadConfig();'],
  ['ctor: dest 0', CTOR_ADR, 'if (c.router.code.length == 0 || c.devWallet == address(0)) revert BadConfig();'],
  ['ctor: dev wallet 0', CTOR_ADR, 'if (c.router.code.length == 0 || c.dest == address(0)) revert BadConfig();'],
  ['ctor: router of another TBLOCK', CTOR_TOK, 'if (usdc != c.expectedUsdc) revert BadConfig();'],
  ['ctor: router of another USDC', CTOR_TOK, 'if (tb != c.expectedTblock) revert BadConfig();'],
  ['ctor: TBLOCK without code', '        if (tb.code.length == 0) revert BadConfig();', '        if (false) revert BadConfig();'],
  ['ctor: USDC decimals not checked', 'if (!ok || ret.length < 32 || abi.decode(ret, (uint256)) != 6) revert BadConfig();', 'if (!ok || ret.length < 32) revert BadConfig();'],
  ['ctor: dev wallet = router', CTOR_DEV, CTOR_DEV.replace('c.devWallet == c.router || ', '')],
  ['ctor: dev wallet = DEST', CTOR_DEV, CTOR_DEV.replace(' || c.devWallet == c.dest', '')],
  ['ctor: dev wallet = TBLOCK', CTOR_DEV, CTOR_DEV.replace(' || c.devWallet == tb', '')],
  ['ctor: dev wallet = USDC', CTOR_DEV, CTOR_DEV.replace(' || c.devWallet == usdc', '')],
  ['ctor: dev wallet = the game', CTOR_DEV, CTOR_DEV.replace(' || c.devWallet == address(this)', '')],
  ['ctor: dest = router', CTOR_DEST, CTOR_DEST.replace('c.dest == c.router || ', '')],
  ['ctor: dest = TBLOCK', CTOR_DEST, CTOR_DEST.replace(' || c.dest == tb', '')],
  ['ctor: dest = USDC', CTOR_DEST, CTOR_DEST.replace(' || c.dest == usdc', '')],
  ['ctor: dest = the game', CTOR_DEST, CTOR_DEST.replace(' || c.dest == address(this)', '')],
  ['ctor: price 0', 'if (c.spinPrice == 0 || c.spinPrice > ISlotsV3Router', 'if (c.spinPrice > ISlotsV3Router'],
  ['ctor: price above the router cap', 'if (c.spinPrice == 0 || c.spinPrice > ISlotsV3Router(c.router).MAX_USDC_PER_PAY()) revert BadConfig();', 'if (c.spinPrice == 0) revert BadConfig();'],
  ['ctor: dev share above 10 %', CTOR_BPS, CTOR_BPS.replace('c.devBps > MAX_DEV_BPS || ', '')],
  ['ctor: pot share 0', CTOR_BPS, CTOR_BPS.replace(' || c.potShareBps == 0', '')],
  ['ctor: pot share above 50 %', CTOR_BPS, CTOR_BPS.replace(' || c.potShareBps > MAX_POT_SHARE_BPS', '')],
  ['ctor: no top prize', CTOR_TOP, CTOR_TOP.replace('c.shareBps[MAX_POINTS] == 0 || ', '')],
  ['ctor: top prize above 50 %', CTOR_TOP, CTOR_TOP.replace(' || c.shareBps[MAX_POINTS] > MAX_PRIZE_BPS', '')],
  ['ctor: table may decrease', '            if (k > 0 && c.shareBps[k] < c.shareBps[k - 1]) revert BadConfig();\n', ''],
  ['ctor: table packed one tier off', 'packed |= uint256(c.shareBps[k]) << (16 * k);', 'packed |= uint256(c.shareBps[k]) << (16 * (k == 0 ? 0 : k - 1));'],
];

const SRC = path.dirname(fileURLToPath(import.meta.url));
muter({
  SRC, nom: 'blockslotsv3', source: 'src/BlockSlotsV3.sol',
  sources: ['src/BlockSlotsV3.sol', 'src/TblockPayRouter.sol', 'src/BlockSlots.sol'],
  tests: ['test/BlockSlotsV3.t.sol', 'test/payrouter/Mocks.sol'],
  suites: 'BlockSlotsV3Test', M,
});
