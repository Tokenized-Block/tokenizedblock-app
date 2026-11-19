// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice what the pay router answers (TblockPayRouter): its two tokens and its per-payment cap
interface IRollsRouter {
    function TBLOCK() external view returns (address);
    function USDC() external view returns (address);
    function MAX_USDC_PER_PAY() external view returns (uint256);
}

/// @notice the holders vault (DEST, TBlockVaultV3): it lists its games, takes their plays, and names the hearts that price a play
interface IRollsVault {
    function isGame(address a) external view returns (bool);
    function recordPlay(address player, uint256 tblock) external;
    function LIKES() external view returns (address);
}

/// @notice the hearts' stored, keeper-bounded TBLOCK price (USD x 1e18), read to cap the play recorded (as BlockSkinsV3, review F3)
interface IRollsPlayPrice {
    function price() external view returns (uint256);
    function priceSetAt() external view returns (uint256);
}

/// @notice the one call a price port makes into its game
interface IRollsCore {
    function wired() external view returns (bool);
    function portPaid(address payer, uint256 usdcIn, uint256 tblockOut, uint256 got, bytes calldata data) external;
}

/// @title BlockRollsV3Port -- ONE price of BlockRollsV3 as the pay router sees a game (PRICE_USDC, USDC_SPLIT, onPaid).
/// @notice The router reads ONE PRICE_USDC() per game, and the rolls sell two things (a roll and a week pass). So BlockRollsV3 deploys
///   two ports in its constructor, one per price, and trusts only those two. A port holds nothing at rest: onPaid (ROUTER only) forwards
///   EVERY TBLOCK it holds to its game, checks the game received exactly that, then tells the game. Nothing else can call the game.
contract BlockRollsV3Port {
    address public immutable CORE;
    address public immutable ROUTER;
    address public immutable TBLOCK;
    uint256 public immutable PRICE_USDC;
    address internal immutable DEV_WALLET;
    uint16 internal immutable DEV_BPS;

    error NotRouter();
    error BadPayment();
    error TransferFailed();

    constructor(address router, address tblock, uint256 price, address devWallet, uint16 devBps) {
        CORE = msg.sender;
        ROUTER = router;
        TBLOCK = tblock;
        PRICE_USDC = price;
        DEV_WALLET = devWallet;
        DEV_BPS = devBps;
    }

    /// @notice read by the router: DEV_BPS of the price stays USDC and goes to DEV_WALLET; the rest buys TBLOCK
    function USDC_SPLIT() external view returns (address devWallet, uint16 devBps) {
        return (DEV_WALLET, DEV_BPS);
    }

    /// @notice called by ROUTER, LAST, after it sent `tblockOut` TBLOCK here
    function onPaid(address payer, uint256 usdcIn, uint256 tblockOut, bytes calldata data) external {
        if (msg.sender != ROUTER) revert NotRouter();
        if (usdcIn != PRICE_USDC || tblockOut == 0) revert BadPayment();
        uint256 got = _bal(address(this));
        if (got < tblockOut) revert BadPayment();
        uint256 before = _bal(CORE);
        // the balance delta is THE check (a false return, a revert swallowed, or a transfer fee all leave it short of `got`)
        (bool ok,) = TBLOCK.call(abi.encodeWithSelector(0xa9059cbb, CORE, got));
        if (!ok || _bal(CORE) - before != got) revert TransferFailed();
        IRollsCore(CORE).portPaid(payer, usdcIn, tblockOut, got, data);
    }

    function _bal(address who) private view returns (uint256) {
        (bool ok, bytes memory ret) = TBLOCK.staticcall(abi.encodeWithSelector(0x70a08231, who));
        if (!ok || ret.length < 32) revert TransferFailed();
        return abi.decode(ret, (uint256));
    }
}

/// @title BlockRollsV3 -- the paid rolls and the week pass as a ROUTER game of the holders vault V3 (plan 2026-11-19, phase 2).
/// @notice Every paid roll and every week pass is paid through the immutable TblockPayRouter: the player calls
///   ROUTER.pay(ROLL_PORT or PASS_PORT, price, minTblockOut, deadline, data). The router pulls EXACTLY the price in USDC from the
///   player, sends DEV_BPS (at most 10 %, the router's MAX_DEV_BPS) to DEV_WALLET in USDC, BUYS TBLOCK with the rest (the buy
///   pressure), sends the TBLOCK to the port, and the port hands it to this contract. Here it is split, once, by fixed rules:
///     - POT_SHARE_BPS of it stays here as TBLOCK: the roll pot (a roll) or the pass day pot (a pass);
///     - the rest goes to DEST (the holders vault) at once, and the payer's play is recorded there (recordPlay, capped).
///   Free rolls on a pass (rollWithPass), settle, expire, closeDay and drawDay are the old BlockRolls rules, unchanged.
/// @notice THE PRIZE POT (owner decision, option a): prizes are paid in TBLOCK, from a TBLOCK pot fed by POT_SHARE_BPS of every
///   roll's buy (and by fund(), anyone). A prize is a FIXED SHARE OF THE POT at settle (prize5Bps .. prize2Bps), never a fixed amount:
///   a winning settle can never be promised more than the pot holds, and the pot never empties on one win (each share <= MAX_PRIZE_BPS
///   = 50 %). Several winners on one block are paid in settle order, each a share of what remains. Why not USDC prizes: the router lets
///   at most 10 % of a payment stay USDC, and that 10 % is the dev's; a USDC pot could then be fed only by fund() (option b).
/// @dev ⛔ WHAT IS SERIOUS HERE, AND WHY:
///   - NO owner, NO admin, NO setter, NO pause, NO withdrawal. TBLOCK leaves this contract ONLY to DEST (at payment, the DEST part),
///     to the player of a winning settle (roll pot share), or to the drawn buyer of a day (the whole day pot). The rules (prices,
///     shares, prizes) are fixed at deploy: the old setRules of the UNIT creator is gone.
///   - the pots are ACCOUNTED (pot, dayPots, held), never balanceOf: a TBLOCK sent here directly stays here forever, unpaid, and can
///     never inflate a prize. Invariant: held == pot + sum(dayPots[d].pot) <= TBLOCK.balanceOf(this).
///   - the wired() gate is FIRST in portPaid: no payment is taken (the whole router call reverts) unless DEST lists this game. DEST is
///     the PREDICTED address of a vault V3 slot, so it is not code-checked here (BlockSkinsV3's rule).
///   - the play offered to DEST is the router's measured output (never a balance a donation could inflate), times the DEST share,
///     capped by playCap (the hearts' bounded price + 20 %). Review F3: when playCap is 0 (the hearts' price is stale or missing) the
///     payment is REFUSED (StalePrice), as TamArtV3 and BlockSkinsV3: no payment is taken that the vault would count as no play.
///   - the roll's face is the hash of a block produced by Base's SEQUENCER: same trust as the app's draw, said, not hidden. Review F1/F2:
///     blockhash() reads only 256 blocks (51 s at Base's 0.2 s blocks). Hashes older than that are read from the EIP-2935 history
///     contract (BLOCK_HISTORY, 8191 blocks), and every window is SETTLE_WINDOW = 8000 blocks (1,600 s = 26.7 min at 0.2 s, 4.4 h
///     at 2 s). A roll not settled within it is LOST (no refund: a refund would let the player reveal only his winners). A day draw pays
///     DRAW_BOUNTY_BPS of the day pot to whoever calls drawDay, so any bot draws at once and a silent closer cannot re-arm until the
///     window has passed with nobody drawing.
///   - review F4: a pass's 3..N free rolls are drawn on the ROLL pot. At each pass, the pass sends to the roll pot what its free rolls
///     are expected to take from it right now: pot x PASS_ROLLS x EXPECTED_TAKE (the share of the pot one roll takes on average, for
///     the BEST possible guess: an upper bound for every guess), at most the pass's pot share; the rest is the day pot.
///   - review F5: after SWEEP_IDLE (30 days) with no paid roll and no pass, anyone may send the leftover pots to DEST (sweep,
///     sweepDay). No owner, no withdrawal: the TBLOCK can only go to the holders.
///   - review F8: pay ONLY from the player's own account (an EOA, or an EIP-5792 wallet batch of his own smart account). The router
///     pays the PAYER (its msg.sender): through a shared multicall contract the roll, the pass and the play would belong to that
///     contract, never to the player.
///   - EVENTS: Rolled / Settled / PassBought / DayClosed / DayDrawn / Expired / Funded keep the old BlockRolls SIGNATURES (the server
///     reads them). Their UNITS: PassBought.paid and Rolled.toPot + Rolled.toDev stay USDC (toPot = the USDC swapped to TBLOCK, toDev
///     = the dev's USDC cut, so their sum is still the USDC spent); every pot, payout and Funded amount is now TBLOCK (18 decimals).
contract BlockRollsV3 {
    /* ---------------------------------------------------------------- the face constants (BlockRolls, face-du-jour.js, apparence.js) */
    uint8 public constant BANDS = 6;
    uint8 public constant ORBITS = 10;
    uint8 public constant FACETS = 19;
    uint8 public constant MATERIALS = 9;
    uint8 public constant ORNAMENTS = 8;
    uint16 internal constant BPS = 10_000;
    uint256 public constant TARGET_DELAY = 2;
    /// @notice review F1/F2: how many blocks after its target a roll can be settled, or a day drawn (EIP-2935 serves 8191)
    uint256 public constant SETTLE_WINDOW = 8000;
    /// @notice the EIP-2935 block-hash history contract (system contract; on the Base fork at block 59,443,061 it answers
    ///         abi.encode(t) with the hash of block t for t up to 8191 blocks back and reverts beyond: probed with eth_call)
    address public constant BLOCK_HISTORY = 0x0000F90827F1C53a10cb7A02335B175320002935;
    uint256 public constant HISTORY_WINDOW = 8191;
    /// @notice review F1: the share of a day pot paid to whoever draws it (0.5 %)
    uint16 public constant DRAW_BOUNTY_BPS = 50;
    /// @notice review F5: the pots can be swept to DEST after this long with no paid roll and no pass
    uint256 public constant SWEEP_IDLE = 30 days;
    /// @notice review F4: the exact distribution of the score of the BEST guess (each trait guessed at its most likely value), over
    ///         2^48 = 65536 (the hue's 2 bytes) x 256^4; derived in node from apparence.js / face-du-jour.js (test-checked: they sum to 2^48)
    uint256 public constant P_DENOM = 1 << 48;
    uint256 internal constant P0 = 154146825571200;
    uint256 internal constant P1 = 99389760277120;
    uint256 internal constant P2 = 24783728632576;
    uint256 internal constant P3 = 2979348817152;
    uint256 internal constant P4 = 171573717376;
    uint256 internal constant P5 = 3739695232;
    uint64 public constant DAY = 86400;

    /* ---------------------------------------------------------------- the money bounds */
    /// @notice the router's own cap on the USDC that stays out of the swap (TblockPayRouter.MAX_DEV_BPS)
    uint16 public constant MAX_DEV_BPS = 1000;
    /// @notice at most half of the TBLOCK a payment buys stays in the game's pots; the rest always reaches the holders
    uint16 public constant MAX_POT_SHARE_BPS = 5000;
    /// @notice a win takes at most half of the roll pot: the pot never empties on one settle
    uint16 public constant MAX_PRIZE_BPS = 5000;
    uint8 public constant MIN_SCORE_FLOOR = 2;
    /// @dev the record call's gas and guard (BlockSkinsV3 / TamArtV3)
    uint256 internal constant PLAY_GAS = 100_000;
    uint256 public constant MAX_PRICE_AGE = 6 hours;
    uint256 public constant RECORD_SLACK_BPS = 12_000; // +20 %

    /* ---------------------------------------------------------------- immutables */
    address public immutable USDC;
    address public immutable TBLOCK;
    address public immutable ROUTER;
    address public immutable DEST;
    address public immutable DEV_WALLET;
    uint16 public immutable DEV_BPS;
    uint256 public immutable ROLL_PRICE;
    uint256 public immutable PASS_PRICE;
    uint32 public immutable PASS_ROLLS;
    uint64 public immutable PASS_WINDOW;
    uint16 public immutable POT_SHARE_BPS;
    uint16 public immutable PRIZE5_BPS;
    uint16 public immutable PRIZE4_BPS;
    uint16 public immutable PRIZE3_BPS;
    uint16 public immutable PRIZE2_BPS;
    uint8 public immutable MIN_SCORE;
    /// @notice the router "game" of a paid roll (PRICE_USDC = ROLL_PRICE) and of a week pass (PRICE_USDC = PASS_PRICE)
    address public immutable ROLL_PORT;
    address public immutable PASS_PORT;
    /// @notice review F4: the share of the roll pot one roll takes on average (x 1e18), for the best guess, under these prizes
    uint256 public immutable EXPECTED_TAKE_E18;

    /* ---------------------------------------------------------------- state */
    enum Status { None, Pending, Settled, Expired }
    enum DayState { Open, Armed, Drawn }

    struct Roll {
        address player;
        uint40 targetBlock;
        Status status;
        uint24 guess; /* bits: colorBand 16..19, orbit 12..15, facet 7..11, material 3..6, ornament 0..2 */
    }

    struct Pass {
        uint32 rollsLeft;
        uint64 expiresAt;
    }

    struct Day {
        uint256 pot;
        uint40 targetBlock;
        DayState state;
    }

    /// @notice the roll pot, in TBLOCK, accounted
    uint256 public pot;
    /// @notice every TBLOCK this contract owes (pot + every day pot); balanceOf(this) >= held
    uint256 public held;
    uint256 public rollCount;
    mapping(uint256 => Roll) public rolls;
    mapping(address => Pass) public passes;
    mapping(uint32 => Day) public dayPots;
    mapping(uint32 => address[]) internal _buyers;
    mapping(uint32 => mapping(address => bool)) public entered;
    /// @notice the last paid roll or pass (review F5: sweep only after SWEEP_IDLE of none); the deploy time to begin with
    uint256 public lastPaidAt;
    uint256 private _lock = 1;

    /* ---------------------------------------------------------------- events (old BlockRolls signatures; units: see @dev) */
    event Funded(address indexed from, uint256 amount, uint256 potAfter);
    event PassBought(address indexed player, uint32 indexed day, uint32 rollsLeft, uint64 expiresAt, uint256 paid, uint256 dayPotAfter);
    event Rolled(uint256 indexed rollId, address indexed player, uint8[5] guess, uint256 targetBlock, bool withPass, uint256 toPot, uint256 toDev);
    event Settled(uint256 indexed rollId, address indexed player, bytes32 blockHash, uint8[5] face, uint8 score, uint256 payout, uint256 potAfter);
    event Expired(uint256 indexed rollId, address indexed player);
    event DayClosed(uint32 indexed day, uint256 targetBlock, uint256 buyers, uint256 dayPot, address by);
    event DayDrawn(uint32 indexed day, address indexed winner, bytes32 blockHash, uint256 amount, uint256 buyers);
    /// @notice V3: one router payment, split. kind 0 = roll, 1 = pass. All TBLOCK amounts raw (18 decimals).
    /// @dev review F6: playOffered is what this game ASKED the vault to record. The vault may store less or nothing (its own hold rule,
    ///      or a failed call, whose outcome is ignored here). The server must NEVER sum it as recorded play: read the vault's
    ///      GamePlayed events / gamePlayIn instead. toPot = the TBLOCK kept here (a pass: its roll-pot part + its day-pot part).
    event RouterPaid(address indexed payer, uint8 indexed kind, uint256 usdcIn, uint256 devUsdc, uint256 tblockBought, uint256 toPot, uint256 toDest, uint256 playOffered);
    /// @notice review F4: the part of a pass's pot share sent to the roll pot
    event PassFedRollPot(address indexed player, uint256 amount, uint256 potAfter);
    /// @notice review F1: the bounty of a day draw, to its caller
    event DrawBounty(uint32 indexed day, address indexed by, uint256 amount);
    /// @notice review F5: a leftover pot sent to DEST (day = type(uint32).max for the roll pot)
    event Swept(uint32 indexed day, uint256 amount, address by);

    /* ---------------------------------------------------------------- errors */
    error BadConfig();
    error BadGuess();
    error ZeroAmount();
    error NoPass();
    error PassActive();
    error NotPending();
    error TooEarly();
    error TooLate();
    error StillSettleable();
    error HashUnavailable();
    error DayNotOver();
    error DayNotArmed();
    error DayDone();
    error NoBuyers();
    error TransferFailed();
    error Reentrancy();
    error NotPort();
    error NotWired();
    error PlayGasTooLow();
    error StalePrice();
    error NotIdle();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    struct Config {
        address router;          // the live TblockPayRouter
        address devWallet;       // receives DEV_BPS of each payment in USDC (via the router)
        address dest;            // the holders vault V3 (PREDICTED: deployed after this game; wired() gate)
        address expectedTblock;  // the canonical TBLOCK (two tokens are named TBLOCK): the router must answer exactly this
        address expectedUsdc;
        uint256 rollPrice;       // raw USDC
        uint256 passPrice;       // raw USDC
        uint32 passRolls;
        uint64 passWindow;
        uint16 devBps;           // <= MAX_DEV_BPS
        uint16 potShareBps;      // <= MAX_POT_SHARE_BPS
        uint16 prize5Bps;        // shares of the roll pot at settle: prize2 <= prize3 <= prize4 <= prize5 <= MAX_PRIZE_BPS
        uint16 prize4Bps;
        uint16 prize3Bps;
        uint16 prize2Bps;
        uint8 minScore;          // 2..5
    }

    constructor(Config memory c) {
        if (c.router.code.length == 0 || c.dest == address(0) || c.devWallet == address(0)) revert BadConfig();
        address tb = IRollsRouter(c.router).TBLOCK();
        address usdc = IRollsRouter(c.router).USDC();
        if (c.expectedTblock == address(0) || tb != c.expectedTblock || usdc != c.expectedUsdc) revert BadConfig();
        if (tb.code.length == 0 || usdc.code.length == 0) revert BadConfig();
        (bool ok, bytes memory ret) = usdc.staticcall(abi.encodeWithSelector(0x313ce567)); // decimals()
        if (!ok || ret.length < 32 || abi.decode(ret, (uint256)) != 6) revert BadConfig();
        // the dev wallet and DEST are distinct from each other, the router, the two tokens and this game
        if (c.devWallet == c.router || c.devWallet == c.dest || c.devWallet == tb || c.devWallet == usdc || c.devWallet == address(this)) revert BadConfig();
        if (c.dest == c.router || c.dest == tb || c.dest == usdc || c.dest == address(this)) revert BadConfig();
        uint256 cap = IRollsRouter(c.router).MAX_USDC_PER_PAY();
        if (c.rollPrice == 0 || c.passPrice == 0 || c.rollPrice > cap || c.passPrice > cap) revert BadConfig();
        if (c.passRolls == 0 || c.passWindow == 0) revert BadConfig();
        if (c.devBps > MAX_DEV_BPS || c.potShareBps > MAX_POT_SHARE_BPS) revert BadConfig();
        if (c.prize5Bps > MAX_PRIZE_BPS || c.prize2Bps > c.prize3Bps || c.prize3Bps > c.prize4Bps || c.prize4Bps > c.prize5Bps) revert BadConfig();
        if (c.prize5Bps == 0 || c.minScore < MIN_SCORE_FLOOR || c.minScore > 5) revert BadConfig();
        USDC = usdc;
        TBLOCK = tb;
        ROUTER = c.router;
        DEST = c.dest;
        DEV_WALLET = c.devWallet;
        DEV_BPS = c.devBps;
        ROLL_PRICE = c.rollPrice;
        PASS_PRICE = c.passPrice;
        PASS_ROLLS = c.passRolls;
        PASS_WINDOW = c.passWindow;
        POT_SHARE_BPS = c.potShareBps;
        PRIZE5_BPS = c.prize5Bps;
        PRIZE4_BPS = c.prize4Bps;
        PRIZE3_BPS = c.prize3Bps;
        PRIZE2_BPS = c.prize2Bps;
        MIN_SCORE = c.minScore;
        {
            uint256[6] memory pz = [uint256(0), 0, c.prize2Bps, c.prize3Bps, c.prize4Bps, c.prize5Bps];
            uint256[6] memory ps = [P0, P1, P2, P3, P4, P5];
            uint256 sum;
            for (uint256 k = c.minScore; k <= 5; k++) sum += ps[k] * pz[k];
            EXPECTED_TAKE_E18 = sum * 1e18 / (P_DENOM * BPS);
        }
        lastPaidAt = block.timestamp;
        ROLL_PORT = address(new BlockRollsV3Port(c.router, tb, c.rollPrice, c.devWallet, c.devBps));
        PASS_PORT = address(new BlockRollsV3Port(c.router, tb, c.passPrice, c.devWallet, c.devBps));
    }

    /* ================================================================ router game: what the vault V3 checks */

    /// @notice the holders vault this game reports plays to (= DEST); TBlockVaultV3.armGame requires VAULT() == itself
    function VAULT() external view returns (address) {
        return DEST;
    }

    /// @notice true once DEST exists and lists this game; no payment is taken before that
    function wired() public view returns (bool) {
        (bool ok, bytes memory ret) = DEST.staticcall(abi.encodeWithSelector(IRollsVault.isGame.selector, address(this)));
        return ok && ret.length >= 32 && abi.decode(ret, (uint256)) == 1;
    }

    /// @notice the most play a payment of `usdcIn` can record now, BEFORE the DEST share; 0 when the hearts' price is stale or missing
    function playCap(uint256 usdcIn) public view returns (uint256) {
        (bool ok, bytes memory r) = DEST.staticcall(abi.encodeWithSelector(IRollsVault.LIKES.selector));
        if (!ok || r.length < 32) return 0;
        address likes = abi.decode(r, (address));
        if (likes.code.length == 0) return 0;
        (ok, r) = likes.staticcall(abi.encodeWithSelector(IRollsPlayPrice.price.selector));
        if (!ok || r.length < 32) return 0;
        uint256 p = abi.decode(r, (uint256));
        (ok, r) = likes.staticcall(abi.encodeWithSelector(IRollsPlayPrice.priceSetAt.selector));
        if (!ok || r.length < 32 || p == 0) return 0;
        uint256 at = abi.decode(r, (uint256));
        if (block.timestamp > at && block.timestamp - at > MAX_PRICE_AGE) return 0;
        uint256 spend = usdcIn - usdcIn * DEV_BPS / BPS;
        return spend * 1e30 * RECORD_SLACK_BPS / (p * BPS); // 1e30 = 1e12 (USDC 6 -> 18 decimals) x 1e18 (price is USD x 1e18)
    }

    /// @notice the play a payment records: the router's measured output, capped by playCap, times the DEST share (the pot share
    ///         never reaches the vault, so it is never counted as the vault's)
    function playFor(uint256 usdcIn, uint256 tblockOut) public view returns (uint256 rec) {
        rec = playCap(usdcIn);
        if (tblockOut < rec) rec = tblockOut;
        rec = rec * (BPS - POT_SHARE_BPS) / BPS;
    }

    /* ================================================================ router payments (from the two ports only) */

    /// @notice called by ROLL_PORT or PASS_PORT inside ROUTER.pay, after the port moved `got` TBLOCK here.
    ///         data: a roll = abi.encode(uint8[5] guess); a pass = empty.
    /// @dev the two ports are this contract's own code (created by its constructor): they already require msg.sender == ROUTER,
    ///      usdcIn == their PRICE_USDC, 0 < tblockOut <= got, and that exactly `got` arrived here. Those checks are NOT repeated here,
    ///      because no caller but a port can reach this line, so a repeated check could never be shown to hold anything (no mutant
    ///      of it can turn a test red). The kind is decided by WHICH port calls, never by an argument.
    function portPaid(address payer, uint256 usdcIn, uint256 tblockOut, uint256 got, bytes calldata data) external nonReentrant {
        if (!wired()) revert NotWired(); // never pay a vault, or report a play, to an address that does not list this game
        bool isPass = msg.sender == PASS_PORT;
        if (!isPass && msg.sender != ROLL_PORT) revert NotPort();
        if (playCap(usdcIn) == 0) revert StalePrice(); // review F3: a payment the vault would record as no play is refused
        lastPaidAt = block.timestamp;

        uint256 toPot = got * POT_SHARE_BPS / BPS;
        held += toPot;
        if (isPass) _buyPass(payer, toPot);
        else _paidRoll(payer, usdcIn, toPot, data);

        uint256 toDest = got - toPot;
        if (toDest != 0) {
            uint256 destBefore = _bal(TBLOCK, DEST);
            _push(DEST, toDest);
            if (_bal(TBLOCK, DEST) - destBefore != toDest) revert TransferFailed();
        }
        uint256 rec = playFor(usdcIn, tblockOut);
        emit RouterPaid(payer, isPass ? 1 : 0, usdcIn, usdcIn * DEV_BPS / BPS, tblockOut, toPot, toDest, rec);
        // after the payment reached DEST: the payer (the router's msg.sender), the play it bought for the holders, capped
        _recordPlay(abi.encodeWithSelector(IRollsVault.recordPlay.selector, payer, rec));
    }

    /// @dev a paid roll: recorded for the payer, its pot share into the roll pot. Rolled keeps its USDC meaning: toPot + toDev = the price.
    function _paidRoll(address payer, uint256 usdcIn, uint256 toPot, bytes calldata data) private {
        uint8[5] memory g = abi.decode(data, (uint8[5]));
        uint256 rollId = _record(payer, g);
        pot += toPot;
        uint256 devUsdc = usdcIn * DEV_BPS / BPS;
        emit Rolled(rollId, payer, g, rolls[rollId].targetBlock, false, usdcIn - devUsdc, devUsdc);
    }

    /// @notice anyone adds TBLOCK to the ROLL pot. No way back.
    function fund(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 before = _bal(TBLOCK, address(this));
        (bool ok, bytes memory ret) = TBLOCK.call(abi.encodeWithSelector(0x23b872dd, msg.sender, address(this), amount));
        if (!ok || (ret.length != 0 && (ret.length < 32 || abi.decode(ret, (uint256)) != 1))) revert TransferFailed();
        if (_bal(TBLOCK, address(this)) - before != amount) revert TransferFailed();
        pot += amount;
        held += amount;
        emit Funded(msg.sender, amount, pot);
    }

    /* ================================================================ pass and day pot */

    function today() public view returns (uint32) {
        return uint32(block.timestamp / DAY);
    }

    function buyersOf(uint32 day) external view returns (address[] memory) {
        return _buyers[day];
    }

    function buyerCount(uint32 day) external view returns (uint256) {
        return _buyers[day].length;
    }

    /// @dev PASS_ROLLS rolls for PASS_WINDOW + one entry (per wallet) in the draw of the UTC day of the purchase. Refused while an
    ///      ACTIVE pass still has rolls: buying again would erase rolls already paid for.
    function _buyPass(address payer, uint256 toPot) private {
        // review F4: what the pass's free rolls are expected to take from the roll pot now, at most its pot share, feeds the roll pot
        uint256 toRoll = pot * PASS_ROLLS * EXPECTED_TAKE_E18 / 1e18;
        if (toRoll > toPot) toRoll = toPot;
        if (toRoll != 0) {
            pot += toRoll;
            emit PassFedRollPot(payer, toRoll, pot);
        }
        uint256 toDay = toPot - toRoll;
        Pass storage p = passes[payer];
        if (p.rollsLeft != 0 && block.timestamp < p.expiresAt) revert PassActive();
        uint64 exp = uint64(block.timestamp) + PASS_WINDOW;
        p.rollsLeft = PASS_ROLLS;
        p.expiresAt = exp;
        uint32 day = today();
        Day storage d = dayPots[day];
        if (!entered[day][payer]) {
            entered[day][payer] = true;
            _buyers[day].push(payer);
        }
        d.pot += toDay;
        emit PassBought(payer, day, PASS_ROLLS, exp, PASS_PRICE, d.pot);
    }

    /// @notice once the day is OVER, anyone arms its draw: target = block.number + 2. Re-arming only after a missed window.
    function closeDay(uint32 day) external {
        if (today() <= day) revert DayNotOver();
        Day storage d = dayPots[day];
        if (d.state == DayState.Drawn) revert DayDone();
        if (_buyers[day].length == 0) revert NoBuyers();
        if (d.state == DayState.Armed && block.number <= uint256(d.targetBlock) + SETTLE_WINDOW) revert StillSettleable();
        d.targetBlock = uint40(block.number + TARGET_DELAY);
        d.state = DayState.Armed;
        emit DayClosed(day, d.targetBlock, _buyers[day].length, d.pot, msg.sender);
    }

    /// @notice anyone draws: buyers[uint(hash(target)) % n] receives the day pot (TBLOCK) minus DRAW_BOUNTY_BPS, paid to the caller.
    function drawDay(uint32 day) external nonReentrant returns (address winner, uint256 amount) {
        Day storage d = dayPots[day];
        if (d.state != DayState.Armed) revert DayNotArmed();
        uint256 t = d.targetBlock;
        if (block.number <= t) revert TooEarly();
        if (block.number > t + SETTLE_WINDOW) revert TooLate();
        bytes32 h = hashOf(t);
        if (h == bytes32(0)) revert HashUnavailable();
        address[] storage b = _buyers[day];
        winner = b[uint256(h) % b.length];
        uint256 all = d.pot;
        d.pot = 0;
        d.state = DayState.Drawn;
        held -= all;
        uint256 bounty = all * DRAW_BOUNTY_BPS / BPS;
        amount = all - bounty;
        if (amount != 0) _push(winner, amount);
        if (bounty != 0) {
            _push(msg.sender, bounty);
            emit DrawBounty(day, msg.sender, bounty);
        }
        emit DayDrawn(day, winner, h, amount, b.length);
    }

    /* ================================================================ rolls on a pass */

    /// @notice a roll taken on the player's pass (nothing is paid here: the pass paid for it)
    function rollWithPass(uint8[5] calldata guess) external nonReentrant returns (uint256 rollId) {
        Pass storage p = passes[msg.sender];
        if (p.rollsLeft == 0 || block.timestamp >= p.expiresAt) revert NoPass();
        p.rollsLeft -= 1;
        rollId = _record(msg.sender, guess);
        emit Rolled(rollId, msg.sender, guess, rolls[rollId].targetBlock, true, 0, 0);
    }

    /* ================================================================ settle / expire */

    /// @notice ANYONE: the prize always goes to the roll's player, never the caller.
    function settle(uint256 rollId) external nonReentrant returns (uint8 score, uint256 payout) {
        Roll storage r = rolls[rollId];
        if (r.status != Status.Pending) revert NotPending();
        uint256 t = r.targetBlock;
        if (block.number <= t) revert TooEarly();
        if (block.number > t + SETTLE_WINDOW) revert TooLate();
        bytes32 h = hashOf(t);
        if (h == bytes32(0)) revert HashUnavailable();
        return _settle(rollId, r, h);
    }

    /// @notice many rolls by anyone; a roll that cannot be settled now is SKIPPED, never a revert of the batch.
    function settleMany(uint256[] calldata ids) external nonReentrant returns (uint256 done) {
        for (uint256 i = 0; i < ids.length; i++) {
            Roll storage r = rolls[ids[i]];
            if (r.status != Status.Pending) continue;
            uint256 t = r.targetBlock;
            if (block.number <= t || block.number > t + SETTLE_WINDOW) continue;
            bytes32 h = hashOf(t);
            if (h == bytes32(0)) continue;
            _settle(ids[i], r, h);
            done++;
        }
    }

    /// @dev the prize is a SHARE of the pot as it is NOW: never more than the pot holds
    function _settle(uint256 rollId, Roll storage r, bytes32 h) internal returns (uint8 score, uint256 payout) {
        uint8[5] memory face = faceOf(h);
        score = scoreOf(_unpack(r.guess), face);
        payout = pot * prizeBpsFor(score) / BPS;
        address player = r.player;
        r.status = Status.Settled;
        pot -= payout;
        held -= payout;
        if (payout != 0) _push(player, payout);
        emit Settled(rollId, player, h, face, score, payout, pot);
    }

    /// @notice marks LOST a roll nobody can settle any more (its hash left the 256-block window). No funds move.
    function expire(uint256 rollId) external {
        Roll storage r = rolls[rollId];
        if (r.status != Status.Pending) revert NotPending();
        if (block.number <= uint256(r.targetBlock) + SETTLE_WINDOW) revert StillSettleable();
        r.status = Status.Expired;
        emit Expired(rollId, r.player);
    }

    /* ================================================================ review F5: the leftover pots, after a long silence */

    /// @notice after SWEEP_IDLE with no paid roll and no pass, ANYONE sends the roll pot to DEST
    function sweep() external nonReentrant returns (uint256 amount) {
        if (block.timestamp < lastPaidAt + SWEEP_IDLE) revert NotIdle();
        amount = pot;
        if (amount == 0) revert ZeroAmount();
        pot = 0;
        held -= amount;
        _toDest(amount);
        emit Swept(type(uint32).max, amount, msg.sender);
    }

    /// @notice after SWEEP_IDLE with no paid roll and no pass, ANYONE sends a day pot never drawn to DEST (that day can no longer draw)
    function sweepDay(uint32 day) external nonReentrant returns (uint256 amount) {
        if (block.timestamp < lastPaidAt + SWEEP_IDLE) revert NotIdle();
        Day storage d = dayPots[day];
        if (d.state == DayState.Drawn) revert DayDone();
        amount = d.pot;
        if (amount == 0) revert ZeroAmount();
        d.pot = 0;
        d.state = DayState.Drawn;
        held -= amount;
        _toDest(amount);
        emit Swept(day, amount, msg.sender);
    }

    function _toDest(uint256 amount) private {
        uint256 destBefore = _bal(TBLOCK, DEST);
        _push(DEST, amount);
        if (_bal(TBLOCK, DEST) - destBefore != amount) revert TransferFailed();
    }

    /* ================================================================ reads */

    /// @notice the hash of block t: blockhash() for the last 256 blocks, the EIP-2935 history contract up to 8191 back, else 0
    function hashOf(uint256 t) public view returns (bytes32 h) {
        if (t >= block.number) return bytes32(0);
        uint256 back = block.number - t;
        if (back <= 256) return blockhash(t);
        if (back > HISTORY_WINDOW) return bytes32(0);
        (bool ok, bytes memory r) = BLOCK_HISTORY.staticcall(abi.encode(t));
        if (ok && r.length == 32) h = abi.decode(r, (bytes32));
    }


    /// @notice the share of the roll pot (bps) a score wins
    function prizeBpsFor(uint8 score) public view returns (uint256) {
        if (score < MIN_SCORE) return 0;
        if (score == 5) return PRIZE5_BPS;
        if (score == 4) return PRIZE4_BPS;
        if (score == 3) return PRIZE3_BPS;
        if (score == 2) return PRIZE2_BPS;
        return 0;
    }

    /// @notice what a score would win if settled now (the pot may move before)
    function payoutFor(uint8 score) external view returns (uint256) {
        return pot * prizeBpsFor(score) / BPS;
    }

    /// @notice the face of a block hash, as face-du-jour.js faceRevelee: [colorBand, orbit, facet, material, ornament] (BlockRolls)
    function faceOf(bytes32 blockHash) public pure returns (uint8[5] memory face) {
        bytes32 k = keccak256(_hexAddress(bytes20(blockHash)));
        uint256 teinte = (uint256(uint8(k[0])) * 256 + uint8(k[1])) % 361;
        face[0] = uint8(((teinte + 30) % 360) / 60);
        face[1] = uint8(k[6]) % ORBITS;
        face[2] = uint8(k[7]) % FACETS;
        face[3] = uint8(k[8]) % MATERIALS;
        face[4] = uint8(k[9]) % ORNAMENTS;
    }

    function scoreOf(uint8[5] memory guess, uint8[5] memory face) public pure returns (uint8 s) {
        for (uint256 i = 0; i < 5; i++) if (guess[i] == face[i]) s++;
    }

    function guessOf(uint256 rollId) external view returns (uint8[5] memory) {
        return _unpack(rolls[rollId].guess);
    }

    function settleableUntil(uint256 rollId) external view returns (uint256) {
        Roll storage r = rolls[rollId];
        if (r.status != Status.Pending) return 0;
        return uint256(r.targetBlock) + SETTLE_WINDOW;
    }

    function drawableUntil(uint32 day) external view returns (uint256) {
        Day storage d = dayPots[day];
        if (d.state != DayState.Armed) return 0;
        return uint256(d.targetBlock) + SETTLE_WINDOW;
    }

    /* ================================================================ internal */

    function _record(address player, uint8[5] memory g) internal returns (uint256 rollId) {
        if (g[0] >= BANDS || g[1] >= ORBITS || g[2] >= FACETS || g[3] >= MATERIALS || g[4] >= ORNAMENTS) revert BadGuess();
        rollId = ++rollCount;
        rolls[rollId] = Roll({player: player, targetBlock: uint40(block.number + TARGET_DELAY), status: Status.Pending, guess: _pack(g)});
    }

    function _pack(uint8[5] memory g) internal pure returns (uint24 p) {
        p = (uint24(g[0]) << 16) | (uint24(g[1]) << 12) | (uint24(g[2]) << 7) | (uint24(g[3]) << 3) | uint24(g[4]);
    }

    function _unpack(uint24 p) internal pure returns (uint8[5] memory g) {
        g[0] = uint8(p >> 16) & 0x0f;
        g[1] = uint8(p >> 12) & 0x0f;
        g[2] = uint8(p >> 7) & 0x1f;
        g[3] = uint8(p >> 3) & 0x0f;
        g[4] = uint8(p) & 0x07;
    }

    function _hexAddress(bytes20 a) internal pure returns (bytes memory s) {
        bytes16 hexd = "0123456789abcdef";
        s = new bytes(42);
        s[0] = "0";
        s[1] = "x";
        for (uint256 i = 0; i < 20; i++) {
            uint8 b = uint8(a[i]);
            s[2 + 2 * i] = hexd[b >> 4];
            s[3 + 2 * i] = hexd[b & 0x0f];
        }
    }

    /// @dev play gate: capped, outcome ignored, no returndata copied; reverts whole when gas is too low for the record to run with
    ///      its full PLAY_GAS (EIP-150 keeps 1/64 back)
    function _recordPlay(bytes memory cd) private {
        if (gasleft() < PLAY_GAS + PLAY_GAS / 63 + 5_000) revert PlayGasTooLow();
        address target = DEST;
        assembly {
            pop(call(PLAY_GAS, target, 0, add(cd, 32), mload(cd), 0, 0))
        }
    }

    function _push(address to, uint256 amount) internal {
        (bool ok, bytes memory ret) = TBLOCK.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        if (!ok || (ret.length != 0 && (ret.length < 32 || abi.decode(ret, (uint256)) != 1))) revert TransferFailed();
    }

    function _bal(address token, address who) private view returns (uint256) {
        (bool ok, bytes memory ret) = token.staticcall(abi.encodeWithSelector(0x70a08231, who));
        if (!ok || ret.length < 32) revert TransferFailed();
        return abi.decode(ret, (uint256));
    }
}
