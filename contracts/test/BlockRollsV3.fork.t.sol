// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// BlockRollsV3 on a Base FORK through the REAL TblockPayRouter (0xabA0…146E, live since 2026-11-12), the REAL USDC, TBLOCK and pools.
/// Forge only: impersonation (the v4 PoolManager, to fund the payers with USDC; the hearts' keeper, to refresh its stored price)
/// happens inside forge's own fork state; nothing is signed or sent on mainnet, and the base-anvil node is never written to.
/// DEST is a stand-in for the holders vault V3 (not deployed yet): it lists this game, names the REAL hearts (their price caps the
/// play), and records plays. Run (from contracts/), against the base-anvil fork (B20 TBLOCK needs Base's precompiles):
///   ~/.foundry/bin/base-forge test --match-contract BlockRollsV3Fork --fork-url http://127.0.0.1:9562 -vv

import "forge-std/Test.sol";
import {BlockRollsV3} from "../src/BlockRollsV3.sol";

interface IERC20RF {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
interface IRouterRF {
    function TBLOCK() external view returns (address);
    function USDC() external view returns (address);
    function minOutFloor(uint256 usdcSpend) external view returns (uint256);
    function pay(address game, uint256 usdcIn, uint256 minTblockOut, uint256 deadline, bytes calldata data) external returns (uint256);
}
interface IHeartsRF {
    function price() external view returns (uint256);
    function priceSetAt() external view returns (uint256);
    function keeper() external view returns (address);
    function setPrice(uint256 p) external;
}

/// @dev the vault V3 stand-in: lists ONE game, names the real hearts, records plays in 3 slots (fits the game's 100k PLAY_GAS)
contract ForkVaultV3Stub {
    address public immutable TBLOCK;
    address public immutable LIKES;
    address public listed;
    uint256 public records;
    address public lastPlayer;
    uint256 public lastAmount;
    constructor(address t, address l) { TBLOCK = t; LIKES = l; }
    function list(address g) external { listed = g; }
    function isGame(address a) external view returns (bool) { return a != address(0) && a == listed; }
    function recordPlay(address player, uint256 tblock) external {
        require(msg.sender == listed, "not a game");
        records += 1; lastPlayer = player; lastAmount = tblock;
    }
}

contract BlockRollsV3Fork is Test {
    address constant ROUTER = 0xabA069245e99a6fE0c0C1C1B4B952F41bB0c146E;
    address constant TBLOCK = 0xB200000000000000000000BA9BF8330307f8830E;
    address constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address constant HEARTS = 0xbDaa207c1C537DEe23Bc1Dc89fec9d204BB45FE1;
    address constant PM = 0x498581fF718922c3f8e6A244956aF099B2652b2b;
    address constant DEV = address(0xDE7DE7);
    uint256 constant ROLL = 500_000;
    uint256 constant PASS = 10_000_000;

    BlockRollsV3 game;
    ForkVaultV3Stub dest;
    address rollPort;
    address passPort;
    address payer = address(0xB0B0B0);
    IERC20RF usdc = IERC20RF(USDC);
    IERC20RF tb = IERC20RF(TBLOCK);

    function setUp() public {
        assertEq(IRouterRF(ROUTER).TBLOCK(), TBLOCK, "the live router buys the canonical TBLOCK");
        assertEq(IRouterRF(ROUTER).USDC(), USDC);
        dest = new ForkVaultV3Stub(TBLOCK, HEARTS);
        game = new BlockRollsV3(BlockRollsV3.Config({router: ROUTER, devWallet: DEV, dest: address(dest), expectedTblock: TBLOCK,
            expectedUsdc: USDC, rollPrice: ROLL, passPrice: PASS, passRolls: 30, passWindow: 1 days, devBps: 1000, potShareBps: 5000,
            prize5Bps: 5000, prize4Bps: 1000, prize3Bps: 200, prize2Bps: 20, minScore: 2}));
        dest.list(address(game));
        rollPort = game.ROLL_PORT();
        passPort = game.PASS_PORT();
        vm.prank(PM);
        usdc.transfer(payer, 100_000_000);
        vm.prank(payer);
        usdc.approve(ROUTER, type(uint256).max);
        // the hearts' keeper refreshes its stored price (same value): the play cap needs a price younger than 6 h
        //   (it refuses TooSoon when it was set recently: then the stored price is already fresh)
        { IHeartsRF h = IHeartsRF(HEARTS); uint256 p = h.price(); vm.prank(h.keeper()); try h.setPrice(p) {} catch {} }
        assertLe(block.timestamp - IHeartsRF(HEARTS).priceSetAt(), 6 hours, "the hearts' price is fresh: the play cap is live");
    }

    struct Before { uint256 pUsdc; uint256 devUsdc; uint256 destTb; uint256 gameTb; uint256 pot; uint256 held; }

    function _snap() internal view returns (Before memory b) {
        b = Before(usdc.balanceOf(payer), usdc.balanceOf(DEV), tb.balanceOf(address(dest)), tb.balanceOf(address(game)), game.pot(), game.held());
    }

    function _check(Before memory b, uint256 price, uint256 out, bool isPass) internal view returns (uint256 toPot) {
        toPot = out * 5000 / 10_000;
        assertEq(b.pUsdc - usdc.balanceOf(payer), price, "the payer paid exactly the price in USDC");
        assertEq(usdc.balanceOf(DEV) - b.devUsdc, price / 10, "EXACTLY the 10 % dev cut reached DEV, in USDC");
        assertEq(tb.balanceOf(address(dest)) - b.destTb, out - toPot, "the TBLOCK bought (minus the pot share) reached DEST");
        assertEq(tb.balanceOf(address(game)) - b.gameTb, toPot, "the pot share stayed in the game");
        assertEq(game.held() - b.held, toPot, "and is accounted");
        if (!isPass) assertEq(game.pot() - b.pot, toPot, "in the roll pot");
        else assertLe(game.pot() - b.pot, toPot, "a pass feeds the roll pot with at most its pot share");
        assertEq(tb.balanceOf(rollPort) + tb.balanceOf(passPort), 0, "the ports keep nothing");
        assertEq(usdc.balanceOf(address(game)) + usdc.balanceOf(rollPort) + usdc.balanceOf(passPort), 0, "no USDC in the game");
        assertEq(tb.balanceOf(address(game)), game.held(), "the game holds exactly its pots");
        assertEq(dest.lastPlayer(), payer, "play recorded for the payer");
        assertEq(dest.lastAmount(), game.playFor(price, out), "the play recorded = playFor");
        assertLe(dest.lastAmount(), out - toPot, "never more play than reached DEST");
    }

    function test_fork_roll_and_pass_through_the_real_router() public {
        emit log_named_uint("fork block", block.number);
        uint256 potR = _payRoll();
        (uint32 day, uint256 dp) = _payPass(potR);
        _winHalfThePot();
        _drawTheDay(day, dp);
    }

    /// @dev one Roll, 0.50 USDC
    function _payRoll() internal returns (uint256 potR) {
        Before memory b = _snap();
        uint256 floorR = IRouterRF(ROUTER).minOutFloor(ROLL - ROLL / 10);
        vm.prank(payer);
        uint256 outR = IRouterRF(ROUTER).pay(rollPort, ROLL, floorR, block.timestamp + 600, abi.encode([uint8(1), 2, 3, 4, 5]));
        potR = _check(b, ROLL, outR, false);
        emit log_named_uint("roll: TBLOCK bought (raw)", outR);
        emit log_named_uint("roll: router floor (raw)", floorR);
        emit log_named_uint("roll: to the roll pot (raw)", potR);
        emit log_named_uint("roll: to DEST (raw)", outR - potR);
        emit log_named_uint("roll: play recorded (raw)", dest.lastAmount());
    }

    /// @dev one Week pass, 10 USDC
    function _payPass(uint256 potR) internal returns (uint32 day, uint256 dp) {
        Before memory b = _snap();
        day = game.today();
        uint256 floorP = IRouterRF(ROUTER).minOutFloor(PASS - PASS / 10);
        vm.prank(payer);
        uint256 outP = IRouterRF(ROUTER).pay(passPort, PASS, floorP, block.timestamp + 600, "");
        uint256 potP = _check(b, PASS, outP, true);
        (dp,,) = game.dayPots(day);
        uint256 fed = potR * 30 * game.EXPECTED_TAKE_E18() / 1e18; // review F4: what its 30 free rolls are expected to take
        assertEq(game.pot(), potR + fed, "the pass feeds the roll pot with its free rolls' expected take");
        assertEq(dp, potP - fed, "the rest of its pot share is the day pot");
        emit log_named_uint("pass: fed to the roll pot (raw)", fed);
        (uint32 left,) = game.passes(payer);
        assertEq(left, 30);
        emit log_named_uint("pass: TBLOCK bought (raw)", outP);
        emit log_named_uint("pass: router floor (raw)", floorP);
        emit log_named_uint("pass: pot share, roll pot part + day pot (raw)", potP);
        emit log_named_uint("pass: to the day pot (raw)", dp);
        emit log_named_uint("pass: to DEST (raw)", outP - potP);
        emit log_named_uint("pass: play recorded (raw)", dest.lastAmount());
        emit log_named_uint("DEV USDC total (raw)", usdc.balanceOf(DEV));
        emit log_named_uint("DEST TBLOCK total (raw)", tb.balanceOf(address(dest)));
    }

    /// @dev the pot rule: a 5-trait win takes half of the roll pot, never more
    function _winHalfThePot() internal {
        bytes32 h = keccak256("fork block");
        uint8[5] memory face = game.faceOf(h);
        uint256 floorR = IRouterRF(ROUTER).minOutFloor(ROLL - ROLL / 10);
        vm.prank(payer);
        IRouterRF(ROUTER).pay(rollPort, ROLL, floorR, block.timestamp + 600, abi.encode(face));
        uint256 id = game.rollCount();
        (, uint40 tgt,,) = game.rolls(id);
        vm.roll(uint256(tgt) + 1);
        vm.setBlockhash(uint256(tgt), h);
        uint256 potBefore = game.pot();
        uint256 t0 = tb.balanceOf(payer);
        (uint8 score, uint256 payout) = game.settle(id);
        assertEq(score, 5);
        assertEq(payout, potBefore / 2, "half of the pot");
        assertEq(tb.balanceOf(payer) - t0, payout, "paid in TBLOCK to the player");
        assertEq(game.pot(), potBefore - payout);
        emit log_named_uint("win: roll pot before (raw)", potBefore);
        emit log_named_uint("win: payout (raw)", payout);
    }

    /// @dev the day draw pays the whole day pot to the (only) buyer
    function _drawTheDay(uint32 day, uint256 dp) internal {
        vm.warp(block.timestamp + 1 days);
        game.closeDay(day);
        (, uint40 dt,) = game.dayPots(day);
        vm.roll(uint256(dt) + 1);
        vm.setBlockhash(uint256(dt), keccak256("day"));
        uint256 w0 = tb.balanceOf(payer);
        uint256 bounty = dp * 50 / 10_000;
        (address w, uint256 amt) = game.drawDay(day);
        assertEq(w, payer);
        assertEq(amt, dp - bounty, "the day pot minus the 0.5 % draw bounty");
        assertEq(tb.balanceOf(payer) - w0, dp - bounty);
        assertEq(tb.balanceOf(address(this)), bounty, "the bounty to the caller");
        emit log_named_uint("draw: to the winner (raw)", amt);
        emit log_named_uint("draw: bounty to the caller (raw)", bounty);
        assertEq(game.held(), game.pot(), "held = what is left in the roll pot");
        assertEq(tb.balanceOf(address(game)), game.held());
    }

    function test_fork_not_wired_takes_nothing() public {
        dest.list(address(0));
        uint256 p0 = usdc.balanceOf(payer);
        uint256 floorR = IRouterRF(ROUTER).minOutFloor(ROLL - ROLL / 10);
        vm.prank(payer);
        vm.expectRevert(BlockRollsV3.NotWired.selector);
        IRouterRF(ROUTER).pay(rollPort, ROLL, floorR, block.timestamp + 600, abi.encode([uint8(1), 2, 3, 4, 5]));
        assertEq(usdc.balanceOf(payer), p0);
    }
}
