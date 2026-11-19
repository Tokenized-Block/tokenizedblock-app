// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// BlockSlotsV3 on a Base FORK through the REAL TblockPayRouter P (0xabA0…146E, economie-v2-pack-deploye.js), the REAL USDC, TBLOCK,
/// pools, hearts L, lock and contest, and a REAL TBlockVaultV3 deployed on the fork from the vault-v3 sources (test/vaultv3/
/// TBlockVaultV3.sol, a byte-identical copy of wt-vault-v3 contracts/src/TBlockVaultV3.sol at 39c58842, sha256 47d59461…c3c6), the
/// slots machine in its SECOND reserved slot: the slot's code hash is pinned at the vault's deploy, then the game lands at the
/// predicted address and armGame(1) accepts it. Forge only: impersonation (the v4 PoolManager to fund the payers, the hearts' keeper
/// to refresh its stored price) happens inside forge's fork state; nothing is signed or sent on mainnet; the anvil node is not written.
/// Run (from contracts/), against the shared base-anvil fork (B20 TBLOCK needs Base's precompiles):
///   ~/.foundry/bin/base-forge test --match-contract BlockSlotsV3Fork --fork-url http://127.0.0.1:9562 -vv
/// (or a fresh base-anvil --fork-url https://mainnet.base.org on a port of your own when the shared one does not answer)

import "forge-std/Test.sol";
import {BlockSlotsV3} from "../src/BlockSlotsV3.sol";
import {TBlockVaultV3} from "./vaultv3/TBlockVaultV3.sol";

interface IERC20SF {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
interface IRouterSF {
    function TBLOCK() external view returns (address);
    function USDC() external view returns (address);
    function minOutFloor(uint256 usdcSpend) external view returns (uint256);
    function pay(address game, uint256 usdcIn, uint256 minTblockOut, uint256 deadline, bytes calldata data) external returns (uint256);
}
interface ILikesSF {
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
interface ILockSF { function lock(uint256 amount, uint256 unlockAt) external; function activeLockedOf(address) external view returns (uint256); }
interface IV2SF {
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

/// @dev the vault needs at least one router game listed at deploy (it fixes the common ROUTER): a stand-in that only names things
contract RouterGameStubSF {
    address public VAULT; address public TBLOCK; address public ROUTER;
    constructor(address v, address t, address r) { VAULT = v; TBLOCK = t; ROUTER = r; }
}

contract BlockSlotsV3Fork is Test {
    /* copied from economie-v2-pack-deploye.js (V, L, P) and usage-onchain.js (POOL_MANAGER), as test/TBlockVaultV3.fork.t.sol */
    address constant V2 = 0x6C8075f4eA3bd37511574b47229d5242CD1eAfC0;
    address constant LIKES = 0xbDaa207c1C537DEe23Bc1Dc89fec9d204BB45FE1;
    address constant ROUTER = 0xabA069245e99a6fE0c0C1C1B4B952F41bB0c146E;
    address constant PM = 0x498581fF718922c3f8e6A244956aF099B2652b2b;
    uint256 constant WED_2026_12_02 = 1_796_169_600; // the vault V3 START week (D2)
    address constant DEV = address(0xDE7DE7);
    uint256 constant SPIN = 500_000;

    address TBLOCK; address USDC; address LOCK; uint256 START;
    TBlockVaultV3 V;
    BlockSlotsV3 game;
    bytes32 pinned;
    address payer = address(0x5107_0001);
    address funder = address(0x5107_0002);
    IERC20SF usdc;
    IERC20SF tb;

    function _next(uint256 k) internal view returns (address) { return vm.computeCreateAddress(address(this), vm.getNonce(address(this)) + k); }

    function _cfg(address dest) internal view returns (BlockSlotsV3.Config memory c) {
        c = BlockSlotsV3.Config({router: ROUTER, devWallet: DEV, dest: dest, expectedTblock: TBLOCK, expectedUsdc: USDC, spinPrice: SPIN,
            devBps: 1000, potShareBps: 5000,
            shareBps: [uint16(0), 0, 0, 50, 150, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 4000, 5000]});
    }

    function setUp() public {
        IV2SF v2 = IV2SF(V2);
        TBLOCK = v2.TBLOCK(); LOCK = v2.LOCK(); USDC = IRouterSF(ROUTER).USDC();
        usdc = IERC20SF(USDC); tb = IERC20SF(TBLOCK);
        assertEq(IRouterSF(ROUTER).TBLOCK(), TBLOCK, "the live router buys the vault's TBLOCK");
        ILikesSF L = ILikesSF(LIKES);
        START = (WED_2026_12_02 - L.GENESIS()) / L.EPOCH();
        assertEq(L.epochEnd(START) - L.EPOCH(), WED_2026_12_02, "START begins 2026-12-02 00:00 UTC");

        /* the deploy order this test proves: (0) a router game listed at deploy, (1) a PROBE slots game with DEST = the predicted vault,
           whose code hash is the one to pin, (2) the vault, slot 1 = the predicted slots address + that hash, (3) the slots game itself */
        address pv = _next(2);
        RouterGameStubSF stub = new RouterGameStubSF(pv, TBLOCK, ROUTER);
        BlockSlotsV3 probe = new BlockSlotsV3(_cfg(pv));
        pinned = address(probe).codehash;
        address slot1 = _next(1);
        address slot0 = address(0x5107_5107); // slot 0 is another phase's: an address nothing is deployed to here
        address[] memory rg = new address[](1); rg[0] = address(stub);
        address[] memory dg = new address[](0);
        TBlockVaultV3.Config memory c = TBlockVaultV3.Config({ tblock: TBLOCK, likes: LIKES, contest: v2.CONTEST(), lock: LOCK,
            rewardBps: v2.REWARD_BPS(), topBps: v2.TOP_BPS(), rebateBps: v2.REBATE_BPS(), maxEpochBudget: v2.MAX_EPOCH_BUDGET(),
            claimWindow: v2.CLAIM_WINDOW(), maxFeedPerCall: v2.MAX_FEED_PER_CALL(), feedCooldown: v2.FEED_COOLDOWN(),
            dev: v2.DEV(), dev2: v2.DEV2(), prevVault: V2, startEpoch: START,
            reserved0: slot0, reserved0Direct: true, reserved1: slot1, reserved1Direct: false,
            reserved0CodeHash: keccak256("slot 0: another game"), reserved1CodeHash: pinned });
        V = new TBlockVaultV3(c, rg, dg);
        assertEq(address(V), pv, "the vault landed at the predicted address");
        game = new BlockSlotsV3(_cfg(address(V)));
        assertEq(address(game), slot1, "the slots landed at the slot's predicted address");
        assertEq(address(game).codehash, pinned, "same constructor args -> the pinned runtime code hash, at another address");
        V.armGame(1);
        assertFalse(game.wired(), "armed, not active: before START and ARM_DELAY no payment is taken");

        /* the payer: USDC and TBLOCK from the v4 PoolManager (impersonated inside forge), locks minHold + 5 % on the REAL lock */
        uint256 need = L.minHold();
        vm.startPrank(PM);
        assertTrue(tb.transfer(payer, need * 105 / 100));
        assertTrue(usdc.transfer(payer, 20e6));
        assertTrue(tb.transfer(funder, need * 10));
        vm.stopPrank();
        vm.startPrank(payer);
        tb.approve(LOCK, need * 105 / 100);
        ILockSF(LOCK).lock(need * 105 / 100, block.timestamp + 60 days);
        usdc.approve(ROUTER, type(uint256).max);
        vm.stopPrank();
    }

    function _toStart() internal {
        vm.warp(WED_2026_12_02 + 1 hours);
        ILikesSF L = ILikesSF(LIKES);
        assertEq(L.currentEpoch(), START);
        { address k = L.keeper(); uint256 pr = L.price(); vm.prank(k); L.setPrice(pr); } // the bounded keeper refreshes (same value)
        assertTrue(V.isGame(address(game)) && game.wired(), "from START (and 7 days after armGame) the slots are wired");
    }

    function _pay() internal returns (uint256 out) {
        uint256 floor = IRouterSF(ROUTER).minOutFloor(SPIN - SPIN / 10);
        vm.prank(payer);
        out = IRouterSF(ROUTER).pay(address(game), SPIN, floor, block.timestamp + 600, "");
    }

    function test_fork_not_wired_takes_nothing() public {
        uint256 p0 = usdc.balanceOf(payer);
        uint256 floor = IRouterSF(ROUTER).minOutFloor(SPIN - SPIN / 10);
        vm.prank(payer);
        vm.expectRevert(BlockSlotsV3.NotWired.selector);
        IRouterSF(ROUTER).pay(address(game), SPIN, floor, block.timestamp + 600, "");
        assertEq(usdc.balanceOf(payer), p0);
    }

    function test_fork_spin_split_play_and_win() public {
        emit log_named_uint("fork block", block.number);
        emit log_named_bytes32("slot 1 pinned runtime code hash", pinned);
        _toStart();
        uint256 p0 = usdc.balanceOf(payer);
        uint256 d0 = usdc.balanceOf(DEV);
        uint256 v0 = tb.balanceOf(address(V));
        uint256 cap = game.playCap(SPIN);
        uint256 out = _pay();
        (uint256 toPot, uint256 toDest) = game.splitOf(out);
        assertEq(p0 - usdc.balanceOf(payer), SPIN, "the payer paid exactly 0.50 USDC");
        assertEq(usdc.balanceOf(DEV) - d0, 50_000, "EXACTLY the 10 % dev cut (0.05 USDC) reached DEV, in USDC");
        assertEq(tb.balanceOf(address(V)) - v0, toDest, "the DEST half of the TBLOCK bought reached the REAL vault V3");
        assertEq(game.pot(), toPot, "the pot half stayed in the game");
        assertEq(tb.balanceOf(address(game)), toPot, "the game holds exactly its pot");
        assertEq(usdc.balanceOf(address(game)), 0);
        uint256 rec = toDest < cap ? toDest : cap;
        assertEq(V.gamePlayIn(START, payer), rec, "the REAL vault recorded min(toDest, playCap) for the payer");
        assertGt(rec, 0);
        emit log_named_uint("TBLOCK bought (raw)", out);
        emit log_named_uint("to the pot (raw)", toPot);
        emit log_named_uint("to DEST (raw)", toDest);
        emit log_named_uint("playCap (raw)", cap);
        emit log_named_uint("play recorded in V3 (raw)", rec);

        /* a win, paid from the pot: the funder seeds it, the spin's three hashes are planted for a winning face */
        vm.startPrank(funder);
        uint256 seed = tb.balanceOf(funder);
        tb.approve(address(game), seed);
        game.fund(seed);
        vm.stopPrank();
        uint256 id = game.spinCount();
        (, uint40 tg,) = game.spins(id);
        uint256 t = tg;
        vm.roll(t + 3);
        bytes32[3] memory h;
        uint8 pts;
        for (uint256 i = 0; i < 5000; i++) {
            h = [keccak256(abi.encode("f0", i)), keccak256(abi.encode("f1", i)), keccak256(abi.encode("f2", i))];
            pts = game.pointsFor(game.facesOf(h, id));
            if (pts >= 4) break;
        }
        for (uint256 r = 0; r < 3; r++) vm.setBlockhash(t + r, h[r]);
        uint256 potBefore = game.pot();
        uint256 b0 = tb.balanceOf(payer);
        (uint8 got, uint256 payout) = game.settle(id);
        assertEq(got, pts);
        assertEq(payout, potBefore * game.shareBpsFor(pts) / 10_000, "the tier's share of the pot");
        assertGt(payout, 0);
        assertEq(tb.balanceOf(payer) - b0, payout, "paid in TBLOCK to the player");
        assertEq(game.pot(), potBefore - payout);
        assertEq(tb.balanceOf(address(game)), game.pot());
        emit log_named_uint("win: points", pts);
        emit log_named_uint("win: pot before (raw)", potBefore);
        emit log_named_uint("win: payout (raw)", payout);
    }

    function test_fork_stale_price_refused() public {
        _toStart();
        vm.warp(block.timestamp + 6 hours + 1);
        assertEq(game.playCap(SPIN), 0);
        uint256 p0 = usdc.balanceOf(payer);
        uint256 v0 = tb.balanceOf(address(V));
        uint256 floor = IRouterSF(ROUTER).minOutFloor(SPIN - SPIN / 10);
        vm.prank(payer);
        vm.expectRevert(BlockSlotsV3.StalePrice.selector);
        IRouterSF(ROUTER).pay(address(game), SPIN, floor, block.timestamp + 600, "");
        assertEq(usdc.balanceOf(payer), p0, "no USDC taken");
        assertEq(tb.balanceOf(address(V)), v0, "nothing reached V3");
        assertEq(game.spinCount(), 0);
    }

    /// @dev the gas of recordPlay in the REAL V3 called by THIS game (slot 1), cold, first play of the week, new top: under PLAY_GAS
    function test_fork_gas_recordPlay_from_the_slots() public {
        _toStart();
        vm.cool(address(V)); vm.cool(LIKES); vm.cool(LOCK);
        vm.prank(address(game));
        uint256 g0 = gasleft();
        V.recordPlay(payer, 1e18);
        uint256 used = g0 - gasleft();
        emit log_named_uint("recordPlay gas (cold, first play of the week, new top), from the slots slot", used);
        assertEq(V.gamePlayIn(START, payer), 1e18);
        assertLt(used, 100_000, "fits the game's PLAY_GAS");
        /* and the whole spin through the router, measured */
        uint256 floor = IRouterSF(ROUTER).minOutFloor(SPIN - SPIN / 10);
        vm.cool(address(V)); vm.cool(LIKES); vm.cool(LOCK); vm.cool(address(game));
        vm.prank(payer);
        uint256 g1 = gasleft();
        IRouterSF(ROUTER).pay(address(game), SPIN, floor, block.timestamp + 600, "");
        emit log_named_uint("one spin through the router, gas (cold vault)", g1 - gasleft());
        assertGt(V.gamePlayIn(START, payer), 1e18, "the play of the spin was recorded too");
    }

    /// @dev review M-2 on the real chain: hashOf reads the REAL EIP-2935 history beyond 256 blocks (the fork block's own state)
    function test_fork_hashOf_reads_the_real_history() public {
        uint256 n = block.number;
        assertGt(game.BLOCK_HISTORY().code.length, 0, "EIP-2935 history deployed on Base");
        assertEq(game.hashOf(n - 100), blockhash(n - 100), "inside 256: blockhash");
        assertEq(blockhash(n - 2000), bytes32(0), "BLOCKHASH is 0 beyond 256");
        (bool ok, bytes memory r) = game.BLOCK_HISTORY().staticcall(abi.encode(n - 2000));
        assertTrue(ok && r.length == 32);
        bytes32 h = game.hashOf(n - 2000);
        assertTrue(h != bytes32(0), "2000 back: the history answers");
        assertEq(h, abi.decode(r, (bytes32)));
        assertEq(game.hashOf(n - 8192), bytes32(0), "beyond 8191: nothing");
        emit log_named_bytes32("hashOf(head - 2000) from the history", h);
    }

    /// @dev the pin holds the TABLE: the same source with one share changed has another runtime code hash, so armGame would refuse it
    function test_fork_pin_refuses_another_table() public {
        BlockSlotsV3.Config memory c = _cfg(address(V));
        c.shareBps[3] = 51;
        BlockSlotsV3 other = new BlockSlotsV3(c);
        assertTrue(address(other).codehash != pinned);
    }
}
