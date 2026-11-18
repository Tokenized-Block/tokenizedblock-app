// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/FinaleMarket.sol";

/* Unit tests only (mock TBLOCK and price). PROVES the season clock (open, overlap, grace, close one hour before the end) and that the
 * money rules copied from CrownMarket still hold on it. Does NOT prove a fork or mainnet deployment. */
contract FMPrice { uint256 public price; uint256 public priceSetAt; function set(uint256 p) external { price = p; priceSetAt = block.timestamp; } }
contract FMTok {
    mapping(address => uint256) public balanceOf; mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 v) external { balanceOf[to] += v; }
    function approve(address s, uint256 v) external returns (bool) { allowance[msg.sender][s] = v; return true; }
    function transfer(address to, uint256 v) external returns (bool) { require(balanceOf[msg.sender] >= v, 'bal'); balanceOf[msg.sender] -= v; balanceOf[to] += v; return true; }
    function transferFrom(address f, address to, uint256 v) external returns (bool) {
        uint256 a = allowance[f][msg.sender]; require(a >= v, 'allow'); require(balanceOf[f] >= v, 'bal');
        if (a != type(uint256).max) allowance[f][msg.sender] = a - v; balanceOf[f] -= v; balanceOf[to] += v; return true;
    }
}

contract FinaleMarketTest is Test {
    FMTok t; FMPrice ps; FinaleMarket m;
    address vault = address(0xBEEF); address res = address(0x5E5); address dev = address(0xD1); address dev2 = address(0xD2);
    address a = address(0xA); address b = address(0xB); address c = address(0xC);
    address NVDA = address(0x1001); address AAPL = address(0x1002);
    uint256 constant SB = 108_000; uint256 constant CB = 18_000; uint256 constant GR = 3_000; uint256 constant DE = 59_176_117;

    function setUp() public {
        t = new FMTok(); ps = new FMPrice(); ps.set(4.17e12);
        m = new FinaleMarket(FinaleMarket.Config({ tblock: address(t), vault: vault, likes: address(ps), resolver: res, dev: dev, dev2: dev2, seasonBlocks: SB,
            closeBlocks: CB, openGrace: GR, resolveDeadline: 3_000, challengeBlocks: 1_500, feeBps: 500, minBetUsdE18: 0.5e18, challengeBondUsdE18: 5e18, maxPriceAge: 6 hours }));
        for (uint256 i = 0; i < 3; i++) { address u = [a, b, c][i]; t.mint(u, 1e30); vm.prank(u); t.approve(address(m), type(uint256).max); }
        vm.roll(DE + 50);
    }
    function _open(uint256 de) internal { vm.prank(res); m.openSeason(de); }
    function _bet(address u, uint256 r, address blk, uint256 v) internal { vm.prank(u); m.bet(r, blk, v); }

    function test_onlyTheCroupierOpens_withinGrace_neverOverlapping() public {
        vm.prank(a); vm.expectRevert(FinaleMarket.NotResolver.selector); m.openSeason(DE);
        vm.prank(res); vm.expectRevert(FinaleMarket.BadParams.selector); m.openSeason(DE + 51);          /* in the future */
        vm.roll(DE + GR + 1); vm.prank(res); vm.expectRevert(FinaleMarket.BadParams.selector); m.openSeason(DE); /* too late */
        vm.roll(DE + 50); _open(DE);
        vm.roll(DE + SB - 1); vm.prank(res); vm.expectRevert(FinaleMarket.BadParams.selector); m.openSeason(DE + SB - 1); /* overlaps */
        vm.roll(DE + SB + 76); _open(DE + SB + 76);                                                     /* the measured gap: accepted */
        assertEq(m.lastDe(), DE + SB + 76);
    }

    function test_noBetOnASeasonNeverOpened() public {
        uint256 min = m.minBet();
        vm.prank(a); vm.expectRevert(FinaleMarket.NotOpened.selector); m.bet(DE, NVDA, min);
    }

    function test_betsCloseOneHourBeforeTheLastBlock() public {
        _open(DE); uint256 min = m.minBet();
        _bet(a, DE, NVDA, min);
        vm.roll(DE + SB - CB - 1); _bet(a, DE, NVDA, min);                                              /* last block accepted */
        vm.roll(DE + SB - CB); vm.prank(a); vm.expectRevert(FinaleMarket.Closed.selector); m.bet(DE, NVDA, min);
        assertEq(m.betsUntil(DE), DE + SB - CB); assertEq(m.roundEnd(DE), DE + SB - 1);
    }

    function test_resultOnlyAfterTheLastBlock_thenProRataMinusFee() public {
        _open(DE); uint256 min = m.minBet();
        _bet(a, DE, NVDA, 3 * min); _bet(b, DE, NVDA, 1 * min); _bet(c, DE, AAPL, 4 * min);
        vm.roll(DE + SB - 1); vm.prank(res); vm.expectRevert(FinaleMarket.TooEarly.selector); m.post(DE, NVDA, bytes32('h'));
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));
        vm.prank(a); vm.expectRevert(FinaleMarket.NothingToClaim.selector); m.claim(DE);              /* challenge window */
        vm.roll(DE + SB + 1_501);
        uint256 pot = 8 * min; uint256 net = pot - pot * 500 / 10_000;
        uint256 a0 = t.balanceOf(a); vm.prank(a); m.claim(DE); assertEq(t.balanceOf(a) - a0, net * 3 / 4);
        uint256 b0 = t.balanceOf(b); vm.prank(b); m.claim(DE); assertEq(t.balanceOf(b) - b0, net * 1 / 4);
        assertEq(t.balanceOf(vault), pot * 500 / 10_000);
        vm.prank(c); vm.expectRevert(FinaleMarket.NothingToClaim.selector); m.claim(DE);              /* lost */
        vm.prank(a); vm.expectRevert(FinaleMarket.NothingToClaim.selector); m.claim(DE);              /* once */
    }

    function test_seasonClosedEarly_neverPosted_isRefundedInFull() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, NVDA, 2 * min);
        vm.roll(DE + SB - 1 + 3_000); vm.prank(a); vm.expectRevert(FinaleMarket.NothingToClaim.selector); m.claim(DE); /* last block + deadline: still Open */
        vm.roll(DE + SB + 3_000);
        vm.prank(res); vm.expectRevert(FinaleMarket.Closed.selector); m.post(DE, NVDA, bytes32('h'));
        uint256 a0 = t.balanceOf(a); vm.prank(a); m.claim(DE); assertEq(t.balanceOf(a) - a0, 2 * min);
    }

    function test_challengeCancels_challengerLosesItsStakes() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, NVDA, 2 * min); _bet(b, DE, AAPL, 2 * min);
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));
        vm.prank(b); m.challenge(DE);
        uint256 a0 = t.balanceOf(a); vm.prank(a); m.claim(DE); assertEq(t.balanceOf(a) - a0, 2 * min); /* refunded */
        vm.prank(b); vm.expectRevert(FinaleMarket.NothingToClaim.selector); m.claim(DE);
    }

    function test_croupierCannotPostASeasonNeverOpened() public {
        vm.roll(DE + SB + 10); vm.prank(res); vm.expectRevert(FinaleMarket.NotOpened.selector); m.post(DE, NVDA, bytes32('h'));
    }
}
