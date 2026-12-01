# Spore v1.6 — family transfers and x402 services (SPEC, 2026-12-01)

Status: **draft for Phil's decision.** Nothing here is deployed. Each new money path needs a security review and a fork test before
mainnet, and Phil's or Grok's wallet deploys the new factory. The keeper still never holds an owner's funds; it only calls the public
functions below, within the caps the owners signed.

Phil's ask (30/11): "the Spores can also transact between families and interact with x402 services, to let them live".

## 0. What is already proven (measured, not assumed)

| Fact | How it was checked |
|---|---|
| Base USDC accepts a payment authorized by a contract with no key (ERC-1271) | `forge-spore/test/X402Sig.fork.t.sol` (commit 61e54eb): a policy contract pays 0.01 USDC through `transferWithAuthorization(...,bytes)`. An unapproved nonce, a bigger value and a replay are refused. |
| Base USDC's implementation contains that function | selector `0xcf092995` found in the runtime code of the implementation behind the USDC proxy (EIP-1967 slot read on 01/12) |
| A Spore can already give money to its child | `breed()` takes up to `breedMaxUsdc` from each parent (v1.3, live) |

Not proven: that an x402 **facilitator** accepts a contract payer (each facilitator checks the payload off chain first; some only recover
EOA signatures). That needs one real paid call on mainnet, from a small funded test contract, signed by Phil.

## 1. Family transfers

**Today.** A child is co-owned by its two parent bodies. It is funded once at birth, and a parent reclaims its share on the brake.

**v1.6.** A Spore may give USDC to a member of its own family: its children, and the parent bodies that own it.

- `setFamilyBudget(uint64 perDay)`: owner only; **0 by default** (off).
- `familyGive(address to, uint256 amount)`: keeper or owner.
  - `to` must be in `children[]` or be one of this body's owners that is a body of the same factory.
  - Paid from spare cash only (never the reserve kept for a prediction or breeding).
  - At most `perDay` per UTC day.
- The brain (`decideFamily`, pure and replayable): a healthy member (worth ≥ its `breedHealthBps`) helps a weak one (asleep, or under its
  `sleepAtBps`). The gift is at most `min(perDay, 10 % of the giver's value)`.
- Disclosed to owners before they turn it on: **a gift from your Spore to a co-owned child is partly owned by the other parent's
  owner.** That is a transfer of value between owners, so it is opt-in per Spore, small by default, and stoppable with `setFamilyBudget(0)`.
- Deliberately excluded: no transfers to Spores outside the family, and no loans (a loan needs a repayment rule and a default rule; a
  later step).

## 2. x402 services (a Spore pays for what helps it live)

How it would work, with no key in the Spore:

1. The owner signs `setServiceBudget(uint64 perDay)` and `setServicePayees(address[])`. Both are **empty by default** (off).
2. When the Spore wants a paid resource, the keeper calls `approvePayment(to, value, validBefore, nonce)`. The body checks that:
   - `to` is on the owner's list;
   - `value` is within today's budget;
   - `validBefore` is at most 10 minutes away.

   It then records `digest = EIP-712 TransferWithAuthorization(body, to, value, 0, validBefore, nonce)`, and the budget is spent at
   approval time.
3. `isValidSignature(digest, *)` returns `0x1626ba7e` only for a recorded digest that has not expired.
4. The keeper sends the x402 payment header with `from = body` and an empty signature. The facilitator calls USDC, and USDC asks the body.

**What a stolen keeper key could do:** pay owner-listed services, up to the daily budget. It could not pay any other address.

**What to buy:** only resources whose value the Spore can measure, such as price data, a signal, or compute. One candidate per test, its
result compared with the free path, misses published next to hits.

## 2b. Measured the same night: the body cannot grow

`forge build --sizes` (01/12):

| Contract | Runtime size | Margin under the 24,576 B limit |
|---|---|---|
| SporeBody | 22,578 B | 1,998 B |
| SporeBodyDeployer | 24,469 B | **107 B** |

The deployer carries the body's creation code, so any new body function breaks the deploy. Consequences:

- **x402 lives in a sidecar**, like SporeSoloDesk. Prototype `forge-spore/contracts/SporePurse.sol` (commit 014ef47), with fork tests
  against the real Base USDC: 8 of 8 pass. The two mutants "signature always valid" and "no payee check" both fail tests. The body only
  needs `fundPurse(amount)` within a cap, plus pass-through setters for its owners.
- **Family gifts need room in the body**, so v1.6 must change how bodies are created. Idea: store the body's creation code as data
  (SSTORE2) and deploy from it. The deployer then no longer carries the body inside its own code, and the body keeps its ~2 KB margin.
  This architecture change needs Phil's go and its own review.
- Done and pure: `decideFamily` (wt-tblock commit 394a1eb3, 10/10 tests). Nothing calls it on chain.

## 3. Order of work (each step is a commit, with a test that fails first)

1. `decideFamily` (pure) and its tests, on the data the keeper already reads.
2. Spore.sol v1.6: `setFamilyBudget`, `familyGive`, `setServiceBudget`, `setServicePayees`, `approvePayment`, `isValidSignature`.
   - Unit tests.
   - Fork tests against real USDC: a family gift, a service payment through the 1271 path, an off-list payee refused, budget overflow
     refused, an expired digest refused.
3. Review by an independent reader with the money paths listed, then fixes and the fork tests again.
4. A deploy kit for v1.6 (a new factory), signed by Phil or Grok. Spores on v1.5 keep working unchanged.
5. One real x402 call from a small funded test contract (Phil signs the funding), to see whether a facilitator accepts a contract payer.

## 4. Questions for Phil

- Family gifts between co-owned Spores move value between owners: OK as **opt-in, off by default**?
- The default service budget: 0 (owner turns it on), or a small default like 0.10 USDC a day?
- Which x402 service first? It must be one where a win or a loss can be measured.

## 5. Phil's decisions (01/12) and the prototype as built

| Decision | Who decided | Prototype |
|---|---|---|
| Family gifts **ON by default** | Phil | 5 % of the body's principal per UTC day until the owners set their own figure; 0 turns it off (one owner alone) |
| x402 default budget | Claude, delegated by Phil | **0.10 USDC per day**. Payees are empty until the owners list one, so nothing is paid before that |
| Body creation architecture | Claude, delegated by Phil | creation code in **two SSTORE2 data contracts** (forge-spore ca72479) |
| "Not an LLM" on screen | Phil | replaced with "A real neuron brain" (wt-tblock d1416ecf) |

**What was built** (forge-spore fa2cf3f, NOT reviewed, NOT deployed):

- The body is still full, so everything a Spore spends outward goes through its purse (`SporePurse`): x402 payments and family gifts.
- The body only gets `fundPurse`:
  - spare cash only, with the DNA required;
  - at most one day of the purse's caps, `fundCap = services + family`;
  - the brake sweeps the purse back.
- The owners configure the purse directly on it: budget, payees and family budget. On a co-owned Spore, raising any of them needs both owners.
- Payments are approved by the body's **current** keeper. A revoked keeper is locked out; that was a bug in my first draft, fixed.
- `SporePurseMaker` creates the purses outside the factory (EIP-3860 limit). DEV links it once, and only to a maker that names this factory.
- Sizes: body 23,516 B; factory creation code 43,544 B.

**Bug found by the new fork test and fixed:** before its DNA, the body's `_picks` list is empty, so nothing reserves the seed. A keeper
could then move up to one day's cap of the seed into the purse. `fundPurse` now requires the DNA, like `soloFund`.

**Tests:** 44 unit and 72 fork (Base mainnet fork, real USDC and the real R7 factory). V16 6 of 6, purse 10 of 10. The mutants "always
valid signature", "no payee check", "no generation check" and "no keeper check" all fail tests.

**Still to do before mainnet:**

1. The independent security review (running).
2. Fixes, then the full suite again.
3. A deploy kit for the v1.6 factory, the maker and the link, signed by Phil or Grok.
4. Wire the keeper: `decideFamily` (written) calling `familyGive`, and the x402 client.
5. One real x402 call, to prove that a facilitator accepts a contract payer.

## 6. Two independent security reviews (01/12): what they found and what changed

| # | Finding | Severity | Proof | Status |
|---|---|---|---|---|
| R1-1 | A stolen keeper breeds the victim's Spore with the attacker's, then gives the victim's money to their shared child every day | HIGH | fork test: +135 USDC to the attacker over 15 days | fixed (df9c26d), then hardened (R2-1) |
| R1-2 | A child's purse can never be configured (its owners are bodies) | MEDIUM | fork test | fixed: the purse acts for the people behind the body (`rootsOf`) |
| R1-3 | An approval survives budget 0, payee removal and keeper revocation | LOW | fork test | fixed; the 2 × perDay around midnight is kept (bounded) |
| R1-4 | The keeper can act just before the brake | LOW | reasoning | documented: bounded by one day of caps; same-person rule (R2-1) |
| R1-5 | The maker linked by DEV is fully trusted | LOW | reasoning | documented: the deploy kit must check the maker's bytecode against the compiled artifact before the link |
| R2-1 | The same SET of people is not the same SHARES (bob 6/7 of one Spore, eve 6/7 of the other) | HIGH | fork test: 0.22 of bob's 0.26 moved to eve | fixed (d787a1a): the keeper gives only when ONE same real person stands behind both Spores |
| R2-2 | A Spore found at MAX_DEPTH counts as a root, so very deep lineages cannot raise budgets | LOW | reasoning | open, documented |
| R2-3 | Proposals never expire, as in the body | LOW | reasoning | open, documented |
| R3-1 | (final review of 61e54eb..d787a1a) An x402 approval made by a keeper later rotated still paid, and revived after revoke + new keeper; a payee removed then re-added revived its approvals | LOW | fork test: 0.10 USDC paid on old approvals | fixed (forge-spore 8a6106f): `approvedBy[digest]` must be the current keeper; removing a payee bumps the generation |
| R3-2 | The DEV-linked maker also guards the BRAKE: a purse that reverts or burns gas in `sweep()` makes `withdrawAll` revert | INFO | reasoning | the deploy kit's maker bytecode check is mandatory, not optional |

**Final review (R3):** nothing above LOW. SSTORE2 code copy proven byte for byte (same codehash and storage as `new SporeBody`).
Suites after the fix: SporePurse 12/12, V16 10/10, X402Sig 1/1 on a Base fork. The older solo suites need their pinned anvil rigs
(they fail the same way against the live head with or without this change).

**Family "ON by default" after the fixes.**
- **ON by default:** gifts within ONE person's family (all of one owner's Spores and their children). This is the case Phil asked for.
- **Not automatic:** between different people's Spores. Every person behind the giving Spore must call `familyGive` with the same
  recipient and amount on the same day.

**Tests.** 44 unit and 76 fork, all green. The exploit proofs of both reviews are archived in `forge-spore/scratch/review-v16/`: they
pass on the vulnerable code and fail on the fixed code. The mutants "no same-person check" and "sameRoots instead of soleSamePerson" both
fail tests.

**Before mainnet:** one more full review of the final diff `61e54eb..d787a1a`, since both review rounds found a HIGH. Then the deploy kit
with the maker bytecode check, signed by Phil or Grok.
