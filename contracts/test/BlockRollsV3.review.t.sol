// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./BlockRollsV3.t.sol";

/// The independent review of BlockRollsV3 (85772e8c, 2026-11-19), ported as REGRESSIONS: each proof of the review (R1..R5) is kept, now
/// asserting the fix the lead decided (F1..F6). Reuses BlockRollsV3Test's setUp (the real router source on mock pools).
contract BlockRollsV3Review is BlockRollsV3Test {
    /// @dev the EIP-2935 runtime code, read with eth_getCode on the base-anvil fork (block 59,443,061) at the address BlockRollsV3 pins
    bytes constant HISTORY_CODE = hex"3373fffffffffffffffffffffffffffffffffffffffe14604657602036036042575f35600143038111604257611fff81430311604257611fff9006545f5260205ff35b5f5ffd5b5f35611fff60014303065500";

    function _buyer(uint160 i) internal returns (address p) {
        p = address(uint160(0xA000) + i);
        usdc.mint(p, 1_000_000_000);
        vm.prank(p);
        usdc.approve(address(router), type(uint256).max);
    }

    /// @dev the history contract as on Base: its code, and the hash of block t in its ring slot t % 8191
    function _history(uint256 t, bytes32 h) internal {
        address hist = game.BLOCK_HISTORY();
        if (hist.code.length == 0) vm.etch(hist, HISTORY_CODE);
        vm.store(hist, bytes32(t % 8191), h);
    }

    /// R1 -> F1: the only buyer who closes the day and stays silent when the hash does not name him can no longer re-arm at will:
    ///   any other caller draws (and is paid the bounty), and without a draw he must wait the whole 8000-block window.
    function test_F1_silent_closer_cannot_grind() public {
        address attacker = _buyer(1);
        _pass(attacker);
        for (uint160 i = 2; i <= 8; i++) _pass(_buyer(i));
        uint32 day = game.today();
        (uint256 dp,,) = game.dayPots(day);
        vm.warp(block.timestamp + 1 days);
        vm.prank(attacker);
        game.closeDay(day);
        (, uint40 t,) = game.dayPots(day);
        // a hash that does NOT name the attacker
        bytes32 h;
        address[] memory b = game.buyersOf(day);
        for (uint256 k = 0; ; k++) { h = keccak256(abi.encode("hash", k)); if (b[uint256(h) % b.length] != attacker) break; }
        vm.roll(uint256(t) + 257);
        _history(uint256(t), h); // past blockhash(): served by the history contract
        vm.prank(attacker);
        vm.expectRevert(BlockRollsV3.StillSettleable.selector);
        game.closeDay(day); // re-arm refused: the window is 8000 blocks, not 256
        address bot = address(0xB07);
        vm.prank(bot);
        (address w, uint256 amt) = game.drawDay(day);
        assertTrue(w != attacker);
        assertEq(tb.balanceOf(bot), dp * 50 / 10_000, "the bot that draws is paid the 0.5 % bounty");
        assertEq(amt, dp - dp * 50 / 10_000);
        vm.prank(attacker);
        vm.expectRevert(BlockRollsV3.DayDone.selector);
        game.closeDay(day);
        assertEq(tb.balanceOf(attacker), 0, "the attacker got nothing");
    }

    /// R2 -> F3: a stale hearts price REFUSES the payment (StalePrice), for a roll and for a pass; nothing is taken
    function test_F3_stale_price_refuses_the_payment() public {
        vault.likes().set(PRICE_E18, block.timestamp);
        vm.warp(block.timestamp + 6 hours + 1);
        assertEq(game.playCap(ROLL), 0);
        uint256 p0 = usdc.balanceOf(payer);
        uint256 fr = router.minOutFloor(ROLL - ROLL / 10);
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.StalePrice.selector);
        router.pay(rollPort, ROLL, fr, block.timestamp, abi.encode(_g(1, 2, 3, 4, 5)));
        uint256 fp = router.minOutFloor(PASS - PASS / 10);
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.StalePrice.selector);
        router.pay(passPort, PASS, fp, block.timestamp, "");
        assertEq(usdc.balanceOf(payer), p0, "nothing taken");
        assertEq(vault.records(), 0);
    }

    /// R3 -> F6: RouterPaid's last field is the play OFFERED (the vault may record less or nothing); same event signature
    function test_F6_router_paid_reports_the_play_offered() public {
        vault.setMode(1); // the vault's recordPlay fails: the game ignores it
        vm.recordLogs();
        uint256 out = _roll(payer, _g(1, 2, 3, 4, 5));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 t0 = keccak256("RouterPaid(address,uint8,uint256,uint256,uint256,uint256,uint256,uint256)");
        uint256 offered;
        bool seen;
        for (uint256 i; i < logs.length; i++) if (logs[i].emitter == address(game) && logs[i].topics[0] == t0) {
            seen = true;
            (,,,,, offered) = abi.decode(logs[i].data, (uint256, uint256, uint256, uint256, uint256, uint256));
        }
        assertTrue(seen, "RouterPaid keeps its signature");
        assertEq(offered, game.playFor(ROLL, out), "playOffered = playFor");
        assertEq(vault.records(), 0, "the vault recorded nothing: offered is never recorded play");
    }

    /// R4 -> F4: a pass now feeds the roll pot with what its 30 free rolls are expected to take from it, at most its pot share
    function test_F4_pass_feeds_the_roll_pot_its_rolls_take() public {
        for (uint256 i; i < 10; i++) _roll(payer2, _g(0, 0, 0, 0, 0));
        uint256 potBefore = game.pot();
        uint32 day = game.today();
        uint256 out = _pass(payer);
        uint256 toPot = out * 5000 / 10_000;
        uint256 expect = potBefore * 30 * game.EXPECTED_TAKE_E18() / 1e18;
        assertGt(expect, 0);
        assertLt(expect, toPot, "here the cap does not bind");
        assertEq(game.pot() - potBefore, expect, "the roll pot gets the expected take of 30 free rolls");
        (uint256 dp,,) = game.dayPots(day);
        assertEq(dp, toPot - expect, "the rest of the pass's pot share is the day pot");
        assertEq(game.held(), game.pot() + dp);
    }

    function test_F4_pass_feed_capped_by_its_pot_share() public {
        tb.mint(payer2, 1_000_000_000e18);
        vm.startPrank(payer2);
        tb.approve(address(game), type(uint256).max);
        game.fund(1_000_000_000e18); // a huge pot: 30 rolls expect more than the pass's pot share
        vm.stopPrank();
        uint256 potBefore = game.pot();
        uint32 day = game.today();
        uint256 out = _pass(payer);
        assertEq(game.pot() - potBefore, out * 5000 / 10_000, "all of the pass's pot share, never more");
        (uint256 dp,,) = game.dayPots(day);
        assertEq(dp, 0);
        assertEq(tb.balanceOf(address(vault)), out - out * 5000 / 10_000, "DEST's half is untouched");
    }

    /// F4: the expected take is derived from the EXACT best-guess score distribution (an upper bound for any guess)
    function test_F4_expected_take_is_the_exact_best_guess_expectation() public {
        // per-trait best counts, enumerated here: hue band over the 2 hue bytes, then one byte per other trait
        uint256[6] memory bandCount;
        for (uint256 u = 0; u < 65536; u++) bandCount[(((u % 361) + 30) % 360) / 60]++;
        uint256 bestBand;
        for (uint256 k = 0; k < 6; k++) if (bandCount[k] > bestBand) bestBand = bandCount[k];
        assertEq(bestBand, 11071);
        uint256[5] memory num = [bestBand, uint256(26), 14, 29, 32]; // ceil(256/10), ceil(256/19), ceil(256/9), 256/8
        uint256[5] memory den = [uint256(65536), 256, 256, 256, 256];
        uint256[6] memory d;
        d[0] = 1;
        for (uint256 i = 0; i < 5; i++) {
            uint256[6] memory n;
            for (uint256 k = 0; k <= i; k++) { n[k] += d[k] * (den[i] - num[i]); n[k + 1] += d[k] * num[i]; }
            d = n;
        }
        assertEq(d[0] + d[1] + d[2] + d[3] + d[4] + d[5], 1 << 48, "the distribution sums to 2^48");
        uint256[6] memory bps = [uint256(0), 0, 20, 200, 1000, 5000];
        uint256 sum;
        for (uint256 k = 2; k <= 5; k++) sum += d[k] * bps[k];
        assertEq(game.EXPECTED_TAKE_E18(), sum * 1e18 / ((1 << 48) * 10_000), "the contract's constant = this derivation");
        // 4.554e-4 of the pot per roll (the review's 4.4e-4 was a typical guess; the best guess takes a little more)
        assertGt(game.EXPECTED_TAKE_E18(), 4.4e14);
        assertLt(game.EXPECTED_TAKE_E18(), 4.6e14);
    }

    /// R5 -> F2: the window is 8000 blocks (1,600 s at 0.2 s blocks), served past 256 blocks by the EIP-2935 history contract
    function test_F2_settle_through_the_history_contract() public {
        assertEq(game.SETTLE_WINDOW() * 200 / 1000, 1600, "1,600 s at 200 ms per block");
        (bytes32 h, uint8[5] memory face) = _winningHash();
        _roll(payer2, _g(0, 0, 0, 0, 0));
        _roll(payer, face);
        uint256 id = game.rollCount();
        (, uint40 tgt,,) = game.rolls(id);
        vm.roll(uint256(tgt) + 7999);
        _history(uint256(tgt), h);
        assertEq(game.hashOf(uint256(tgt)), h, "the history contract answers 7,999 blocks back");
        uint256 p = game.pot();
        (uint8 score, uint256 payout) = game.settle(id);
        assertEq(score, 5);
        assertEq(payout, p / 2);
        // beyond the ring (8191) nothing is read, and beyond the window the settle is late
        vm.roll(uint256(tgt) + 8192);
        assertEq(game.hashOf(uint256(tgt)), bytes32(0));
        assertEq(game.hashOf(block.number), bytes32(0), "the current block has no hash yet");
    }

    function test_F2_window_edge() public {
        _roll(payer, _g(1, 1, 1, 1, 1));
        (, uint40 tgt,,) = game.rolls(1);
        vm.roll(uint256(tgt) + 8000);
        _history(uint256(tgt), keccak256("edge"));
        game.settle(1); // the last block of the window still settles
        _roll(payer, _g(1, 1, 1, 1, 1));
        (, uint40 t2,,) = game.rolls(2);
        vm.roll(uint256(t2) + 8001);
        _history(uint256(t2), keccak256("late"));
        vm.expectRevert(BlockRollsV3.TooLate.selector);
        game.settle(2);
    }

    /// F5: after 30 days with no paid roll and no pass, anyone sends the leftover pots to DEST; never before; a payment resets it
    function test_F5_sweep_after_30_idle_days_only() public {
        _roll(payer, _g(1, 1, 1, 1, 1));
        uint32 day = game.today();
        _pass(payer2);
        uint256 p = game.pot();
        (uint256 dp,,) = game.dayPots(day);
        vm.warp(block.timestamp + 30 days - 1);
        vm.expectRevert(BlockRollsV3.NotIdle.selector);
        game.sweep();
        vm.expectRevert(BlockRollsV3.NotIdle.selector);
        game.sweepDay(day);
        vm.warp(block.timestamp + 1);
        uint256 d0 = tb.balanceOf(address(vault));
        assertEq(game.sweep(), p);
        assertEq(game.sweepDay(day), dp);
        assertEq(tb.balanceOf(address(vault)) - d0, p + dp, "all to DEST");
        assertEq(game.pot(), 0);
        assertEq(game.held(), 0);
        assertEq(tb.balanceOf(address(game)), 0);
        vm.expectRevert(BlockRollsV3.DayDone.selector);
        game.sweepDay(day);
        vm.expectRevert(BlockRollsV3.DayDone.selector);
        game.closeDay(day); // a swept day cannot be drawn any more
        vm.expectRevert(BlockRollsV3.ZeroAmount.selector);
        game.sweep();
        // a new paid roll: the game lives on, and the clock restarts
        vault.likes().set(PRICE_E18, block.timestamp);
        _roll(payer, _g(1, 1, 1, 1, 1));
        vm.warp(block.timestamp + 29 days);
        vm.expectRevert(BlockRollsV3.NotIdle.selector);
        game.sweep();
    }

    function test_F5_sweep_short_arrival_reverts() public {
        _roll(payer, _g(1, 1, 1, 1, 1));
        vm.warp(block.timestamp + 30 days);
        tb.setFee(100);
        tb.setFeeTo(address(vault));
        vm.expectRevert(BlockRollsV3.TransferFailed.selector);
        game.sweep();
    }

    function test_F5_pass_resets_the_idle_clock() public {
        _roll(payer, _g(1, 1, 1, 1, 1));
        vm.warp(block.timestamp + 20 days);
        vault.likes().set(PRICE_E18, block.timestamp);
        _pass(payer2);
        vm.warp(block.timestamp + 20 days);
        vm.expectRevert(BlockRollsV3.NotIdle.selector);
        game.sweep();
        assertEq(game.lastPaidAt(), block.timestamp - 20 days);
    }

    /// F2: the history address is the EIP-2935 system contract (probed on the Base fork), never another
    function test_F2_history_address_pinned() public view {
        assertEq(game.BLOCK_HISTORY(), 0x0000F90827F1C53a10cb7A02335B175320002935);
        assertEq(game.HISTORY_WINDOW(), 8191);
    }

    /// F2: settleMany reads old hashes through the history contract too
    function test_F2_settleMany_through_the_history_contract() public {
        (bytes32 h, uint8[5] memory face) = _winningHash();
        uint8[5] memory lose;
        for (uint256 i = 0; i < 5; i++) lose[i] = face[i] == 0 ? 1 : 0; // 0 traits in common
        _roll(payer2, lose);
        _roll(payer, face);
        (, uint40 tgt,,) = game.rolls(2);
        vm.roll(uint256(tgt) + 1000);
        _history(uint256(tgt), h);
        uint256[] memory ids = new uint256[](2);
        ids[0] = 1; ids[1] = 2;
        uint256 p = game.pot();
        uint256 b0 = tb.balanceOf(payer);
        assertEq(game.settleMany(ids), 2);
        assertEq(tb.balanceOf(payer) - b0, p / 2, "the winner paid from a 1,000-block-old hash");
    }

    /// F4: the expected take counts only the scores that win (minScore 3: the 2-trait share is out)
    function test_F4_expected_take_follows_min_score() public {
        BlockRollsV3.Config memory c = _cfg();
        c.minScore = 3;
        BlockRollsV3 g3 = new BlockRollsV3(c);
        assertLt(g3.EXPECTED_TAKE_E18(), game.EXPECTED_TAKE_E18());
        uint256 sum3 = 2979348817152 * 200 + 171573717376 * 1000 + 3739695232 * 5000;
        assertEq(g3.EXPECTED_TAKE_E18(), sum3 * 1e18 / ((1 << 48) * 10_000), "minScore 3: tiers 3, 4, 5 only");
    }
}
