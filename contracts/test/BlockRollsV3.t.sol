// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {TblockPayRouter} from "../src/TblockPayRouter.sol";
import {BlockRollsV3, BlockRollsV3Port} from "../src/BlockRollsV3.sol";
import {MockERC20, MockAeroPool, MockPoolManager} from "./payrouter/Mocks.sol";

/// @dev the hearts' price as the vault V3 names it (LIKES()): USD x 1e18 per TBLOCK, and when it was set
contract RollsLikesMock {
    uint256 public price;
    uint256 public priceSetAt;
    function set(uint256 p, uint256 at) external { price = p; priceSetAt = at; }
}

/// @dev the holders vault V3 as this game sees it: lists ONE game (or none), names its hearts, records every play with its caller.
///      `mode` 1 = recordPlay reverts (the game must ignore it).
contract RollsVaultMock {
    address public immutable TBLOCK;
    address public listed;
    RollsLikesMock public likes;
    uint8 public mode;
    /// @dev a record that needs this much gas at entry (the real vault's worst case is close to the game's 100k PLAY_GAS)
    uint256 public needGas;
    function setNeedGas(uint256 g) external { needGas = g; }
    /// @dev 3 storage slots per record: it must fit in the game's PLAY_GAS (100k) like the real vault (payrouter/Mocks.sol note).
    ///      The caller is checked (only the listed game), not stored.
    uint256 public records;
    address public lastPlayer;
    uint256 public lastAmount;
    constructor(address t) { TBLOCK = t; likes = new RollsLikesMock(); }
    function list(address g) external { listed = g; }
    function setMode(uint8 m) external { mode = m; }
    function LIKES() external view returns (address) { return address(likes); }
    function isGame(address a) external view returns (bool) { return a != address(0) && a == listed; }
    function recordPlay(address player, uint256 tblock) external {
        require(gasleft() >= needGas, "vault: starved");
        require(mode != 1, "vault says no");
        require(msg.sender == listed, "not a game");
        records += 1; lastPlayer = player; lastAmount = tblock;
    }
}

/// @dev BlockRollsV3 through the REAL TblockPayRouter source (its guards, floors, balance checks) on the payrouter suite's mock pools
contract BlockRollsV3Test is Test {
    MockERC20 usdc;
    MockERC20 wt;
    MockERC20 tb;
    MockAeroPool aero;
    MockPoolManager pm;
    TblockPayRouter router;
    RollsVaultMock vault;
    BlockRollsV3 game;
    address rollPort;
    address passPort;
    address constant DEV = address(0xDE7);
    address payer = address(0xBEEF);
    address payer2 = address(0xCAFE);
    uint256 constant ROLL = 500_000;
    uint256 constant PASS = 10_000_000;
    uint256 constant PRICE_E18 = 5e12; // 0.000005 USD per TBLOCK

    function _cfg() internal view returns (BlockRollsV3.Config memory c) {
        c = BlockRollsV3.Config({router: address(router), devWallet: DEV, dest: address(vault), expectedTblock: address(tb),
            expectedUsdc: address(usdc), rollPrice: ROLL, passPrice: PASS, passRolls: 30, passWindow: 1 days, devBps: 1000,
            potShareBps: 5000, prize5Bps: 5000, prize4Bps: 1000, prize3Bps: 200, prize2Bps: 20, minScore: 2});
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
        vault = new RollsVaultMock(address(tb));
        vault.likes().set(PRICE_E18, block.timestamp);
        game = new BlockRollsV3(_cfg());
        vault.list(address(game));
        rollPort = game.ROLL_PORT();
        passPort = game.PASS_PORT();
        for (uint256 i = 0; i < 2; i++) {
            address p = i == 0 ? payer : payer2;
            usdc.mint(p, 1_000_000_000);
            vm.prank(p);
            usdc.approve(address(router), type(uint256).max);
        }
    }

    function _g(uint8 a, uint8 b, uint8 c, uint8 d, uint8 e) internal pure returns (uint8[5] memory g) { g = [a, b, c, d, e]; }

    function _roll(address who, uint8[5] memory g) internal returns (uint256 out) {
        uint256 floor = router.minOutFloor(ROLL - ROLL / 10);
        vm.prank(who);
        out = router.pay(rollPort, ROLL, floor, block.timestamp, abi.encode(g));
    }

    function _pass(address who) internal returns (uint256 out) {
        uint256 floor = router.minOutFloor(PASS - PASS / 10);
        vm.prank(who);
        out = router.pay(passPort, PASS, floor, block.timestamp, "");
    }

    /// @dev the hash whose face is `g`: search a few hashes, take the first face, then guess it
    function _winningHash() internal view returns (bytes32 h, uint8[5] memory face) {
        h = keccak256("block 1002");
        face = game.faceOf(h);
    }

    function _invariant() internal view {
        assertLe(game.held(), tb.balanceOf(address(game)), "held <= balance");
    }

    // ------------------------------------------------------------------ the payment split

    function test_roll_through_router_split_exact() public {
        uint256 dev0 = usdc.balanceOf(DEV);
        uint256 p0 = usdc.balanceOf(payer);
        uint256 out = _roll(payer, _g(1, 2, 3, 4, 5));
        assertEq(p0 - usdc.balanceOf(payer), ROLL, "payer pays exactly the roll price");
        assertEq(usdc.balanceOf(DEV) - dev0, ROLL / 10, "exactly 10 % to DEV, in USDC");
        uint256 toPot = out * 5000 / 10_000;
        assertEq(game.pot(), toPot, "half of the TBLOCK bought in the roll pot");
        assertEq(tb.balanceOf(address(vault)), out - toPot, "the rest in DEST");
        assertEq(game.held(), game.pot(), "held = pot");
        assertEq(tb.balanceOf(address(game)), game.held(), "the game holds exactly its pots");
        assertEq(tb.balanceOf(game.ROLL_PORT()), 0, "the port keeps nothing");
        assertEq(usdc.balanceOf(address(game)), 0, "no USDC here");
        assertEq(game.rollCount(), 1);
        (address pl, uint40 tgt, BlockRollsV3.Status st,) = game.rolls(1);
        assertEq(pl, payer, "the roll is the payer's (router's msg.sender)");
        assertEq(uint256(tgt), block.number + 2);
        assertEq(uint256(st), uint256(BlockRollsV3.Status.Pending));
        assertEq(vault.records(), 1, "one play recorded");
        assertEq(vault.lastPlayer(), payer);
        assertEq(vault.lastAmount(), game.playFor(ROLL, out), "the play = playFor (the mock only accepts the listed game as caller)");
        assertGt(vault.lastAmount(), 0);
        assertLe(vault.lastAmount(), out - toPot, "never more play than reached DEST");
    }

    function test_pass_through_router_split_exact_and_rolls() public {
        uint256 dev0 = usdc.balanceOf(DEV);
        uint32 day = game.today();
        uint256 out = _pass(payer);
        assertEq(usdc.balanceOf(DEV) - dev0, PASS / 10, "exactly 1 USDC to DEV");
        uint256 toPot = out / 2;
        (uint256 dp,,) = game.dayPots(day);
        assertEq(dp, toPot, "half in the day pot");
        assertEq(game.pot(), 0, "the roll pot is not fed by a pass");
        assertEq(tb.balanceOf(address(vault)), out - toPot, "the rest in DEST");
        assertEq(game.held(), dp);
        (uint32 left, uint64 exp) = game.passes(payer);
        assertEq(left, 30);
        assertEq(exp, uint64(block.timestamp + 1 days));
        assertEq(game.buyerCount(day), 1);
        for (uint256 i = 0; i < 30; i++) { vm.prank(payer); game.rollWithPass(_g(0, 0, 0, 0, 0)); }
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.NoPass.selector);
        game.rollWithPass(_g(0, 0, 0, 0, 0));
        assertEq(game.rollCount(), 30);
    }

    function test_pass_event_fields_kept() public {
        uint32 day = game.today();
        uint256 floor = router.minOutFloor(PASS - PASS / 10);
        vm.recordLogs();
        vm.prank(payer);
        uint256 out = router.pay(passPort, PASS, floor, block.timestamp, "");
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 t0 = keccak256("PassBought(address,uint32,uint32,uint64,uint256,uint256)");
        bool seen;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter != address(game) || logs[i].topics[0] != t0) continue;
            seen = true;
            assertEq(address(uint160(uint256(logs[i].topics[1]))), payer);
            assertEq(uint32(uint256(logs[i].topics[2])), day);
            (uint32 left, uint64 exp, uint256 paid, uint256 potAfter) = abi.decode(logs[i].data, (uint32, uint64, uint256, uint256));
            assertEq(left, 30); assertEq(exp, uint64(block.timestamp + 1 days));
            assertEq(paid, PASS, "paid stays the USDC price");
            assertEq(potAfter, out / 2, "dayPotAfter = TBLOCK in the day pot");
        }
        assertTrue(seen, "PassBought emitted by the game with the old signature");
    }

    function test_second_pass_refused_while_active() public {
        _pass(payer);
        uint256 floor = router.minOutFloor(PASS - PASS / 10);
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.PassActive.selector);
        router.pay(passPort, PASS, floor, block.timestamp, "");
    }

    // ------------------------------------------------------------------ the gates

    function test_not_wired_takes_nothing() public {
        vault.list(address(0));
        uint256 p0 = usdc.balanceOf(payer);
        uint256 floor = router.minOutFloor(ROLL - ROLL / 10);
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.NotWired.selector);
        router.pay(rollPort, ROLL, floor, block.timestamp, abi.encode(_g(1, 1, 1, 1, 1)));
        assertEq(usdc.balanceOf(payer), p0, "nothing taken");
    }

    function test_portPaid_only_from_the_ports() public {
        tb.mint(address(game), 1e18);
        vm.expectRevert(BlockRollsV3.NotPort.selector);
        game.portPaid(payer, ROLL, 1e18, 1e18, abi.encode(_g(1, 1, 1, 1, 1)));
    }

    function test_port_onPaid_only_from_the_router() public {
        address port = game.ROLL_PORT();
        tb.mint(port, 1e18);
        vm.expectRevert(BlockRollsV3Port.NotRouter.selector);
        BlockRollsV3Port(port).onPaid(payer, ROLL, 1e18, abi.encode(_g(1, 1, 1, 1, 1)));
    }

    function test_port_claimed_output_not_held_refused() public {
        address port = game.ROLL_PORT();
        tb.mint(port, 1e18);
        vm.prank(address(router));
        vm.expectRevert(BlockRollsV3Port.BadPayment.selector);
        BlockRollsV3Port(port).onPaid(payer, ROLL, 2e18, abi.encode(_g(1, 1, 1, 1, 1)));
    }

    function test_port_wrong_amount_refused() public {
        address port = game.ROLL_PORT();
        tb.mint(port, 1e18);
        vm.prank(address(router));
        vm.expectRevert(BlockRollsV3Port.BadPayment.selector);
        BlockRollsV3Port(port).onPaid(payer, PASS, 1e18, abi.encode(_g(1, 1, 1, 1, 1)));
    }

    function test_router_cannot_pay_the_core_or_a_wrong_price() public {
        vm.prank(payer);
        vm.expectRevert();
        router.pay(address(game), ROLL, 1, block.timestamp, abi.encode(_g(1, 1, 1, 1, 1)));
        uint256 floor = router.minOutFloor(PASS - PASS / 10);
        vm.prank(payer);
        vm.expectRevert(TblockPayRouter.PriceMismatch.selector);
        router.pay(rollPort, PASS, floor, block.timestamp, abi.encode(_g(1, 1, 1, 1, 1)));
    }

    function test_ports_name_their_price_and_split() public view {
        assertEq(BlockRollsV3Port(game.ROLL_PORT()).PRICE_USDC(), ROLL);
        assertEq(BlockRollsV3Port(game.PASS_PORT()).PRICE_USDC(), PASS);
        (address d, uint16 b) = BlockRollsV3Port(game.ROLL_PORT()).USDC_SPLIT();
        assertEq(d, DEV); assertEq(b, 1000);
        (d, b) = BlockRollsV3Port(game.PASS_PORT()).USDC_SPLIT();
        assertEq(d, DEV); assertEq(b, 1000);
        assertEq(BlockRollsV3Port(game.ROLL_PORT()).CORE(), address(game));
        assertEq(BlockRollsV3Port(game.ROLL_PORT()).ROUTER(), address(router));
        assertEq(game.VAULT(), address(vault));
        assertEq(game.ROUTER(), address(router));
        assertEq(game.TBLOCK(), address(tb));
    }

    function test_bad_guess_refused_whole() public {
        uint256 p0 = usdc.balanceOf(payer);
        uint256 floor = router.minOutFloor(ROLL - ROLL / 10);
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.BadGuess.selector);
        router.pay(rollPort, ROLL, floor, block.timestamp, abi.encode(_g(6, 0, 0, 0, 0)));
        assertEq(usdc.balanceOf(payer), p0);
    }

    // ------------------------------------------------------------------ the play recorded

    function test_play_capped_by_the_hearts_price_and_zero_when_stale() public {
        // a very high TBLOCK price: the cap binds
        vault.likes().set(1e18, block.timestamp);
        uint256 out = _roll(payer, _g(1, 1, 1, 1, 1));
        uint256 cap = (ROLL - ROLL / 10) * 1e30 * 12_000 / (1e18 * 10_000);
        assertLt(cap, out, "the cap binds in this case");
        assertEq(vault.lastAmount(), cap / 2, "cap x the DEST share");
        // review F3: a stale price REFUSES the payment (StalePrice), nothing is taken
        vault.likes().set(PRICE_E18, block.timestamp - 6 hours - 1);
        uint256 p0 = usdc.balanceOf(payer);
        uint256 floor = router.minOutFloor(ROLL - ROLL / 10);
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.StalePrice.selector);
        router.pay(rollPort, ROLL, floor, block.timestamp, abi.encode(_g(1, 1, 1, 1, 1)));
        assertEq(usdc.balanceOf(payer), p0, "nothing taken");
        assertEq(vault.records(), 1);
        assertEq(game.rollCount(), 1);
    }

    function test_vault_record_revert_does_not_block() public {
        vault.setMode(1);
        _roll(payer, _g(1, 1, 1, 1, 1));
        assertEq(vault.records(), 0);
        assertEq(game.rollCount(), 1);
    }

    // ------------------------------------------------------------------ the prize: a share of the pot, never more

    function test_settle_win_pays_a_share_of_the_pot() public {
        (bytes32 h, uint8[5] memory face) = _winningHash();
        _roll(payer2, _g(0, 0, 0, 0, 0)); // feeds the pot
        _roll(payer, face);
        uint256 potBefore = game.pot();
        (, uint40 tgt,,) = game.rolls(2);
        vm.roll(uint256(tgt) + 1);
        vm.setBlockhash(uint256(tgt), h);
        uint256 b0 = tb.balanceOf(payer);
        (uint8 score, uint256 payout) = game.settle(2);
        assertEq(score, 5);
        assertEq(payout, potBefore * 5000 / 10_000, "5 traits = half of the pot");
        assertEq(tb.balanceOf(payer) - b0, payout, "paid to the player in TBLOCK");
        assertEq(game.pot(), potBefore - payout);
        assertEq(game.held(), game.pot());
        assertEq(tb.balanceOf(address(game)), game.held());
    }

    function test_two_winners_each_get_a_share_of_what_remains() public {
        (bytes32 h, uint8[5] memory face) = _winningHash();
        _roll(payer, face);
        _roll(payer2, face);
        uint256 p = game.pot();
        (, uint40 tgt,,) = game.rolls(1);
        vm.roll(uint256(tgt) + 1);
        vm.setBlockhash(uint256(tgt), h);
        uint256[] memory ids = new uint256[](2);
        ids[0] = 1; ids[1] = 2;
        assertEq(game.settleMany(ids), 2);
        uint256 first = p / 2;
        uint256 second = (p - first) / 2;
        assertEq(game.pot(), p - first - second, "the pot never pays more than it holds");
        assertGt(game.pot(), 0, "and never empties on wins");
    }

    function test_loser_gets_nothing_pot_unchanged() public {
        (bytes32 h, uint8[5] memory face) = _winningHash();
        uint8[5] memory g;
        for (uint256 i = 0; i < 5; i++) g[i] = face[i] == 0 ? 1 : 0;
        _roll(payer, g);
        uint256 p = game.pot();
        vm.roll(block.number + 3);
        vm.setBlockhash(block.number - 1 - 0, h);
        (, uint40 tgt,,) = game.rolls(1);
        vm.setBlockhash(uint256(tgt), h);
        (uint8 score, uint256 payout) = game.settle(1);
        assertEq(score, 0);
        assertEq(payout, 0);
        assertEq(game.pot(), p);
    }

    function test_donation_never_inflates_a_prize() public {
        (bytes32 h, uint8[5] memory face) = _winningHash();
        _roll(payer, face);
        uint256 p = game.pot();
        tb.mint(address(game), 1_000_000e18); // sent directly: not the pot
        (, uint40 tgt,,) = game.rolls(1);
        vm.roll(uint256(tgt) + 1);
        vm.setBlockhash(uint256(tgt), h);
        (, uint256 payout) = game.settle(1);
        assertEq(payout, p / 2, "a share of the ACCOUNTED pot");
        assertEq(game.held(), game.pot());
    }

    function test_fund_adds_to_the_pot() public {
        tb.mint(payer, 100e18);
        vm.startPrank(payer);
        tb.approve(address(game), 100e18);
        game.fund(100e18);
        vm.stopPrank();
        assertEq(game.pot(), 100e18);
        assertEq(game.held(), 100e18);
        vm.expectRevert(BlockRollsV3.ZeroAmount.selector);
        game.fund(0);
    }

    function test_fee_on_transfer_fund_refused() public {
        tb.mint(payer, 100e18);
        tb.setFee(100);
        vm.startPrank(payer);
        tb.approve(address(game), 100e18);
        vm.expectRevert(BlockRollsV3.TransferFailed.selector);
        game.fund(100e18);
        vm.stopPrank();
    }

    function test_settle_window_and_expire() public {
        _roll(payer, _g(1, 1, 1, 1, 1));
        vm.expectRevert(BlockRollsV3.TooEarly.selector);
        game.settle(1);
        (, uint40 tgt,,) = game.rolls(1);
        vm.roll(uint256(tgt) + 257);
        vm.expectRevert(BlockRollsV3.HashUnavailable.selector); // past blockhash(), and no history contract in this test chain
        game.settle(1);
        vm.expectRevert(BlockRollsV3.StillSettleable.selector);
        game.expire(1);
        vm.roll(uint256(tgt) + 8001);
        vm.expectRevert(BlockRollsV3.TooLate.selector);
        game.settle(1);
        game.expire(1);
        (,, BlockRollsV3.Status st,) = game.rolls(1);
        assertEq(uint256(st), uint256(BlockRollsV3.Status.Expired));
    }

    // ------------------------------------------------------------------ the day draw

    function test_day_draw_pays_the_whole_day_pot() public {
        uint32 day = game.today();
        _pass(payer);
        _pass(payer2);
        (uint256 dp,,) = game.dayPots(day);
        vm.expectRevert(BlockRollsV3.DayNotOver.selector);
        game.closeDay(day);
        vm.warp(block.timestamp + 1 days);
        game.closeDay(day);
        (, uint40 tgt,) = game.dayPots(day);
        vm.roll(uint256(tgt) + 1);
        vm.setBlockhash(uint256(tgt), keccak256("day"));
        uint256 a0 = tb.balanceOf(payer) + tb.balanceOf(payer2);
        uint256 bounty = dp * 50 / 10_000;
        (address w, uint256 amt) = game.drawDay(day);
        assertTrue(w == payer || w == payer2);
        assertEq(amt, dp - bounty, "the winner gets the day pot minus the 0.5 % bounty");
        assertEq(tb.balanceOf(payer) + tb.balanceOf(payer2) - a0, dp - bounty);
        assertEq(tb.balanceOf(address(this)), bounty, "the caller gets the bounty");
        assertEq(game.held(), 0);
        (uint256 after_,, BlockRollsV3.DayState st) = game.dayPots(day);
        assertEq(after_, 0, "the drawn day pot reads 0");
        assertEq(uint256(st), uint256(BlockRollsV3.DayState.Drawn));
        assertEq(tb.balanceOf(address(game)), 0);
    }

    // ------------------------------------------------------------------ the constructor

    function _expectBad(BlockRollsV3.Config memory c) internal {
        vm.expectRevert(BlockRollsV3.BadConfig.selector);
        new BlockRollsV3(c);
    }

    function test_constructor_guards() public {
        BlockRollsV3.Config memory c;
        c = _cfg(); c.devBps = 1001; _expectBad(c);
        c = _cfg(); c.potShareBps = 5001; _expectBad(c);
        c = _cfg(); c.prize5Bps = 5001; _expectBad(c);
        c = _cfg(); c.prize5Bps = 0; c.prize4Bps = 0; c.prize3Bps = 0; c.prize2Bps = 0; _expectBad(c);
        c = _cfg(); c.prize4Bps = 6000; _expectBad(c);
        c = _cfg(); c.prize3Bps = 2000; _expectBad(c);
        c = _cfg(); c.prize2Bps = 300; _expectBad(c);
        c = _cfg(); c.minScore = 1; _expectBad(c);
        c = _cfg(); c.minScore = 6; _expectBad(c);
        c = _cfg(); c.rollPrice = 0; _expectBad(c);
        c = _cfg(); c.passPrice = 50_000_001; _expectBad(c);
        c = _cfg(); c.rollPrice = 50_000_001; _expectBad(c);
        c = _cfg(); c.passRolls = 0; _expectBad(c);
        c = _cfg(); c.passWindow = 0; _expectBad(c);
        c = _cfg(); c.dest = address(0); _expectBad(c);
        c = _cfg(); c.dest = address(router); _expectBad(c);
        c = _cfg(); c.dest = address(tb); _expectBad(c);
        c = _cfg(); c.dest = address(usdc); _expectBad(c);
        c = _cfg(); c.devWallet = address(0); _expectBad(c);
        c = _cfg(); c.devWallet = address(vault); _expectBad(c);
        c = _cfg(); c.devWallet = address(router); _expectBad(c);
        c = _cfg(); c.devWallet = address(tb); _expectBad(c);
        c = _cfg(); c.devWallet = address(usdc); _expectBad(c);
        c = _cfg(); c.expectedTblock = address(wt); _expectBad(c);
        c = _cfg(); c.expectedUsdc = address(wt); _expectBad(c);
        c = _cfg(); c.router = address(0x1234); _expectBad(c);
        c = _cfg(); new BlockRollsV3(c); // the valid one passes
        c = _cfg(); c.devBps = 1000; c.potShareBps = 5000; c.prize5Bps = 5000; c.minScore = 5; new BlockRollsV3(c); // bounds are inclusive
    }

    function test_usdc_decimals_checked() public {
        MockERC20 u18 = new MockERC20("USD18", 18);
        TblockPayRouter.PoolKey memory k = TblockPayRouter.PoolKey(address(wt), address(tb), 3000, 60, address(uint160(0x2044)));
        MockAeroPool a2 = new MockAeroPool(address(wt), address(u18));
        TblockPayRouter.Config memory rc = TblockPayRouter.Config({usdc: address(u18), wtcoin: address(wt), tblock: address(tb),
            aeroPool: address(a2), poolManager: address(pm), v4Key: k, v4PoolId: keccak256(abi.encode(k)), maxUsdcPerPay: 50_000_000,
            maxV4ImpactTicks: 300, maxHookPpm: 12_000, minOutBudgetPpm: 250_000, maxAeroImpactBps: 100, maxAeroFeePpm: 50_000});
        TblockPayRouter r2 = new TblockPayRouter(rc);
        BlockRollsV3.Config memory c = _cfg();
        c.router = address(r2); c.expectedUsdc = address(u18);
        _expectBad(c);
    }

    // ------------------------------------------------------------------ accounting over a mixed sequence

    function test_held_equals_pots_over_a_sequence() public {
        (bytes32 h, uint8[5] memory face) = _winningHash();
        uint32 day = game.today();
        _pass(payer);
        _roll(payer2, face);
        _roll(payer, _g(0, 0, 0, 0, 0));
        tb.mint(address(game), 7); // a gift, unaccounted
        (, uint40 tgt,,) = game.rolls(1);
        vm.roll(uint256(tgt) + 1);
        vm.setBlockhash(uint256(tgt), h);
        game.settle(1);
        (uint256 dp,,) = game.dayPots(day);
        assertEq(game.held(), game.pot() + dp, "held = roll pot + day pot");
        assertEq(tb.balanceOf(address(game)), game.held() + 7, "balance = held + the gift");
        assertEq(tb.balanceOf(game.ROLL_PORT()) + tb.balanceOf(game.PASS_PORT()), 0);
        _invariant();
    }

    // ------------------------------------------------------------------ the transfer checks (a short arrival reverts the whole payment)

    function test_short_arrival_at_the_game_reverts_whole() public {
        tb.setFee(100);
        tb.setFeeTo(address(game)); // only a transfer INTO the game is taxed
        uint256 p0 = usdc.balanceOf(payer);
        uint256 floor = router.minOutFloor(ROLL - ROLL / 10);
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3Port.TransferFailed.selector);
        router.pay(rollPort, ROLL, floor, block.timestamp, abi.encode(_g(1, 1, 1, 1, 1)));
        assertEq(usdc.balanceOf(payer), p0);
    }

    function test_short_arrival_at_dest_reverts_whole() public {
        tb.setFee(100);
        tb.setFeeTo(address(vault)); // only a transfer INTO the vault is taxed
        uint256 floor = router.minOutFloor(ROLL - ROLL / 10);
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.TransferFailed.selector);
        router.pay(rollPort, ROLL, floor, block.timestamp, abi.encode(_g(1, 1, 1, 1, 1)));
    }

    function test_port_zero_output_refused() public {
        tb.mint(rollPort, 1e18);
        vm.prank(address(router));
        vm.expectRevert(BlockRollsV3Port.BadPayment.selector);
        BlockRollsV3Port(rollPort).onPaid(payer, ROLL, 0, abi.encode(_g(1, 1, 1, 1, 1)));
    }

    /// @dev TBLOCK given to a port is forwarded with the next payment and split like it; the play stays the router's measured output
    function test_gift_to_the_port_is_split_but_never_counted_as_play() public {
        tb.mint(rollPort, 1_000e18);
        uint256 out = _roll(payer, _g(1, 1, 1, 1, 1));
        uint256 got = out + 1_000e18;
        assertEq(game.pot(), got * 5000 / 10_000);
        assertEq(tb.balanceOf(address(vault)), got - got * 5000 / 10_000);
        assertEq(vault.lastAmount(), game.playFor(ROLL, out), "play from tblockOut, not from what the port held");
        assertLt(vault.lastAmount(), got - got * 5000 / 10_000, "the gift reached DEST but is not play");
        assertEq(vault.lastAmount(), out * 5000 / 10_000, "cap not binding here: the DEST share of tblockOut");
        assertEq(tb.balanceOf(rollPort), 0);
    }

    /// @dev every prize tier: 5, 4, 3, 2 traits pay their share of the pot; 1 trait (under minScore) and 0 pay nothing
    function test_each_prize_tier() public {
        (bytes32 h, uint8[5] memory face) = _winningHash();
        uint256[6] memory bps = [uint256(0), 0, 20, 200, 1000, 5000];
        tb.mint(payer2, 1_000_000e18);
        vm.startPrank(payer2);
        tb.approve(address(game), type(uint256).max);
        game.fund(1_000_000e18);
        vm.stopPrank();
        for (uint256 s = 0; s <= 5; s++) {
            uint8[5] memory g;
            for (uint256 i = 0; i < 5; i++) g[i] = face[i]; // a COPY (memory arrays alias)
            for (uint256 i = 0; i < 5 - s; i++) g[i] = face[i] == 0 ? 1 : 0; // break 5 - s traits
            uint256 id = game.rollCount() + 1;
            _roll(payer, g);
            (, uint40 tgt,,) = game.rolls(id);
            vm.roll(uint256(tgt) + 1);
            vm.setBlockhash(uint256(tgt), h);
            uint256 p = game.pot();
            (uint8 score, uint256 payout) = game.settle(id);
            assertEq(score, s, "score");
            assertEq(payout, p * bps[s] / 10_000, "tier share");
            assertEq(game.prizeBpsFor(uint8(s)), bps[s]);
        }
        assertEq(game.held(), game.pot());
    }

    /// @dev the play gate: whenever a payment passes, its play was recorded with its full gas. Without the gate there is a gas window
    ///      where the payment passes and the record ran out of gas in silence.
    function test_no_payment_passes_with_its_record_starved() public {
        vault.setNeedGas(95_000); // the record needs nearly all of its 100k
        bytes memory cd = abi.encodeWithSelector(TblockPayRouter.pay.selector, rollPort, ROLL, router.minOutFloor(ROLL - ROLL / 10),
            block.timestamp, abi.encode(_g(1, 1, 1, 1, 1)));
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

    /// @dev minScore above 2: a 2-trait roll wins nothing even though its tier has a share
    function test_min_score_three_pays_nothing_for_two() public {
        BlockRollsV3.Config memory c = _cfg();
        c.minScore = 3;
        BlockRollsV3 g3 = new BlockRollsV3(c);
        assertEq(g3.prizeBpsFor(2), 0, "2 traits under minScore 3");
        assertEq(g3.prizeBpsFor(3), 200);
        assertEq(g3.prizeBpsFor(1), 0);
    }
}
