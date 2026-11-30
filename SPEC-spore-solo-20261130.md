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
Fees of the 11 R7 pools (r7-cl2-kit.js): 158 (AAPL, PLTR) to 640 ppm (NVDA). MSFT 209, META 185, GOOGL 202 read but their
round trip is NOT measured yet. The v4 USDC stock pools (cles-v4-actions.js, 3-8 % fee per swap) are NOT usable.
NE PROUVE PAS: the cost at another time / size, gas, MEV around a real transaction, liquidity tomorrow (re-measure before launch).

## 3. Design v1 (smallest thing that works)
- **One solo vault per Spore**, an R7 AgentVault grown on the reviewed CL2 factory `0x443c4486340d2025bdf4d00cf9866ae259126daa`
  (the factory the Spore's stock vaults already use), owned by the Spore body, KEEPER = the existing Spore keeper.
- **Stock**: one of the cheap pools, chosen by the Spore's DNA among {AAPLc, TSLAc} (v1). Others added only after their round trip
  is measured (< 0.10 %).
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

## 6. Open questions for Phil
1. Stocks for v1: AAPL + TSLA only, or wait to measure MSFT / META / GOOGL first?
2. Hold: exactly 1 h, or let the brain choose 1-6 h?
3. Fee on solo bets: none (recommended: the friction already costs the user), or the 10 % rule on gains?
4. Existing Spores (v1.4): no upgrade path; solo is for Spores hatched on v1.5. OK?
