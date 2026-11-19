// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {TblockPayRouter} from "../src/TblockPayRouter.sol";
import {BlockSlotsV3} from "../src/BlockSlotsV3.sol";
import {BlockSlots} from "../src/BlockSlots.sol";
import {MockERC20, MockAeroPool, MockPoolManager} from "./payrouter/Mocks.sol";

/// @dev the hearts' price as the vault V3 names it (LIKES()): USD x 1e18 per TBLOCK, and when it was set
contract SlotsLikesMock {
    uint256 public price;
    uint256 public priceSetAt;
    function set(uint256 p, uint256 at) external { price = p; priceSetAt = at; }
}

/// @dev the holders vault V3 as this game sees it: lists ONE game (or none), names its hearts, records every play with its caller.
///      mode 1 = recordPlay reverts (the game must ignore it); mode 2 = LIKES() reverts; mode 3 = LIKES() names an address with no code.
contract SlotsVaultMock {
    address public immutable TBLOCK;
    address public listed;
    SlotsLikesMock public likes;
    uint8 public mode;
    uint256 public needGas;
    uint256 public records;
    address public lastPlayer;
    uint256 public lastAmount;
    constructor(address t) { TBLOCK = t; likes = new SlotsLikesMock(); }
    function list(address g) external { listed = g; }
    function setMode(uint8 m) external { mode = m; }
    function setNeedGas(uint256 g) external { needGas = g; }
    function LIKES() external view returns (address) {
        require(mode != 2, "no hearts");
        return mode == 3 ? address(0xDEAD0001) : address(likes);
    }
    function isGame(address a) external view returns (bool) { return a != address(0) && a == listed; }
    function recordPlay(address player, uint256 tblock) external {
        require(gasleft() >= needGas, "vault: starved");
        require(mode != 1, "vault says no");
        require(msg.sender == listed, "not a game");
        records += 1; lastPlayer = player; lastAmount = tblock;
    }
}

/// @dev a router stand-in for the constructor checks only (other tokens / cap)
contract FakeRouter {
    address public TBLOCK; address public USDC; uint256 public MAX_USDC_PER_PAY;
    constructor(address t, address u, uint256 c) { TBLOCK = t; USDC = u; MAX_USDC_PER_PAY = c; }
}

/// @dev BlockSlotsV3 through the REAL TblockPayRouter source (its guards, floors, balance checks) on the payrouter suite's mock pools
contract BlockSlotsV3Test is Test {
    MockERC20 usdc;
    MockERC20 wt;
    MockERC20 tb;
    MockAeroPool aero;
    MockPoolManager pm;
    TblockPayRouter router;
    SlotsVaultMock vault;
    BlockSlotsV3 game;
    address constant DEV = address(0xDE7);
    address payer = address(0xBEEF);
    address payer2 = address(0xCAFE);
    address keeper = address(0x4EE9);
    uint256 constant SPIN = 500_000;
    uint256 constant PRICE_E18 = 5e12; // 0.000005 USD per TBLOCK
    /// @dev the EIP-2935 runtime code as on Base (eth_getCode on the base-anvil fork, block 59,443,061; BlockRollsV3.review.t.sol)
    bytes constant HISTORY_CODE = hex"3373fffffffffffffffffffffffffffffffffffffffe14604657602036036042575f35600143038111604257611fff81430311604257611fff9006545f5260205ff35b5f5ffd5b5f35611fff60014303065500";
    uint256 constant W = 8000; // SETTLE_WINDOW

    function _table() internal pure returns (uint16[16] memory t) {
        t = [uint16(0), 0, 0, 50, 150, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 4000, 5000];
    }

    function _cfg() internal view returns (BlockSlotsV3.Config memory c) {
        c = BlockSlotsV3.Config({router: address(router), devWallet: DEV, dest: address(vault), expectedTblock: address(tb),
            expectedUsdc: address(usdc), spinPrice: SPIN, devBps: 1000, potShareBps: 5000, shareBps: _table()});
    }

    function setUp() public {
        vm.warp(1_794_397_085);
        vm.roll(1000);
        usdc = new MockERC20("USD Coin", 6);
        wt = new MockERC20("wtCOIN", 18);
        tb = new MockERC20("TBLOCK", 18);
        aero = new MockAeroPool(address(wt), address(usdc));
        pm = new MockPoolManager(address(wt), address(tb));
        TblockPayRouter.PoolKey memory k = TblockPayRouter.PoolKey(address(wt), address(tb), 3000, 60, address(uint160(0x2044)));
        TblockPayRouter.Config memory c = TblockPayRouter.Config({usdc: address(usdc), wtcoin: address(wt), tblock: address(tb),
            aeroPool: address(aero), poolManager: address(pm), v4Key: k, v4PoolId: keccak256(abi.encode(k)), maxUsdcPerPay: 50_000_000,
            maxV4ImpactTicks: 300, maxHookPpm: 12_000, minOutBudgetPpm: 250_000, maxAeroImpactBps: 100, maxAeroFeePpm: 50_000});
        pm.setSlot(keccak256(abi.encode(c.v4PoolId, uint256(6))));
        router = new TblockPayRouter(c);
        vault = new SlotsVaultMock(address(tb));
        vault.likes().set(PRICE_E18, block.timestamp);
        game = new BlockSlotsV3(_cfg());
        vault.list(address(game));
        for (uint256 i = 0; i < 2; i++) {
            address p = i == 0 ? payer : payer2;
            usdc.mint(p, 1_000_000_000);
            vm.prank(p);
            usdc.approve(address(router), type(uint256).max);
        }
    }

    function _spin(address who) internal returns (uint256 out, uint256 id) {
        uint256 floor = router.minOutFloor(SPIN - SPIN / 10);
        vm.prank(who);
        out = router.pay(address(game), SPIN, floor, block.timestamp, "");
        id = game.spinCount();
    }

    function _target(uint256 id) internal view returns (uint256 t) {
        (, uint40 tg,) = game.spins(id);
        t = tg;
    }

    /// @dev three hashes whose faces give exactly `want` points for spin `id` (brute force over a seed)
    function _hashesFor(uint256 id, uint8 want) internal view returns (bytes32[3] memory h) {
        for (uint256 i = 0; i < 20_000; i++) {
            h = [keccak256(abi.encode("r0", i)), keccak256(abi.encode("r1", i)), keccak256(abi.encode("r2", i))];
            if (game.pointsFor(game.facesOf(h, id)) == want) return h;
        }
        revert("no hashes found");
    }

    /// @dev plants the three hashes where the game reads them: blockhash() (last 256 blocks) AND the EIP-2935 history ring (slot n % 8191)
    function _setHashes(uint256 t, bytes32[3] memory h) internal {
        address hist = game.BLOCK_HISTORY();
        if (hist.code.length == 0) vm.etch(hist, HISTORY_CODE);
        for (uint256 r = 0; r < 3; r++) {
            vm.setBlockhash(t + r, h[r]);
            vm.store(hist, bytes32((t + r) % 8191), h[r]);
        }
    }

    /// @dev roll to the first settleable block of spin `id` and plant hashes for `want` points
    function _ready(uint256 id, uint8 want) internal returns (bytes32[3] memory h) {
        uint256 t = _target(id);
        vm.roll(t + 3);
        h = _hashesFor(id, want);
        _setHashes(t, h);
    }

    function _seedPot(uint256 amount) internal {
        tb.mint(keeper, amount);
        vm.startPrank(keeper);
        tb.approve(address(game), amount);
        game.fund(amount);
        vm.stopPrank();
    }

    function _invariant() internal view {
        assertLe(game.pot(), tb.balanceOf(address(game)), "pot <= balance");
        assertEq(usdc.balanceOf(address(game)), 0, "no USDC ever held here");
    }

    // ================================================================== the payment split

    function test_spin_through_router_split_exact() public {
        uint256 dev0 = usdc.balanceOf(DEV);
        uint256 p0 = usdc.balanceOf(payer);
        (uint256 out, uint256 id) = _spin(payer);
        assertEq(id, 1);
        assertEq(p0 - usdc.balanceOf(payer), SPIN, "payer pays exactly the spin price");
        assertEq(usdc.balanceOf(DEV) - dev0, SPIN / 10, "exactly 10 % to DEV, in USDC");
        uint256 toPot = out * 5000 / 10_000;
        assertEq(game.pot(), toPot, "half of the TBLOCK bought in the pot");
        assertEq(tb.balanceOf(address(vault)), out - toPot, "the rest in DEST");
        assertEq(tb.balanceOf(address(game)), game.pot(), "the game holds exactly its pot");
        (address pl, uint40 tgt, BlockSlotsV3.Status st) = game.spins(1);
        assertEq(pl, payer, "the spin is the payer's (router's msg.sender)");
        assertEq(uint256(tgt), block.number + 2);
        assertEq(uint256(st), uint256(BlockSlotsV3.Status.Pending));
        assertEq(vault.records(), 1, "one play recorded");
        assertEq(vault.lastPlayer(), payer);
        assertEq(vault.lastAmount(), out - toPot, "the play = the DEST part (the cap does not bind at this price)");
        assertLt(out - toPot, game.playCap(SPIN), "cap not binding here");
        _invariant();
    }

    function test_odd_output_rounds_the_pot_down() public {
        // prank the router with an odd output: toPot = floor(out / 2), DEST gets the extra wei
        tb.mint(address(game), 7);
        vm.prank(address(router));
        game.onPaid(payer, SPIN, 7, "");
        assertEq(game.pot(), 3);
        assertEq(tb.balanceOf(address(vault)), 4);
        (uint256 a, uint256 b) = game.splitOf(7);
        assertEq(a, 3); assertEq(b, 4);
    }

    function test_events_keep_the_live_fields() public {
        uint256 floor = router.minOutFloor(SPIN - SPIN / 10);
        vm.recordLogs();
        vm.prank(payer);
        uint256 out = router.pay(address(game), SPIN, floor, block.timestamp, "");
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 tSpun = keccak256("Spun(uint256,address,uint256,uint256,uint256)");
        bytes32 tPaid = keccak256("RouterPaid(address,uint256,uint256,uint256,uint256,uint256,uint256,uint256)");
        bool seenSpun;
        bool seenPaid;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter != address(game)) continue;
            if (logs[i].topics[0] == tSpun) {
                seenSpun = true;
                assertEq(uint256(logs[i].topics[1]), 1, "spinId");
                assertEq(address(uint160(uint256(logs[i].topics[2]))), payer, "player");
                (uint256 tgt, uint256 toPot, uint256 toDev) = abi.decode(logs[i].data, (uint256, uint256, uint256));
                assertEq(tgt, block.number + 2);
                assertEq(toPot, SPIN - SPIN / 10, "toPot = the USDC swapped");
                assertEq(toDev, SPIN / 10, "toDev = the dev's USDC");
                assertEq(toPot + toDev, SPIN, "their sum is the price, as live");
            }
            if (logs[i].topics[0] == tPaid) {
                seenPaid = true;
                assertEq(address(uint160(uint256(logs[i].topics[1]))), payer);
                assertEq(uint256(logs[i].topics[2]), 1);
                _checkRouterPaid(logs[i].data, out);
            }
        }
        assertTrue(seenSpun && seenPaid, "Spun (live signature) and RouterPaid emitted by the game");
    }

    function _checkRouterPaid(bytes memory data, uint256 out) internal view {
        uint256[6] memory v = abi.decode(data, (uint256[6]));
        assertEq(v[0], SPIN, "usdcIn"); assertEq(v[1], SPIN / 10, "devUsdc"); assertEq(v[2], out, "bought");
        assertEq(v[3], out / 2, "toPot"); assertEq(v[4], out - out / 2, "toDest"); assertEq(v[5], vault.lastAmount(), "play");
    }

    function test_ten_spins_one_approve_each_its_own_spin() public {
        vm.prank(payer2);
        usdc.approve(address(router), 10 * SPIN);
        for (uint256 i = 0; i < 10; i++) _spin(payer2);
        assertEq(game.spinCount(), 10);
        assertEq(usdc.allowance(payer2, address(router)), 0, "exactly ten prices were pulled");
        assertEq(vault.records(), 10);
        _invariant();
    }

    // ================================================================== the gates

    function test_not_wired_takes_nothing() public {
        vault.list(address(0));
        uint256 p0 = usdc.balanceOf(payer);
        uint256 floor = router.minOutFloor(SPIN - SPIN / 10);
        vm.prank(payer);
        vm.expectRevert(BlockSlotsV3.NotWired.selector);
        router.pay(address(game), SPIN, floor, block.timestamp, "");
        assertEq(usdc.balanceOf(payer), p0, "nothing taken");
        assertFalse(game.wired());
    }

    function test_onPaid_only_from_the_router() public {
        tb.mint(address(game), 1e18);
        vm.expectRevert(BlockSlotsV3.NotRouter.selector);
        game.onPaid(payer, SPIN, 1e18, "");
    }

    function test_onPaid_wrong_amount_zero_output_or_zero_payer_refused() public {
        tb.mint(address(game), 1e18);
        vm.startPrank(address(router));
        vm.expectRevert(BlockSlotsV3.BadPayment.selector);
        game.onPaid(payer, SPIN + 1, 1e18, "");
        vm.expectRevert(BlockSlotsV3.BadPayment.selector);
        game.onPaid(payer, SPIN, 0, "");
        vm.expectRevert(BlockSlotsV3.BadPayment.selector);
        game.onPaid(address(0), SPIN, 1e18, "");
        game.onPaid(payer, SPIN, 1e18, ""); // the same call, well formed, passes
        vm.stopPrank();
        assertEq(game.spinCount(), 1);
    }

    function test_claimed_output_not_held_refused() public {
        _seedPot(10e18);
        tb.mint(address(game), 1e18); // only 1e18 beyond the pot
        vm.prank(address(router));
        vm.expectRevert(BlockSlotsV3.BadPayment.selector);
        game.onPaid(payer, SPIN, 1e18 + 1, "");
        vm.prank(address(router));
        game.onPaid(payer, SPIN, 1e18, "");
        assertEq(game.pot(), 10e18 + 5e17);
        _invariant();
    }

    function test_router_wrong_price_refused() public {
        vm.prank(payer);
        vm.expectRevert(TblockPayRouter.PriceMismatch.selector);
        router.pay(address(game), SPIN * 2, 1e30, block.timestamp, "");
    }

    function test_router_game_answers() public view {
        assertEq(game.PRICE_USDC(), SPIN);
        (address d, uint16 b) = game.USDC_SPLIT();
        assertEq(d, DEV); assertEq(b, 1000);
        assertEq(game.VAULT(), address(vault));
        assertEq(game.ROUTER(), address(router));
        assertEq(game.TBLOCK(), address(tb));
        assertEq(game.USDC(), address(usdc));
        assertTrue(game.wired());
        uint16[16] memory t = game.shareTable();
        uint16[16] memory want = _table();
        for (uint256 k = 0; k < 16; k++) {
            assertEq(t[k], want[k], "packed table");
            assertEq(game.shareBpsFor(uint8(k)), want[k]);
        }
        assertEq(game.shareBpsFor(16), 0);
    }

    // ================================================================== StalePrice: no payment without a play

    function _payExpectStale() internal {
        uint256 p0 = usdc.balanceOf(payer);
        uint256 floor = router.minOutFloor(SPIN - SPIN / 10);
        vm.prank(payer);
        vm.expectRevert(BlockSlotsV3.StalePrice.selector);
        router.pay(address(game), SPIN, floor, block.timestamp, "");
        assertEq(usdc.balanceOf(payer), p0, "nothing taken");
        assertEq(game.spinCount(), 0);
    }

    function test_stale_price_refuses_the_payment() public {
        vault.likes().set(PRICE_E18, block.timestamp - 6 hours - 1);
        assertEq(game.playCap(SPIN), 0);
        _payExpectStale();
        // exactly 6 h old still passes
        vault.likes().set(PRICE_E18, block.timestamp - 6 hours);
        assertGt(game.playCap(SPIN), 0);
        _spin(payer);
        assertEq(game.spinCount(), 1);
    }

    function test_zero_price_refuses_the_payment() public {
        vault.likes().set(0, block.timestamp);
        _payExpectStale();
    }

    function test_unreadable_hearts_refuse_the_payment() public {
        vault.setMode(2);
        _payExpectStale();
        vault.setMode(3);
        _payExpectStale();
    }

    function test_future_price_stamp_is_fresh() public {
        vault.likes().set(PRICE_E18, block.timestamp + 100);
        assertGt(game.playCap(SPIN), 0);
    }

    // ================================================================== the play recorded

    function test_play_capped_by_the_hearts_price() public {
        // a very high TBLOCK price: the cap binds
        vault.likes().set(1e18, block.timestamp);
        (uint256 out,) = _spin(payer);
        uint256 cap = ((SPIN - SPIN / 10) * 5000 / 10_000) * 1e30 * 12_000 / (1e18 * 10_000);
        assertEq(game.playCap(SPIN), cap, "the cap is the DEST part at the hearts' price + 20 %");
        assertLt(cap, out - out / 2, "the cap binds in this case");
        assertEq(vault.lastAmount(), cap, "recorded = the cap");
        assertEq(tb.balanceOf(address(vault)), out - out / 2, "DEST still receives everything it is owed");
    }

    function test_play_cap_math_at_the_test_price() public view {
        // 0.45 USDC swapped, 0.225 to DEST, at 0.000005 USD per TBLOCK = 45,000 TBLOCK, + 20 % = 54,000 TBLOCK
        assertEq(game.playCap(SPIN), 54_000e18);
    }

    function test_play_recorded_for_the_payer_not_the_router() public {
        _spin(payer2);
        assertEq(vault.lastPlayer(), payer2);
    }

    function test_vault_record_revert_does_not_block() public {
        vault.setMode(1);
        _spin(payer);
        assertEq(vault.records(), 0);
        assertEq(game.spinCount(), 1);
    }

    function test_dest_arrival_checked() public {
        // a TBLOCK that takes a fee on transfer: DEST receives less than toDest
        tb.mint(address(game), 1e18);
        tb.setFee(100);
        vm.prank(address(router));
        vm.expectRevert(BlockSlotsV3.TransferFailed.selector);
        game.onPaid(payer, SPIN, 1e18, "");
    }

    /// @dev the play gate: whenever a payment passes, its play was recorded with its full gas
    function test_no_payment_passes_with_its_record_starved() public {
        vault.setNeedGas(95_000);
        bytes memory cd = abi.encodeWithSelector(TblockPayRouter.pay.selector, address(game), SPIN, router.minOutFloor(SPIN - SPIN / 10),
            block.timestamp, bytes(""));
        uint256 lo = 150_000;
        uint256 hi = 3_000_000;
        uint256 snap = vm.snapshotState();
        vm.prank(payer);
        (bool okHi,) = address(router).call{gas: hi}(cd);
        assertTrue(okHi, "passes with plenty of gas");
        vm.revertToState(snap);
        while (hi - lo > 200) {
            uint256 mid = (lo + hi) / 2;
            snap = vm.snapshotState();
            vm.prank(payer);
            (bool ok,) = address(router).call{gas: mid}(cd);
            vm.revertToState(snap);
            if (ok) hi = mid; else lo = mid;
        }
        for (uint256 g = hi; g < hi + 20_000; g += 1_000) {
            snap = vm.snapshotState();
            vm.prank(payer);
            (bool ok,) = address(router).call{gas: g}(cd);
            if (ok) assertEq(vault.records(), 1, "a payment that passed recorded its play");
            vm.revertToState(snap);
        }
        vm.prank(payer);
        (bool okLow,) = address(router).call{gas: hi - 300}(cd);
        assertFalse(okLow, "below the edge it reverts whole");
    }

    // ================================================================== the prize: a share of the pot, never more

    function test_each_tier_pays_its_share_of_the_pot() public {
        uint16[16] memory t = _table();
        for (uint8 want = 0; want <= 6; want++) {
            _seedPot(1000e18);
            (, uint256 id) = _spin(payer);
            _ready(id, want);
            uint256 p = game.pot();
            uint256 b0 = tb.balanceOf(payer);
            (uint8 pts, uint256 payout) = game.settle(id);
            assertEq(pts, want, "points");
            assertEq(payout, p * t[want] / 10_000, "the tier's share of the pot as it is now");
            assertEq(tb.balanceOf(payer) - b0, payout, "paid in TBLOCK to the player");
            assertEq(game.pot(), p - payout);
            assertEq(game.payoutFor(want), game.pot() * t[want] / 10_000);
        }
        _invariant();
    }

    function test_win_paid_to_the_player_not_the_caller_and_counted() public {
        _seedPot(100e18);
        (, uint256 id) = _spin(payer);
        bytes32[3] memory h = _ready(id, 4);
        uint256 p = game.pot();
        uint256 k0 = tb.balanceOf(keeper);
        vm.recordLogs();
        vm.prank(keeper);
        (, uint256 payout) = game.settle(id);
        assertEq(tb.balanceOf(keeper), k0, "the caller gets nothing");
        assertEq(payout, p * 150 / 10_000);
        assertEq(game.wonOf(payer), payout);
        assertEq(game.pointsOf(payer), 4);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 tS = keccak256("Settled(uint256,address,bytes32[3],uint8[5][3],uint8,uint256,uint256,uint256)");
        bool seen;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter != address(game) || logs[i].topics[0] != tS) continue;
            seen = true;
            assertEq(uint256(logs[i].topics[1]), id);
            assertEq(address(uint160(uint256(logs[i].topics[2]))), payer);
            _checkSettled(logs[i].data, h, id, payout);
        }
        assertTrue(seen, "Settled with the live signature");
        vm.expectRevert(BlockSlotsV3.NotPending.selector);
        game.settle(id);
    }

    /// @dev Settled data: 3 hashes, 15 face traits, points, payout, potAfter, playerPoints = 22 words (slots-plan.js lireSettledTous)
    function _checkSettled(bytes memory data, bytes32[3] memory h, uint256 id, uint256 payout) internal view {
        assertEq(data.length, 22 * 32, "22 words, as the live event");
        uint256[22] memory w = abi.decode(data, (uint256[22]));
        assertEq(bytes32(w[0]), h[0]); assertEq(bytes32(w[2]), h[2]);
        uint8[5][3] memory f = game.facesOf(h, id);
        for (uint256 r = 0; r < 3; r++) for (uint256 j = 0; j < 5; j++) assertEq(w[3 + 5 * r + j], f[r][j], "faces");
        assertEq(w[18], 4, "points"); assertEq(w[19], payout, "payout"); assertEq(w[20], game.pot(), "potAfter"); assertEq(w[21], 4, "playerPoints");
    }

    function test_no_win_ever_exceeds_or_empties_the_pot() public {
        // the steepest table allowed: 50 % from 3 points up; three winners on the same blocks
        BlockSlotsV3.Config memory c = _cfg();
        for (uint256 k = 3; k < 16; k++) c.shareBps[k] = 5000;
        BlockSlotsV3 g2 = new BlockSlotsV3(c);
        vault.list(address(g2));
        uint256 floor = router.minOutFloor(SPIN - SPIN / 10);
        for (uint256 i = 0; i < 3; i++) { vm.prank(payer); router.pay(address(g2), SPIN, floor, block.timestamp, ""); }
        uint256 t = block.number + 2;
        vm.roll(t + 3);
        // hashes that make all three spins winners (>= 3 points each)
        bytes32[3] memory h;
        for (uint256 i = 0; i < 50_000; i++) {
            h = [keccak256(abi.encode("w0", i)), keccak256(abi.encode("w1", i)), keccak256(abi.encode("w2", i))];
            if (g2.pointsFor(g2.facesOf(h, 1)) >= 3 && g2.pointsFor(g2.facesOf(h, 2)) >= 3 && g2.pointsFor(g2.facesOf(h, 3)) >= 3) break;
        }
        _setHashes(t, h);
        uint256 p = g2.pot();
        uint256[] memory ids = new uint256[](3);
        ids[0] = 1; ids[1] = 2; ids[2] = 3;
        assertEq(g2.settleMany(ids), 3);
        uint256 a = p / 2;
        uint256 b = (p - a) / 2;
        uint256 d = (p - a - b) / 2;
        assertEq(g2.wonOf(payer), a + b + d, "each a half of what remained");
        assertEq(g2.pot(), p - a - b - d);
        assertGt(g2.pot(), 0, "never emptied");
        assertLe(g2.pot(), tb.balanceOf(address(g2)));
    }

    function test_donation_never_inflates_a_prize() public {
        _seedPot(100e18);
        (, uint256 id) = _spin(payer);
        _ready(id, 5);
        uint256 p = game.pot();
        tb.mint(address(game), 1_000_000e18); // sent directly: not the pot
        (, uint256 payout) = game.settle(id);
        assertEq(payout, p * 400 / 10_000, "a share of the ACCOUNTED pot");
    }

    function test_loser_gets_nothing_pot_unchanged() public {
        _seedPot(100e18);
        (, uint256 id) = _spin(payer);
        _ready(id, 2);
        uint256 p = game.pot();
        uint256 b0 = tb.balanceOf(payer);
        (uint8 pts, uint256 payout) = game.settle(id);
        assertEq(pts, 2); assertEq(payout, 0);
        assertEq(game.pot(), p);
        assertEq(tb.balanceOf(payer), b0);
        assertEq(game.pointsOf(payer), 2, "points still counted");
    }

    // ================================================================== the settle window, settleMany, expire

    function test_settle_window_edges() public {
        (, uint256 id) = _spin(payer);
        uint256 t = _target(id);
        bytes32[3] memory h = _hashesFor(id, 1);
        vm.roll(t + 2);
        _setHashes(t, h);
        vm.expectRevert(BlockSlotsV3.TooEarly.selector);
        game.settle(id);
        assertEq(game.settleableUntil(id), t + W);
        vm.roll(t + W + 1);
        _setHashes(t, h);
        vm.expectRevert(BlockSlotsV3.TooLate.selector);
        game.settle(id);
        vm.roll(t + W);
        _setHashes(t, h);
        assertTrue(game.hashOf(t) == h[0] && game.hashOf(t + 2) == h[2], "8000 back: read from the history");
        game.settle(id);
        assertEq(game.settleableUntil(id), 0);
    }

    function test_hash_unavailable() public {
        (, uint256 id) = _spin(payer);
        uint256 t = _target(id);
        vm.roll(t + 3);
        bytes32[3] memory h = _hashesFor(id, 1);
        _setHashes(t, h);
        vm.setBlockhash(t + 1, bytes32(0));
        vm.expectRevert(BlockSlotsV3.HashUnavailable.selector);
        game.settle(id);
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        assertEq(game.settleMany(ids), 0, "skipped, not reverted");
    }

    function test_settleMany_skips_what_cannot_be_settled() public {
        _seedPot(100e18);
        (, uint256 a) = _spin(payer);   // settleable
        (, uint256 b) = _spin(payer2);  // settled before
        uint256 t = _target(a);
        vm.roll(t + 3);
        bytes32[3] memory h = _hashesFor(a, 3);
        _setHashes(t, h);
        game.settle(b);
        vm.roll(t + 3); // same block
        (, uint256 c) = _spin(payer);   // too early (new target)
        uint256[] memory ids = new uint256[](4);
        ids[0] = b; ids[1] = c; ids[2] = 999; ids[3] = a;
        uint256 p = game.pot();
        assertEq(game.settleMany(ids), 1);
        (,, BlockSlotsV3.Status sa) = game.spins(a);
        (,, BlockSlotsV3.Status sc) = game.spins(c);
        assertEq(uint256(sa), uint256(BlockSlotsV3.Status.Settled));
        assertEq(uint256(sc), uint256(BlockSlotsV3.Status.Pending));
        assertEq(game.wonOf(payer), p * 50 / 10_000);
        // out of its window: skipped as well
        vm.roll(_target(c) + W + 1);
        _setHashes(_target(c), h);
        ids = new uint256[](1);
        ids[0] = c;
        assertEq(game.settleMany(ids), 0);
    }

    /// @dev the window edges of settleMany with the three hashes PLANTED (forge serves them): only the window decides
    function test_settleMany_window_edges_with_hashes_planted() public {
        _seedPot(100e18);
        (, uint256 id) = _spin(payer);
        uint256 t = _target(id);
        bytes32[3] memory h = _hashesFor(id, 3);
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.roll(t + 2);
        _setHashes(t, h);
        assertEq(game.settleMany(ids), 0, "t + 2: too early, skipped");
        vm.roll(t + W + 1);
        _setHashes(t, h);
        assertTrue(game.hashOf(t) == h[0], "the history still serves the hash at t + 8001");
        assertEq(game.settleMany(ids), 0, "t + 8001: out of the window, skipped");
        vm.roll(t + W);
        _setHashes(t, h);
        assertEq(game.settleMany(ids), 1, "t + 8000: settled");
    }

    // ================================================================== review M-2: the history window

    function test_hashOf_reads_blockhash_then_history_then_nothing() public {
        address hist = game.BLOCK_HISTORY();
        vm.etch(hist, HISTORY_CODE);
        vm.roll(20_000);
        vm.setBlockhash(19_900, keccak256("recent"));
        assertEq(game.hashOf(19_900), keccak256("recent"), "100 back: blockhash");
        vm.store(hist, bytes32(uint256(19_000) % 8191), keccak256("old"));
        assertEq(game.hashOf(19_000), keccak256("old"), "1000 back: the history");
        vm.store(hist, bytes32(uint256(19_744) % 8191), keccak256("edge"));
        assertEq(game.hashOf(19_744), blockhash(19_744), "256 back exactly: blockhash, not the history");
        assertTrue(game.hashOf(19_744) != keccak256("edge"));
        vm.store(hist, bytes32(uint256(20_000 - 8191) % 8191), keccak256("last"));
        assertEq(game.hashOf(20_000 - 8191), keccak256("last"), "8191 back: still the history");
        assertEq(game.hashOf(20_000 - 8192), bytes32(0), "8192 back: nothing");
        assertEq(game.hashOf(20_000), bytes32(0), "this block: nothing");
        assertEq(game.hashOf(25_000), bytes32(0), "a future block: nothing");
    }

    function test_history_without_code_is_no_hash() public {
        vm.roll(20_000);
        assertEq(game.BLOCK_HISTORY().code.length, 0);
        assertEq(game.hashOf(19_000), bytes32(0), "no history contract: no hash, never a revert");
    }

    function test_winner_paid_minutes_after_its_target() public {
        _seedPot(1000e18);
        (, uint256 id) = _spin(payer);
        uint256 t = _target(id);
        bytes32[3] memory h = _hashesFor(id, 5);
        vm.roll(t + 3000);
        _setHashes(t, h);
        uint256 p = game.pot();
        (uint8 pts, uint256 payout) = game.settle(id);
        assertEq(pts, 5);
        assertEq(payout, p * 400 / 10_000, "paid 3000 blocks (10 min at 0.2 s) after its target");
    }

    // ================================================================== review M-1 / M-1b: no stranded pot

    function test_fund_refused_while_not_wired() public {
        vault.list(address(0));
        tb.mint(keeper, 1e18);
        vm.startPrank(keeper);
        tb.approve(address(game), 1e18);
        vm.expectRevert(BlockSlotsV3.NotWired.selector);
        game.fund(1e18);
        vm.stopPrank();
        assertEq(tb.balanceOf(keeper), 1e18, "nothing taken");
    }

    function test_sweep_rules() public {
        _seedPot(100e18);
        (uint256 out,) = _spin(payer);
        uint256 t = game.lastTarget();
        assertEq(t, block.number + 2);
        assertEq(game.lastPaidAt(), block.timestamp);
        uint256 p = game.pot();
        assertEq(p, 100e18 + out / 2);
        // 30 days, but the spin is still settleable: no sweep
        vm.warp(block.timestamp + 30 days);
        vm.roll(t + W);
        vm.expectRevert(BlockSlotsV3.NotIdle.selector);
        game.sweep();
        // the window has passed, but not 30 days: no sweep
        vm.warp(block.timestamp - 1);
        vm.roll(t + W + 1);
        vm.expectRevert(BlockSlotsV3.NotIdle.selector);
        game.sweep();
        // both: the whole pot goes to DEST, from anyone
        vm.warp(block.timestamp + 1);
        uint256 v0 = tb.balanceOf(address(vault));
        vm.prank(payer2);
        assertEq(game.sweep(), p);
        assertEq(tb.balanceOf(address(vault)) - v0, p, "the pot reached DEST");
        assertEq(game.pot(), 0);
        assertEq(tb.balanceOf(payer2), 0, "the caller gets nothing");
        vm.expectRevert(BlockSlotsV3.ZeroAmount.selector);
        game.sweep();
        _invariant();
    }

    function test_a_new_spin_restarts_the_idle_clock() public {
        _seedPot(100e18);
        vm.warp(block.timestamp + 29 days);
        vault.likes().set(PRICE_E18, block.timestamp);
        _spin(payer);
        vm.warp(block.timestamp + 2 days);
        vm.roll(game.lastTarget() + W + 1);
        vm.expectRevert(BlockSlotsV3.NotIdle.selector);
        game.sweep();
        vm.warp(block.timestamp + 28 days);
        game.sweep();
        assertEq(game.pot(), 0);
    }

    function test_sweep_after_a_fund_and_no_spin() public {
        _seedPot(5e18);
        vm.warp(block.timestamp + 30 days);
        vm.roll(W + 1); // lastTarget is 0: past its window
        game.sweep();
        assertEq(tb.balanceOf(address(vault)), 5e18);
    }

    /// @dev the idle clock starts at deploy: a pot funded on a game that never had a spin cannot be swept before 30 days
    function test_sweep_idle_clock_starts_at_deploy() public {
        _seedPot(5e18);
        vm.roll(W + 1);
        assertEq(game.lastPaidAt(), 1_794_397_085, "the deploy time");
        vm.warp(block.timestamp + 30 days - 1);
        vm.expectRevert(BlockSlotsV3.NotIdle.selector);
        game.sweep();
        vm.warp(block.timestamp + 1);
        game.sweep();
    }

    function test_sweep_arrival_checked() public {
        _seedPot(5e18);
        vm.warp(block.timestamp + 30 days);
        vm.roll(W + 1);
        tb.setFee(100);
        vm.expectRevert(BlockSlotsV3.TransferFailed.selector);
        game.sweep();
    }

    function test_expire_rules() public {
        (, uint256 id) = _spin(payer);
        uint256 t = _target(id);
        vm.roll(t + W);
        vm.expectRevert(BlockSlotsV3.StillSettleable.selector);
        game.expire(id);
        vm.roll(t + W + 1);
        uint256 p = game.pot();
        game.expire(id);
        (,, BlockSlotsV3.Status st) = game.spins(id);
        assertEq(uint256(st), uint256(BlockSlotsV3.Status.Expired));
        assertEq(game.pot(), p, "lost: its pot share stays in the pot");
        vm.expectRevert(BlockSlotsV3.NotPending.selector);
        game.expire(id);
        vm.expectRevert(BlockSlotsV3.NotPending.selector);
        game.expire(999);
    }

    // ================================================================== fund

    function test_fund_adds_to_the_pot() public {
        _seedPot(100e18);
        assertEq(game.pot(), 100e18);
        vm.expectRevert(BlockSlotsV3.ZeroAmount.selector);
        game.fund(0);
    }

    function test_fee_on_transfer_fund_refused() public {
        tb.mint(payer, 100e18);
        tb.setFee(100);
        vm.startPrank(payer);
        tb.approve(address(game), 100e18);
        vm.expectRevert(BlockSlotsV3.TransferFailed.selector);
        game.fund(100e18);
        vm.stopPrank();
    }

    // ================================================================== the odds (exact, the live constant)

    function test_expected_share_of_the_proposed_table() public {
        _seedPot(1_000_000e18);
        uint256 num = game.expectedShareNumerator();
        // 25.601154... bps of the pot per spin (node: odds of the proposed table)
        assertEq(num * 1e6 / (game.DIST_DENOM()), 25_601_154);
        assertEq(game.expectedPayout(), 1_000_000e18 * num / (game.DIST_DENOM() * 10_000));
        uint256[16] memory d = game.distribution();
        uint256 s;
        for (uint256 k = 0; k < 16; k++) s += d[k];
        assertEq(s, game.DIST_DENOM(), "the distribution sums to 1");
    }

    /// @dev the faces and points are the live BlockSlots ones (the app's slots-plan.js computes them the same way)
    function test_faces_and_points_match_the_live_slots() public {
        uint64[16] memory pr = [uint64(0), 0, 0, 250000, 750000, 2000000, 3000000, 4000000, 5000000, 5000000, 5000000, 5000000,
            5000000, 5000000, 5000000, 5000000];
        BlockSlots live = new BlockSlots(BlockSlots.Config({usdc: address(usdc), devWallet: DEV, spinPrice: SPIN, potShareBps: 5000, prizes: pr}));
        for (uint256 i = 0; i < 64; i++) {
            bytes32[3] memory h = [keccak256(abi.encode(i, 0)), keccak256(abi.encode(i, 1)), keccak256(abi.encode(i, 2))];
            uint8[5][3] memory a = game.facesOf(h, i + 1);
            uint8[5][3] memory b = live.facesOf(h, i + 1);
            for (uint256 r = 0; r < 3; r++) for (uint256 j = 0; j < 5; j++) assertEq(a[r][j], b[r][j]);
            assertEq(game.pointsFor(a), live.pointsFor(b));
            assertEq(game.seedOf(h[0], i, 2), live.seedOf(h[0], i, 2));
        }
        uint256[16] memory d1 = game.distribution();
        uint256[16] memory d2 = live.distribution();
        for (uint256 k = 0; k < 16; k++) assertEq(d1[k], d2[k]);
    }

    // ================================================================== the constructor bounds

    function _bad(BlockSlotsV3.Config memory c) internal {
        vm.expectRevert(BlockSlotsV3.BadConfig.selector);
        new BlockSlotsV3(c);
    }

    function test_ctor_addresses() public {
        BlockSlotsV3.Config memory c = _cfg();
        c.router = address(0x1234); _bad(c);
        c = _cfg(); c.dest = address(0); _bad(c);
        c = _cfg(); c.devWallet = address(0); _bad(c);
        c = _cfg(); c.devWallet = address(router); _bad(c);
        c = _cfg(); c.devWallet = address(vault); _bad(c);
        c = _cfg(); c.devWallet = address(tb); _bad(c);
        c = _cfg(); c.devWallet = address(usdc); _bad(c);
        c = _cfg(); c.dest = address(router); _bad(c);
        c = _cfg(); c.dest = address(tb); _bad(c);
        c = _cfg(); c.dest = address(usdc); _bad(c);
        c = _cfg(); c.dest = vm.computeCreateAddress(address(this), vm.getNonce(address(this))); _bad(c);
        c = _cfg(); c.devWallet = vm.computeCreateAddress(address(this), vm.getNonce(address(this))); _bad(c);
        // a DEST with no code yet (the PREDICTED vault) is accepted
        c = _cfg(); c.dest = address(0xBEEF1234); new BlockSlotsV3(c);
    }

    function test_ctor_tokens() public {
        BlockSlotsV3.Config memory c = _cfg();
        c.expectedTblock = address(0); _bad(c);
        c = _cfg(); c.expectedTblock = address(wt); _bad(c);
        c = _cfg(); c.expectedUsdc = address(wt); _bad(c);
        MockERC20 u18 = new MockERC20("USD18", 18);
        c = _cfg(); c.router = address(new FakeRouter(address(tb), address(u18), 50e6)); c.expectedUsdc = address(u18); _bad(c);
        c = _cfg(); c.router = address(new FakeRouter(address(0xAB), address(usdc), 50e6)); c.expectedTblock = address(0xAB); _bad(c);
        c = _cfg(); c.router = address(new FakeRouter(address(tb), address(0xAC), 50e6)); c.expectedUsdc = address(0xAC); _bad(c);
    }

    function test_ctor_money_bounds() public {
        BlockSlotsV3.Config memory c = _cfg();
        c.spinPrice = 0; _bad(c);
        c = _cfg(); c.spinPrice = 50_000_001; _bad(c);
        c = _cfg(); c.spinPrice = 50_000_000; new BlockSlotsV3(c);
        c = _cfg(); c.devBps = 1001; _bad(c);
        c = _cfg(); c.devBps = 1000; new BlockSlotsV3(c);
        c = _cfg(); c.potShareBps = 0; _bad(c);
        c = _cfg(); c.potShareBps = 5001; _bad(c);
        c = _cfg(); c.potShareBps = 5000; new BlockSlotsV3(c);
    }

    function test_ctor_share_table() public {
        BlockSlotsV3.Config memory c = _cfg();
        c.shareBps[15] = 0; for (uint256 k = 0; k < 15; k++) c.shareBps[k] = 0; _bad(c);
        c = _cfg(); c.shareBps[15] = 5001; _bad(c);
        c = _cfg(); c.shareBps[15] = 5000; new BlockSlotsV3(c);
        c = _cfg(); c.shareBps[4] = 40; _bad(c);      // tier 4 under tier 3
        c = _cfg(); c.shareBps[1] = 1; _bad(c);       // tier 1 above tier 2
        c = _cfg(); c.shareBps[14] = 3999; _bad(c);   // tier 14 under tier 13
        c = _cfg(); c.shareBps[0] = 1; c.shareBps[1] = 0; _bad(c); // tier 0 above tier 1
        c = _cfg(); c.shareBps[15] = 3999; _bad(c);   // the top under tier 14
    }

    /// @dev the witness read by test-slots-v3-codehash-20261119.mjs: the arguments of `game` and its real extcodehash, which
    ///      codehash-blockslotsv3.mjs must reproduce from the artifact alone
    function test_codehash_witness() public {
        vm.createDir("scratch", true);
        uint16[16] memory t = _table();
        string memory s = "[";
        for (uint256 k = 0; k < 16; k++) s = string.concat(s, k == 0 ? "" : ",", vm.toString(uint256(t[k])));
        string memory j = string.concat('{"router":"', vm.toString(address(router)), '","devWallet":"', vm.toString(DEV),
            '","dest":"', vm.toString(address(vault)), '","tblock":"', vm.toString(address(tb)), '","usdc":"', vm.toString(address(usdc)));
        j = string.concat(j, '","spinPrice":"', vm.toString(SPIN), '","devBps":1000,"potShareBps":5000,"shareBps":', s,
            '],"codehash":"', vm.toString(address(game).codehash), '"}');
        vm.writeFile("scratch/blockslotsv3-codehash-witness.json", j);
    }

    /// @dev review aid: the runtime code hash depends on the constructor arguments (they are immutables), not on the address
    function test_codehash_is_args_not_address() public {
        BlockSlotsV3 a = new BlockSlotsV3(_cfg());
        BlockSlotsV3 b = new BlockSlotsV3(_cfg());
        assertTrue(address(a) != address(b));
        assertEq(address(a).codehash, address(b).codehash, "same args -> same runtime code hash at any address");
        BlockSlotsV3.Config memory c = _cfg();
        c.dest = address(0xD0D0);
        assertTrue(address(new BlockSlotsV3(c)).codehash != address(a).codehash, "another DEST -> another hash");
        c = _cfg();
        c.shareBps[3] = 51;
        assertTrue(address(new BlockSlotsV3(c)).codehash != address(a).codehash, "another table -> another hash");
        c = _cfg();
        c.potShareBps = 4999;
        assertTrue(address(new BlockSlotsV3(c)).codehash != address(a).codehash, "another pot share -> another hash");
    }
}
