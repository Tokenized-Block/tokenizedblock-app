// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Review proof, kept as a regression (2026-11-19): BlockRollsV3 in the REAL TBlockVaultV3 reserved slot 0 (code hash pinned, armGame, ARM_DELAY, START), paid through the
/// REAL router, REAL hearts, lock, TBLOCK and USDC on the base-anvil fork. Forge-only impersonation; nothing is sent.
/// The vault source is vendored (test/v3vault/TBlockVaultV3.sol, a copy from claude/vault-v3-phase1).
///   ~/.foundry/bin/base-forge test --match-contract BlockRollsV3RealVaultFork --fork-url http://127.0.0.1:9562 -vv

import "forge-std/Test.sol";
import {BlockRollsV3} from "../src/BlockRollsV3.sol";
import {TBlockVaultV3} from "./v3vault/TBlockVaultV3.sol";

interface IE20 {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
interface ILockR { function lock(uint256 amount, uint256 unlockAt) external; function activeLockedOf(address) external view returns (uint256); }
interface ILikesR {
    function GENESIS() external view returns (uint64);
    function EPOCH() external view returns (uint64);
    function currentEpoch() external view returns (uint256);
    function epochEnd(uint256 e) external view returns (uint256);
    function minHold() external view returns (uint256);
    function price() external view returns (uint256);
    function priceSetAt() external view returns (uint256);
    function keeper() external view returns (address);
    function setPrice(uint256 p) external;
}
interface IRouterR {
    function minOutFloor(uint256 usdcSpend) external view returns (uint256);
    function pay(address game, uint256 usdcIn, uint256 minTblockOut, uint256 deadline, bytes calldata data) external returns (uint256);
}
interface IV2R {
    function TBLOCK() external view returns (address);
    function LOCK() external view returns (address);
    function CONTEST() external view returns (address);
    function DEV() external view returns (address);
    function DEV2() external view returns (address);
    function REWARD_BPS() external view returns (uint256);
    function TOP_BPS() external view returns (uint256);
    function REBATE_BPS() external view returns (uint256);
    function MAX_EPOCH_BUDGET() external view returns (uint256);
    function CLAIM_WINDOW() external view returns (uint256);
    function MAX_FEED_PER_CALL() external view returns (uint256);
    function FEED_COOLDOWN() external view returns (uint256);
}

/// @dev a listed router game at deploy (the vault's ROUTER comes from its listed router games; armGame of a router slot needs it)
contract ListedRouterGameStubR {
    address public VAULT; address public TBLOCK; address public ROUTER;
    constructor(address v, address t, address r) { VAULT = v; TBLOCK = t; ROUTER = r; }
}

contract BlockRollsV3RealVaultFork is Test {
    address constant V2 = 0x6C8075f4eA3bd37511574b47229d5242CD1eAfC0;
    address constant LIKES = 0xbDaa207c1C537DEe23Bc1Dc89fec9d204BB45FE1;
    address constant ROUTER = 0xabA069245e99a6fE0c0C1C1B4B952F41bB0c146E;
    address constant TBLOCK = 0xB200000000000000000000BA9BF8330307f8830E;
    address constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address constant PM = 0x498581fF718922c3f8e6A244956aF099B2652b2b;
    uint256 constant ROLL = 500_000;
    uint256 constant PASS = 10_000_000;

    TBlockVaultV3 V; BlockRollsV3 game; address LOCK; uint256 START;
    address payer = address(0x7E57_0101);
    address payer2 = address(0x7E57_0102);

    function _addr(uint256 nonce) internal view returns (address) { return vm.computeCreateAddress(address(this), nonce); }

    function _cfg(address dest) internal pure returns (BlockRollsV3.Config memory) {
        return BlockRollsV3.Config({router: ROUTER, devWallet: address(0xDE7DE7), dest: dest, expectedTblock: TBLOCK,
            expectedUsdc: USDC, rollPrice: ROLL, passPrice: PASS, passRolls: 30, passWindow: 1 days, devBps: 1000, potShareBps: 5000,
            prize5Bps: 5000, prize4Bps: 1000, prize3Bps: 200, prize2Bps: 20, minScore: 2});
    }

    function setUp() public {
        IV2R v2 = IV2R(V2);
        LOCK = v2.LOCK();
        ILikesR L = ILikesR(LIKES);
        START = L.currentEpoch() + 1;
        uint256 n0 = vm.getNonce(address(this));
        address pv = _addr(n0 + 1);      // the vault
        address pg = _addr(n0 + 2);      // the rolls game (reserved slot 0, router kind)

        /* the code hash of slot 0: a DRY RUN of the exact deploy (same address, same Config), read, then thrown away */
        uint256 snap = vm.snapshotState();
        vm.setNonce(address(this), uint64(n0 + 2));
        BlockRollsV3 dry = new BlockRollsV3(_cfg(pv));
        assertEq(address(dry), pg);
        bytes32 h0 = address(dry).codehash;
        vm.revertToState(snap);
        assertEq(vm.getNonce(address(this)), n0);

        _deployVault(pv, pg, h0);
        _fundAndGo();
    }

    function _deployVault(address pv, address pg, bytes32 h0) internal {
        IV2R v2 = IV2R(V2);
        ListedRouterGameStubR stub = new ListedRouterGameStubR(pv, TBLOCK, ROUTER);
        address[] memory rg = new address[](1); rg[0] = address(stub);
        address[] memory dg = new address[](0);
        TBlockVaultV3.Config memory c = TBlockVaultV3.Config({ tblock: TBLOCK, likes: LIKES, contest: v2.CONTEST(), lock: LOCK,
            rewardBps: v2.REWARD_BPS(), topBps: v2.TOP_BPS(), rebateBps: v2.REBATE_BPS(), maxEpochBudget: v2.MAX_EPOCH_BUDGET(),
            claimWindow: v2.CLAIM_WINDOW(), maxFeedPerCall: v2.MAX_FEED_PER_CALL(), feedCooldown: v2.FEED_COOLDOWN(),
            dev: v2.DEV(), dev2: v2.DEV2(), prevVault: V2, startEpoch: START,
            reserved0: pg, reserved0Direct: false, reserved1: address(0x5107), reserved1Direct: true,
            reserved0CodeHash: h0, reserved1CodeHash: keccak256("slot 1") });
        V = new TBlockVaultV3(c, rg, dg);
        assertEq(address(V), pv);
        game = new BlockRollsV3(_cfg(pv));
        assertEq(address(game), pg);
        assertEq(address(game).codehash, h0, "the real deploy has the dry-run hash");
        emit log_named_bytes32("slot 0 code hash", h0);
        assertFalse(game.wired(), "not wired before armGame");
        V.armGame(0);
        assertFalse(game.wired(), "not wired during ARM_DELAY / before START");
    }

    function _fundAndGo() internal {
        ILikesR L = ILikesR(LIKES);
        uint256 need = L.minHold();
        address[2] memory ps = [payer, payer2];
        for (uint256 i; i < 2; i++) {
            vm.startPrank(PM);
            IE20(TBLOCK).transfer(ps[i], need * 2);
            IE20(USDC).transfer(ps[i], 100e6);
            vm.stopPrank();
            vm.startPrank(ps[i]);
            IE20(TBLOCK).approve(LOCK, type(uint256).max);
            ILockR(LOCK).lock(need * 105 / 100, block.timestamp + 90 days);
            IE20(USDC).approve(ROUTER, type(uint256).max);
            vm.stopPrank();
        }
        /* to START and past ARM_DELAY, then the keeper refreshes the stored price (same value) */
        uint256 startAt = L.epochEnd(START) - L.EPOCH();
        uint256 t = startAt > block.timestamp + 7 days ? startAt : block.timestamp + 7 days;
        vm.warp(t + 1 hours);
        assertEq(L.currentEpoch(), START);
        { address k = L.keeper(); uint256 pr = L.price(); vm.prank(k); L.setPrice(pr); }
        assertTrue(game.wired(), "wired once the slot is active in START");
    }

    function _roll(address who) internal returns (uint256) {
        uint256 f = IRouterR(ROUTER).minOutFloor(ROLL - ROLL / 10);
        address port = game.ROLL_PORT();
        vm.prank(who);
        return IRouterR(ROUTER).pay(port, ROLL, f, block.timestamp + 600, abi.encode([uint8(1), 2, 3, 4, 5]));
    }

    function _pass(address who) internal returns (uint256) {
        uint256 f = IRouterR(ROUTER).minOutFloor(PASS - PASS / 10);
        address port = game.PASS_PORT();
        vm.prank(who);
        return IRouterR(ROUTER).pay(port, PASS, f, block.timestamp + 600, "");
    }

    /// the first roll of the week (3 fresh slots in the vault: player, total, top) is recorded through the 100k PLAY_GAS cap
    function test_fork_real_vault_records_roll_and_pass() public {
        assertEq(V.gameTotalIn(START), 0);
        uint256 out = _roll(payer);
        uint256 rec = game.playFor(ROLL, out);
        assertGt(rec, 0);
        assertEq(V.gamePlayIn(START, payer), rec, "roll recorded in the REAL vault (first play of the week, new top)");
        assertEq(V.gameTopOf(START), payer);
        uint256 out2 = _pass(payer2);
        uint256 rec2 = game.playFor(PASS, out2);
        assertEq(V.gamePlayIn(START, payer2), rec2, "pass recorded (new player, new top)");
        assertEq(V.gameTopOf(START), payer2);
        emit log_named_uint("roll: TBLOCK bought", out);
        emit log_named_uint("roll: play recorded", rec);
        emit log_named_uint("pass: TBLOCK bought", out2);
        emit log_named_uint("pass: play recorded", rec2);
    }

    /// recordPlay measured from the game's address, every account cold, first play of the week + new player + new top
    function test_fork_recordPlay_gas_cold_worst_case() public {
        vm.cool(address(V)); vm.cool(LIKES); vm.cool(LOCK);
        vm.prank(address(game));
        uint256 g = gasleft();
        V.recordPlay(payer, 1e18);
        uint256 used = g - gasleft();
        emit log_named_uint("recordPlay gas, cold, first of week (incl. call overhead)", used);
        assertEq(V.gamePlayIn(START, payer), 1e18);
        vm.cool(address(V)); vm.cool(LIKES); vm.cool(LOCK);
        vm.prank(address(game));
        g = gasleft();
        V.recordPlay(payer2, 2e18);
        uint256 used2 = g - gasleft();
        emit log_named_uint("recordPlay gas, cold, new player takes the top", used2);
        assertLt(used, 100_000); assertLt(used2, 100_000);
    }

    /// whole pay() gas, to size the wallet estimate
    function test_fork_pay_gas() public {
        uint256 g = gasleft(); _roll(payer); emit log_named_uint("pay(roll) gas, first of week", g - gasleft());
        g = gasleft(); _roll(payer); emit log_named_uint("pay(roll) gas, second", g - gasleft());
        g = gasleft(); _pass(payer2); emit log_named_uint("pay(pass) gas", g - gasleft());
    }

    /// review F3 (fixed): a stale hearts price on the REAL vault REFUSES the payment (StalePrice); nothing is taken, nothing recorded
    function test_fork_stale_price_refuses_the_payment() public {
        vm.warp(ILikesR(LIKES).priceSetAt() + 6 hours + 1);
        assertTrue(game.wired());
        assertEq(game.playCap(ROLL), 0, "stale: cap 0");
        uint256 u0 = IE20(USDC).balanceOf(payer);
        uint256 f = IRouterR(ROUTER).minOutFloor(ROLL - ROLL / 10);
        address port = game.ROLL_PORT();
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.StalePrice.selector);
        IRouterR(ROUTER).pay(port, ROLL, f, block.timestamp + 600, abi.encode([uint8(1), 2, 3, 4, 5]));
        assertEq(IE20(USDC).balanceOf(payer), u0, "nothing taken");
        assertEq(V.gamePlayIn(ILikesR(LIKES).currentEpoch(), payer), 0, "nothing recorded");
    }

    /// review F2 (fixed): on the real chain the EIP-2935 contract serves hashes up to 8191 blocks back (forge's own fork state has
    /// the node's history ring as of the fork block; blocks forge rolls past it are not written there)
    function test_fork_history_contract_serves_old_hashes() public view {
        uint256 t = block.number - 5000;
        bytes32 h = game.hashOf(t);
        assertTrue(h != bytes32(0), "a 5,000-block-old hash is served");
        // equality with the node's own block hashes was checked with eth_call vs eth_getBlockByNumber (300, 8000, 8191 back)
        assertEq(game.hashOf(block.number - 8192), bytes32(0), "beyond the ring: nothing");
    }
    /// the smallest gas cap under which the cold, first-of-week recordPlay still stores (binary search, state reverted each try)
    function test_fork_recordPlay_min_cap_cold() public {
        uint256 lo = 20_000; uint256 hi = 100_000;
        while (lo < hi) {
            uint256 mid = (lo + hi) / 2;
            uint256 s = vm.snapshotState();
            vm.cool(address(V)); vm.cool(LIKES); vm.cool(LOCK);
            vm.prank(address(game));
            (bool ok,) = address(V).call{gas: mid}(abi.encodeWithSelector(TBlockVaultV3.recordPlay.selector, payer, 1e18));
            bool stored = ok && V.gamePlayIn(START, payer) == 1e18;
            vm.revertToState(s);
            if (stored) hi = mid; else lo = mid + 1;
        }
        emit log_named_uint("min gas the cold first-of-week recordPlay needs (callee)", lo);
        assertLt(lo, 100_000);
    }
}
