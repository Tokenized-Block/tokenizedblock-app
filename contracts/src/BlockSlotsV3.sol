// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice what the pay router answers (TblockPayRouter): its two tokens and its per-payment cap
interface ISlotsV3Router {
    function TBLOCK() external view returns (address);
    function USDC() external view returns (address);
    function MAX_USDC_PER_PAY() external view returns (uint256);
}

/// @notice the holders vault (DEST, TBlockVaultV3): it lists its games, takes their plays, and names the hearts that price a play
interface ISlotsV3Vault {
    function isGame(address a) external view returns (bool);
    function recordPlay(address player, uint256 tblock) external;
    function LIKES() external view returns (address);
}

/// @notice the hearts' stored, keeper-bounded TBLOCK price (USD x 1e18), read to cap the play recorded (BlockSkinsV3, review F3)
interface ISlotsV3PlayPrice {
    function price() external view returns (uint256);
    function priceSetAt() external view returns (uint256);
}

/// @title BlockSlotsV3 -- the three-face slots machine as a ROUTER GAME of the holders vault V3 (its second reserved slot).
/// @notice Every spin is paid through the immutable TblockPayRouter: the player calls ROUTER.pay(this, SPIN_PRICE, minTblockOut,
///   deadline, ""). The router pulls EXACTLY the price in USDC from the player (its msg.sender, never an argument), sends DEV_BPS of
///   it (at most 10 %, the router's MAX_DEV_BPS) to DEV_WALLET in USDC, BUYS TBLOCK with the rest (the buy pressure), sends that
///   TBLOCK here and calls onPaid. Here it is split once, by fixed rules:
///     - POT_SHARE_BPS of it (at most 50 %) stays here as TBLOCK: the prize pot;
///     - the rest goes to DEST (the holders vault V3) at once, and the payer's play is recorded there (recordPlay, capped).
///   The spin itself is the live BlockSlots spin: three faces from three FUTURE blocks (target = block of the payment + 2, then + 1,
///   + 2), 5 traits, three equal faces of a trait = 3 points, two = 1 point, 0..15 points.
/// @notice THE PRIZE (owner decision: the USDC paid buys TBLOCK, so the pot is TBLOCK): a win is a FIXED SHARE of the pot at
///   settle, by points (shareBpsFor(points), a table fixed at deploy, non-decreasing, each share <= MAX_PRIZE_BPS = 50 %). A win can
///   therefore NEVER exceed the pot and never empties it: no PotShort, no acceptCapped, no spin waits for a pot that covers it.
///   Several winners are paid in settle order, each a share of what is left.
/// @notice review L-1, THE SETTLE-ORDER RACE (said, not fixed): because a prize is a share of the pot AT SETTLE and settle is open
///   to anyone, two winners of the same blocks are paid differently depending on which settle lands first (the first takes its share
///   of the larger pot; priority fee and the sequencer's ordering decide). No winner is ever paid more than his share of the pot as it
///   is when his own settle runs. The server's keeper settles every spin in ASCENDING id as soon as it can (target + 3), so with the
///   keeper on, the order of payment is the order of the spins.
/// @dev ⛔ WHAT IS SERIOUS HERE, AND WHY:
///   - NO owner, NO admin, NO setter, NO pause, NO withdrawal. TBLOCK leaves this contract ONLY to DEST (the DEST part of a
///     payment, at once) and to the player of a winning settle (a share of the pot). Price, dev share, pot share and the whole share
///     table are IMMUTABLES (the table packed in one word), so they are part of the runtime code the vault's slot pins (extcodehash).
///   - the pot is ACCOUNTED (pot), never balanceOf: a TBLOCK sent here directly stays here forever, unpaid, and can never raise a
///     prize. Invariant: pot <= TBLOCK.balanceOf(this).
///   - the wired() gate is FIRST in onPaid: no payment is taken (the whole router call reverts) unless DEST lists this game. DEST is
///     the PREDICTED address of the vault V3, so it is not code-checked here (BlockSkinsV3's rule).
///   - a payment the vault would record as no play is REFUSED (StalePrice, the rule of every V3 game): playCap(price) == 0 when the
///     hearts' price is older than MAX_PRICE_AGE, zero or unreadable.
///   - the play recorded is min(toDest, playCap(price)): toDest comes from the router's MEASURED output (never a balance a donation
///     could inflate), and playCap is the DEST part of the bought USDC at the hearts' bounded price + 20 %. A payer who pushes the
///     pool in his own transaction gets more TBLOCK bought, but never more play recorded than that cap.
///   - the faces are the hashes of blocks produced by Base's SEQUENCER: same trust as the live slots, said, not hidden. A spin not
///     settled within SETTLE_WINDOW blocks of its target is LOST (no refund: a refund would let the player reveal only his winners;
///     the live v4 rule). Its pot share stays in the pot for the next winners. Review M-2: blockhash() reads only 256 blocks (51 s at
///     Base's 0.2 s blocks); older hashes are read from the EIP-2935 history contract (BLOCK_HISTORY, 8191 blocks), and the window
///     is SETTLE_WINDOW = 8000 blocks (1,600 s = 26.7 min at 0.2 s), as BlockRollsV3.
///   - review M-1: fund() refuses while the game is not wired (a pot funded before could never be paid). After SWEEP_IDLE (30 days)
///     with no paid spin AND no spin still settleable, anyone may send the pot to DEST (sweep): TBLOCK only ever leaves to DEST or
///     to a winner.
///   - pay ONLY from the player's own account (an EOA, or an EIP-5792 wallet batch of his own smart account). The router pays the
///     PAYER (its msg.sender): through a shared multicall contract the spin, its prize and its play would belong to that contract.
///   - EVENTS: Spun / Settled / Expired / Funded keep the live BlockSlots SIGNATURES (the server and the app read them). Their UNITS:
///     Spun.toPot + Spun.toDev stay USDC (toPot = the USDC swapped to TBLOCK, toDev = the dev's USDC cut: their sum is still the
///     price); every pot, payout and Funded amount is now TBLOCK (18 decimals). RouterPaid gives the TBLOCK split of each payment.
contract BlockSlotsV3 {
    /* ---------------------------------------------------------------- the face constants (BlockRolls, face-du-jour.js, apparence.js) */
    uint8 public constant BANDS = 6;
    uint8 public constant ORBITS = 10;
    uint8 public constant FACETS = 19;
    uint8 public constant MATERIALS = 9;
    uint8 public constant ORNAMENTS = 8;
    uint8 public constant REELS = 3;
    uint8 public constant TRAITS = 5;
    uint8 public constant MAX_POINTS = 15;
    uint16 internal constant BPS = 10_000;
    uint256 public constant TARGET_DELAY = 2;
    /// @notice review M-2: settle runs from target + 3 to target + SETTLE_WINDOW (the faces read target, +1, +2); the hashes older
    ///         than 256 blocks come from the EIP-2935 history (8191 blocks): SETTLE_WINDOW = 8000, as BlockRollsV3
    uint256 public constant SETTLE_WINDOW = 8000;
    /// @notice the EIP-2935 block-hash history contract (system contract on Base; it answers abi.encode(n) with the hash of block n
    ///         for n up to 8191 blocks back and reverts beyond: BlockSlotsV3.audit.fork.t.sol, BlockRollsV3)
    address public constant BLOCK_HISTORY = 0x0000F90827F1C53a10cb7A02335B175320002935;
    uint256 public constant HISTORY_WINDOW = 8191;
    /// @notice review M-1b: the pot can be swept to DEST after this long with no paid spin (and no spin still settleable)
    uint256 public constant SWEEP_IDLE = 30 days;
    /// @dev the exact distribution of the points is over 2^144 = (65536 x 256^4)^3 (BlockSlots.distribution)
    uint256 public constant DIST_DENOM = 1 << 144;

    /* ---------------------------------------------------------------- the money bounds */
    /// @notice the router's own cap on the USDC that stays out of the swap (TblockPayRouter.MAX_DEV_BPS)
    uint16 public constant MAX_DEV_BPS = 1000;
    /// @notice at most half of the TBLOCK a spin buys stays in the pot; the rest always reaches the holders
    uint16 public constant MAX_POT_SHARE_BPS = 5000;
    /// @notice a win takes at most half of the pot: the pot never empties on one settle
    uint16 public constant MAX_PRIZE_BPS = 5000;
    /// @dev the record call's gas and guard (BlockSkinsV3 / TamArtV3 / BlockRollsV3)
    uint256 internal constant PLAY_GAS = 100_000;
    uint256 public constant MAX_PRICE_AGE = 6 hours;
    uint256 public constant RECORD_SLACK_BPS = 12_000; // +20 %

    /* ---------------------------------------------------------------- immutables (all of them are in the runtime code) */
    address public immutable USDC;
    address public immutable TBLOCK;
    address public immutable ROUTER;
    address public immutable DEST;
    address public immutable DEV_WALLET;
    uint16 public immutable DEV_BPS;
    uint256 public immutable SPIN_PRICE;
    uint16 public immutable POT_SHARE_BPS;
    /// @notice the share table: shareBpsFor(k) = uint16(SHARE_TABLE >> (16 * k)), k = 0..15 points
    uint256 public immutable SHARE_TABLE;

    /* ---------------------------------------------------------------- state */
    enum Status { None, Pending, Settled, Expired }

    /* the live BlockSlots layout: spins(id) -> (player, targetBlock, status) */
    struct Spin {
        address player;
        uint40 targetBlock;
        Status status;
    }

    /// @notice the prize pot, in TBLOCK, accounted (never balanceOf)
    uint256 public pot;
    uint256 public spinCount;
    /// @notice the last paid spin (review M-1b: sweep only after SWEEP_IDLE of none); the deploy time to begin with
    uint256 public lastPaidAt;
    /// @notice the highest target block of any spin (review M-1b: sweep only once no spin can be settled any more)
    uint256 public lastTarget;
    mapping(uint256 => Spin) public spins;
    /// @notice the points a wallet has gathered over all its settled spins (a counter shown, not a prize)
    mapping(address => uint256) public pointsOf;
    /// @notice what a wallet has won in all, TBLOCK raw
    mapping(address => uint256) public wonOf;
    uint256 private _lock = 1;

    /* ---------------------------------------------------------------- events (live BlockSlots signatures; units: see @dev) */
    event Funded(address indexed from, uint256 amount, uint256 potAfter);
    event Spun(uint256 indexed spinId, address indexed player, uint256 targetBlock, uint256 toPot, uint256 toDev);
    /// @dev blockHashes[r] = blockhash(targetBlock + r); faces[r] = [colorBand, orbit, facet, material, ornament] of face r
    event Settled(uint256 indexed spinId, address indexed player, bytes32[3] blockHashes, uint8[5][3] faces, uint8 points, uint256 payout, uint256 potAfter, uint256 playerPoints);
    event Expired(uint256 indexed spinId, address indexed player);
    /// @notice V3: one router payment, split. All TBLOCK amounts raw (18 decimals); usdcIn and devUsdc raw USDC (6 decimals).
    /// @notice review M-1b: the pot sent to DEST after a long silence
    event Swept(uint256 amount, address indexed by);
    event RouterPaid(address indexed payer, uint256 indexed spinId, uint256 usdcIn, uint256 devUsdc, uint256 tblockBought, uint256 toPot, uint256 toDest, uint256 playRecorded);

    /* ---------------------------------------------------------------- errors */
    error BadConfig();
    error ZeroAmount();
    error NotPending();
    error TooEarly();
    error TooLate();
    error StillSettleable();
    error HashUnavailable();
    error TransferFailed();
    error Reentrancy();
    error NotRouter();
    error BadPayment();
    error NotWired();
    error StalePrice();
    error PlayGasTooLow();
    error NotIdle();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    struct Config {
        address router;          // the live TblockPayRouter
        address devWallet;       // receives DEV_BPS of each spin in USDC (via the router)
        address dest;            // the holders vault V3 (PREDICTED: it may deploy after this game; wired() gate)
        address expectedTblock;  // the canonical TBLOCK (two tokens are named TBLOCK): the router must answer exactly this
        address expectedUsdc;
        uint256 spinPrice;       // raw USDC
        uint16 devBps;           // <= MAX_DEV_BPS
        uint16 potShareBps;      // 1 .. MAX_POT_SHARE_BPS
        uint16[16] shareBps;     // share of the pot won by k points, non-decreasing, shareBps[15] in 1 .. MAX_PRIZE_BPS
    }

    constructor(Config memory c) {
        if (c.router.code.length == 0 || c.dest == address(0) || c.devWallet == address(0)) revert BadConfig();
        address tb = ISlotsV3Router(c.router).TBLOCK();
        address usdc = ISlotsV3Router(c.router).USDC();
        if (tb != c.expectedTblock || usdc != c.expectedUsdc) revert BadConfig(); // a zero expected TBLOCK fails here too
        if (tb.code.length == 0) revert BadConfig(); // USDC: the decimals() read below fails on an address with no code
        (bool ok, bytes memory ret) = usdc.staticcall(abi.encodeWithSelector(0x313ce567)); // decimals()
        if (!ok || ret.length < 32 || abi.decode(ret, (uint256)) != 6) revert BadConfig();
        // the dev wallet and DEST are distinct from each other, the router, the two tokens and this game
        if (c.devWallet == c.router || c.devWallet == c.dest || c.devWallet == tb || c.devWallet == usdc || c.devWallet == address(this)) revert BadConfig();
        if (c.dest == c.router || c.dest == tb || c.dest == usdc || c.dest == address(this)) revert BadConfig();
        if (c.spinPrice == 0 || c.spinPrice > ISlotsV3Router(c.router).MAX_USDC_PER_PAY()) revert BadConfig();
        if (c.devBps > MAX_DEV_BPS || c.potShareBps == 0 || c.potShareBps > MAX_POT_SHARE_BPS) revert BadConfig();
        // a higher tier never pays less (else aiming at fewer points would pay more); the top one is bounded, so all of them are
        if (c.shareBps[MAX_POINTS] == 0 || c.shareBps[MAX_POINTS] > MAX_PRIZE_BPS) revert BadConfig();
        uint256 packed;
        for (uint256 k = 0; k <= MAX_POINTS; k++) {
            if (k > 0 && c.shareBps[k] < c.shareBps[k - 1]) revert BadConfig();
            packed |= uint256(c.shareBps[k]) << (16 * k);
        }
        USDC = usdc;
        TBLOCK = tb;
        ROUTER = c.router;
        DEST = c.dest;
        DEV_WALLET = c.devWallet;
        DEV_BPS = c.devBps;
        SPIN_PRICE = c.spinPrice;
        POT_SHARE_BPS = c.potShareBps;
        SHARE_TABLE = packed;
        lastPaidAt = block.timestamp;
    }

    /* ================================================================ router game: what the router and the vault V3 read */

    /// @notice read by the router: a spin is paid exactly this (raw USDC)
    function PRICE_USDC() external view returns (uint256) {
        return SPIN_PRICE;
    }

    /// @notice read by the router: DEV_BPS of the price stays USDC and goes to DEV_WALLET; the rest buys TBLOCK
    function USDC_SPLIT() external view returns (address devWallet, uint16 devBps) {
        return (DEV_WALLET, DEV_BPS);
    }

    /// @notice the holders vault this game reports plays to (= DEST); TBlockVaultV3.armGame requires VAULT() == itself
    function VAULT() external view returns (address) {
        return DEST;
    }

    /// @notice true once DEST exists and lists this game; no payment is taken before that
    function wired() public view returns (bool) {
        (bool ok, bytes memory ret) = DEST.staticcall(abi.encodeWithSelector(ISlotsV3Vault.isGame.selector, address(this)));
        return ok && ret.length >= 32 && abi.decode(ret, (uint256)) == 1;
    }

    /// @notice the most play a payment of `usdcIn` can record now: its DEST part (the USDC swapped, minus the pot share) worth in
    ///         TBLOCK at the hearts' stored price (DEST.LIKES()), + RECORD_SLACK_BPS; 0 when that price is stale, zero or missing
    function playCap(uint256 usdcIn) public view returns (uint256) {
        (bool ok, bytes memory r) = DEST.staticcall(abi.encodeWithSelector(ISlotsV3Vault.LIKES.selector));
        if (!ok || r.length < 32) return 0;
        address likes = abi.decode(r, (address));
        // a LIKES() with no code answers price() with empty data: the length check below returns 0
        (ok, r) = likes.staticcall(abi.encodeWithSelector(ISlotsV3PlayPrice.price.selector));
        if (!ok || r.length < 32) return 0;
        uint256 p = abi.decode(r, (uint256));
        (ok, r) = likes.staticcall(abi.encodeWithSelector(ISlotsV3PlayPrice.priceSetAt.selector));
        if (!ok || r.length < 32 || p == 0) return 0;
        uint256 at = abi.decode(r, (uint256));
        if (block.timestamp > at && block.timestamp - at > MAX_PRICE_AGE) return 0;
        uint256 spend = usdcIn - usdcIn * DEV_BPS / BPS;
        uint256 destSpend = spend * (BPS - POT_SHARE_BPS) / BPS;
        return destSpend * 1e30 * RECORD_SLACK_BPS / (p * BPS); // 1e30 = 1e12 (USDC 6 -> 18 decimals) x 1e18 (price is USD x 1e18)
    }

    /// @notice the TBLOCK split of a router output: toPot to the prize pot, toDest to the holders vault
    function splitOf(uint256 tblockOut) public view returns (uint256 toPot, uint256 toDest) {
        toPot = tblockOut * POT_SHARE_BPS / BPS;
        toDest = tblockOut - toPot;
    }

    /// @notice called by ROUTER, LAST, inside ROUTER.pay(this, SPIN_PRICE, ...), after it sent `tblockOut` TBLOCK here. One spin
    ///         for `payer` (the router's msg.sender). data is ignored.
    function onPaid(address payer, uint256 usdcIn, uint256 tblockOut, bytes calldata) external nonReentrant {
        if (!wired()) revert NotWired(); // never pay a vault, or report a play, to an address that does not list this game
        if (msg.sender != ROUTER) revert NotRouter();
        if (usdcIn != SPIN_PRICE || tblockOut == 0 || payer == address(0)) revert BadPayment();
        uint256 cap = playCap(usdcIn);
        if (cap == 0) revert StalePrice(); // a payment the vault would record as no play is refused (every V3 game)
        // the router sent tblockOut here just before this call: what is held beyond the pot must cover it (a gift stays unaccounted)
        if (_bal(TBLOCK, address(this)) < pot + tblockOut) revert BadPayment();

        (uint256 toPot, uint256 toDest) = splitOf(tblockOut);
        pot += toPot;
        uint256 spinId = ++spinCount;
        uint40 t = uint40(block.number + TARGET_DELAY);
        spins[spinId] = Spin({player: payer, targetBlock: t, status: Status.Pending});
        lastPaidAt = block.timestamp;
        lastTarget = t;
        uint256 devUsdc = usdcIn * DEV_BPS / BPS;
        emit Spun(spinId, payer, t, usdcIn - devUsdc, devUsdc);

        if (toDest != 0) {
            uint256 destBefore = _bal(TBLOCK, DEST);
            _push(DEST, toDest);
            if (_bal(TBLOCK, DEST) - destBefore != toDest) revert TransferFailed();
        }
        uint256 rec = toDest < cap ? toDest : cap;
        emit RouterPaid(payer, spinId, usdcIn, devUsdc, tblockOut, toPot, toDest, rec);
        // after the payment reached DEST: the payer, the play it bought for the holders, capped
        _recordPlay(abi.encodeWithSelector(ISlotsV3Vault.recordPlay.selector, payer, rec));
    }

    /// @notice anyone adds TBLOCK to the pot, once the game is wired (review M-1). No way back but a prize or, after a long silence,
    ///         sweep() to DEST.
    function fund(uint256 amount) external nonReentrant {
        if (!wired()) revert NotWired();
        if (amount == 0) revert ZeroAmount();
        uint256 before = _bal(TBLOCK, address(this));
        (bool ok, bytes memory ret) = TBLOCK.call(abi.encodeWithSelector(0x23b872dd, msg.sender, address(this), amount));
        if (!ok || (ret.length != 0 && (ret.length < 32 || abi.decode(ret, (uint256)) != 1))) revert TransferFailed();
        if (_bal(TBLOCK, address(this)) - before != amount) revert TransferFailed();
        pot += amount;
        emit Funded(msg.sender, amount, pot);
    }

    /* ================================================================ settle / expire */

    /// @notice ANYONE: the prize always goes to the spin's player, never the caller. The contract judges (faces, points) and pays
    ///         shareBpsFor(points) of the pot as it is now.
    function settle(uint256 spinId) external nonReentrant returns (uint8 points, uint256 payout) {
        Spin storage s = spins[spinId];
        if (s.status != Status.Pending) revert NotPending();
        uint256 t = s.targetBlock;
        if (block.number <= t + (REELS - 1)) revert TooEarly();
        if (block.number > t + SETTLE_WINDOW) revert TooLate();
        (bool lu, bytes32[3] memory h) = _hashes(t);
        if (!lu) revert HashUnavailable();
        return _settle(spinId, s, h);
    }

    /// @notice many spins by anyone, in the order given; a spin that cannot be settled now (not pending, too early, out of its
    ///         window, a hash unreadable) is SKIPPED, never a revert of the batch. Returns the number settled.
    function settleMany(uint256[] calldata ids) external nonReentrant returns (uint256 done) {
        for (uint256 i = 0; i < ids.length; i++) {
            Spin storage s = spins[ids[i]];
            if (s.status != Status.Pending) continue;
            uint256 t = s.targetBlock;
            // too early needs no check of its own: hashOf(n) is 0 for n >= block.number, so the unreadable-hash skip below skips it
            if (block.number > t + SETTLE_WINDOW) continue;
            (bool lu, bytes32[3] memory h) = _hashes(t);
            if (!lu) continue;
            _settle(ids[i], s, h);
            done++;
        }
    }

    /// @dev the prize is a SHARE of the pot as it is NOW: never more than the pot holds, never all of it
    function _settle(uint256 spinId, Spin storage s, bytes32[3] memory h) internal returns (uint8 points, uint256 payout) {
        uint8[5][3] memory f = facesOf(h, spinId);
        points = pointsFor(f);
        payout = pot * shareBpsFor(points) / BPS;
        address player = s.player;
        s.status = Status.Settled;
        pot -= payout;
        uint256 total = pointsOf[player] + points;
        pointsOf[player] = total;
        wonOf[player] += payout;
        if (payout != 0) _push(player, payout);
        emit Settled(spinId, player, h, f, points, payout, pot, total);
    }

    /// @notice marks LOST a spin nobody can settle any more (past target + SETTLE_WINDOW), by anyone. No funds move:
    ///         its pot share is already in the pot. Optional: a spin out of its window is lost without this call.
    function expire(uint256 spinId) external {
        Spin storage s = spins[spinId];
        if (s.status != Status.Pending) revert NotPending();
        if (block.number <= uint256(s.targetBlock) + SETTLE_WINDOW) revert StillSettleable();
        s.status = Status.Expired;
        emit Expired(spinId, s.player);
    }

    /// @notice review M-1b: ANYONE sends the whole pot to DEST, only after SWEEP_IDLE with no paid spin AND once the last spin's
    ///         window has passed (no spin can be settled any more). A later paid spin starts a new pot.
    function sweep() external nonReentrant returns (uint256 amount) {
        if (block.timestamp < lastPaidAt + SWEEP_IDLE || block.number <= lastTarget + SETTLE_WINDOW) revert NotIdle();
        amount = pot;
        if (amount == 0) revert ZeroAmount();
        pot = 0;
        uint256 destBefore = _bal(TBLOCK, DEST);
        _push(DEST, amount);
        if (_bal(TBLOCK, DEST) - destBefore != amount) revert TransferFailed();
        emit Swept(amount, msg.sender);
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

    /// @notice the share of the pot (bps) that `points` points win
    function shareBpsFor(uint8 points) public view returns (uint256) {
        // points > 15 shifts past the 256-bit word: 0
        return uint16(SHARE_TABLE >> (16 * uint256(points)));
    }

    /// @notice the whole share table, index = points
    function shareTable() external view returns (uint16[16] memory t) {
        for (uint256 k = 0; k <= MAX_POINTS; k++) t[k] = uint16(SHARE_TABLE >> (16 * k));
    }

    /// @notice what `points` would win if settled now (the pot may move before)
    function payoutFor(uint8 points) external view returns (uint256) {
        return pot * shareBpsFor(points) / BPS;
    }

    /// @notice the last block where settle(id) still passes; 0 if the spin is not pending
    function settleableUntil(uint256 spinId) external view returns (uint256) {
        Spin storage s = spins[spinId];
        if (s.status != Status.Pending) return 0;
        return uint256(s.targetBlock) + SETTLE_WINDOW;
    }

    /// @notice P(points = k) x 2^144, exact (k = 0..15; 14 points is impossible). The live BlockSlots constant, unchanged.
    function distribution() public pure returns (uint256[16] memory d) {
        d = [
            uint256(3428884117927507324050275432894715396096000),
            7648590723549578990455994844309854827315200,
            6527578137388332631356339452991262792089600,
            3030049636410835769954265030731900292956160,
            1128529664476547868524120755253584267837440,
            401588648281843774575246823645379643310080,
            104641623152789656691372415393799159676928,
            23993160804353638786393207996641284456448,
            5832161513820386403392592040574488412160,
            867871199805070864307501136160808239104,
            162423161940631315942110019698781323264,
            24911117832161626637073347965957963776,
            1647211231548846984445290325324333056,
            469003306555126851966644856318590976,
            0,
            3330897132957594620951642163380224
        ];
    }

    /// @notice the expected share of the pot one spin wins, x 2^144 x 10,000 (bps): sum_k P(k) x shareBps[k]
    function expectedShareNumerator() public view returns (uint256 s) {
        uint256[16] memory d = distribution();
        for (uint256 k = 0; k <= MAX_POINTS; k++) s += d[k] * shareBpsFor(uint8(k));
    }

    /// @notice what one spin wins on average if settled now, TBLOCK raw rounded down: pot x expected share
    function expectedPayout() external view returns (uint256) {
        return pot * expectedShareNumerator() / (DIST_DENOM * BPS);
    }

    /// @notice the seed of face `reel` of a spin: keccak256(abi.encode(blockHash, spinId, reel)), blockHash = that of block target + reel
    function seedOf(bytes32 blockHash, uint256 spinId, uint256 reel) public pure returns (bytes32) {
        return keccak256(abi.encode(blockHash, spinId, reel));
    }

    /// @notice the three faces of a spin: face r on the hash of ITS block (blockHashes[r] = blockhash(targetBlock + r))
    function facesOf(bytes32[3] memory blockHashes, uint256 spinId) public pure returns (uint8[5][3] memory f) {
        for (uint256 r = 0; r < REELS; r++) f[r] = faceOf(seedOf(blockHashes[r], spinId, r));
    }

    /// @notice per trait: three equal faces = 3 points, two = 1 point
    function pointsFor(uint8[5][3] memory f) public pure returns (uint8 p) {
        for (uint256 i = 0; i < TRAITS; i++) {
            uint8 a = f[0][i];
            uint8 b = f[1][i];
            uint8 c = f[2][i];
            if (a == b && b == c) p += 3;
            else if (a == b || b == c || a == c) p += 1;
        }
    }

    /// @notice the face of a hash, EXACTLY as BlockRolls.faceOf (face-du-jour.js faceRevelee): [colorBand, orbit, facet, material, ornament]
    function faceOf(bytes32 h) public pure returns (uint8[5] memory face) {
        bytes32 k = keccak256(_hexAddress(bytes20(h)));
        uint256 teinte = (uint256(uint8(k[0])) * 256 + uint8(k[1])) % 361;
        face[0] = uint8(((teinte + 30) % 360) / 60);
        face[1] = uint8(k[6]) % ORBITS;
        face[2] = uint8(k[7]) % FACETS;
        face[3] = uint8(k[8]) % MATERIALS;
        face[4] = uint8(k[9]) % ORNAMENTS;
    }

    /* ================================================================ internal */

    /// @dev the three hashes: hashOf(t), hashOf(t + 1), hashOf(t + 2); false if one is unreadable (0)
    function _hashes(uint256 t) internal view returns (bool lu, bytes32[3] memory h) {
        for (uint256 r = 0; r < REELS; r++) {
            h[r] = hashOf(t + r);
            if (h[r] == bytes32(0)) return (false, h);
        }
        lu = true;
    }

    /// @dev "0x" + 40 lowercase hex characters (42 ASCII bytes)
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
