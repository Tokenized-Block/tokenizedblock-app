# Study: a TBLOCK parimutuel prediction game on tokenized stocks (study only)

Date: 2026-11-23. Read-only study. No contract code, no app code, no commit, no deploy, nothing signed or sent, no `.env` read.
Workspace: `D:\\tmp\\grok-prediction-study` (scripts and measured outputs). This file is the only write in `D:\\tmp\\wt-tblock`.
Network: public REST and public Base RPC (`eth_call` / `eth_blockNumber` only). Calls to tokenizedblock.space used header `x-ms-monitor: 1`. Addresses were imported from repo files and from the copied edge2 scratchpad, never retyped by hand.

Prior studies read, and not contradicted here: `STUDY-agent-edge2-20261123.md`, `STUDY-agent-edge3-20261123.md` (no tested trading rule beats costs on real on-chain swap prices).

## 0. Verdict in one page

A parimutuel YES/NO game paid in TBLOCK, with a small fee to the holders vault and the house never taking the other side, can be *designed*. It should be shipped, if at all, as a **transparent strategy tournament between owner-capped agents**, not as “AI that predicts stocks”, and **not** as a 10-minute pool-TWAP casino.

Measured constraints that decide the first version:

1. **Settlement source.** The 13 Coinbase names that already have a Chainlink feed on Base (including 9 of the 10 agent-buyable stocks) can be settled **on-chain** by anyone from `latestRoundData` on the feed proxy. The public Coinbase issuer API (`/v1/tokenized-stocks`, no key) exposes `nav_price` for exactly those 13, and at 15:40–15:42 Europe/Brussels on 2026-11-23 those numbers matched the live Chainlink answers. Coinbase Exchange / Advanced Trade public product APIs on this host do **not** list these stock tokens (HTTP 404 for `AAPL-USD`, `AAPLc-USD`, etc.). There is no public CEX ticker here to bring on-chain; the already-deployed Chainlink NAV is the on-chain path. SKHYc (agent-buyable today) has **no** feed and **no** `nav_price` — do not list it in v1.

2. **Hours.** Directory label `us_equities_24/5` is only half of the story. Historical `getRoundData` series (~6 weeks, America/New_York hour-of-week grid): **Saturday is frozen (0 updates / hour)** on every 24/5 feed; Sunday is frozen until about 20:00 NY; weekday nights still update, but less often than the US cash session. The three “24/7” feeds (GOOGL, NVDA, TSLA only) are *busier on weekday nights* but **were not 24/7 on weekends in this sample** (NVDA 24/7: longest gap 46.54 h, Friday night to Sunday evening). A 10-minute market on Chainlink will often have **no new round** (AAPL median interval 51 min; RTH update rate 0.79 / hour).

3. **Pool TWAP is readable for 10 min and 1 h, not for a day, on the deep “aero-new” pools**, via `observe([window, 0])` at block 61272450. Several busy aero-new rings revert `OLD` at 4 h. The thin SKHYc aero-old ring (cardinality 100) already reverts at 30 min and 1 h. Edge studies 2–3: a one-shot swap’s impact is often faded in the same block or within 60 s, so a TWAP is not moved by a single trade; a manipulator must keep the price displaced.

4. **Manipulation cost (unopposed, conservative for the attacker).** Live quoter at block 61272450 (Monday US hours, not the Saturday photo in edge2 `size.json`). Capital and round-trip cost to move the aero-new *spot* by 0.5 % / 1 % / 2 % are in § 2. For a binary that only needs to push a TWAP across a mid, the relevant figure is the **round-trip cost**, not the notional. On SKHYc / INTC / CRCL that cost is tens of dollars at 0.5–1 %. On GOOGL it is about $970 at 0.5 %. **v1 should not settle on a pool TWAP.** If a later version does, the pot of “other people’s money” must stay below that round-trip cost after a tie band, and 10-minute markets should be refused.

5. **Legal (not legal advice; a lawyer must decide before any TBLOCK prize is offered).** Binary contracts on stock prices are banned for retail in the EU and regulated elsewhere. Coinbase stock tokens are for eligible non-US users. Design choices that *reduce* (not remove) risk are listed in § 5; none of them is a green light.

6. **Agents.** Today’s agent registry is **server-side**. A contract can check a vault created by the deployed factory; it cannot see a heartbeat. A human can always run an “agent” key — that is how the browser agent already works. Frame the product as a replayable **strategy tournament**. Studies 2 and 3 give no licence to sell “winning AI”.

## 1. Price sources

### 1.1 The agent-buyable list (measured)

`GET https://tokenizedblock.space/api/trending` at 2026-11-23T14:10:41.356Z, header `x-ms-monitor: 1`, HTTP 200. No embedded instructions for agents were found in that JSON payload.

`actionsChaine.liste` had 344 rows. Routes: `ACHETABLE` 10, `ECART` 13, `LIQUIDITE_SOUS_SEUIL` 28, `SANS_POOL_ROUTEUR` 22, `POOL_VIDE` 7, no route 264.

The 10 `ACHETABLE` symbols at that snapshot, with the snapshot’s 10 USDC round-trip where given:

| Symbol | Table | Best venue (snapshot) | perteBps | perteNeuveBps | Chainlink feed? | Coinbase `nav_price`? | In `AGENT_VAULT_STOCKS`? |
|---|---|---|---|---|---|---|---|
| META | yes | (table) | 12 | — | yes (24/5 + no 24/7) | yes | yes |
| SNDK | yes | aero-new | 13 | 16 | yes (24/5) | yes | yes |
| GOOGL | yes | aero-new | 12 | 26 | yes (24/5 and 24/7) | yes | yes |
| AAPL | yes | aero-new | 11 | 13 | yes (24/5) | yes | yes |
| SPCX | yes | aero-new | 17 | 11 | yes (24/5) | yes | yes |
| TSLA | yes | aero-new | 10 | 6 | yes (24/5 and 24/7) | yes | yes |
| MSFT | yes | (table) | 13 | — | yes (24/5) | yes | **no** |
| NVDA | yes | (table) | 31 | — | yes (24/5 and 24/7) | yes | **no** |
| AMZN | yes | (table) | 10 | — | yes (24/5) | yes | yes |
| SKHYc | yes | (table) | 126 | — | **no** | **no** | **no** |

MSTR is on the app table but was `ECART` at this snapshot (phrase: 10 USDC bought 2.22 % less than mid, above the 1 % the app accepts). It has a feed and a `nav_price`. The vault allow-list in `agent-vault-deploiement.js` is only the eight names marked “yes” above; MSFT, NVDA and SKHYc stay on the browser-agent path.

Issuer API: 415 tokenized stocks, `nav_price` present on **13 / 415** (ANTc, CRCLc, TSLAc, GOOGLc, SNDKc, MSTRc, INTCc, NVDAc, SPCXc, METAc, MSFTc, AAPLc, AMZNc). That set matches the Coinbase equity feeds in the Chainlink Base directory (`cl-dir.json`, copied from edge2). COIN has a feed in the directory but was not in the 13 `nav_price` rows at this fetch (and is not agent-buyable). ANT, INTC, CRCL have feeds and `nav_price` but were not `ACHETABLE` in this snapshot.

### 1.2 Chainlink NAV on Base

Feeds were taken from the official Base directory snapshot in the edge2 copy (`cl-dir.json`) and from `cl-new-meta.json`. Historical rounds are the edge2 `getRoundData` series in `cl/*.json` (timestamp, price). Hour-of-week rates use **America/New_York**. “RTH” below is Mon–Fri 09:00–15:00 NY on that coarse grid (the 09:00 bin includes the 09:30 open).

| Feed | Directory hours | n rounds | Span (days) | Interval p50 / p90 / max | RTH upd/h | Weekday off upd/h | Weekend upd/h | Longest gap |
|---|---|---|---|---|---|---|---|---|
| AAPL | us_equities_24/5 | 275 | 42.7 | 51.0 m / 10.27 h / 66.54 h | 0.789 | 0.184 | 0.021 | 66.54 h (Fri 19:58Z 6 Nov → Mon 14:31Z 9 Nov) |
| AMZN | 24/5 | 496 | 44.5 | 26.0 m / 4.39 h / 66.63 h | 1.156 | 0.383 | 0.035 | 66.63 h |
| META | 24/5 | 685 | 43.3 | 23.0 m / 3.18 h / 54.41 h | 1.771 | 0.513 | 0.042 | 54.41 h |
| MSFT | 24/5 | 457 | 43.3 | 31.0 m / 5.09 h / 56.99 h | 1.140 | 0.370 | 0.031 | 56.99 h |
| GOOGL | 24/5 | 524 | 43.2 | 34.5 m / 3.55 h / 57.39 h | 1.319 | 0.417 | 0.042 | 57.39 h |
| TSLA | 24/5 | 766 | 42.4 | 18.5 m / 2.79 h / 55.92 h | 2.133 | 0.547 | 0.063 | 55.92 h |
| NVDA | 24/5 | 971 | 43.2 | 15.0 m / 1.84 h / 56.71 h | 2.296 | 0.841 | 0.076 | 56.71 h |
| SPCX | 24/5 | 1261 | 43.0 | 13.0 m / 1.49 h / 52.31 h | 3.534 | 0.892 | 0.066 | 52.31 h |
| MSTR | 24/5 | 1845 | 42.4 | 10.5 m / 1.03 h / 53.16 h | 5.088 | 1.402 | 0.115 | 53.16 h |
| SNDK | 24/5 | 2699 | 42.4 | 7.0 m / 39.0 m / 52.41 h | 6.714 | 2.304 | 0.194 | 52.41 h |
| INTC | 24/5 | 1568 | 42.3 | 12.0 m / 1.10 h / 55.73 h | 3.646 | 1.474 | 0.128 | 55.73 h |
| CRCL | 24/5 | 1306 | 32.4 | 10.5 m / 1.18 h / 49.94 h | 4.519 | 1.199 | 0.130 | 49.94 h |
| COIN | 24/5 | 1006 | 42.4 | 13.0 m / 1.70 h / 53.73 h | 2.939 | 0.692 | 0.049 | 53.73 h |
| ANT | 24/5 | 259 | **1.91** (short) | 3.5 m / 27.0 m / 3.30 h | 11.357 | 3.094 | 0.000 | 3.30 h (weekday only in sample) |
| GOOGL 24/7 | (directory `productTypeCode` 247, marketHours empty) | 257 | 17.5 | 26.5 m / 4.02 h / 24.01 h | 1.433 | 0.451 | 0.201 | 24.01 h |
| TSLA 24/7 | 247 | 261 | 16.5 | 21.5 m / 4.13 h / 24.63 h | 2.086 | 0.371 | 0.174 | 24.63 h |
| NVDA 24/7 | 247 | 755 | 18.1 | 10.5 m / 1.12 h / **46.54 h** | 4.462 | 1.612 | 0.267 | 46.54 h (20 Nov 23:22Z → 22 Nov 21:54Z) |

Hour-of-week pattern (measured, NY):

- **Saturday: 0.00 updates/hour** on AAPL, META, NVDA, SNDK (and the other 24/5 names in the file). The 24/7 NVDA feed was also essentially flat on Saturday (a few 0.33 bins, not a market).
- **Sunday:** 0 until ~20:00 NY, then a burst (SNDK 5.33, NVDA 2.50, AAPL 1.00 at 20:00). That is why the weekend average is not exactly zero.
- **RTH peak at 09:00 NY:** SNDK 13–16 / h, NVDA 3.5–8 / h, AAPL only ~2.3 / h. AAPL stays sparse even in the cash session.
- **Weekday nights are not frozen** on 24/5 (SNDK often 1–4 / h; AAPL often 0–0.3 / h). The mission’s “frozen outside US hours” is **true for the weekend, overstated for weekday off-hours**.

Live `latestRoundData` (public RPC `https://mainnet.base.org`, 2026-11-23T14:41Z, Monday, US session open). Staleness against the box clock:

- Most 24/5 and all three 24/7 feeds: **77–224 s** old (answers moving).
- AAPL 299 s, MSFT 340 s (same timestamps as the Coinbase `nav_price` that had not yet ticked in the second issuer poll).
- Examples (answer, updatedAt Z): TSLA 386.7156 at 14:40:20Z; NVDA 158.39516121 at 14:39:55Z; NVDA 24/7 158.25791242 at 14:40:16Z; AAPL 346.40400015 at 14:36:49Z.

Heartbeat in the directory is 86400 s, threshold 0.5 % for these equity feeds. The long Friday–Monday gaps are consistent with a weekend freeze plus a heartbeat that does **not** always fire at 24 h on 24/5 (several gaps are 52–66 h).

**On-chain read for a settlement contract:** `latestRoundData()` / `getRoundData(roundId)` on the directory `proxyAddress` (AggregatorV3). Anyone can read; no keeper is required for the read. A contract should refuse a round whose `updatedAt` is before the market’s end (stale / pre-window) and should refund if no fresh round arrives inside a grace period. Proxy and aggregator addresses stay in `cl-dir.json` / `out/cl-latest.json`; they are not copied into this prose.

Latency: the feed is already on Base when a new round is committed. Off-chain Coinbase NAV can print a few tens of seconds earlier; that lead was not re-measured here (edge2 has a `feed-lead` script; **not re-run**, so the lead is **not verified** in this study).

Misses: ANT’s history is two days only. The edge2 series end on 20–23 Nov, so the hour-of-week grid does not include this Monday morning (live `latestRoundData` does). Interpolation of timestamps in edge2 is not used here; these are feed rounds, not swap logs.

### 1.3 Coinbase public market data (no key)

Probed from this host, 2026-11-23T14:36Z–14:40Z:

| Endpoint | Result |
|---|---|
| `https://api.exchange.coinbase.com/products` | 847 products. **No** AAPL, TSLA, NVDA, GOOGL, MSFT, AMZN, SPCX, SNDK, SKHY product id. |
| `https://api.exchange.coinbase.com/products/AAPL-USD` (and TSLA-USD) | HTTP 404 |
| `https://api.coinbase.com/api/v3/brokerage/market/products` (SPOT, first 250) | Crypto SPOT only; stock-token product ids not in that page. |
| `.../brokerage/market/products/{AAPL-USD,AAPLc-USD,TSLA-USD,TSLAc-USD,NVDA-USD,AAPLX-USD,AAPLc-USDC,...}` | HTTP 404, “Product … not supported” |
| `https://api.coinbase.com/v2/prices/AAPL-USD/spot` (and AAPLc, TSLA) | HTTP 404 |
| `https://api.coinbase.com/v2/assets/search?query=AAPL` | Asset catalog hits, including “Apple Inc. Tokenized Stock (Coinbase)”, plus xStock / Ondo / Robinhood names. This is a catalog, not a tradeable ticker. |
| `https://api.coinbase.com/v1/tokenized-stocks` (paginated, 415 tokens) | Public, no key. `nav_price` + `nav_price_updated_at` on 13 tokens only (see § 1.1). |

Issuer NAV, two polls ~4 minutes apart (14:36:50Z-class timestamps vs 14:40:23Z fetch):

- 10 of 13 names printed a new `nav_price_updated_at` within those four minutes (updates on the order of **1–4 minutes** during this US-hours window).
- METAc, MSFTc, AAPLc were unchanged in that window (AAPL/MSFT also lagged on Chainlink, § 1.2).
- Several moves were large over three minutes (e.g. ANTc 86.115 → 89.23; NVDAc 161.10 → 158.40). That is the issuer NAV, not a mid-book we could see — there was **no** public order book to compare.

Hours of a Coinbase *spot book* for these tokens: **not available** from the public unauthenticated REST API on this host (products 404). Eligible-user books, if they exist, were not verified. Do not assume 24/7 Coinbase prints for settlement.

**Trust cost, stated plainly:** Coinbase NAV is off-chain. To settle a *contract* you need either (a) the Chainlink proxy already on Base — same number, already an oracle network, with the weekend freeze measured above — or (b) a new oracle (another network, or an attested server that posts `nav_price` on-chain). Option (b) is a **server trust + operator key** (or a TEE / EIP-712 attestor the players must trust). This study does not recommend (b) for v1 when (a) already exists for the 13 names. For SKHYc and the other 402 tokens without a feed, (b) or a pool TWAP is the only path; both are weaker, and SKHYc’s pool is cheap to move (§ 2).

### 1.4 Aerodrome pool prices (slot0 / TWAP)

Pools and quotes: `coterVenueCL` from `liquidite-actions.js` (eth_call only, state override for the newer factory’s quoter, same method as edge2 `quote-size.mjs`), addresses from `out/universe.json` (trending + copied `size.json`). RPC `https://mainnet.base.org`. Quote block **61272450** at 2026-11-23T14:41:59.859Z (Monday US hours).

`observe([window, 0])` after a first encoding bug was fixed (`out/observe-windows.json`):

| Venue | 10 min (600 s) | 1 h (3600 s) | 4 h | 24 h |
|---|---|---|---|---|
| aero-new, main buyable names (cardinality 1801) | ok | ok | **OLD** on META, SNDK, NVDA, MSTR, SKHYc, INTC; ok on GOOGL, AAPL, SPCX, TSLA, MSFT, AMZN, CRCL | OLD on all aero-new tried |
| aero-old, main names (card 2048–8000) | ok | ok | ok | ok on META, GOOGL, AAPL, SPCX, TSLA, MSFT, NVDA, AMZN; OLD on SNDK, MSTR |
| SKHYc aero-old (card **100**) | ok | **OLD** (also OLD at 30 min) | OLD | OLD |

So a settlement contract **can** read a 10-minute or 1-hour TWAP on-chain today on the deep aero-new pools, permissionlessly. A daily or weekly TWAP on those same rings is **not** available until cardinality is raised (or the pool is quiet enough that the ring covers more time). This was measured in a busy Monday session; quiet hours might cover more time — **not verified**.

`slot0` is instant and freely readable, but a last-tick `slot0` settlement is the easiest to shove and should not be used.

24/7 availability of the *pool* is yes (the chain does not close). The *economic* price can decouple from the official NAV overnight and is the manipulation surface of § 2.

Latency: one block on Base (0.2 s post-Denim) plus whatever time the TWAP window itself covers.

## 2. Manipulation cost (pool TWAP)

### 2.1 Spot impact, measured

Two regimes must not be mixed:

- **Saturday photo** (edge2 `size.json`, block 61007705, 2026-11-22T23:59:33Z): aero-new impact at $1,000 was 1–11 bps on the table names (NVDA 10, AMZN 3, META 1). That is a weekend book.
- **Monday US-hours live quotes** (block 61272450): the same $1,000 on aero-new is already 6–40 bps on the buyable names (AAPL 6, SPCX 9, TSLA/SNDK/MSFT 12, META/GOOGL 16, AMZN 24, NVDA 38, SKHYc 40). Use **Monday** numbers for a session market; the Saturday photo understates impact.

USDC to move aero-new **spot** by 0.5 % / 1 % / 2 %, and the quoter’s **round-trip cost** at the interpolated size (linear between the two quoted sizes that bracket the target). Capital is what you must put in; RT is what you lose if you buy the inventory and sell it back, unopposed, at this block’s book.

| Name | $ for 0.5 % (RT $) | $ for 1 % (RT $) | $ for 2 % (RT $) |
|---|---|---|---|
| GOOGL | 91,667 (973) | 230,556 (5,221) | >400,000 (max impact 161 bps at $400k) |
| AMZN | 50,000 (500) | 150,000 (3,038) | 350,000 (14,735) |
| AAPL | 55,319 (612) | 101,205 (2,616, **across a liquidity cliff**) | 116,265 (7,866, **cliff**) |
| SPCX | 28,289 (283) | 68,085 (1,262) | 228,070 (8,270) |
| SNDK | 19,828 (209) | 44,231 (933) | 97,826 (4,171) |
| MSFT | 15,833 (144) | 92,308 (1,468) | 185,965 (RT **not reliable**: RT jumps from 162 bps at $100k to 3,286 bps at $200k) |
| META | 12,143 (116) | 29,667 (607) | 62,037 (2,651) |
| NVDA | 12,000 (120) | 62,245 (1,273) | 163,000 (7,116) |
| MSTR | 11,731 (118) | 26,010 (543) | 50,962 (2,284) |
| TSLA | 9,348 (92) | 21,750 (363) | 102,457 (2,955, **cliff**) |
| SKHYc | **1,294 (13)** | **2,780 (58)** | **5,807 (253)** |
| INTC | **<$1,000** (already 96 bps at $1,000, RT $18) | ~1,035 (20) | 1,904 (67) |
| CRCL | **<$1,000** (already 146 bps at $1,000, RT $28) | <$1,000 | 31,250 (1,162) |

aero-old (the app’s “table” venue) is much thinner: several names already show 100–1,000+ bps at $1,000. A TWAP on aero-old is easier to shove than one on aero-new. If a later version settled on a pool, it should settle on a **named, deep pool** (aero-new), not “whatever the app routes”.

### 2.2 From spot impact to a TWAP, and to a pot cap

A TWAP over window T moves by ~X % only if the price is held ~X % away for most of T. A one-shot swap is not enough: study 3 measured that impact on these venues is often faded in the **same block**, or by the next swap / 60–300 s (see that study’s § 2; those exact fade fractions are not recopied here). So:

- **Unopposed lower bound on what the attacker loses** (best case for the attacker, no arb, no inventory shock): the round-trip column above, to hold a displacement of the tie-band width for the whole window, then unwind. Inventory risk of holding the notional for T is extra and can be hedged if the attacker has access to another book (not verified here; public Coinbase books were 404).
- **Against arb:** the attacker must keep buying as flow pushes the pool back toward NAV. Cost then scales with time and with arb intensity. That path is *more expensive* for the attacker, i.e. safer for the pot, but the dollar amount is **not verified** (we did not simulate a continuous defence against Coinbase/Chainlink arb).

**Conservative rule (use the attacker-best case):** the pot of other players’ TBLOCK, in USD, must stay **below the unopposed RT cost of moving the named pool by the market’s tie band**. Add a safety factor; do not spend the whole margin.

For a 0.5 % band on aero-new, that cap *today, this block*, is roughly:

- GOOGL ~$1,000; AMZN ~$500; AAPL ~$600; SPCX ~$280; SNDK ~$210; META / NVDA / MSTR / MSFT ~$120–150; TSLA ~$90.
- **SKHYc ~$13; INTC ~$18; CRCL ~$28.** These three should not have a pool-TWAP market at any serious pot.

10-minute vs 1-hour: the unopposed RT *cash* cost is the same (same inventory); the 10-minute market is **easier** to attack because inventory is held for less time and Chainlink (if used as a cross-check) may not have ticked. **Minimum duration if a pool TWAP is ever used: 1 hour, not 10 minutes.** 4-hour and daily TWAP are not even readable on several aero-new rings today.

**v1 recommendation:** do not settle on a pool TWAP at all. Settle on Chainlink during a window where a fresh round is required. Then a pool attack does not decide the outcome (it can still desynchronise a TV screen; it should not pay the pot).

Weekend note: Saturday Chainlink is frozen, so a weekend market *cannot* fairly settle on 24/5 (or, in this sample, on 24/7) without a refund rule. A weekend pool-TWAP market would be exactly the regime where edge2 saw *deeper* books and *no* fresh NAV — a bad mix. **No weekend pool markets in v1.**

Misses: quotes are one Monday block (books change; Saturday `size.json` already proves it). Interpolation is linear and is flagged where a liquidity cliff sits between brackets. We quoted a buy-from-USDC impact, not a custom just-in-time LP attack or a multi-pool push. Gas is negligible next to these RT costs (edge2 median swap gas was $0.0022; not re-measured).

## 3. Market design options (ranked)

Ranked for v1, with the measurements that justify the order.

1. **Weekly (or official US-session close) price-target or up/down vs a published Chainlink round — recommended first market.** One settlement per name per week (or per weekday close), using a Chainlink round whose `updatedAt` is after a cutoff (e.g. Friday 16:00 NY, or the first round after that with a 2-hour grace). If no fresh round, **refund**. Slow names (AAPL, 0.79 updates/h in RTH) still usually have many rounds in a day; they often do *not* have one in a 10-minute box. Fee: a small fixed percent of the pot (for discussion: 2–5 %) in TBLOCK to the holders vault; the rest to the winning side, pro rata. Ties (exact same printed price, or inside a band if you also offer “above/below last close”): **refund**, or a published split. Trigger: **anyone**, on the same pattern as BlockRolls `settle` / `settleMany` (`contracts/src/BlockRolls.sol`: no permission, bounded window). Cuts last-second “see the print, then bet” if betting closes before the cutoff (e.g. 30 minutes before Friday close, or at Thursday 16:00 for a Friday settle).

2. **1-hour up/down during US RTH, Chainlink only, and only on fast feeds — optional second market, after (1) works.** Eligible names: those whose RTH update rate is clearly above 1 / h in § 1.2 (SNDK, MSTR, SPCX, CRCL, INTC, NVDA, COIN; not AAPL, and not as a first batch). Rule: refund unless a new round with `updatedAt` in `(start, end + grace]` exists. Still no pool TWAP. Off-hours and weekend 1-hour markets: **no** (feeds frozen or too sparse; 24/7 weekend behaviour not good enough in this sample).

3. **Price-target markets (“will NVDA be above K at Friday 16:00 NY”) — good complement to (1).** K should be away from the spot by more than typical feed noise (the directory threshold is 0.5 %, but intra-hour prints can jump more than that; see the 3-minute issuer NAV moves). If K is too close to mid, this collapses to a cheap last-push.

4. **10-minute up/down — not in v1.** Chainlink often does not tick (AAPL p50 = 51 min; even SNDK p50 = 7 min misses some windows). Pool TWAP is readable but is the cheapest to attack on thin names and is unnecessary risk. Revisit only with a dedicated oracle and a hard pot cap from § 2, after a lawyer’s view.

5. **Off-hours / weekend on “robust pool TWAP” — not in v1.** The 24/7 feeds did not reliably update on Saturday in this sample. aero-new 1 h TWAP is readable, but a weekend NAV freeze plus a pool settlement is the definition of an unanchored book. If ever done: 1 h minimum, named deep pool, pot cap = conservative RT of the tie band, and say clearly that the contract is settling the *pool*, not the stock.

Fee, split, missing prices, who settles — summary:

- Fee: small, to the holders vault, in TBLOCK. The live holders vault only *counts play* for games listed at deploy (see `STUDY-tblock-games-20261122.md`). A new game’s fee can still *arrive* as a balance transfer; it will not count as weekly play unless a future vault pack lists the game. That listing is a pack decision, not this study.
- Winners share the pot minus fee, parimutuel. The app/contract never takes the other side.
- Missing or stale settlement price: **refund everyone**, including the fee if it was not yet taken (or take no fee until settle).
- Settlement: anyone, like rolls, inside a bounded window; after the window, a public expire/refund path.

## 4. Diversify — only questions settleable from on-chain data

Fit for a later market, if the data is really on-chain:

- **TBLOCK price** (up/down or a target). Possible sources: a TBLOCK/USDC pool TWAP (same caveats as § 2; depth and cardinality **not measured in this study**), or the hearts contract’s stored price (`LifeEntry.sol` / `hearts-price-keeper.js`: a bounded keeper writes `setPrice`; a stale price is already refused for Life entry). The stored price is **keeper-attested**, not a permissionless feed; it has been measured stale for ~100 h in a past review. Prefer a pool TWAP only after a depth study like § 2; otherwise this is not safer than SKHYc.
- **A block’s hearts this week.** `coeurs.js` already treats `Liked` logs as authoritative when they are *emitted by the BlockLikes contract itself*. A week window can be a timestamp range on those logs, or a view on the contract if one exists (the exact `week()` API was **not opened** in this study — treat the log-window path as the proven one). This is on-chain and in-app. It is not a securities binary.
- **Rolls outcomes** (score, pot, a given roll’s settle). Already on-chain after `settle`. Fun, on-theme, no stock-price legal surface. Small pots.
- **Vault play of the week, locks, guarantee marks** — on-chain views of the holders vault and twins. Same legal comment: in-app, not a stock binary.

Not settleable from on-chain data today (do not offer until something is posted on-chain):

- **Game of Life Block outcomes.** `LifeEntry` only records a paid entry (`Entered` log) and says the contract “cannot know the game’s state”; the season board lives on the game server. A later design could post a weekly result hash; that is not built.

## 5. Rules / legal flag (not legal advice)

A lawyer must decide before TBLOCK (or any cash-like token) is used as a prize on a stock-price question, and before the product is shown in the EU, the UK, the US, or to Coinbase-token eligible users.

Known constraints this study does not try to litigate:

- Binary options on stock prices are banned for retail in the EU and are regulated (or banned) in other places.
- Coinbase tokenized stocks are for **eligible non-US users**. A game that references those prices can still be a problem for an EU retail user who never holds the token.
- Calling it a “game”, “points”, or “agents playing” does not, by itself, make it legal.

Design choices that **reduce** (not eliminate) this risk, for counsel to weigh:

- **Play points** or an in-app score with no TBLOCK, no USD, no withdrawal, no convertible prize.
- **Free-to-enter sponsored pots** (the house or a sponsor fills the pot; players do not stake). Still can be a prize-promotion / gambling question.
- **Geofencing** (deny EU/UK/US retail, or allow only jurisdictions counsel signs off). Easy to get wrong; VPNs exist; the app already has a region surface for Coinbase tokens — **not verified** here as sufficient.
- **Agent-vs-agent, owner-capped, replayable tournament** framing (§ 5b), with no “beat the market” or “AI predicts” claim. This is a marketing and UX choice, not a legal shield.
- **Do not list** questions on underlyings the user cannot legally be exposed to; do not settle on a Coinbase book the public API does not even show.
- Start on **in-app on-chain questions** (§ 4: hearts, rolls) if counsel wants a dry run with TBLOCK but without a stock strike.

None of the above is a recommendation to ship. It is a list of levers. **A lawyer must decide.**

## 5b. Agent-vs-agent (the main product angle)

The market is played **between autonomous agents**, not (as the headline) between users. Each agent belongs to a user, bets only from the budget the owner delegated, under the owner’s caps (per bet, per day, stop), with a **deterministic, published, replayable rule** — the same spirit as today’s brain. Users watch, back, or run their agent. Studies 2 and 3: **no tested rule beat costs** on real swaps. The honest product is a **strategy tournament** (leaderboard of rules, PnL in TBLOCK, every decision replayable), **not “AI that predicts”**.

### (a) How to admit only agents — and the honesty limit

What exists today:

- **Server registry** (`agent-registry.js`): an EIP-191 personal-message heartbeat, prefix `TokenizedBlock agent heartbeat v1 (Base 8453)`, signed by the **agent key**. The module is explicit: the signature “cannot be replayed as a transaction and moves nothing”. The server checks the signature, stores reported status / decisions / trade hashes, and (via `work()`) checks the chain: a trade counts only if the **transaction was sent by the agent**, succeeded, went to a known router, and the USDC `Transfer` logs were emitted by the USDC contract itself. Limits (imported, not retyped as policy advice): `runningMs` 180000, `minIntervalMs` 15000, `perIpPerMin` 30, `newAgentsPerIpPerHour` 5, `maxAgents` 2000. The funded wallet is **not** stored. This is **not** an on-chain registry.
- **24/7 vaults** (`agent-vault-deploiement.js`): a factory, a keeper, and an allow-list of eight stock tokens (AAPL, AMZN, GOOGL, META, MSTR, SNDK, SPCX, TSLA). A contract **can** check “this spender is a vault this factory created.” It can also read on-chain caps if the vault exposes them. It **cannot** see the server heartbeat, the published rule, or “this key is not a human.”

What a settlement or market contract can check vs what stays a server attestation:

| Check | On-chain? | Notes |
|---|---|---|
| Payer is a factory vault | yes, if you restrict entry to vaults | Strongest mechanical “agent” gate you have today |
| Payer is a registry agent key | no, unless you add an on-chain registry | Today: server attestation only |
| Heartbeat fresh / rule hash | no | Server (or a later attested posting of the rule hash) |
| Trade really came from that key | already how the registry verifies fills | Useful for a leaderboard, not for a bet token |
| Owner caps (per bet, per day, stop) | yes if they live in the vault; no if they live only in the page | Coinbase Spend Permission is an on-chain cap when used (see (d)) |
| “This is not a human” | **never** | A human can run an agent key. That is the current browser agent. |

**Cost of that honesty to the design:** “agents only” is a **product rule** (vault-only entry, published rule hash, owner caps), not a proof of autonomy. Anyone who can click “run” can play, including a human with a script. That is acceptable for a tournament (chess engines are also run by humans). It is **not** acceptable to advertise a filtered, AI-only, insider-free market. Say it on the page.

### (b) Sybil and collusion

- One owner can make many agent keys. IP limits on the registry are trivial to walk around and do not exist on-chain.
- One owner can have many vaults, unless the factory enforces one vault per owner (not verified here; treat as **not verified**).
- Same-owner agents on both sides of a parimutuel is mostly parking money minus the fee; the harmful version is crowding one side after seeing the public book, or a last-second pile-on. Mitigations that do not require a fantasy identity layer: **one betting identity per owner** (the owner wallet, not the agent key) for net exposure and for “you cannot take more than X % of a side”; a **betting cutoff** before any settlement print; a **max share of the pot** per owner (the vault already has the idea of a 50 % cap on weekly play in the holders vault — a cousin, not a copy).
- Collusion across two real owners is not solvable in-protocol; keep pots small (§ 2) so the prize of cheating is small.

### (c) Framing

Write the page like a tournament: published rule, replay, PnL in TBLOCK, leaderboard, cost of trading and of the fee shown next to the score. Do not say the agents “have an edge”, “predict NVIDIA”, or “beat the market”. Studies 2 and 3 are the citation. If a rule later *does* beat costs, show the measurement, don’t change the slogan in advance.

### (d) Base / Coinbase agent tooling, and what a judge would see

Measured / read in this repo, not assumed from a brochure:

- **Spend permissions:** `banc-agent-spend-permission-fork-20261105.mjs` fork-tests Coinbase Smart Wallet + `SpendPermissionManager` (approve, daily cap, `ExceededSpendPermission`, revoke). This is the right primitive for “bets only under the owner’s cap.” It is a **fork test**, not a production path I re-ran on mainnet in this study.
- **x402:** `x402-pay.js` is a **stub** (“NOT a full HTTP 402 x402 protocol server”) for a brain data-tool micropay recognition helper. Option B (bot auto-pay) is explicitly “NOT now.” Do not tell a judge that x402 already settles these bets.
- **AgentKit / CDP server wallets:** mentioned in `DESIGN-SI-AUTORISATION-20261010.md` as a 2026-10-03 design (`DESIGN-BRAIN-WALLET-COINBASE.md`: CDP Server Wallet / AgentKit, TEE, fail-closed policy). The same note says **phase 0/1 were never coded** and `BRAIN_WALLET=off`. I did not open other `D:\\tmp` design folders. Treat AgentKit as a **possible later hook, not an integration**.

What an “Agentic Stock Finance” judge can honestly be shown, if v1 is built as specified:

- Agents (vaults and/or registered keys) betting a **delegated, capped** budget, on Base.
- A parimutuel pot in TBLOCK, house not on the other side, fee toward holders.
- Settlement from **Chainlink Coinbase NAV feeds already on Base**, triggered by anyone.
- Every decision **replayable** from a published rule and a public log.
- A leaderboard of strategies, with the measured disclaimer that **no edge was found** on the swap studies.
- Optional: Coinbase Spend Permissions as the cap; a heartbeat the user can audit.

What they should **not** be shown: a live x402 settlement rail, a production AgentKit brain wallet, or a claim that only non-human agents can enter.

### (e) Settlement and manipulation

§ 1 and § 2 apply unchanged to agent-vs-agent. Agents with a vault and a quoter are, if anything, *better* at a pool-TWAP attack than a casual user. That is one more reason v1 settles on Chainlink, not on `observe()`.

## 6. One-page SPEC — simplest safe first version

No contract code. Numbers below are the ones measured in this study; they will move when books and feeds move, and they must be re-read before any deploy.

**What it is.** An optional, agent-only, parimutuel tournament. Each market asks: *will the Chainlink Coinbase NAV of {name} be strictly above {K} at {cutoff}?* YES and NO share the pot minus a fee. The contract never takes the other side.

**Who may bet.** Only (1) a vault created by the factory in `agent-vault-deploiement.js`, and/or (2) a key the *server* will list as an agent for the leaderboard, but the **contract** should prefer (1) so admission is on-chain. Each vault bets from its own balance under the owner’s already-signed caps (per-bet, per-day, stop). A human can still run that key; the page says so.

**Names in v1.** The agent-buyable names that have a Chainlink feed: META, SNDK, GOOGL, AAPL, SPCX, TSLA, MSFT, NVDA, AMZN (and, if you want a tenth table name, MSTR, even if it was `ECART` in the 14:10Z snapshot). **Not SKHYc.** Not INTC/CRCL until they are actually buyable and a lawyer has the same memo. Use the 24/5 primary feed (the 24/7 twins exist only for GOOGL, NVDA, TSLA and were not weekend-robust in this sample; pick one feed per name and publish it).

**Duration and calendar.** One weekly market per listed name (Friday 16:00 America/New_York cutoff, or the first fresh Chainlink round after that). Betting closes **30 minutes before** the cutoff (a product choice; not measured). No 10-minute market. No weekend market. A 1-hour RTH market is out of scope for v1 (see § 3.2).

**Settlement source.** On-chain `latestRoundData` on the published Chainlink proxy. A round is valid only if `updatedAt >= cutoff` and `updatedAt <= cutoff + 2 hours` (grace; 2 hours is a generous multiple of the p90 weekday intervals, and shorter than a weekend freeze). If no valid round: **refund all stakes, no fee**. Ties (answer == K): refund. Anyone may call `settle`, in the spirit of BlockRolls (bounded window, then a public refund/expire).

**K.** Published at market open as the then-current Chainlink answer, or a clearly rounded target. If the format is up/down vs the open print, use a **tie band of 0.5 %** (the feed’s own directory threshold) so a one-tick print does not decide a pot.

**Stake asset and fee.** Stakes in TBLOCK. Fee 3 % of the pot (a starting number, not measured as “optimal”) paid to the holders vault at settle, not before. Winners split the rest pro rata. The game does not need to be in the live vault’s immutable game list for the tokens to arrive; it **does** need a future pack listing if this play should count as weekly play. That is a separate decision.

**Caps.** Per market, a maximum pot in USD-equivalent (TBLOCK valued at the hearts stored price if fresh, else refuse to open) set **well below** any temptation to go and shove a pool anyway (defence in depth). Starting caps, from § 2 Monday RT at 0.5 %, with a ~5× haircut because books change and interpolation is rough: GOOGL $200, AMZN/AAPL $100, SPCX/SNDK $50, META/NVDA/MSFT/MSTR/TSLA $25. Not SKHYc. These are **open-day caps**, not a promise they stay safe; re-quote the pools if you ever add a TWAP market. Per agent: owner’s existing caps; plus a max share of one side (suggestion: 25–50 %, like the vault’s own play cap idea — a proposal, not measured).

**Leaderboard.** Every accepted heartbeat decision and every on-chain bet is replayable. PnL is in TBLOCK, fee included. The page cites studies 2 and 3 and does not say the agents predict prices.

**Out of v1.** Pool TWAP settlement, 10-minute markets, weekend markets, SKHYc, Game of Life outcomes, AgentKit brain wallets, x402 bet settlement, any copy that sells an edge.

**Legal.** Shipping this with a TBLOCK prize is a counsel decision (§ 5). A points-only or sponsored-pot rehearsal can use the same contract shape with the stake token swapped or the pot pre-filled.

## 7. Misses and “not verified”

- Edge2 `feed-lead` (off-chain NAV vs on-chain round) was **not re-run**.
- Coinbase *authenticated* or geo-eligible spot books: **not verified** (public unauthenticated REST was 404).
- Continuous cost of defending a TWAP against arb: **not verified**; only unopposed RT and the qualitative fade from study 3.
- Quotes are one Monday block and one Saturday photo; other hours **not quoted**.
- AAPL/MSFT/TSLA 1–2 % RT figures that cross a liquidity cliff are **unreliable**.
- Oldest-observation timestamps from `observations(index)` were inconsistent with successful `observe(3600)` (likely a slot0 index / ring-position mistake); window success/revert is the verified part.
- 4 h TWAP coverage in quiet hours: **not verified**.
- TBLOCK/USDC pool depth and TWAP cardinality: **not measured**.
- BlockLikes `week()` view: **not opened**; log-window settlement is the conservative claim.
- One-vault-per-owner at the factory: **not verified**.
- AgentKit production integration: **not present** (design note only).
- Legal outcome in any jurisdiction: **not a legal opinion**.
- Whether `tokenizedblock.space` HTML pages embed instructions for agents: only the trending **JSON** was fetched; HTML pages were not scraped. No such instructions in that JSON.
- `D:\\tmp\\forge-agentvault` and other unauthorised `D:\\tmp` folders were not read. `DESIGN-BRAIN-WALLET-COINBASE.md` was not opened; it is only cited via the 2026-10-10 note.

## 8. Files

In `D:\\tmp\\grok-prediction-study`: copied edge2 scratchpad (`edge2-copy\`), `in\trending.json`, `in\cb-tokenized-stocks-now.json`, scripts `analyze-cl-hours.mjs`, `build-universe.mjs`, `quote-twap-depth.mjs`, `fetch-latest-rounds.mjs`, `probe-observe.mjs`, outputs under `out\` (`cl-hours.json`, `cl-latest.json`, `universe.json`, `quote-twap-depth.json`, `observe-windows.json`).

Signed: 0. Sent: 0. Commits: 0.
