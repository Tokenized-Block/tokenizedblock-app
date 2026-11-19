// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Adversarial review of BlockSlotsV3 (2026-11-19). Each test_audit_* asserts the SAFE behaviour; a RED result is the finding proven
/// on the current source. test_audit_ok_* are soundness checks that must stay green. Harness: BlockSlotsV3Test (real TblockPayRouter
/// source on the payrouter mocks). Run (from contracts/): forge test --match-contract BlockSlotsV3AuditTest -vv
/// NOTE: inheriting the harness re-runs its 40 tests under this contract too; filter with --match-test test_audit.

import "forge-std/Test.sol";
import {BlockSlotsV3} from "../src/BlockSlotsV3.sol";
import {BlockSlotsV3Test, SlotsVaultMock} from "./BlockSlotsV3.t.sol";

contract BlockSlotsV3AuditTest is BlockSlotsV3Test {
    /* ------------------------------------------------------------------ M-1: TBLOCK funded before the game is wired is locked forever */

    /// @dev fund() has no wired() gate. A pot funded while the reserved slot is still in its ARM_DELAY (or before armGame) is stranded
    ///      for good if the slot never becomes active (DEV / DEV2 killGame, renounceRescue before armGame, vault not at the predicted
    ///      address): no spin can ever be paid, so no settle can ever pay it, and there is no other exit. SAFE: fund() refuses when !wired().
    function test_audit_fund_refused_while_not_wired() public {
        SlotsVaultMock v2 = new SlotsVaultMock(address(tb));
        v2.likes().set(PRICE_E18, block.timestamp);
        BlockSlotsV3.Config memory c = _cfg();
        c.dest = address(v2);
        BlockSlotsV3 g = new BlockSlotsV3(c); // v2 never lists it: the slot was killed during its ARM_DELAY
        assertFalse(g.wired());
        tb.mint(keeper, 1000e18);
        vm.startPrank(keeper);
        tb.approve(address(g), 1000e18);
        vm.expectRevert(BlockSlotsV3.NotWired.selector); // current source: fund() passes -> this test is RED
        g.fund(1000e18);
        vm.stopPrank();
    }

    /// @dev companion (green): what the stranding looks like. The funded TBLOCK is in the game, no spin can be bought, nothing moves it.
    function test_audit_ok_stranded_pot_has_no_exit() public {
        SlotsVaultMock v2 = new SlotsVaultMock(address(tb));
        v2.likes().set(PRICE_E18, block.timestamp);
        BlockSlotsV3.Config memory c = _cfg();
        c.dest = address(v2);
        BlockSlotsV3 g = new BlockSlotsV3(c);
        tb.mint(keeper, 1000e18);
        vm.startPrank(keeper);
        tb.approve(address(g), 1000e18);
        g.fund(1000e18);
        vm.stopPrank();
        uint256 floor = router.minOutFloor(SPIN - SPIN / 10);
        vm.prank(payer);
        vm.expectRevert(BlockSlotsV3.NotWired.selector);
        router.pay(address(g), SPIN, floor, block.timestamp, "");
        uint256[] memory ids = new uint256[](3);
        ids[0] = 0; ids[1] = 1; ids[2] = 2;
        assertEq(g.settleMany(ids), 0);
        vm.expectRevert(BlockSlotsV3.NotPending.selector);
        g.settle(1);
        vm.roll(block.number + 100_000);
        assertEq(g.pot(), 1000e18, "the pot is still all there");
        assertEq(tb.balanceOf(address(g)), 1000e18, "and can never leave: no spin, no owner, no withdraw");
    }

    /* ------------------------------------------------------------------ M-2: a winner not settled within 51.2 s loses the whole prize */

    /// @dev SETTLE_WINDOW = 256 blocks; Base produces a block every ~0.2 s (fork 59443000 -> 59443061: 61 blocks in 12 s), so a WIN
    ///      is forfeited ~51 s after its target if no keeper / player settles it. SAFE: a winner settled 300 blocks (~60 s) after its
    ///      target is still paid (e.g. EIP-2935 history, 8191 blocks, deployed on Base; see the fork test).
    function test_audit_winner_still_payable_after_one_minute() public {
        _seedPot(1000e18);
        (, uint256 id) = _spin(payer);
        uint256 t = _target(id);
        bytes32[3] memory h = _hashesFor(id, 6); // a 6 % win
        vm.roll(t + 300);
        _setHashes(t, h);
        uint256 b0 = tb.balanceOf(payer);
        game.settle(id); // current source: TooLate -> this test is RED
        assertGt(tb.balanceOf(payer), b0, "the winner was paid");
    }

    /* ------------------------------------------------------------------ L-1: settle order decides what each winner gets */

    /// @dev two winners on the same blocks. The prize is a share of the pot AT SETTLE and anyone may settle anyone's spin, so whoever
    ///      lands first (priority fee, the sequencer's ordering) takes more. SAFE (as a property): B's payout does not depend on whether
    ///      A was settled before it.
    function test_audit_payout_independent_of_settle_order() public {
        _seedPot(1000e18);
        (, uint256 a) = _spin(payer);
        (, uint256 b) = _spin(payer2);
        uint256 t = _target(a);
        assertEq(_target(b), t, "same target block");
        vm.roll(t + 3);
        bytes32[3] memory h;
        for (uint256 i = 0; i < 5_000; i++) {
            h = [keccak256(abi.encode("o0", i)), keccak256(abi.encode("o1", i)), keccak256(abi.encode("o2", i))];
            if (game.pointsFor(game.facesOf(h, a)) >= 4 && game.pointsFor(game.facesOf(h, b)) >= 3) break;
        }
        _setHashes(t, h);
        uint256 snap = vm.snapshotState();
        (, uint256 bFirst) = game.settle(b);
        vm.revertToState(snap);
        game.settle(a);
        (, uint256 bSecond) = game.settle(b);
        emit log_named_uint("B paid when settled first (raw)", bFirst);
        emit log_named_uint("B paid when settled after A (raw)", bSecond);
        assertEq(bSecond, bFirst, "B's prize should not depend on A's settle"); // RED: bSecond < bFirst
    }

    /* ------------------------------------------------------------------ soundness checks (green) */

    /// @dev the expected share per spin of the proposed table, and the pot size at which a 0.50 USDC spin is +EV for the pot alone
    function test_audit_ok_measure_ev_breakeven() public view {
        uint256 num = game.expectedShareNumerator();
        uint256 ppm = num * 1e6 / (game.DIST_DENOM() * 10_000);
        assertEq(ppm, 2560, "0.2560 % of the pot per spin");
        // a spin is +EV (pot prize only) when pot x 0.00256 > 0.50 USDC: pot > ~195 USDC worth of TBLOCK;
        // with no funding the pot settles where inflow 0.225 USDC (45 % of the price) = outflow pot x 0.00256: ~88 USDC worth
    }

    /// @dev random interleavings of spins, funds, donations and settles: pot <= balance always, every payout <= pot / 2, the pot is
    ///      never emptied, no USDC is held
    function test_audit_ok_fuzz_pot_accounting(uint256 seed) public {
        uint256 settledSum;
        uint256 funded;
        for (uint256 step = 0; step < 24; step++) {
            uint256 r = uint256(keccak256(abi.encode(seed, step)));
            uint256 op = r % 4;
            if (op == 0 || game.spinCount() == 0) {
                _spin(r % 2 == 0 ? payer : payer2);
            } else if (op == 1) {
                uint256 amt = (r >> 8) % 1e24 + 1;
                _seedPot(amt);
                funded += amt;
            } else if (op == 2) {
                tb.mint(address(game), (r >> 8) % 1e21); // a donation: never the pot
            } else {
                uint256 id = (r >> 8) % game.spinCount() + 1;
                (, uint40 tg, BlockSlotsV3.Status st) = game.spins(id);
                if (st != BlockSlotsV3.Status.Pending) continue;
                if (block.number < uint256(tg) + 3) vm.roll(uint256(tg) + 3);
                if (block.number > uint256(tg) + 256) continue;
                for (uint256 k = 0; k < 3; k++) vm.setBlockhash(uint256(tg) + k, keccak256(abi.encode(r, k)));
                uint256 p = game.pot();
                (, uint256 payout) = game.settle(id);
                assertLe(payout, p / 2, "never more than half the pot");
                settledSum += payout;
                if (p > 1) assertGt(game.pot(), 0, "never emptied");
            }
            _invariant();
        }
    }

    /// @dev the play recorded is never more than the TBLOCK that actually reached DEST, whatever the pool gives per USDC
    function test_audit_ok_play_never_exceeds_tblock_delivered() public {
        for (uint256 i = 0; i < 5; i++) {
            // the hearts' price wanders up to 10x away from the pool's in both directions (a stale keeper within 6 h)
            uint256 pr = i % 2 == 0 ? PRICE_E18 / (1 + i * 2) : PRICE_E18 * (1 + i * 2);
            vault.likes().set(pr, block.timestamp);
            uint256 v0 = tb.balanceOf(address(vault));
            uint256 cap = game.playCap(SPIN);
            (uint256 out,) = _spin(payer);
            (, uint256 toDest) = game.splitOf(out);
            assertEq(tb.balanceOf(address(vault)) - v0, toDest);
            assertLe(vault.lastAmount(), toDest, "recorded <= delivered");
            assertLe(vault.lastAmount(), cap, "recorded <= cap");
        }
    }
}
