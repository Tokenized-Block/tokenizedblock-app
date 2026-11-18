// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {TBlockClaimGuarantee} from "../src/TBlockClaimGuarantee.sol";

interface IV {
    function LIKES() external view returns (address);
    function LOCK() external view returns (address);
    function TBLOCK() external view returns (address);
    function epochs(uint256 e) external view returns (uint256, uint256, uint64, bool, bool);
    function games() external view returns (address[] memory);
    function recordPlay(address player, uint256 tblock) external;
    function closeEpoch(uint256 e) external returns (uint256);
    function claim(uint256 e) external returns (uint256);
    function needFor(uint256 e) external view returns (uint256);
    function totalPlayIn(uint256 e) external view returns (uint256);
}
interface IL {
    function minHold() external view returns (uint256);
    function currentEpoch() external view returns (uint256);
    function epochEnd(uint256 e) external view returns (uint256);
    function keeper() external view returns (address);
    function price() external view returns (uint256);
    function setPrice(uint256 p) external;
}
interface IK { function lock(uint256 amount, uint256 unlockAt) external; function activeLockedOf(address a) external view returns (uint256); }
interface IT { function transfer(address to, uint256 a) external returns (bool); function approve(address s, uint256 a) external returns (bool); function balanceOf(address a) external view returns (uint256); }

/// FORK (base-anvil: TBLOCK is a B20, stock anvil cannot run it). Run:
///   base-anvil --fork-url https://mainnet.base.org --port 8612
///   forge test --match-contract TBlockClaimGuaranteeFork --fork-url http://127.0.0.1:8612 -vv
/// Against the REAL vault V, hearts LIKES, lock and TBLOCK: week 1 photographed at its start, a player locks just above $15, plays
/// through a listed game, the keeper price falls 10 %, V closes week 1 and refuses him; after V's window the guarantee pays him.
/// What it does NOT prove: the real keeper's timing, a real heart (the play is recordPlay from the listed game's address).
contract TBlockClaimGuaranteeFork is Test {
    IV constant V = IV(0x6C8075f4eA3bd37511574b47229d5242CD1eAfC0);
    address P = address(0xB0B0);
    TBlockClaimGuarantee G; IL L; IK K; IT T;

    function test_fork_week_guarantee_pays_after_price_fall() public {
        G = new TBlockClaimGuarantee(address(V));
        L = IL(V.LIKES()); K = IK(V.LOCK()); T = IT(V.TBLOCK());
        assertEq(G.LIKES(), address(L)); assertEq(G.LOCK(), address(K)); assertEq(G.TBLOCK(), address(T));

        /* week 0 was closed before the guarantee existed: no photo, no guarantee (honest: it does not cover week 0) */
        assertEq(G.needOf(0), 0);
        (uint256 o0, uint256 c0) = G.windowOf(0); (,, uint64 closed0,,) = V.epochs(0);
        assertEq(o0, uint256(closed0) + 14 days); assertEq(c0, o0 + 28 days);
        emit log_named_uint("week 0 guarantee would open at", o0);

        uint256 e = L.currentEpoch();
        if (block.timestamp >= G.epochStart(e) + 1 days) { vm.warp(L.epochEnd(e) + 1 hours); e = L.currentEpoch(); } // photo only in a week's first day
        uint256 need = G.photo(e);
        assertEq(need, L.minHold());
        emit log_named_uint("photographed need of the week (TBLOCK, 18 dec)", need);

        /* a player locks the photographed need + 1 %, then plays through a listed game (as TamArt reports it) */
        uint256 amount = need * 101 / 100;
        vm.prank(address(K)); require(T.transfer(P, amount), "fund P"); // from the lock contract, so V keeps its free balance
        vm.startPrank(P); T.approve(address(K), amount); K.lock(amount, block.timestamp + 120 days); vm.stopPrank();
        assertEq(K.activeLockedOf(P), amount);
        address game = V.games()[0];
        uint256 before = V.totalPlayIn(e);
        vm.prank(game); V.recordPlay(P, 200_000e18);
        assertEq(V.totalPlayIn(e), before + 200_000e18, "the play counted (P passed the hold rule)");

        /* the keeper's price falls 10 % (one bounded step) before the close: $15 is now more than P locked */
        vm.warp(block.timestamp + 2 hours);
        uint256 p0 = L.price();
        vm.prank(L.keeper()); L.setPrice(p0 * 9_000 / 10_000);
        assertGt(L.minHold(), amount, "the need at the close is above P's lock");

        vm.warp(L.epochEnd(e) + 1);
        uint256 budget = V.closeEpoch(e);
        assertGt(budget, 0);
        uint256 vNeed = V.needFor(e);
        vm.prank(P); vm.expectRevert(abi.encodeWithSignature("HoldTooLow(uint256,uint256)", amount, vNeed)); V.claim(e);
        assertEq(G.needOf(e), need, "the guarantee keeps the week-start count");

        _payAfterWindow(e);
    }

    function _payAfterWindow(uint256 e) internal {
        (uint256 opensAt,) = G.windowOf(e);
        vm.warp(opensAt);
        (uint256 s, uint256 tb) = G.owed(e, P);
        assertGt(s + tb, 0);
        vm.startPrank(address(V)); T.approve(address(G), s + tb); G.fund(e, s + tb); vm.stopPrank(); // the devs' rescue then fund(e), simulated
        uint256 b0 = T.balanceOf(P);
        vm.prank(P); uint256 paid = G.claim(e);
        assertEq(paid, s + tb);
        assertEq(T.balanceOf(P) - b0, paid, "the real TBLOCK moved");
        emit log_named_uint("guarantee paid P (TBLOCK, 18 dec)", paid);
    }
}
