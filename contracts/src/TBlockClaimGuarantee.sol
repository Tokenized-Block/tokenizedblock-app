// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// the views this contract reads from TBlockVaultV2 (the holders vault V, deployed 0x6c80...afc0)
interface IVaultV2Read {
    function LIKES() external view returns (address);
    function LOCK() external view returns (address);
    function TBLOCK() external view returns (address);
    function TOP_BPS() external view returns (uint256);
    function REBATE_BPS() external view returns (uint256);
    function CLAIM_WINDOW() external view returns (uint256);
    function MIN_COMMIT() external view returns (uint256);
    function MAX_FACTOR() external view returns (uint256);
    function TIME_BONUS() external view returns (uint256);
    function TIME_FULL() external view returns (uint256);
    function epochs(uint256 e) external view returns (uint256 budget, uint256 paid, uint64 closedAt, bool closed, bool released);
    function claimed(uint256 e, address a) external view returns (bool);
    function playOf(uint256 e, address a) external view returns (uint256);
    function totalPlayIn(uint256 e) external view returns (uint256);
    function needFor(uint256 e) external view returns (uint256);
    function minHoldAt(uint256 e) external view returns (uint256);
    function amountBonusAt(uint256 locked, uint256 need) external view returns (uint256);
}
interface ILikesRead {
    function minHold() external view returns (uint256);
    function currentEpoch() external view returns (uint256);
    function epochEnd(uint256 e) external view returns (uint256);
    function topOf(uint256 e) external view returns (address);
}
interface ILockRead {
    function activeLockedOf(address a) external view returns (uint256);
    function unlockAtOf(address a) external view returns (uint256);
}

/// @title TBlockClaimGuarantee - the holders vault's price guarantee (Phil 2026-11-18)
/// @notice WHY. Vault V pays a week's players only if, at the claim, they lock at least V.needFor(e) TBLOCK: $15 at the price of the
///         week's CLOSE (or lower). Week 0 (closed 2026-11-18): a player locked 3,000,000 TBLOCK and played 940,979 while $15 was less
///         than that; the price fell ~9 % before the close, the need became 3,281,095 and his claim was refused. Phil: "when a user is
///         eligible, guarantee the claim even if the price moves; a status renewed at the start of every week".
/// RULE. In the first PHOTO_WINDOW of week e anyone (a keeper) calls photo(e): it stores weekNeed[e], the $15 need in TBLOCK at the
///         week's START (LIKES.minHold(), floored at PHOTO_FLOOR_BPS of the previous week's close need, review F4: a stolen keeper key
///         cannot make the week's need tiny). What is fixed is a NEED, not a player: the guarantee checks, at its claim, that the player
///         still locks at least min(weekNeed[e], V.needFor(e)) TBLOCK - a COUNT of tokens, so a price fall cannot take it away.
/// ONLY THE PRICE'S VICTIMS (review F2/F3). It pays a player of week e only if V would have refused him at the close price:
///         locked < V.minHoldAt(e). A player who could claim in V but did not (forgot, or waited for a better tier here) gets nothing.
/// NO DOUBLE PAY. This contract never changes V and pays only AFTER V's own claim window of week e has ended (V.claim then reverts
///         WindowClosed for ever), only to a player V did not pay (V.claimed false), once. Per week it pays at most what V reserved and
///         did not pay (budget - V.paid - paid here) AND what was funded FOR THAT WEEK (review F1: no shared first-come pot).
/// SAME ARITHMETIC AS V. owed() is V.owed() with the guaranteed need: the play share capped at spent x REBATE_BPS, then x lockFactor /
///         MAX_FACTOR; the week's top (LIKES.topOf) gets the top bonus the same way. Every constant is read from V at deploy.
/// FUNDS. fund(e, amount) pulls TBLOCK FOR week e (anyone; in practice the devs, with what V's 7-day public rescue gave back). A claim
///         larger than the week's funds reverts NotFunded and can be made again later, inside the window. After the window, expire(e)
///         (anyone) frees what week e did not pay. returnToVault (anyone) sends ONLY the part committed to no week, and ONLY to V.
///         No owner, no admin, no upgrade.
contract TBlockClaimGuarantee {
    uint256 public constant BPS = 10_000;
    uint256 public constant PHOTO_WINDOW = 1 days;        // photo(e) only in the first day of week e
    uint256 public constant GUARANTEE_WINDOW = 28 days;   // a week's guarantee can be claimed this long after V's window ends
    uint256 public constant PHOTO_FLOOR_BPS = 8_000;      // a photo is never below 80 % of the previous week's close need

    address public immutable VAULT;
    address public immutable LIKES;
    address public immutable LOCK;
    address public immutable TBLOCK;
    uint256 public immutable TOP_BPS;
    uint256 public immutable REBATE_BPS;
    uint256 public immutable V_CLAIM_WINDOW;
    uint256 public immutable MIN_COMMIT;
    uint256 public immutable MAX_FACTOR;
    uint256 public immutable TIME_BONUS;
    uint256 public immutable TIME_FULL;

    /// @notice the $15 need in TBLOCK photographed at the start of week e (0 = no photo: no guarantee for that week)
    mapping(uint256 => uint256) public weekNeed;
    /// @notice TBLOCK funded for week e, and paid for week e
    mapping(uint256 => uint256) public fundedIn;
    mapping(uint256 => uint256) public paidIn;
    mapping(uint256 => bool) public expired;
    mapping(uint256 => mapping(address => bool)) public claimed;
    /// @notice TBLOCK held for open weeks (funded - paid, until expire): never returned to V while committed
    uint256 public committed;
    uint256 private _lock = 1;

    event Photographed(uint256 indexed epoch, uint256 need);
    event Funded(uint256 indexed epoch, address indexed by, uint256 amount);
    event GuaranteeClaimed(uint256 indexed epoch, address indexed player, uint256 share, uint256 topBonus);
    event Expired(uint256 indexed epoch, uint256 freed);
    event ReturnedToVault(address indexed by, uint256 amount);

    error BadParams();
    error Locked();
    error NotThisWeek(uint256 current);
    error PhotoClosed(uint256 closedAt);
    error AlreadyPhotographed(uint256 need);
    error NoPhoto();
    error VaultNotClosed();
    error TooEarly(uint256 opensAt);
    error WindowClosed(uint256 closedAt);
    error WindowOpen(uint256 closesAt);
    error AlreadyClaimed();
    error AlreadyExpired();
    error PaidByVault();
    error VaultWouldPay(uint256 locked, uint256 closeNeed);
    error HoldTooLow(uint256 locked, uint256 need);
    error NotCommitted(uint256 unlockAt, uint256 needed);
    error NothingToClaim();
    error NotFunded(uint256 funded, uint256 owed);
    error TooMuch(uint256 unassigned);
    error TransferFailed();

    modifier lock() {
        if (_lock != 1) revert Locked();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(address vault) {
        if (vault == address(0) || vault.code.length == 0) revert BadParams();
        IVaultV2Read V = IVaultV2Read(vault);
        VAULT = vault;
        LIKES = V.LIKES(); LOCK = V.LOCK(); TBLOCK = V.TBLOCK();
        TOP_BPS = V.TOP_BPS(); REBATE_BPS = V.REBATE_BPS(); V_CLAIM_WINDOW = V.CLAIM_WINDOW(); MIN_COMMIT = V.MIN_COMMIT();
        MAX_FACTOR = V.MAX_FACTOR(); TIME_BONUS = V.TIME_BONUS(); TIME_FULL = V.TIME_FULL();
        if (LIKES == address(0) || LOCK == address(0) || TBLOCK == address(0)) revert BadParams();
        if (MAX_FACTOR <= BPS || V_CLAIM_WINDOW == 0) revert BadParams();
    }

    // ------------------------------------------------------------------ the week-start photo

    /// @notice the start of week e, from LIKES' own clock (epochEnd(e) - length of a week)
    function epochStart(uint256 e) public view returns (uint256) {
        ILikesRead L = ILikesRead(LIKES);
        uint256 end = L.epochEnd(e);
        return end - (L.epochEnd(e + 1) - end);
    }

    /// @notice anyone, in the first PHOTO_WINDOW of the CURRENT week: stores the $15 need of that week, once
    function photo(uint256 e) external returns (uint256 need) {
        ILikesRead L = ILikesRead(LIKES);
        uint256 cur = L.currentEpoch();
        if (e != cur) revert NotThisWeek(cur);
        uint256 start = epochStart(e);
        if (block.timestamp < start) revert NotThisWeek(cur); // before LIKES' genesis epochAt() answers 0
        if (block.timestamp >= start + PHOTO_WINDOW) revert PhotoClosed(start + PHOTO_WINDOW);
        if (weekNeed[e] != 0) revert AlreadyPhotographed(weekNeed[e]);
        need = L.minHold();
        if (e > 0) {
            uint256 floor_ = IVaultV2Read(VAULT).minHoldAt(e - 1) * PHOTO_FLOOR_BPS / BPS;
            if (need < floor_) need = floor_;
        }
        if (need == 0) revert BadParams();
        weekNeed[e] = need;
        emit Photographed(e, need);
    }

    /// @notice the need the guarantee asks for week e: the lower of the week-start photo and V's own need (0 = no photo)
    function needOf(uint256 e) public view returns (uint256) {
        uint256 w = weekNeed[e];
        if (w == 0) return 0;
        uint256 v = IVaultV2Read(VAULT).needFor(e);
        return v != 0 && v < w ? v : w;
    }

    /// @notice when the guarantee of week e opens (V's claim window has ended) and closes; (0, 0) while V has not closed week e
    function windowOf(uint256 e) public view returns (uint256 opensAt, uint256 closesAt) {
        (,, uint64 closedAt, bool closed,) = IVaultV2Read(VAULT).epochs(e);
        if (!closed) return (0, 0);
        opensAt = uint256(closedAt) + V_CLAIM_WINDOW;
        closesAt = opensAt + GUARANTEE_WINDOW;
    }

    // ------------------------------------------------------------------ V's arithmetic, with the guaranteed need

    function lockFactorAt(address player, uint256 need) public view returns (uint256) {
        ILockRead K = ILockRead(LOCK);
        uint256 locked = K.activeLockedOf(player);
        if (need == 0 || locked < need) return 0;
        uint256 u = K.unlockAtOf(player);
        if (u < block.timestamp + MIN_COMMIT) return 0;
        uint256 left = u - block.timestamp;
        if (left > TIME_FULL) left = TIME_FULL;
        uint256 f = BPS + IVaultV2Read(VAULT).amountBonusAt(locked, need) + TIME_BONUS * left / TIME_FULL;
        return f > MAX_FACTOR ? MAX_FACTOR : f;
    }

    /// @notice what claim(e) would pay `player` now (0,0 if nothing), before the room and funding checks
    function owed(uint256 e, address player) public view returns (uint256 share, uint256 topBonus) {
        IVaultV2Read V = IVaultV2Read(VAULT);
        (uint256 budget,,, bool closed,) = V.epochs(e);
        if (!closed || budget == 0 || claimed[e][player] || V.claimed(e, player)) return (0, 0);
        if (ILockRead(LOCK).activeLockedOf(player) >= V.minHoldAt(e)) return (0, 0); // V would have paid him: not the price's victim
        uint256 spent = V.playOf(e, player);
        uint256 total = V.totalPlayIn(e);
        if (spent == 0 || total == 0) return (0, 0);
        uint256 f = lockFactorAt(player, needOf(e));
        if (f == 0) return (0, 0);
        uint256 cap = spent * REBATE_BPS / BPS;
        share = budget * (BPS - TOP_BPS) / BPS * spent / total;
        if (share > cap) share = cap;
        share = share * f / MAX_FACTOR;
        if (ILikesRead(LIKES).topOf(e) == player) {
            topBonus = budget * TOP_BPS / BPS;
            if (topBonus > cap) topBonus = cap;
            topBonus = topBonus * f / MAX_FACTOR;
        }
    }

    /// @notice what is left for week e: what V reserved, minus what V paid, minus what this contract paid
    function roomOf(uint256 e) public view returns (uint256) {
        (uint256 budget, uint256 vPaid,,,) = IVaultV2Read(VAULT).epochs(e);
        uint256 used = vPaid + paidIn[e];
        return budget > used ? budget - used : 0;
    }

    /// @notice TBLOCK held here and committed to no open week (what returnToVault may send back to V)
    function unassigned() public view returns (uint256) {
        uint256 b = _bal(address(this));
        return b > committed ? b - committed : 0;
    }

    // ------------------------------------------------------------------ funding, per week

    /// @notice pulls `amount` TBLOCK from the caller FOR week e (approve first). Only while week e can still be claimed.
    function fund(uint256 e, uint256 amount) external lock {
        if (amount == 0 || weekNeed[e] == 0 || expired[e]) revert BadParams();
        (, uint256 closesAt) = windowOf(e);
        if (closesAt != 0 && block.timestamp >= closesAt) revert WindowClosed(closesAt);
        uint256 before = _bal(address(this));
        (bool ok, bytes memory r) = TBLOCK.call(abi.encodeWithSelector(0x23b872dd, msg.sender, address(this), amount));
        if (!ok || (r.length != 0 && (r.length < 32 || !abi.decode(r, (bool))))) revert TransferFailed();
        if (_bal(address(this)) - before != amount) revert TransferFailed();
        fundedIn[e] += amount;
        committed += amount;
        emit Funded(e, msg.sender, amount);
    }

    // ------------------------------------------------------------------ the claim

    function claim(uint256 e) external lock returns (uint256 paid) {
        uint256 need = needOf(e);
        if (need == 0) revert NoPhoto();
        (uint256 opensAt, uint256 closesAt) = windowOf(e);
        if (opensAt == 0) revert VaultNotClosed();
        if (block.timestamp < opensAt) revert TooEarly(opensAt);
        if (block.timestamp >= closesAt) revert WindowClosed(closesAt);
        if (claimed[e][msg.sender]) revert AlreadyClaimed();
        if (IVaultV2Read(VAULT).claimed(e, msg.sender)) revert PaidByVault();
        uint256 locked = ILockRead(LOCK).activeLockedOf(msg.sender);
        uint256 closeNeed = IVaultV2Read(VAULT).minHoldAt(e);
        if (locked >= closeNeed) revert VaultWouldPay(locked, closeNeed);
        if (locked < need) revert HoldTooLow(locked, need);
        uint256 u = ILockRead(LOCK).unlockAtOf(msg.sender);
        if (u < block.timestamp + MIN_COMMIT) revert NotCommitted(u, block.timestamp + MIN_COMMIT);
        (uint256 share, uint256 bonus) = owed(e, msg.sender);
        paid = share + bonus;
        uint256 room = roomOf(e);
        if (paid > room) paid = room;
        if (paid == 0) revert NothingToClaim();
        uint256 left = fundedIn[e] - paidIn[e];
        if (left < paid) revert NotFunded(left, paid);
        claimed[e][msg.sender] = true;
        paidIn[e] += paid;
        committed -= paid;
        _send(msg.sender, paid);
        emit GuaranteeClaimed(e, msg.sender, share, bonus);
    }

    // ------------------------------------------------------------------ after the window; funds go back to V only

    /// @notice anyone, once week e's guarantee window has closed: what week e was funded and did not pay is no longer committed
    function expire(uint256 e) external lock returns (uint256 freed) {
        if (expired[e]) revert AlreadyExpired();
        (uint256 opensAt, uint256 closesAt) = windowOf(e);
        if (opensAt == 0) revert VaultNotClosed();
        if (block.timestamp < closesAt) revert WindowOpen(closesAt);
        expired[e] = true;
        freed = fundedIn[e] - paidIn[e];
        committed -= freed;
        emit Expired(e, freed);
    }

    /// @notice anyone: sends to V (and nowhere else) up to the TBLOCK committed to no open week
    function returnToVault(uint256 amount) external lock {
        uint256 u = unassigned();
        if (amount == 0 || amount > u) revert TooMuch(u);
        _send(VAULT, amount);
        emit ReturnedToVault(msg.sender, amount);
    }

    // ------------------------------------------------------------------ token plumbing (V's)

    function _bal(address a) private view returns (uint256) {
        (bool ok, bytes memory r) = TBLOCK.staticcall(abi.encodeWithSelector(0x70a08231, a));
        if (!ok || r.length < 32) revert TransferFailed();
        return abi.decode(r, (uint256));
    }
    function _send(address to, uint256 a) private {
        uint256 before = _bal(to);
        (bool ok, bytes memory r) = TBLOCK.call(abi.encodeWithSelector(0xa9059cbb, to, a));
        if (!ok || (r.length != 0 && (r.length < 32 || !abi.decode(r, (bool))))) revert TransferFailed();
        if (_bal(to) - before != a) revert TransferFailed();
    }
}
