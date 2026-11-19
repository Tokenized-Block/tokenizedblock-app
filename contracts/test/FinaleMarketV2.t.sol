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

    /* ── carry-over (v2, after the security review of 2026-11-19) ── */
    uint256 constant CH = 1_500;
    function _lose(uint256 de, uint256 k) internal { _open(de); uint256 min = m.minBet(); _bet(a, de, AAPL, k * min); vm.roll(de + SB); vm.prank(res); m.post(de, NVDA, bytes32('h')); }

    function test_v2_nobodyOnTheWinner_noRefund_rollsAfterChallengeWindow_joinsTheNextOpenedSeason() public {
        uint256 min = m.minBet(); _lose(DE, 3);
        (uint256 amt,) = m.payable_(DE, a); assertEq(amt, 0);                 /* no refund */
        assertEq(m.rollable(DE), 0);                                          /* challenge window open */
        vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.roll(DE);
        vm.roll(DE + SB + CH + 1); vm.prank(c); m.roll(DE);                   /* permissionless */
        assertEq(m.carry(), 3 * min);
        vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.roll(DE);   /* once */
        vm.prank(a); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.claim(DE);
        uint256 de2 = DE + SB + CH + 5; vm.roll(de2); _open(de2);             /* the carry joins at opening: public before any bet */
        assertEq(m.carry(), 0); assertEq(m.carryIn(de2), 3 * min); (uint256 p2,,,,,) = m.rounds(de2); assertEq(p2, 3 * min);
        _bet(b, de2, AAPL, 1 * min); _bet(c, de2, NVDA, 1 * min);
        vm.roll(de2 + SB); vm.prank(res); m.post(de2, AAPL, bytes32('h2'));
        vm.roll(de2 + SB + CH + 1);
        uint256 pp = 2 * min + (3 * min) / 4; uint256 fee = pp * 500 / 10_000; /* own 2 min + a 25 % tranche of the 3 min carry */
        assertEq(m.paidPot(de2), pp);
        uint256 b0 = t.balanceOf(b); vm.prank(b); m.claim(de2); assertEq(t.balanceOf(b) - b0, pp - fee);
        assertEq(t.balanceOf(vault), fee); assertEq(m.rollable(de2), 5 * min - pp);
        m.roll(de2); assertEq(m.carry(), 5 * min - pp);
        assertLe(t.balanceOf(address(m)) - m.carry(), 1);                     /* only the carry (+ dust) is held */
    }

    function test_v2_aTinySeason_takesAtMost10xItsOwnBets_theRestRollsOn() public {
        uint256 min = m.minBet(); _lose(DE, 100);
        vm.roll(DE + SB + CH + 1); m.roll(DE);
        uint256 de2 = DE + SB + CH + 5; vm.roll(de2); _open(de2);
        _bet(b, de2, AAPL, 1 * min);                                          /* 1 min of own bets against a 100 min carry */
        vm.roll(de2 + SB); vm.prank(res); m.post(de2, AAPL, bytes32('h2'));
        assertEq(m.paidPot(de2), 11 * min);
        assertEq(m.rollable(de2), 0);                                         /* not during the challenge window */
        vm.roll(de2 + SB + CH + 1);
        uint256 pp = 11 * min; uint256 fee = pp * 500 / 10_000;
        uint256 b0 = t.balanceOf(b); vm.prank(b); m.claim(de2); assertEq(t.balanceOf(b) - b0, pp - fee);
        assertEq(t.balanceOf(vault), fee);
        assertEq(m.rollable(de2), 90 * min); m.roll(de2); assertEq(m.carry(), 90 * min);
        assertEq(t.balanceOf(address(m)), 90 * min);                          /* exactly the carry is held */
    }

    function test_v2_theBond_isOnOwnBets_neverOnTheCarry() public {
        uint256 min = m.minBet(); _lose(DE, 1000);
        vm.roll(DE + SB + CH + 1); m.roll(DE);
        uint256 de2 = DE + SB + CH + 5; vm.roll(de2); _open(de2);
        _bet(b, de2, AAPL, 2 * min);
        uint256 usd = m.tblockFor(5e18); uint256 own = (2 * min * 1_000 + 9_999) / 10_000;
        assertEq(m.bondFor(de2), usd > own ? usd : own);                       /* not 10 % of 1,002 min */
    }

    function test_v2_challengedRound_refundsStakes_rollsOnlyTheCarryItReceived() public {
        uint256 min = m.minBet(); _lose(DE, 2);
        vm.roll(DE + SB + CH + 1); m.roll(DE);
        uint256 de2 = DE + SB + CH + 5; vm.roll(de2); _open(de2);
        _bet(b, de2, NVDA, 1 * min); _bet(c, de2, AAPL, 1 * min);
        vm.roll(de2 + SB); vm.prank(res); m.post(de2, NVDA, bytes32('h2'));
        vm.prank(c); m.challenge(de2);                                        /* c's own stake goes to the vault */
        uint256 b0 = t.balanceOf(b); vm.prank(b); m.claim(de2); assertEq(t.balanceOf(b) - b0, 1 * min);  /* stake only, not the carry */
        assertEq(m.rollable(de2), 2 * min); m.roll(de2); assertEq(m.carry(), 2 * min);
        assertEq(t.balanceOf(address(m)), 2 * min);
    }

    function test_v2_neverPostedRound_refundsStakes_andRollsItsCarry() public {
        uint256 min = m.minBet(); _lose(DE, 2);
        vm.roll(DE + SB + CH + 1); m.roll(DE);
        uint256 de2 = DE + SB + CH + 5; vm.roll(de2); _open(de2);
        _bet(b, de2, NVDA, 1 * min);
        assertEq(m.rollable(de2), 0);
        vm.roll(de2 + SB - 1 + 3_000 + 1);
        uint256 b0 = t.balanceOf(b); vm.prank(b); m.claim(de2); assertEq(t.balanceOf(b) - b0, 1 * min);
        m.roll(de2); assertEq(m.carry(), 2 * min); assertEq(t.balanceOf(address(m)), 2 * min);
    }

    function test_v2_aCarryNeverStaysStuck_sentToTheDeadAddress_onlyAfter28IdleSeasons() public {
        uint256 min = m.minBet(); _lose(DE, 4);
        vm.roll(DE + SB + CH + 1); m.roll(DE);
        vm.expectRevert(FinaleMarketV2.TooEarly.selector); m.sweepCarry();
        vm.roll(m.lastOpenAt() + 28 * SB); vm.expectRevert(FinaleMarketV2.TooEarly.selector); m.sweepCarry();
        vm.roll(m.lastOpenAt() + 28 * SB + 1); vm.prank(c); m.sweepCarry();
        assertEq(t.balanceOf(m.DEAD()), 4 * min); assertEq(t.balanceOf(vault), 0);  /* burnt, never to the vault */
        assertEq(m.carry(), 0); assertEq(t.balanceOf(address(m)), 0);
    }

    /* review 2, F1b: a croupier's wallet stakes carry / 10 on a fake colony; the tranche limits its take to 25 % of the carry */
    function test_v2_aFakeResultTakesAtMostAQuarterOfTheCarry() public {
        uint256 min = m.minBet(); _lose(DE, 1000);
        vm.roll(DE + SB + CH + 1); m.roll(DE);
        uint256 de2 = DE + SB + CH + 5; vm.roll(de2); _open(de2);
        _bet(b, de2, AAPL, 2 * min); _bet(c, de2, NVDA, 100 * min);          /* c = the cheating wallet, NVDA = the fake colony */
        vm.roll(de2 + SB); vm.prank(res); m.post(de2, NVDA, bytes32('fake'));
        vm.roll(de2 + SB + CH + 1);
        uint256 pp = 102 * min + 250 * min; assertEq(m.paidPot(de2), pp);
        uint256 c0 = t.balanceOf(c); vm.prank(c); m.claim(de2);
        assertEq(t.balanceOf(c) - c0, pp - pp * 500 / 10_000);
        assertEq(m.rollable(de2), 750 * min);                                 /* three quarters of the carry roll on */
    }

    function test_v2_winnerRound_withoutCarry_hasNothingToRoll() public {
        _open(DE); uint256 min = m.minBet(); _bet(a, DE, NVDA, 2 * min);
        vm.roll(DE + SB); vm.prank(res); m.post(DE, NVDA, bytes32('h'));
        vm.roll(DE + SB + CH + 1);
        assertEq(m.rollable(DE), 0); vm.expectRevert(FinaleMarketV2.NothingToClaim.selector); m.roll(DE);
    }
}
