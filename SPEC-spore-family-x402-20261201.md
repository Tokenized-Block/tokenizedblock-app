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
