// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title FinaleMarketV2 - FinaleMarket with a CARRY-OVER (Phil 2026-11-19: "report"): when nobody backed the winner, the pot is not
///        refunded and not kept by the house: after the challenge window it rolls into the next season's pot. Everything else is v1.
///   - roll(r) is permissionless (the croupier calls it). A posted round with nobody on the winner rolls its WHOLE pot, only after the
///     challenge window (a false result can still be challenged and refunded before). A challenged or never-posted round refunds its
///     bettors' stakes as in v1 and rolls only the carry it RECEIVED (carryIn), so a carry is never refunded to the wrong people.
///   - security review 2026-11-19 (findings fixed here):
///     * a rolled amount ALWAYS waits in `carry` and joins a pot only at openSeason: it is public before the season's first bet, and no
///       caller picks which season receives it;
///     * the carry is released in TRANCHES (Phil 2026-11-19, "go burn + tranches"): the winners of a season take out of the carry at
///       most CARRY_RELEASE_BPS (25 %) of it AND at most CARRY_MULT x that season's OWN bets (paidPot); the rest rolls on after the
///       challenge window. A false result can cost at most a quarter of the carry at a time, publicly, season after season;
///     * the challenge bond is computed on the season's own bets, never on the carry, so a big carry never prices honest challengers out;
///     * a carry never stays stuck: when no season is opened for IDLE_SEASONS seasons (the game stopped, or no resolver), anyone
///       BURNS the waiting carry (sent to the dead address, like the TBLOCK buyback): nobody, the house and the croupier included,
///       gains by letting the game sleep (review 2: the vault was a path for a croupier who stops opening seasons).
///   - the fee is taken only when a pot pays winners (v1 rule), on what it pays out of (paidPot). No path sends a carry to anyone else.
/// v1 text follows.
/// @title FinaleMarket - "which colony is the LARGEST at the season's last block?" on the live Game of Life Block, paid in TBLOCK.
/// @notice Phil 2026-11-18: a second prediction market next to CrownMarket, with its OWN pot ("fait 2 pools distinctes"). Same money
///         rules as CrownMarket (pari-mutuel, fee to the vault, posted result + challenge, refunds), audited code reused line for line.
///         Only the CLOCK differs:
///   - a ROUND IS A SEASON. Seasons are not fixed windows on chain (the server starts the next season at the head it reads, measured
///     gaps 108,076 and 108,056 blocks for 108,000-block seasons), so the RESOLVER (the croupier: the server's gas-only keeper) OPENS
///     each season with its first block `de`. The id of the round is `de`; its last block is de + SEASON_BLOCKS - 1 (life-live.js: end =
///     de + seasonBlocks, last block read = end - 1).
///   - openSeason is bounded so the croupier cannot rewrite the calendar: `de` is in the past by at most OPEN_GRACE blocks, and a season
///     cannot overlap the previous one (de >= lastDe + SEASON_BLOCKS). A season never opened takes no bet.
///   - BETS close CLOSE_BLOCKS before the last block (Phil: one hour), so nobody bets once the finale is almost readable.
///   - THE RESULT is the crown at the last block (the largest colony), posted with the world's final fingerprint (seasons.json finalHash),
///     replayable from the public journal. A season closed early (engine change) is never posted: it is refunded after RESOLVE_DEADLINE.
///   - The payout is fixed arithmetic in this code: nobody, the croupier included, chooses who gets what.
interface IERC20M {
    function transferFrom(address from, address to, uint256 v) external returns (bool);
    function transfer(address to, uint256 v) external returns (bool);
    function balanceOf(address a) external view returns (uint256);
}
interface IPriceM { function price() external view returns (uint256); function priceSetAt() external view returns (uint256); }

contract FinaleMarketV2 {
    uint256 internal constant BPS = 10_000;
    address public immutable TBLOCK;
    address public immutable VAULT;
    address public immutable LIKES;              // price source
    address public immutable DEV;
    address public immutable DEV2;
    uint256 public immutable SEASON_BLOCKS;
    uint256 public immutable CLOSE_BLOCKS;      // bets close this many blocks before the last block
    uint256 public immutable OPEN_GRACE;        // the croupier opens a season at most this many blocks after its first block
    uint256 public immutable RESOLVE_DEADLINE;   // blocks after a round's end to post a result
    uint256 public immutable CHALLENGE_BLOCKS;   // blocks after a result during which it can be challenged
    uint256 public immutable FEE_BPS;            // <= 1,000 (10 %)
    uint256 public immutable MIN_BET_USD_E18;
    uint256 public immutable CHALLENGE_BOND_USD_E18;
    uint256 public immutable MAX_PRICE_AGE;
    uint256 public constant CHALLENGE_BOND_BPS = 1_000;   // 10 % of the pot
    mapping(uint256 => address) public challengerOf;
    uint256 public constant RESOLVER_DELAY = 2 days;

    address public resolver;
    address public pendingResolver;
    uint256 public pendingResolverAt;
    bool public resolverRenounced;
    uint256 public lastDe;                      // the last season opened (its first block)
    mapping(uint256 => bool) public opened;

    enum State { Open, Posted, Challenged }
    struct Round { uint256 pot; State state; address winner; bytes32 worldHash; uint256 postedAt; uint256 onWinner; }
    mapping(uint256 => Round) public rounds;
    mapping(uint256 => mapping(address => uint256)) public stakeOn;                         // round => block => total stake
    mapping(uint256 => mapping(address => mapping(address => uint256))) public stakeOf;     // round => bettor => block => stake
    mapping(uint256 => mapping(address => uint256)) public totalOf;                         // round => bettor => all its stakes
    mapping(uint256 => mapping(address => bool)) public claimed;
    uint256 private _lock = 1;
    uint256 public carry;                                         // rolled TBLOCK waiting for the next season opened
    mapping(uint256 => uint256) public carryIn;                   // round => carry it received (part of its pot)
    mapping(uint256 => bool) public rolled;                       // round => its rollable amount has rolled
    uint256 public constant CARRY_MULT = 10;                      // a season's winners take at most 10 x its own bets out of the carry
    uint256 public constant CARRY_RELEASE_BPS = 2_500;            // ... and at most 25 % of the carry it received
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    uint256 public constant IDLE_SEASONS = 8;                     // 8 seasons (2 days of 6 h, Phil 2026-11-19) without a season opened: the carry goes to the dead address
    uint256 public lastOpenAt = block.number;                     // block of the last openSeason (deployment at first)

    event SeasonOpened(uint256 indexed round, uint256 lastBlock, uint256 betsUntil);
    event Bet(uint256 indexed round, address indexed bettor, address indexed blockToken, uint256 tblock);
    event Posted(uint256 indexed round, address indexed winner, bytes32 worldHash, uint256 atBlock);
    event Challenged(uint256 indexed round, address indexed by, uint256 bond);
    event Claimed(uint256 indexed round, address indexed bettor, uint256 paid, bool refund);
    event FeePaid(uint256 indexed round, uint256 fee);
    event ResolverAnnounced(address next, uint256 at);
    event ResolverChanged(address next);
    event Rolled(uint256 indexed from, uint256 amount);                 /* waits in carry for the next season opened */
    event CarrySwept(uint256 amount);
    event CarriedIn(uint256 indexed round, uint256 amount);

    error BadParams(); error Closed(); error TooLow(uint256 due); error StalePrice(); error NotResolver(); error NotDev(); error TooEarly();
    error AlreadyPosted(); error NotPosted(); error ChallengeOver(); error NothingToClaim(); error Locked(); error Renounced(); error NotDelivered(); error NotOpened();

    modifier nonReentrant() { if (_lock != 1) revert Locked(); _lock = 2; _; _lock = 1; }

    struct Config {
        address tblock; address vault; address likes; address resolver; address dev; address dev2; uint256 seasonBlocks; uint256 closeBlocks; uint256 openGrace;
        uint256 resolveDeadline; uint256 challengeBlocks; uint256 feeBps; uint256 minBetUsdE18; uint256 challengeBondUsdE18; uint256 maxPriceAge;
    }
    constructor(Config memory c) {
        if (c.tblock == address(0) || c.vault == address(0) || c.likes == address(0) || c.resolver == address(0)) revert BadParams();
        if (c.dev == address(0) || c.dev2 == address(0) || c.dev == c.dev2 || c.resolver == c.dev || c.resolver == c.dev2) revert BadParams();
        if (c.seasonBlocks < 1_000 || c.closeBlocks == 0 || c.closeBlocks >= c.seasonBlocks || c.openGrace == 0 || c.openGrace >= c.seasonBlocks || c.resolveDeadline == 0 || c.challengeBlocks == 0 || c.feeBps > 1_000) revert BadParams();
        if (c.minBetUsdE18 == 0 || c.challengeBondUsdE18 == 0 || c.maxPriceAge == 0 || c.maxPriceAge > 2 days) revert BadParams();
        if (c.tblock.code.length == 0 || c.likes.code.length == 0) revert BadParams();
        TBLOCK = c.tblock; VAULT = c.vault; LIKES = c.likes; DEV = c.dev; DEV2 = c.dev2; SEASON_BLOCKS = c.seasonBlocks; CLOSE_BLOCKS = c.closeBlocks; OPEN_GRACE = c.openGrace;
        RESOLVE_DEADLINE = c.resolveDeadline; CHALLENGE_BLOCKS = c.challengeBlocks; FEE_BPS = c.feeBps; MIN_BET_USD_E18 = c.minBetUsdE18;
        CHALLENGE_BOND_USD_E18 = c.challengeBondUsdE18; MAX_PRICE_AGE = c.maxPriceAge; resolver = c.resolver;
    }

    /* ── clock ── */
    /// round r = the season whose first block is r
    function roundEnd(uint256 r) public view returns (uint256) { return r + SEASON_BLOCKS - 1; } /* the season's last block */
    function betsUntil(uint256 r) public view returns (uint256) { return r + SEASON_BLOCKS - CLOSE_BLOCKS; } /* first block refused */
    function openSeason(uint256 de) external {
        if (msg.sender != resolver) revert NotResolver();
        if (de > block.number || block.number - de > OPEN_GRACE || de == 0) revert BadParams();
        if (lastDe != 0 && de < lastDe + SEASON_BLOCKS) revert BadParams();
        lastDe = de; opened[de] = true; lastOpenAt = block.number;
        emit SeasonOpened(de, roundEnd(de), betsUntil(de));
        uint256 c0 = carry;
        if (c0 > 0) { carry = 0; rounds[de].pot += c0; carryIn[de] += c0; emit CarriedIn(de, c0); }
    }

    /* ── price ── */
    function tblockFor(uint256 usdE18) public view returns (uint256) {
        uint256 p = IPriceM(LIKES).price(); uint256 at = IPriceM(LIKES).priceSetAt();
        if (p == 0 || block.timestamp > at + MAX_PRICE_AGE) revert StalePrice();
        return (usdE18 * 1e18 + p - 1) / p;
    }
    function minBet() external view returns (uint256) { return tblockFor(MIN_BET_USD_E18); }
    /// the challenge bond of round r: max($ bond at the LAST stored price, even old; 10 % of the pot)
    function bondFor(uint256 r) public view returns (uint256) {
        uint256 p = IPriceM(LIKES).price(); if (p == 0) revert StalePrice();
        uint256 usd = (CHALLENGE_BOND_USD_E18 * 1e18 + p - 1) / p; uint256 part = ((rounds[r].pot - carryIn[r]) * CHALLENGE_BOND_BPS + BPS - 1) / BPS; /* own bets only */
        return usd > part ? usd : part;
    }

    /* ── betting ── */
    function bet(uint256 r, address blockToken, uint256 amount) external nonReentrant {
        if (blockToken == address(0)) revert BadParams();
        if (!opened[r]) revert NotOpened();
        if (block.number < r || block.number >= betsUntil(r)) revert Closed();
        uint256 due = tblockFor(MIN_BET_USD_E18);
        if (amount < due) revert TooLow(due);
        _pull(msg.sender, amount);
        Round storage R = rounds[r];
        R.pot += amount; stakeOn[r][blockToken] += amount; stakeOf[r][msg.sender][blockToken] += amount; totalOf[r][msg.sender] += amount;
        emit Bet(r, msg.sender, blockToken, amount);
    }

    /* ── result, challenge ── */
    function post(uint256 r, address winner, bytes32 worldHash) external {
        if (msg.sender != resolver) revert NotResolver();
        Round storage R = rounds[r];
        if (!opened[r]) revert NotOpened();
        if (R.state != State.Open || R.postedAt != 0) revert AlreadyPosted();
        uint256 end = roundEnd(r);
        if (block.number <= end) revert TooEarly();
        if (block.number > end + RESOLVE_DEADLINE) revert Closed();
        if (winner == address(0)) revert BadParams();
        R.state = State.Posted; R.winner = winner; R.worldHash = worldHash; R.postedAt = block.number; R.onWinner = stakeOn[r][winner];
        emit Posted(r, winner, worldHash, end);
    }
    function challenge(uint256 r) external nonReentrant {
        Round storage R = rounds[r];
        if (R.state != State.Posted) revert NotPosted();
        if (block.number > R.postedAt + CHALLENGE_BLOCKS) revert ChallengeOver();
        uint256 bond = bondFor(r);
        R.state = State.Challenged; challengerOf[r] = msg.sender;
        _pullTo(msg.sender, VAULT, bond);
        /* the challenger's own stakes are not refunded: they go to the vault now */
        uint256 own = totalOf[r][msg.sender];
        if (own > 0) { claimed[r][msg.sender] = true; _send(VAULT, own); }
        emit Challenged(r, msg.sender, bond);
    }

    /* ── what a bettor gets: refund of its stakes (challenged, or unresolved in time) or its share of the pot. v2: nobody on the
       winner is NOT a refund any more: that pot rolls (roll). ── */
    function refundable(uint256 r) public view returns (bool) {
        Round storage R = rounds[r];
        if (R.state == State.Challenged) return true;
        if (R.state == State.Open) return block.number > roundEnd(r) + RESOLVE_DEADLINE;
        return false;
    }

    /* ── the carry-over ── */
    function rollable(uint256 r) public view returns (uint256) {
        if (rolled[r]) return 0;
        Round storage R = rounds[r];
        if (R.state == State.Posted) { if (block.number <= R.postedAt + CHALLENGE_BLOCKS) return 0; return R.onWinner == 0 ? R.pot : R.pot - paidPot(r); }
        return refundable(r) ? carryIn[r] : 0;
    }
    function roll(uint256 r) external nonReentrant {
        uint256 amount = rollable(r);
        if (amount == 0) revert NothingToClaim();
        rolled[r] = true; carry += amount;
        emit Rolled(r, amount);
    }
    /// what a won season pays out of: its own bets + of the carry it received, at most 25 % of it and at most CARRY_MULT x its own bets
    function paidPot(uint256 r) public view returns (uint256) {
        uint256 c = carryIn[r]; uint256 own = rounds[r].pot - c; uint256 cap = own * CARRY_MULT; uint256 tranche = (c * CARRY_RELEASE_BPS) / BPS;
        if (tranche < cap) cap = tranche;
        return own + (c < cap ? c : cap);
    }
    function sweepCarry() external nonReentrant {
        uint256 c = carry;
        if (c == 0 || block.number <= lastOpenAt + IDLE_SEASONS * SEASON_BLOCKS) revert TooEarly();
        carry = 0; _send(DEAD, c); emit CarrySwept(c);
    }
    function payable_(uint256 r, address bettor) public view returns (uint256 amount, bool refund) {
        Round storage R = rounds[r];
        if (claimed[r][bettor]) return (0, false);
        if (refundable(r)) return (totalOf[r][bettor], true);
        if (R.state != State.Posted || block.number <= R.postedAt + CHALLENGE_BLOCKS) return (0, false);
        uint256 s = stakeOf[r][bettor][R.winner];
        if (s == 0) return (0, false);
        uint256 pp = paidPot(r); uint256 net = pp - (pp * FEE_BPS) / BPS;
        return ((net * s) / R.onWinner, false);
    }
    function claim(uint256 r) external nonReentrant {
        (uint256 amount, bool refund) = payable_(r, msg.sender);
        if (amount == 0) revert NothingToClaim();
        claimed[r][msg.sender] = true;
        if (!refund && !_feeSent[r]) { _feeSent[r] = true; uint256 fee = (paidPot(r) * FEE_BPS) / BPS; if (fee > 0) { _send(VAULT, fee); emit FeePaid(r, fee); } }
        _send(msg.sender, amount);
        emit Claimed(r, msg.sender, amount, refund);
    }
    mapping(uint256 => bool) private _feeSent;

    /* ── resolver replacement (hearts pattern): announced by DEV/DEV2, effective after RESOLVER_DELAY, renounceable ── */
    function announceResolver(address k) external {
        if (msg.sender != DEV && msg.sender != DEV2) revert NotDev();
        if (resolverRenounced) revert Renounced();
        if (k == address(0) || k == DEV || k == DEV2) revert BadParams();
        pendingResolver = k; pendingResolverAt = block.timestamp + RESOLVER_DELAY; emit ResolverAnnounced(k, pendingResolverAt);
    }
    function acceptResolver() external {
        if (pendingResolver == address(0) || block.timestamp < pendingResolverAt) revert TooEarly();
        resolver = pendingResolver; pendingResolver = address(0); emit ResolverChanged(resolver);
    }
    function renounceResolverChanges() external { if (msg.sender != DEV && msg.sender != DEV2) revert NotDev(); resolverRenounced = true; pendingResolver = address(0); }

    /* ── token moves, measured ── */
    function _pull(address from, uint256 v) private {
        uint256 b = IERC20M(TBLOCK).balanceOf(address(this));
        if (!IERC20M(TBLOCK).transferFrom(from, address(this), v)) revert NotDelivered();
        if (IERC20M(TBLOCK).balanceOf(address(this)) - b != v) revert NotDelivered();
    }
    function _pullTo(address from, address to, uint256 v) private {
        uint256 b = IERC20M(TBLOCK).balanceOf(to);
        if (!IERC20M(TBLOCK).transferFrom(from, to, v)) revert NotDelivered();
        if (IERC20M(TBLOCK).balanceOf(to) - b != v) revert NotDelivered();
    }
    function _send(address to, uint256 v) private { if (!IERC20M(TBLOCK).transfer(to, v)) revert NotDelivered(); }
}
