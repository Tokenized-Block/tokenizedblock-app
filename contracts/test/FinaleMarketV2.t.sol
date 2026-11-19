// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/FinaleMarketV2.sol";

/* V2 = v1 tests re-run on V2 (every money rule kept) + the carry-over. Unit tests only (mock TBLOCK and price). PROVES the season clock (open, overlap, grace, close one hour before the end) and that the
 * money rules copied from CrownMarket still hold on it. Does NOT prove a fork or mainnet deployment. */
contract FMPrice2 { uint256 public price; uint256 public priceSetAt; function set(uint256 p) external { price = p; priceSetAt = block.timestamp; } }
contract FMTok2 {
    mapping(address => uint256) public balanceOf; mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 v) external { balanceOf[to] += v; }
    function approve(address s, uint256 v) external returns (bool) { allowance[msg.sender][s] = v; return true; }
    function transfer(address to, uint256 v) external returns (bool) { require(balanceOf[msg.sender] >= v, 'bal'); balanceOf[msg.sender] -= v; balanceOf[to] += v; return true; }
    function transferFrom(address f, address to, uint256 v) external returns (bool) {
        uint256 a = allowance[f][msg.sender]; require(a >= v, 'allow'); require(balanceOf[f] >= v, 'bal');
        if (a != type(uint256).max) allowance[f][msg.sender] = a - v; balanceOf[f] -= v; balanceOf[to] += v; return true;
    }
}

contract FinaleMarketV2Test is Test {
    FMTok2 t; FMPrice2 ps; FinaleMarketV2 m;
    address vault = address(0xBEEF); address res = address(0x5E5); address dev = address(0xD1); address dev2 = address(0xD2);
    address a = address(0xA); address b = address(0xB); address c = address(0xC);
    address NVDA = address(0x1001); address AAPL = address(0x1002);
    uint256 constant SB = 108_000; uint256 constant CB = 18_000; uint256 constant GR = 3_000; uint256 constant DE = 59_176_117;

    function setUp() public {
        t = new FMTok2(); ps = new FMPrice2(); ps.set(4.17e12);
        m = new FinaleMarketV2(FinaleMarketV2.Config({ tblock: address(t), vault: vault, likes: address(ps), resolver: res, dev: dev, dev2: dev2, seasonBlocks: SB,
            closeBlocks: CB, openGrace: GR, resolveDeadline: 3_000, challengeBlocks: 1_500, feeBps: 500, minBetUsdE18: 0.5e18, challengeBondUsdE18: 5e18, maxPriceAge: 6 hours }));
        for (uint256 i = 0; i < 3; i++) { address u = [a, b, c][i]; t.mint(u, 1e30); vm.prank(u); t.approve(address(m), type(uint256).max); }
        vm.roll(DE + 50);
    }
    function _open(uint256 de) internal { vm.prank(res); m.openSeason(de); }
    function _bet(address u, uint256 r, address blk, uint256 v) internal { vm.prank(u); m.bet(r, blk, v); }

    function test_onlyTheCroupierOpens_withinGrace_neverOverlapping() public {
        vm.prank(a); vm.expectRevert(FinaleMarketV2.NotResolver.selector); m.openSeason(DE);
        vm.prank(res); vm.expectRevert(FinaleMarketV2.BadParams.selector); m.openSeason(DE + 51);          /* in the future */
        vm.roll(DE + GR + 1); vm.prank(res); vm.expectRevert(FinaleMarketV2.BadParams.selector); m.openSeason(DE); /* too late */
        vm.roll(DE + 50); _open(DE);
        vm.roll(DE + SB - 1); vm.prank(res); vm.expectRevert(FinaleMarketV2.BadParams.selector); m.openSeason(DE + SB - 1); /* overlaps */
        vm.roll(DE + SB + 76); _open(DE + SB + 76);                                                     /* the measured gap: accepted */
        assertEq(m.lastDe(), DE + SB + 76);
    }

    function test_noBetOnASeasonNeverOpened() public {
        uint256 min = m.minBet();
        vm.prank(a); vm.expectRevert(FinaleMarketV2.NotOpened.selector); m.bet(DE, NVDA, min);
    }

    function test_betsCloseOneHourBeforeTheLastBlock() public {
        _open(DE); uint256 min = m.minBet();
        _bet(a, DE, NVDA, min);
        vm.roll(DE + SB - CB - 1); _bet(a, DE, NVDA, min);                                              /* last block accepted */
        vm.roll(DE + SB - CB); vm.prank(a); vm.expectRevert(FinaleMarketV2.Closed.selector); m.bet(DE, NVDA, min);
        assertEq(m.betsUntil(DE), DE + SB - CB); assertEq(m.roundEnd(DE), DE + SB - 1);
    }

    function test_resultOnlyAfterTheLastBlock_thenProRataMinusFee() public {
        _open(DE); uint256 min = m.minBet();
        _bet(a, DE, NVDA, 3 * min); _bet(b, DE, NVDA, 1 * min); _bet(c, DE, AAPL, 4 * min);
        vm.roll(DE + SB - 1); vm.prank(res); vm.expectRevert(FinaleMarketV2.TooEarly.selector); m.post(DE, NVDA, bytes32('h'));
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));
        vm.prank(a); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.claim(DE);              /* challenge window */
        vm.roll(DE + SB + 1_501);
        uint256 pot = 8 * min; uint256 net = pot - pot * 500 / 10_000;
        uint256 a0 = t.balanceOf(a); vm.prank(a); m.claim(DE); assertEq(t.balanceOf(a) - a0, net * 3 / 4);
        uint256 b0 = t.balanceOf(b); vm.prank(b); m.claim(DE); assertEq(t.balanceOf(b) - b0, net * 1 / 4);
        assertEq(t.balanceOf(vault), pot * 500 / 10_000);
        vm.prank(c); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.claim(DE);              /* lost */
        vm.prank(a); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.claim(DE);              /* once */
    }

    function test_seasonClosedEarly_neverPosted_isRefundedInFull() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, NVDA, 2 * min);
        vm.roll(DE + SB - 1 + 3_000); vm.prank(a); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.claim(DE); /* last block + deadline: still Open */
        vm.roll(DE + SB + 3_000);
        vm.prank(res); vm.expectRevert(FinaleMarketV2.Closed.selector); m.post(DE, NVDA, bytes32('h'));
        uint256 a0 = t.balanceOf(a); vm.prank(a); m.claim(DE); assertEq(t.balanceOf(a) - a0, 2 * min);
    }

    function test_challengeCancels_challengerLosesItsStakes() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, NVDA, 2 * min); _bet(b, DE, AAPL, 2 * min);
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));
        vm.prank(b); m.challenge(DE);
        uint256 a0 = t.balanceOf(a); vm.prank(a); m.claim(DE); assertEq(t.balanceOf(a) - a0, 2 * min); /* refunded */
        vm.prank(b); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.claim(DE);
    }

    function test_croupierCannotPostASeasonNeverOpened() public {
        vm.roll(DE + SB + 10); vm.prank(res); vm.expectRevert(FinaleMarketV2.NotOpened.selector); m.post(DE, NVDA, bytes32('h'));
    }

    /* ── carry-over (v2) ── */
    function _season2() internal returns (uint256 de2) { de2 = DE + SB + 76; vm.roll(de2 + 10); _open(de2); }

    function test_v2_nobodyOnTheWinner_noRefund_potRollsAfterChallengeWindow_intoTheOpenSeason() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, AAPL, 3 * min);
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));          /* nobody on NVDA */
        (uint256 amt,) = m.payable_(DE, a); assertEq(amt, 0);                  /* v2: no refund */
        assertEq(m.rollable(DE), 0);                                           /* challenge window still open */
        vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.roll(DE);
        uint256 de2 = _season2();
        vm.roll(DE + SB + 1_501);
        assertEq(m.rollable(DE), 3 * min);
        vm.prank(c); m.roll(DE);                                               /* permissionless */
        (uint256 pot2,,,,,) = m.rounds(de2); assertEq(pot2, 3 * min); assertEq(m.carryIn(de2), 3 * min); assertEq(m.carry(), 0);
        vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.roll(DE);    /* once */
        vm.prank(a); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.claim(DE);
        /* season 2: b backs the winner, gets its stake + the carry, minus the fee on the whole pot */
        _bet(b, de2, AAPL, 1 * min); _bet(c, de2, NVDA, 1 * min);
        vm.roll(de2 + SB); vm.prank(res); m.post(de2, AAPL, bytes32('h2'));
        vm.roll(de2 + SB + 1_501);
        uint256 pot = 5 * min; uint256 fee = pot * 500 / 10_000;
        uint256 b0 = t.balanceOf(b); vm.prank(b); m.claim(de2); assertEq(t.balanceOf(b) - b0, pot - fee);
        assertEq(t.balanceOf(vault), fee);
        assertLe(t.balanceOf(address(m)), 1);                                  /* nothing stuck but rounding dust */
    }

    function test_v2_rollAfterBetsClosed_waitsInCarry_forTheNextOpenSeason() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, AAPL, 2 * min);
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));
        uint256 de2 = _season2();
        vm.roll(de2 + SB - CB);                                                /* season 2 no longer takes bets */
        m.roll(DE);
        assertEq(m.carry(), 2 * min); assertEq(m.carryIn(de2), 0);
        uint256 de3 = de2 + SB + 5; vm.roll(de3 + 1); _open(de3);
        assertEq(m.carry(), 0); assertEq(m.carryIn(de3), 2 * min); (uint256 pot3,,,,,) = m.rounds(de3); assertEq(pot3, 2 * min);
    }

    function test_v2_challengedRound_refundsStakes_rollsOnlyTheCarryItReceived() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, AAPL, 2 * min);
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));
        uint256 de2 = _season2(); vm.roll(DE + SB + 1_501); m.roll(DE);       /* season 2 carries 2 min */
        _bet(b, de2, NVDA, 1 * min); _bet(c, de2, AAPL, 1 * min);
        vm.roll(de2 + SB); vm.prank(res); m.post(de2, NVDA, bytes32('h2'));
        vm.prank(c); m.challenge(de2);                                         /* c's own stake goes to the vault */
        uint256 b0 = t.balanceOf(b); vm.prank(b); m.claim(de2); assertEq(t.balanceOf(b) - b0, 1 * min);  /* stake only, not the carry */
        assertEq(m.rollable(de2), 2 * min);
        m.roll(de2); assertEq(m.carry(), 2 * min);                             /* no season open for bets: waits */
        vm.prank(a); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.claim(de2);
    }

    function test_v2_neverPostedRound_refundsStakes_andRollsItsCarry() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, AAPL, 2 * min);
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));
        uint256 de2 = _season2(); vm.roll(DE + SB + 1_501); m.roll(DE);
        _bet(b, de2, NVDA, 1 * min);
        assertEq(m.rollable(de2), 0);                                          /* still running */
        vm.roll(de2 + SB - 1 + 3_000 + 1);                                     /* unresolved past the deadline */
        uint256 b0 = t.balanceOf(b); vm.prank(b); m.claim(de2); assertEq(t.balanceOf(b) - b0, 1 * min);
        m.roll(de2); assertEq(m.carry(), 2 * min);
        assertEq(t.balanceOf(address(m)), 2 * min);                            /* exactly the carry is held */
    }

    function test_v2_winnerRound_hasNothingToRoll() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, NVDA, 2 * min);
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));
        vm.roll(DE + SB + 1_501);
        assertEq(m.rollable(DE), 0); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.roll(DE);
    }
}
