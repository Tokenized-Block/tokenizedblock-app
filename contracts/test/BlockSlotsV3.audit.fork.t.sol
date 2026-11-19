// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Review 2026-11-19, finding M-2 (a win is lost 256 blocks = ~51 s after its target): the fix it proposes reads the EIP-2935 block
/// hash history (8191 blocks, ~27 min at 0.2 s/block). This proves, on a Base fork, that the history contract is deployed and serves
/// the same hash as BLOCKHASH where both answer, and a non-zero hash where BLOCKHASH already answers 0. Read-only: nothing is sent.
/// Run (from contracts/): base-forge test --match-contract BlockSlotsV3AuditFork --fork-url https://mainnet.base.org --fork-block-number 59523700 -vv
/// (2026-11-19: PASS there, 3 storage reads; the shared anvil on 9562 timed out on the history slot read)

import "forge-std/Test.sol";

contract BlockSlotsV3AuditFork is Test {
    address constant HISTORY = 0x0000F90827F1C53a10cb7A02335B175320002935; // EIP-2935 system contract (same address on every chain)

    function _hist(uint256 n) internal view returns (bool ok, bytes32 h) {
        bytes memory r;
        (ok, r) = HISTORY.staticcall(abi.encode(n));
        if (ok && r.length == 32) h = abi.decode(r, (bytes32));
    }

    function test_audit_fork_eip2935_extends_the_window() public {
        assertGt(HISTORY.code.length, 0, "EIP-2935 history deployed on Base");
        uint256 n = block.number;
        for (uint256 back = 1; back <= 200; back += 50) {
            (bool ok, bytes32 h) = _hist(n - back);
            assertTrue(ok);
            assertEq(h, blockhash(n - back), "history == BLOCKHASH inside the 256 window");
        }
        uint256[3] memory far = [uint256(300), 2000, 8000];
        for (uint256 i = 0; i < 3; i++) {
            assertEq(blockhash(n - far[i]), bytes32(0), "BLOCKHASH answers 0 beyond 256");
            (bool ok, bytes32 h) = _hist(n - far[i]);
            assertTrue(ok);
            assertTrue(h != bytes32(0), "history still answers");
            emit log_named_uint("block", n - far[i]);
            emit log_named_bytes32("history hash", h);
        }
        (bool okOut,) = _hist(n - 8192);
        assertFalse(okOut, "beyond 8191 the history reverts");
    }
}
