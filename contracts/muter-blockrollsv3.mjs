/* muter-blockrollsv3.mjs — each money guard of BlockRollsV3 (src/BlockRollsV3.sol: the game and its two price ports) is removed or
 * falsified, one at a time, in a COPY; BlockRollsV3Test (through the real TblockPayRouter source on mock pools) must turn red.
 * Never touches the repo. Usage (from contracts/): node muter-blockrollsv3.mjs   [FORGE=path/to/forge] [MUT_DIR=folder for the copies]
 * 2026-11-19 review: + the F1..F5 guards, + the review suite (test/BlockRollsV3.review.t.sol). NOT mutated either: hashOf's
 * "t >= block.number" and "back > HISTORY_WINDOW" early returns (blockhash() of the current block and the history contract beyond its
 * ring already answer 0 / revert: equivalent mutants).
 * NOT mutated, and why: the nonReentrant locks (no reentry path reaches them with the payrouter mocks: a TBLOCK reentry fires on the
 * router's transfer to the port, before the game is entered); the `!ok` of the port's transfer and the return-data checks of _push /
 * fund (the balance-delta check right after catches the same failure: equivalent mutants). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { muter } from './muter-routeur-commun.mjs';

const M = [
  /* the ports */
  ['port: onPaid from anyone', '        if (msg.sender != ROUTER) revert NotRouter();\n', ''],
  ['port: any amount', 'if (usdcIn != PRICE_USDC || tblockOut == 0) revert BadPayment();', 'if (tblockOut == 0) revert BadPayment();'],
  ['port: zero output', 'if (usdcIn != PRICE_USDC || tblockOut == 0) revert BadPayment();', 'if (usdcIn != PRICE_USDC) revert BadPayment();'],
  ['port: claimed output not held', '        if (got < tblockOut) revert BadPayment();\n', ''],
  ['port: arrival at the game not checked', 'if (!ok || _bal(CORE) - before != got) revert TransferFailed();', 'if (!ok) revert TransferFailed();'],
  ['port: TBLOCK to the router instead of the game', 'abi.encodeWithSelector(0xa9059cbb, CORE, got)', 'abi.encodeWithSelector(0xa9059cbb, ROUTER, got)'],
  ['port: dev share 0', '        return (DEV_WALLET, DEV_BPS);', '        return (DEV_WALLET, 0);'],
  ['port: dev share to the game', '        return (DEV_WALLET, DEV_BPS);', '        return (CORE, DEV_BPS);'],
  ['ports swapped prices', 'ROLL_PORT = address(new BlockRollsV3Port(c.router, tb, c.rollPrice, c.devWallet, c.devBps));', 'ROLL_PORT = address(new BlockRollsV3Port(c.router, tb, c.passPrice, c.devWallet, c.devBps));'],
  /* the game: who may pay, and the split */
  ['game: wired gate removed', '        if (!wired()) revert NotWired(); // never pay', '        // never pay'],
  ['game: any caller is a port', '        if (!isPass && msg.sender != ROLL_PORT) revert NotPort();\n', ''],
  ['game: pot share = everything', '        uint256 toPot = got * POT_SHARE_BPS / BPS;', '        uint256 toPot = got;'],
  ['game: pot share = nothing', '        uint256 toPot = got * POT_SHARE_BPS / BPS;', '        uint256 toPot = 0;'],
  ['game: DEST part to the dev', '            _push(DEST, toDest);', '            _push(DEV_WALLET, toDest);'],
  ['game: DEST part never sent', '        if (toDest != 0) {\n            uint256 destBefore', '        if (toDest == type(uint256).max) {\n            uint256 destBefore'],
  ['game: arrival at DEST not checked', '            if (_bal(TBLOCK, DEST) - destBefore != toDest) revert TransferFailed();\n', ''],
  ['game: held not raised', '        held += toPot;\n        if (isPass)', '        if (isPass)'],
  ['game: roll pot not raised', '        uint256 rollId = _record(payer, g);\n        pot += toPot;', '        uint256 rollId = _record(payer, g);'],
  ['game: pass day share into the roll pot', '        d.pot += toDay;\n        emit PassBought', '        pot += toDay;\n        emit PassBought'],
  ['game: roll recorded for the port', '        uint256 rollId = _record(payer, g);', '        uint256 rollId = _record(msg.sender, g);'],
  ['game: pass for the port', '        if (isPass) _buyPass(payer, toPot);', '        if (isPass) _buyPass(msg.sender, toPot);'],
  /* the play recorded in DEST */
  ['play: cap ignored', '        if (tblockOut < rec) rec = tblockOut;', '        rec = tblockOut;'],
  ['play: pot share counted as play', '        rec = rec * (BPS - POT_SHARE_BPS) / BPS;', ''],
  ['play: gift counted as play', 'uint256 rec = playFor(usdcIn, tblockOut);', 'uint256 rec = playFor(usdcIn, got);'],
  ['play: stale price accepted', '        if (block.timestamp > at && block.timestamp - at > MAX_PRICE_AGE) return 0;\n', ''],
  ['play: dev cut counted in the cap', '        uint256 spend = usdcIn - usdcIn * DEV_BPS / BPS;', '        uint256 spend = usdcIn;'],
  ['play: recorded for the port', 'abi.encodeWithSelector(IRollsVault.recordPlay.selector, payer, rec)', 'abi.encodeWithSelector(IRollsVault.recordPlay.selector, msg.sender, rec)'],
  ['play: gas gate removed', '        if (gasleft() < PLAY_GAS + PLAY_GAS / 63 + 5_000) revert PlayGasTooLow();\n', ''],
  /* the prize and the pots */
  ['prize: the whole pot', '        payout = pot * prizeBpsFor(score) / BPS;', '        payout = prizeBpsFor(score) == 0 ? 0 : pot;'],
  ['prize: pot not lowered', '        pot -= payout;\n        held -= payout;', '        held -= payout;'],
  ['prize: held not lowered', '        pot -= payout;\n        held -= payout;', '        pot -= payout;'],
  ['prize: paid to the caller', '        if (payout != 0) _push(player, payout);', '        if (payout != 0) _push(msg.sender, payout);'],
  ['prize: minScore ignored', '        if (score < MIN_SCORE) return 0;\n', ''],
  ['prize: tier 4 pays tier 5', '        if (score == 4) return PRIZE4_BPS;', '        if (score == 4) return PRIZE5_BPS;'],
  ['prize: tier 3 pays tier 4', '        if (score == 3) return PRIZE3_BPS;', '        if (score == 3) return PRIZE4_BPS;'],
  ['prize: tier 2 pays tier 3', '        if (score == 2) return PRIZE2_BPS;', '        if (score == 2) return PRIZE3_BPS;'],
  ['day: held not lowered', '        d.state = DayState.Drawn;\n        held -= all;', '        d.state = DayState.Drawn;'],
  ['day: pot not zeroed', '        uint256 all = d.pot;\n        d.pot = 0;', '        uint256 all = d.pot;'],
  ['fund: arrival not checked', '        if (_bal(TBLOCK, address(this)) - before != amount) revert TransferFailed();\n', ''],
  ['fund: held not raised', '        pot += amount;\n        held += amount;', '        pot += amount;'],
  ['fund: zero accepted', '    function fund(uint256 amount) external nonReentrant {\n        if (amount == 0) revert ZeroAmount();\n', '    function fund(uint256 amount) external nonReentrant {\n'],
  ['pass: second pass erases the first', '        if (p.rollsLeft != 0 && block.timestamp < p.expiresAt) revert PassActive();\n', ''],
  ['pass: free rolls without a pass', '        if (p.rollsLeft == 0 || block.timestamp >= p.expiresAt) revert NoPass();\n', ''],
  /* review F3: a stale price refuses the payment */
  ['F3: stale price accepted', '        if (playCap(usdcIn) == 0) revert StalePrice(); // review F3: a payment the vault would record as no play is refused\n', ''],
  /* review F1 / F2: the bounty, the window, the history contract */
  ['F1: no bounty', '        uint256 bounty = all * DRAW_BOUNTY_BPS / BPS;', '        uint256 bounty = 0;'],
  ['F1: bounty to the winner', '            _push(msg.sender, bounty);', '            _push(winner, bounty);'],
  ['F1: bounty 5 %', 'uint16 public constant DRAW_BOUNTY_BPS = 50;', 'uint16 public constant DRAW_BOUNTY_BPS = 500;'],
  ['F2: window back to 256', 'uint256 public constant SETTLE_WINDOW = 8000;', 'uint256 public constant SETTLE_WINDOW = 256;'],
  ['F2: window 8001', 'uint256 public constant SETTLE_WINDOW = 8000;', 'uint256 public constant SETTLE_WINDOW = 8001;'],
  ['F2: no history read', '        if (back <= 256) return blockhash(t);', '        if (back <= 8191) return blockhash(t);'],
  ['F2: another history address', 'address public constant BLOCK_HISTORY = 0x0000F90827F1C53a10cb7A02335B175320002935;', 'address public constant BLOCK_HISTORY = 0x0000000000000000000000000000000000002935;'],
  ['F2: settle without history', '        bytes32 h = hashOf(t);\n        if (h == bytes32(0)) revert HashUnavailable();\n        return _settle', '        bytes32 h = blockhash(t);\n        if (h == bytes32(0)) revert HashUnavailable();\n        return _settle'],
  ['F2: settleMany without history', '            bytes32 h = hashOf(t);', '            bytes32 h = blockhash(t);'],
  ['F2: drawDay without history', '        bytes32 h = hashOf(t);\n        if (h == bytes32(0)) revert HashUnavailable();\n        address[]', '        bytes32 h = blockhash(t);\n        if (h == bytes32(0)) revert HashUnavailable();\n        address[]'],
  /* review F4: a pass feeds the roll pot */
  ['F4: no feed', '        uint256 toRoll = pot * PASS_ROLLS * EXPECTED_TAKE_E18 / 1e18;', '        uint256 toRoll = 0;'],
  ['F4: feed for one roll only', '        uint256 toRoll = pot * PASS_ROLLS * EXPECTED_TAKE_E18 / 1e18;', '        uint256 toRoll = pot * EXPECTED_TAKE_E18 / 1e18;'],
  ['F4: feed not capped', '        if (toRoll > toPot) toRoll = toPot;\n', ''],
  ['F4: feed counted twice', '        uint256 toDay = toPot - toRoll;', '        uint256 toDay = toPot;'],
  ['F4: minScore ignored in the expectation', 'for (uint256 k = c.minScore; k <= 5; k++)', 'for (uint256 k = 2; k <= 5; k++)'],
  ['F4: a wrong score probability', 'uint256 internal constant P5 = 3739695232;', 'uint256 internal constant P5 = 0;'],
  ['F4: expectation not divided by BPS', 'EXPECTED_TAKE_E18 = sum * 1e18 / (P_DENOM * BPS);', 'EXPECTED_TAKE_E18 = sum * 1e18 / P_DENOM;'],
  /* review F5: the sweep */
  ['F5: sweep any time', '    function sweep() external nonReentrant returns (uint256 amount) {\n        if (block.timestamp < lastPaidAt + SWEEP_IDLE) revert NotIdle();\n', '    function sweep() external nonReentrant returns (uint256 amount) {\n'],
  ['F5: sweepDay any time', '    function sweepDay(uint32 day) external nonReentrant returns (uint256 amount) {\n        if (block.timestamp < lastPaidAt + SWEEP_IDLE) revert NotIdle();\n', '    function sweepDay(uint32 day) external nonReentrant returns (uint256 amount) {\n'],
  ['F5: idle 29 days', 'uint256 public constant SWEEP_IDLE = 30 days;', 'uint256 public constant SWEEP_IDLE = 29 days;'],
  ['F5: a payment does not reset the clock', '        lastPaidAt = block.timestamp;\n\n        uint256 toPot', '\n        uint256 toPot'],
  ['F5: sweep to the dev', '        _push(DEST, amount);', '        _push(DEV_WALLET, amount);'],
  ['F5: sweep arrival not checked', '        if (_bal(TBLOCK, DEST) - destBefore != amount) revert TransferFailed();\n', ''],
  ['F5: swept pot not zeroed', '        pot = 0;\n        held -= amount;\n        _toDest', '        held -= amount;\n        _toDest'],
  ['F5: swept day still drawable', '        d.pot = 0;\n        d.state = DayState.Drawn;\n        held -= amount;', '        d.pot = 0;\n        held -= amount;'],
  ['F5: drawn day swept again', '        if (d.state == DayState.Drawn) revert DayDone();\n        amount = d.pot;', '        amount = d.pot;'],
  ['F5: empty sweep accepted', '        amount = pot;\n        if (amount == 0) revert ZeroAmount();', '        amount = pot;'],
  /* the constructor bounds */
  ['ctor: dev share above 10 %', 'if (c.devBps > MAX_DEV_BPS || c.potShareBps > MAX_POT_SHARE_BPS) revert BadConfig();', 'if (c.potShareBps > MAX_POT_SHARE_BPS) revert BadConfig();'],
  ['ctor: pot share above 50 %', 'if (c.devBps > MAX_DEV_BPS || c.potShareBps > MAX_POT_SHARE_BPS) revert BadConfig();', 'if (c.devBps > MAX_DEV_BPS) revert BadConfig();'],
  ['ctor: prize above 50 % of the pot', 'if (c.prize5Bps > MAX_PRIZE_BPS || c.prize2Bps', 'if (c.prize2Bps'],
  ['ctor: tier 4 above tier 5', ' || c.prize4Bps > c.prize5Bps) revert BadConfig();', ') revert BadConfig();'],
  ['ctor: tier 3 above tier 4', ' || c.prize3Bps > c.prize4Bps || ', ' || '],
  ['ctor: tier 2 above tier 3', 'c.prize2Bps > c.prize3Bps || ', ''],
  ['ctor: no prize at all', 'if (c.prize5Bps == 0 || c.minScore', 'if (c.minScore'],
  ['ctor: minScore 1', 'c.minScore < MIN_SCORE_FLOOR || ', ''],
  ['ctor: minScore 6', ' || c.minScore > 5) revert BadConfig();', ') revert BadConfig();'],
  ['ctor: price above the router cap', ' || c.rollPrice > cap || c.passPrice > cap) revert BadConfig();', ') revert BadConfig();'],
  ['ctor: pass price above the router cap', ' || c.rollPrice > cap || c.passPrice > cap) revert BadConfig();', ' || c.rollPrice > cap) revert BadConfig();'],
  ['ctor: roll price 0', 'if (c.rollPrice == 0 || c.passPrice == 0 ||', 'if (c.passPrice == 0 ||'],
  ['ctor: pass rolls 0', 'if (c.passRolls == 0 || c.passWindow == 0) revert BadConfig();', 'if (c.passWindow == 0) revert BadConfig();'],
  ['ctor: dest 0', 'if (c.router.code.length == 0 || c.dest == address(0) || c.devWallet == address(0)) revert BadConfig();', 'if (c.router.code.length == 0 || c.devWallet == address(0)) revert BadConfig();'],
  ['ctor: dev wallet 0', 'if (c.router.code.length == 0 || c.dest == address(0) || c.devWallet == address(0)) revert BadConfig();', 'if (c.router.code.length == 0 || c.dest == address(0)) revert BadConfig();'],
  ['ctor: dev wallet = DEST', 'c.devWallet == c.router || c.devWallet == c.dest || ', 'c.devWallet == c.router || '],
  ['ctor: dev wallet = a token', ' || c.devWallet == tb || c.devWallet == usdc || ', ' || '],
  ['ctor: dest = the router', 'if (c.dest == c.router || c.dest == tb', 'if (c.dest == tb'],
  ['ctor: dest = TBLOCK', 'c.dest == tb || c.dest == usdc || c.dest == address(this)', 'c.dest == usdc || c.dest == address(this)'],
  ['ctor: router of another TBLOCK', 'if (c.expectedTblock == address(0) || tb != c.expectedTblock || usdc != c.expectedUsdc) revert BadConfig();', 'if (c.expectedTblock == address(0) || usdc != c.expectedUsdc) revert BadConfig();'],
  ['ctor: router of another USDC', 'if (c.expectedTblock == address(0) || tb != c.expectedTblock || usdc != c.expectedUsdc) revert BadConfig();', 'if (c.expectedTblock == address(0) || tb != c.expectedTblock) revert BadConfig();'],
  ['ctor: USDC decimals not checked', 'if (!ok || ret.length < 32 || abi.decode(ret, (uint256)) != 6) revert BadConfig();', 'if (!ok || ret.length < 32) revert BadConfig();'],
];

const SRC = path.dirname(fileURLToPath(import.meta.url));
muter({
  SRC, nom: 'blockrollsv3', source: 'src/BlockRollsV3.sol',
  sources: ['src/BlockRollsV3.sol', 'src/TblockPayRouter.sol'],
  tests: ['test/BlockRollsV3.t.sol', 'test/BlockRollsV3.review.t.sol', 'test/payrouter/Mocks.sol'],
  suites: 'BlockRollsV3Test|BlockRollsV3Review', M,
});
