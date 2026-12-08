# TokenizedBlock from a terminal, with your own wallet

The MCP server never signs, holds or sends anything. Its `tblock_plan_*` tools return **unsigned** calls; your wallet signs
them, in order. [`tblock-terminal.mjs`](../tblock-terminal.mjs) asks the MCP for a plan and prints one `cast send` line per call.
It never reads a key and never sends a transaction: it only reads the MCP and prints.

## What you need

- The script: one file, no dependency. Run it from a clone of this repo, or download it anywhere:
  `curl -O https://raw.githubusercontent.com/Tokenized-Block/tokenizedblock-app/main/tblock-terminal.mjs`
- Node 18 or later (for `fetch`).
- [Foundry](https://book.getfoundry.sh) for `cast`, and a signer `cast` can use: a Ledger, a keystore, or a key typed in.

Set your signer once. Every printed line ends with `$TBLOCK_SIGNER`, so your shell fills it in:

```sh
export TBLOCK_SIGNER="--ledger"          # or "--account mykeystore", or "--interactive"
```

If it is not set, `cast` has no signer and refuses. Nothing is sent by mistake.

## A swap: 1 USDC to TBLOCK

`amount` is in raw units of the token paid. USDC has 6 decimals, so 1 USDC = `1000000`.

```sh
node tblock-terminal.mjs swap USDC TBLOCK 1000000 --account 0xYourWallet
```

A real answer, from a test account on a local fork of Base (long calldata cut here with `…`):

```
tblock_plan_swap -> PRET

6 call(s) for YOUR wallet, in this order:

# 1. approve exactly the USDC swapped for the Aerodrome router
cast send 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913 0x095ea7b3… --rpc-url https://mainnet.base.org --from 0xYourWallet $TBLOCK_SIGNER

# 2. swap USDC to wtCOIN on Aerodrome
cast send 0x9ee35bf1bd69a03c6f0393582030fce8bb93d418 0xa026383e… --rpc-url https://mainnet.base.org --from 0xYourWallet $TBLOCK_SIGNER

# 3. Allow Permit2 to move exactly this amount of wtCOIN
# 4. Allow the Uniswap router to take exactly this amount (through Permit2, for 1 hour)
# 5. swap wtCOIN to TBLOCK on Uniswap v4 (the pinned TBLOCK pool)
# 6. interface fee in USDC to the fee wallet
...
```

Run the lines one by one, in order, and read each one before you sign it. The same command with `--json` prints the plan, the
calls and the lines as JSON, for a script or an agent.

## Any other plan

```sh
node tblock-terminal.mjs plan tblock_plan_spin wallet=0xYourWallet spins=1
```

Arguments are `key=value`, exactly as the tool's `inputSchema` in `tools/list` names them: some tools call the signer
`account`, others `wallet`. The printed lines use that address as `--from`. `key=value` sends text; `key:=value` sends JSON,
for the few arguments that are not text (`enter_life:=true`).

## All-or-nothing plans

A birth with `enter_life:=true` must be signed as ONE all-or-nothing batch: signed one by one, a failed birth would leave a
Game of Life entry paid for nothing. `cast` sends one transaction at a time, so for such a plan the script prints **no**
`cast` line. It prints the `wallet_sendCalls` request (EIP-5792, `atomicRequired: true`) to send from a wallet that supports
atomic batches.

## What the answer means

| `etat` | What to do | Exit code |
|---|---|---|
| `PRET` | sign the lines in order | 0 |
| `APPROBATIONS` | for `tblock_plan_swap`: sign the approvals printed, then run the same command again. For every other planner: sign the lines in order, but the sequence was **not** fully simulated (the script says which) | 0 |
| `REFUSE` | nothing to sign; the reason is printed (for example: the wallet holds less than the amount) | 1 |
| `NON_MESURE` | the server could not check the plan now; nothing to sign | 1 |

Usage errors exit with 2.

A plan is built from the chain as it is read now. Its minimums hold only at that price, and the chain can still refuse a
call later. If time passes between the plan and the signature, ask again.

## What is tested, and what is not

- [`test-tblock-terminal-20261208.mjs`](../test-tblock-terminal-20261208.mjs), no network: separate approvals come first,
  a value is printed in wei, every line leaves the signer to you, no line carries a key flag. Each of these was broken on
  purpose once (a mutant) to check that the test fails.
- [`banc-terminal-cast-fork-20261208.mjs`](../banc-terminal-cast-fork-20261208.mjs), on a **local fork** of Base: the six
  printed lines of a 1 USDC → TBLOCK swap, run with the real `cast` from an unlocked test account, all land. The account
  spends exactly 1 USDC and receives TBLOCK. The swap line alone, without its approval, is refused. An empty wallet gets
  `REFUSE` and no line.
- [`banc-terminal-chaine-fork-20261208.mjs`](../banc-terminal-chaine-fork-20261208.mjs), on a local fork, one test account in a
  row: a block birth paired with ETH (5 lines; the block then has code on chain at the address the plan gave), swap
  10 USDC → TBLOCK (6 lines), one slots spin (2 lines), a Game of Life revive (2 lines), a 7-day TBLOCK lock
  (3 lines). Every line lands and the TBLOCK balance moves the right way; the Life step takes exactly the price read on chain.
  The Game of Life season runs in the live server's engine, not on chain, so a server started on a fork answers `NON_MESURE`
  for `tblock_life_state` and `tblock_plan_life`. That step runs the same planner directly, with the live season read from
  production.
- Seen once in four runs: the birth plan came back `NON_MESURE` on the fork, reason not captured then (the bench prints it
  now); the three other runs were `PRET` and landed.
- [`banc-terminal-outils-fork-20261209.mjs`](../banc-terminal-outils-fork-20261209.mjs), on a local fork:
  - **A real signer:** a throwaway encrypted keystore made by `cast wallet new`. The printed swap lines are run **as printed**
    in bash with `TBLOCK_SIGNER="--keystore … --password …"`; all land. The same line with `TBLOCK_SIGNER` empty is refused.
  - **Hatch a Spore (15 USDC):** 2 lines, exactly 15 USDC leave the wallet.
  - **Heart and skin** on a playing block: 2 lines each, TBLOCK goes down.
  - **TAM art:** 2 lines, exactly 5 USDC.
  - **Bank, lend 2 USDC on a Morpho market:** 3 lines; 2.002 USDC leave the wallet, that is 2 lent plus the 10 bps service fee
    the tool announces.
  - **BetVault:** create (3 lines), the same create asked again is refused, then deposit 1 USDC (exactly 1 USDC).
  - **Birth + `enter_life`:** 7 calls, `atomicRequired: true`. The sequence lands and the block has code. This shows that the
    sequence passes, **not** that it is atomic: an account on a fork sends the calls one by one.
- How these runs differ from production: the fork server has no Game of Life engine, no Morpho API (the test network guard
  blocks it) and none of production's Railway variables. The benches read these from production (read only): the live
  season, the Morpho market list, the Spore factory, the BetVault factory and keeper, and the prediction game. The plans are
  then built on the fork server and signed on the fork.
- Not tested: a Ledger; mainnet; a prediction bet (no market took bets during the run); the Spore owner calls.

## The other way: the control panel

`tblock_panel_open` + `tblock_command` show a proposal in the app. You check it and sign it there, in your browser wallet. It
is the visual way. The terminal way above is the direct one.
