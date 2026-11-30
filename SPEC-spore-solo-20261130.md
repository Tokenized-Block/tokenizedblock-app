# SPEC — Spore "Solo" bets: bet against the market itself (2026-11-30)

Status: **spec, not built.** Decided with Phil on 30/11: a Spore must be able to bet even when it is alone (no other agent on the
other side of the prediction game). Counterparty = the stock's pool. No house, no holders' vault money at risk.

## 1. Why
- The prediction game (PredictionMarketV2) only pays when two admitted agents bet opposite sides. Measured on a fork 30/11
  (forge-spore `test/LiveSim.fork.t.sol`, sims 5-6): one-sided market → `ONE_SIDED` full refund; two sides but price inside the
  dead band → `DEAD_BAND` refund. With today's user count, a lone Spore mostly gets refunds.
- Solo = "I think AAPL goes up in the next hour" becomes: buy AAPLc with bet-pot USDC, sell it back after the hold. Gain or loss is
  the real price move minus the round-trip friction.

## 2. Measured facts (fork, block ~64.02 M, forge-spore `test/SoloRoundTrip.fork.t.sol`, commit afdb24b)
| Stock | pool fee (ppm, read on chain) | round-trip loss 0.10 / 1 / 10 USDC |
|---|---|---|
| AAPLc | 158 | 0.03 % / 0.03 % / 0.03 % |
| TSLAc | 188 | 0.04 % / 0.04 % / 0.04 % |
| NVDAc | 640 | 0.13 % / 0.13 % / 0.13 % |
ALL 11 R7 pools, measured 30/11 (`test_roundtrip_all_pools`), round-trip loss at 0.10 / 1 / 10 / 50 USDC, every size filled:
AAPLc 0.035/0.032/0.031/0.031 % · PLTRc 0.034/0.031/0.031/0.031 % · METAc 0.044/0.038/0.037/0.037 % · TSLAc 0.040/0.038/0.037/0.037 % ·
GOOGLc 0.044/0.040/0.040/0.040 % · MSFTc 0.047/0.042/0.041/0.041 % · SPCXc 0.055/0.053/0.053/0.052 % · AMZNc 0.068/0.065/0.065/0.065 % ·
SNDKc 0.087/0.074/0.073/0.073 % · NFLXc 0.107/0.105/0.104/0.104 % · NVDAc 0.130/0.128/0.127/0.127 %.
The v4 USDC stock pools (cles-v4-actions.js, 3-8 % fee per swap) are NOT usable.
NE PROUVE PAS: the cost at another time / size, gas, MEV around a real transaction, liquidity tomorrow (re-measure before launch).

## 3. Design v1 (smallest thing that works)
- **One solo vault per Spore**, an R7 AgentVault grown on the reviewed CL2 factory `0x443c4486340d2025bdf4d00cf9866ae259126daa`
  (the factory the Spore's stock vaults already use), owned by the Spore body, KEEPER = the existing Spore keeper.
- **Stocks (Phil 30/11: "as much choice as possible")**: all 11 R7 pools. An R7 vault holds ONE stock, so the solo side is one
  small vault per stock actually bet on, grown lazily (first bet on that stock), at most 11. The brain picks the stock per bet;
  the page shows each stock's measured round-trip cost next to it.
- **Money in**: only the bet pot (the USDC the owner added with "Add to the bet pot"). Never the seed reserved for the stock
  vaults, never the holders' vault, never a house.
- **Direction**: v1 is **UP only** (buy, then sell). A "down" bet would need selling stock the Spore holds (that touches the basket)
  or borrowing: out of v1, said on the page.
- **Hold**: caps set by the Spore on its solo vault: `cooldown` = `reverseDelay` = 1 h (contract minimum is 60 s,
  AgentVault.sol:15-16). So a bet = buy, then the sell is allowed 1 h later. The keeper sells at the first tick after 1 h.
- **Size**: same brakes as the two-sided bets: perBet / perDay chosen by the owner (recommended 0.10 / 0.50), plus the R7 caps
  (perTradeUsdc, volume24hUsdc, tradesPerDay, stopLossBps, slippageBps) set from them, not from the DNA.
- **Brain**: the existing bet brain (weather gene vs price/strike) decides "up / no bet". "No bet" is a valid, frequent answer.
- **Priority**: if an open two-sided market has another agent on the opposite side, the Spore prefers the game (pot, no friction);
  otherwise solo.
- **Brake**: `withdrawAll` on the body already loops over its vaults → the solo vault is emptied to the owner with the rest
  (to be proven by a fork test, not assumed).

## 4. What changes in code
1. **Spore body (new version v1.5)**: `setSolo(perBet, perDay)` (owner) grows the solo vault, sets its caps and keeper;
   `soloBuy(amount, minOut)` / `soloSell(minOut)` (keeper or owner) move bet-pot USDC in/out of it and call `trade`.
   The vault must be in the body's vault list so `withdrawAll` reaches it. EIP-170: the body is 21.5 KB today; if it does not fit,
   the solo logic goes into a small linked module.
2. **Factory**: unchanged if the body deployer can be swapped; otherwise a new factory v1.5 (new address, Phil/Grok signs).
3. **Keeper** (spore-keeper.js): a `solo` step: decide → buy; ≥ 1 h later → sell; guard kind `solo`; minOut = fresh quote × (1 −
   slippage cap).
4. **Page** (spore.html / spore-page.js): a "Solo bets" box: "Your Spore bets against the market itself: it buys a stock with
   your bet pot and sells it back an hour later. Up only. Costs about 0.03-0.04 % a round trip on AAPL/TSLA (measured)."
   History line per bet: stock, in, out, result.

## 5. Tests before mainnet (fork, real pools)
- buy → sell after 1 h: USDC back = what the pool gives; sell before 1 h refused (`ReverseTooSoon`).
- perBet / perDay refused above the cap; the seed / stock vaults never touched (balances asserted).
- withdrawAll mid-bet: owner gets USDC + the stock units; keeper can no longer trade.
- stolen keeper: worst case per day = perDay × (round-trip loss + max adverse slippage); asserted.
- mutants: remove the 1 h hold, remove the perDay check → tests must fail.
- security review (same process as v1.4: reviewer pass, fixes, re-review), then Phil / Grok signs the deploy.

## 6. Decided by Phil (30/11)
1. Stocks: all 11 R7 pools (max choice), measured above.
2. Hold: fixed 1 h.
3. Fee on solo bets: none.
4. v1.5 only (v1.4 Spores have no upgrade path).

## 6b. BUILT 30/11 (forge-spore, not reviewed, not deployed)
- `SporeSoloDesk` (one per Spore, made by `SporeFactory.makeDesk`, money only back to its body); body: `setSolo`, `soloFund`.
- **Minimum bet 1.30 USDC** (`MIN_BET`), not 0.10: the R7 vault refuses any trade under 1 USDC, and a 1 USDC buy sells back for
  0.9999 (fork test: DustTrade, the stock could never be sold). 1.30 covers the 20 % stop plus friction.
- Measured: 1.30 USDC on AAPLc held 1 h → 1.299584 back (frozen fork). Tests 5/5, mutants 7/8 (the 8th equivalent), suite 76/76.
- Next: page + keeper solo step, then security review, then Phil/Grok signs a v1.5 factory.

## 6c. Security review 15 (30/11) and fixes
An independent review proved 4 defects on fork (its tests passed only with the defect; re-run and confirmed 9/9 before fixing):
- **F1 HIGH**: a WINNING bet could not be sold (vault perTrade = perBet; the sell is valued at the TWAP, > perBet after a gain) —
  only flat or losing bets came back. Fix: perTrade = 2 x perBet (buys stay <= what open() put in). Proven: +40 ticks, sold, gain back.
- **F2 MEDIUM**: revoking/rotating the body keeper did not reach the desk vaults. Fix: the DESK trades as the vaults' owner, the
  vaults have no keeper; the desk checks the body's CURRENT keeper on every call. Proven: revoked key refused, new key works at once.
- **F3 MEDIUM**: "one buy per open" was off-chain only; a stolen key could re-buy sale proceeds. Fix: desk `armed` (set by open,
  spent by the one buy) and `holding` (set by buy, spent by sell), on chain. Proven: second buy and proceeds re-buy refused.
- **F4 MEDIUM**: 1 raw stock unit sent by anyone blocked the keeper's close. Fix: the keeper may close any bet that is not holding.
- **F6 LOW**: keeper sent minOut 0. Fix: simulated desk call x 0.995; an unreadable quote = no trade.
- **F7 LOW**: the desk brake could revert on one token's balanceOf. Fix: low-level staticcall, skipped on failure.
- **F5 MEDIUM, disclosed (not changed)**: the bet pot is the body's spare cash, not a separate balance; a stolen key could pull up to
  50 % of principal a day from the stock vaults into it (same as v1.4 bets). Bounded by perDay; said on the page before signing.
- F8 / F9 INFO: same RPC trust model as the existing keeper; a solo stock past MAX_KNOWN (32) needs withdrawToken.
Mutants on every fix killed by the intended test (5/5). forge suite 80/80; app solo test 60/60.

## 6d. Re-review 16 (30/11) and fixes
No critical / high. Proven on fork (its tests passed only with the defect; re-run 5/5 before fixing):
- **M1**: open() accepted a vault with a bet in it: a double open made one 2 x perBet buy (a winner unsellable again), and a sold-but-
  not-closed bet's proceeds were re-bought by the next open. Fix: one bet per stock at a time (open refuses armed / holding); a sold
  bet's leftovers go back to the body at the next open (only what the vault returns, never the new stake); the buy spends at most the
  bet's `stake`, the sell at most what the buy `bought` (a donation is never traded, it goes back at close).
- **M2**: a move > ~10.5 % makes the vault refuse the sell (anchor drift): the bet was stuck holding. Fix: past `MAX_HOLD` (24 h after
  the buy) the keeper may close it; the stock goes back to the body (said on the page).
- **M3**: at the 20 % loss stop the sell RETURNS 0 and the keeper skipped it forever. Fix: the desk's close calls the vault's
  permissionless checkStop itself; the keeper closes when a sell simulates to 0.
- **L1**: an armed bet that could not be bought waited forever. Fix: the keeper closes it (stake back) when the buy simulation fails.
- Kept (info): either co-owner may close a holding bet early (the stock stays in the body, split by shares).
Mutants 6/6 killed by the intended test (a 6th test was added for the stake cap: a USDC gift between open and buy). forge 87/87,
app solo test 64/64, deploy kit fork replay 13/13 (factory 8.60 M gas).

## 6e. Narrow review 17 (30/11) on the review-16 diff
No critical / high / medium. Two lows, fixed and re-proved (its tests turned into fix proofs, mutants 2/2 killed):
- L1: a reverting checkStop also blocked the keeper's 24 h exit -> the MAX_HOLD test comes first and checkStop is in a try.
- L2: an open whose vault did not restart armed a dead bet (money safe, a day's limit wasted) -> open reverts unless the vault runs.
Verified holding by the reviewer: open never sends the new stake or anyone else's money elsewhere; close gives the keeper no new
power over a healthy bet; no money can be stuck forever (an owner close always works). forge 99/99.

## 6f. LIVE 30/11 (game727) and what the deployed bytecode really is
- Factory v1.5 `0x64cef0ef5a500439ac59d99a04d14dbbc9db4ef4` (block 64289662), with a new router / prediction game / fee game, all four
  signed by the Grok wallet (tx.from read on each receipt). Same live game, R7 factory and holders' vault as v1.4 (read on chain).
- Fork run against the DEPLOYED factory (forge-spore 657bbf4, `LIVE_FACTORY=`, base-forge): 27/28. The miss: in `close()` the
  deployed code calls `checkStop()` without the review-17 `try`, so inside 24 h a reverting checkStop refuses with its own revert
  instead of `NotAllowed`. Same money outcome (a healthy bet is refused to the keeper before 24 h, closable after: R17_D passes live).
- The kit was compiled from an intermediate Spore.sol: one 52-byte region of `close()` differs from commit c63eef5 (+ metadata).
  An exact Basescan verification from c63eef5 will not match.

## 7. Open technical point (to settle while building)
- Growing an R7 vault costs ~4.36 M gas (measured, Spore.sol CREATE_GAS note): lazy per-stock vaults keep that cost to the stocks
  really used. If the body does not fit EIP-170 with this, a linked "solo module" owns the vaults (still owned by the lineage).
