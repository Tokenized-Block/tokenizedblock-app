// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {TBlockVaultV2} from "../src/TBlockVaultV2.sol";
import {TBlockLock} from "../src/TBlockLock.sol";
import {TBlockClaimGuarantee} from "../src/TBlockClaimGuarantee.sol";
import {V2VToken, FakeLikesV2, FakeContest2} from "./TBlockVaultV2.t.sol";

/// The guarantee against the REAL TBlockVaultV2 and TBlockLock (only the hearts contract is a settable fake, as in V2's own tests).
/// The week-0 story of 2026-11-18 is replayed: 3,000,000 locked, $15 = 3,000,000 at the week's start, 3,281,095 at its close.
contract TBlockClaimGuaranteeTest is Test {
    V2VToken t; FakeLikesV2 L; TBlockLock K; TBlockVaultV2 V; TBlockClaimGuarantee G;
    address A = address(0xA11CE); address B = address(0xB0B); address D2 = address(0xD2D2); address X = address(0xBAD);
    uint256 constant START_NEED = 3_000_000e18;
    uint256 constant CLOSE_NEED = 3_281_095e18;
    uint64 G0; uint64 constant EP = 7 days;
    uint256 constant VWIN = 14 days;

    function setUp() public {
        vm.warp(1_800_000_000); G0 = uint64(block.timestamp);
        t = new V2VToken(); K = new TBlockLock(address(t)); L = new FakeLikesV2(G0, EP, START_NEED, address(K));
        V = new TBlockVaultV2(TBlockVaultV2.Config({ tblock: address(t), likes: address(L), contest: address(new FakeContest2()), lock: address(K),
            rewardBps: 5_000, topBps: 2_000, rebateBps: 5_000, maxEpochBudget: 50_000_000e18, claimWindow: VWIN,
            maxFeedPerCall: 862_000e18, feedCooldown: 1 days, dev: address(this), dev2: D2 }), new address[](0));
        G = new TBlockClaimGuarantee(address(V));
        for (uint256 i; i < 2; i++) { address p = i == 0 ? A : B; t.mint(p, 20_000_000_000e18); vm.prank(p); t.approve(address(K), type(uint256).max); }
    }

    function _lock(address p, uint256 amount, uint256 dur) internal { vm.prank(p); K.lock(amount, block.timestamp + dur); }
    address constant F = address(0xF00D);
    function _fund(uint256 e, uint256 amount) internal { t.mint(F, amount); vm.startPrank(F); t.approve(address(G), amount); G.fund(e, amount); vm.stopPrank(); }

    /// week 0: photo at its start, A (3,000,000 locked) and B (10,000,000 locked) play, the price falls, V closes week 0
    function _weekZero() internal returns (uint256 budget) {
        _lock(A, 3_000_000e18, 120 days); _lock(B, 10_000_000e18, 120 days);
        assertEq(G.photo(0), START_NEED);
        L.play(0, A, 940_979e18); L.play(0, B, 186_000e18);
        t.mint(address(V), 4_000_000e18);
        L.setMin(CLOSE_NEED);                    // the price fell ~9 % during the week
        vm.warp(G0 + EP);
        budget = V.closeEpoch(0);
    }
    /// what V would pay A if its need were `need` (V's own arithmetic, recomputed independently here)
    function _expectedA(uint256 budget, uint256 need) internal view returns (uint256) {
        uint256 spent = 940_979e18; uint256 total = 940_979e18 + 186_000e18;
        uint256 share = budget * 8_000 / 10_000 * spent / total; uint256 cap = spent / 2; if (share > cap) share = cap;
        uint256 locked = 3_000_000e18; uint256 u = K.unlockAtOf(A); uint256 left = u - block.timestamp; if (left > 90 days) left = 90 days;
        uint256 amountBonus = locked * 15 >= need * 100 ? 1_500 : 0;
        uint256 f = 10_000 + amountBonus + 2_500 * left / 90 days;
        share = share * f / 17_500;
        uint256 top = budget * 2_000 / 10_000; if (top > cap) top = cap; top = top * f / 17_500; // A is the week's top
        return share + top;
    }

    function test_week_zero_story_vault_refuses_guarantee_pays() public {
        uint256 budget = _weekZero();
        vm.prank(A); vm.expectRevert(abi.encodeWithSelector(TBlockVaultV2.HoldTooLow.selector, 3_000_000e18, CLOSE_NEED)); V.claim(0);
        assertEq(G.needOf(0), START_NEED, "the guarantee asks for the week-start count");
        (uint256 opensAt,) = G.windowOf(0);
        vm.prank(A); vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.TooEarly.selector, opensAt)); G.claim(0);
        vm.warp(opensAt);
        vm.prank(A); vm.expectRevert(TBlockVaultV2.WindowClosed.selector); V.claim(0); // V's door is shut for good
        _fund(0, 2_000_000e18);
        uint256 before = t.balanceOf(A);
        vm.prank(A); uint256 paid = G.claim(0);
        assertGt(paid, 0);
        assertEq(paid, _expectedA(budget, START_NEED), "same arithmetic as V with the week-start need");
        assertEq(t.balanceOf(A) - before, paid);
        assertEq(G.paidIn(0), paid);
        vm.prank(A); vm.expectRevert(TBlockClaimGuarantee.AlreadyClaimed.selector); G.claim(0);
    }

    function test_paid_by_vault_never_paid_twice() public {
        _weekZero();
        vm.prank(B); uint256 v = V.claim(0);   // B passes V's rule (10,000,000 locked) and is paid at once by V
        assertGt(v, 0);
        (uint256 opensAt,) = G.windowOf(0); vm.warp(opensAt); _fund(0, 2_000_000e18);
        vm.prank(B); vm.expectRevert(TBlockClaimGuarantee.PaidByVault.selector); G.claim(0);
        (uint256 s, uint256 tb) = G.owed(0, B); assertEq(s + tb, 0);
    }

    function test_room_never_exceeds_what_v_reserved() public {
        uint256 budget = _weekZero();
        vm.prank(B); uint256 v = V.claim(0);
        (uint256 opensAt,) = G.windowOf(0); vm.warp(opensAt); _fund(0, 10_000_000e18);
        assertEq(G.roomOf(0), budget - v);
        vm.prank(A); uint256 a = G.claim(0);
        assertLe(v + a, budget);
        assertEq(G.roomOf(0), budget - v - a);
    }

    function test_unlocking_loses_the_guarantee() public {
        _weekZero();
        (uint256 opensAt,) = G.windowOf(0); vm.warp(opensAt); _fund(0, 2_000_000e18);
        vm.prank(A); K.requestWithdraw();
        uint256 now_ = K.activeLockedOf(A);
        vm.prank(A); vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.HoldTooLow.selector, now_, START_NEED)); G.claim(0);
    }

    function test_lock_must_still_last_seven_days() public {
        _lock(A, 3_000_000e18, 25 days);   // the guarantee opens at day 21 (7 + V's 14): 4 days left, under MIN_COMMIT
        G.photo(0); L.play(0, A, 100_000e18); t.mint(address(V), 1_000_000e18); L.setMin(CLOSE_NEED);
        vm.warp(G0 + EP); V.closeEpoch(0);
        (uint256 opensAt,) = G.windowOf(0); vm.warp(opensAt); _fund(0, 1_000_000e18);
        uint256 u = K.unlockAtOf(A);
        vm.prank(A); vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.NotCommitted.selector, u, block.timestamp + 7 days)); G.claim(0);
    }

    function test_no_photo_no_guarantee() public {
        _lock(A, 3_000_000e18, 120 days);
        L.play(0, A, 100_000e18); t.mint(address(V), 1_000_000e18); L.setMin(CLOSE_NEED);
        vm.warp(G0 + EP); V.closeEpoch(0);
        (uint256 opensAt,) = G.windowOf(0); vm.warp(opensAt);
        t.mint(F, 1e18); vm.startPrank(F); t.approve(address(G), 1e18);
        vm.expectRevert(TBlockClaimGuarantee.BadParams.selector); G.fund(0, 1e18); vm.stopPrank(); // a week without photo takes no funds
        assertEq(G.needOf(0), 0);
        vm.prank(A); vm.expectRevert(TBlockClaimGuarantee.NoPhoto.selector); G.claim(0);
    }

    function test_photo_rules() public {
        vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.NotThisWeek.selector, 0)); G.photo(1);
        G.photo(0);
        vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.AlreadyPhotographed.selector, START_NEED)); G.photo(0);
        vm.warp(G0 + EP + 1 days);  // week 1, its first day is over
        vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.PhotoClosed.selector, uint256(G0) + EP + 1 days)); G.photo(1);
        vm.warp(G0 + EP + 1 days - 1); assertEq(G.photo(1), START_NEED);
        assertEq(G.epochStart(1), uint256(G0) + EP);
    }

    function test_price_rise_still_helps() public {
        _weekZero();
        L.setMin(2_000_000e18);   // the price rose far above the week's start: V's own need falls below the photo
        assertEq(G.needOf(0), 2_000_000e18);
    }

    function test_not_funded_then_funded() public {
        _weekZero();
        (uint256 opensAt,) = G.windowOf(0); vm.warp(opensAt);
        (uint256 s, uint256 tb) = G.owed(0, A);
        vm.prank(A); vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.NotFunded.selector, 0, s + tb)); G.claim(0);
        _fund(0, s + tb);
        vm.prank(A); assertEq(G.claim(0), s + tb);
    }

    function test_window_closes() public {
        _weekZero();
        _fund(0, 2_000_000e18);
        (, uint256 closesAt) = G.windowOf(0); vm.warp(closesAt);
        vm.prank(A); vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.WindowClosed.selector, closesAt)); G.claim(0);
        t.mint(F, 1e18); vm.startPrank(F); t.approve(address(G), 1e18);
        vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.WindowClosed.selector, closesAt)); G.fund(0, 1e18); vm.stopPrank();
    }

    /// review F2/F3: a player V would have paid at the close price (forgot to claim, or waited for a better tier) gets nothing here
    function test_forgetter_is_not_paid() public {
        _lock(A, 4_000_000e18, 120 days);   // above the close need: V would have paid A
        G.photo(0); L.play(0, A, 300_000e18); t.mint(address(V), 4_000_000e18); L.setMin(CLOSE_NEED);
        vm.warp(G0 + EP); V.closeEpoch(0);
        (uint256 opensAt,) = G.windowOf(0); vm.warp(opensAt); _fund(0, 1_000_000e18);
        (uint256 s, uint256 tb) = G.owed(0, A); assertEq(s + tb, 0);
        vm.prank(A); vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.VaultWouldPay.selector, 4_000_000e18, CLOSE_NEED)); G.claim(0);
    }

    /// review F1: what is funded for one week never pays another; loose TBLOCK sent here pays nobody
    function test_funds_are_per_week() public {
        _weekZero();
        (uint256 opensAt,) = G.windowOf(0); vm.warp(opensAt);
        t.mint(address(G), 50_000_000e18);   // a plain transfer: committed to no week
        (uint256 s, uint256 tb) = G.owed(0, A);
        vm.prank(A); vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.NotFunded.selector, 0, s + tb)); G.claim(0);
        assertEq(G.unassigned(), 50_000_000e18);
    }

    /// review F4: a tiny keeper price at a week's start cannot make that week's need tiny
    function test_photo_floor() public {
        _weekZero();                         // V photographed CLOSE_NEED at week 0's close
        L.setMin(1e18);                      // a stolen keeper key pushed the price up wildly
        assertEq(G.photo(1), CLOSE_NEED * 8_000 / 10_000);
    }

    function test_expire_then_return_to_vault() public {
        uint256 budget = _weekZero(); budget;
        _fund(0, 2_000_000e18);
        (uint256 opensAt, uint256 closesAt) = G.windowOf(0); vm.warp(opensAt);
        vm.prank(A); uint256 paid = G.claim(0);
        vm.prank(X); vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.TooMuch.selector, 0)); G.returnToVault(1);
        vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.WindowOpen.selector, closesAt)); G.expire(0);
        vm.warp(closesAt);
        assertEq(G.expire(0), 2_000_000e18 - paid);
        vm.expectRevert(TBlockClaimGuarantee.AlreadyExpired.selector); G.expire(0);
        uint256 v0 = t.balanceOf(address(V));
        vm.prank(X); G.returnToVault(2_000_000e18 - paid);   // anyone, and only to V
        assertEq(t.balanceOf(address(V)) - v0, 2_000_000e18 - paid);
        assertEq(t.balanceOf(address(G)), 0);
    }

    function test_vault_not_closed() public {
        _lock(A, 3_000_000e18, 120 days); G.photo(0); L.play(0, A, 1e18);
        vm.prank(A); vm.expectRevert(TBlockClaimGuarantee.VaultNotClosed.selector); G.claim(0);
    }

    function test_non_player_gets_nothing() public {
        _weekZero();
        address C = address(0xC0C); t.mint(C, 10_000_000e18); vm.startPrank(C); t.approve(address(K), type(uint256).max); K.lock(3_100_000e18, block.timestamp + 120 days); vm.stopPrank(); // between the start and close needs, never played
        (uint256 opensAt,) = G.windowOf(0); vm.warp(opensAt); _fund(0, 2_000_000e18);
        vm.prank(C); vm.expectRevert(TBlockClaimGuarantee.NothingToClaim.selector); G.claim(0);
    }

    function test_loose_funds_go_back_to_v_only() public {
        t.mint(address(G), 1_000e18);
        uint256 v0 = t.balanceOf(address(V));
        vm.prank(X); G.returnToVault(400e18);
        assertEq(t.balanceOf(address(V)) - v0, 400e18);
        vm.expectRevert(abi.encodeWithSelector(TBlockClaimGuarantee.TooMuch.selector, 600e18)); G.returnToVault(601e18);
    }

    function test_constants_read_from_v() public view {
        assertEq(G.VAULT(), address(V)); assertEq(G.LIKES(), address(L)); assertEq(G.LOCK(), address(K)); assertEq(G.TBLOCK(), address(t));
        assertEq(G.TOP_BPS(), 2_000); assertEq(G.REBATE_BPS(), 5_000); assertEq(G.V_CLAIM_WINDOW(), VWIN); assertEq(G.MAX_FACTOR(), 17_500);
    }
}
