# BetVault 24/7 — branch betvault-247 (2026-11-25)

NOT DEPLOYED. Contract: D:\tmp\forge-betvault (BetVault + BetVaultFactory, not audited). This branch only adds code that is inert
until `BETVAULT_FACTORY` is set on the server.

## What the branch adds
- `betvault.js` (pure): selectors computed from signatures, calldata, `capsCheck`, `factoryFromEnv`, `planBet` (reuses `autoPick`).
- `betvault-keeper.js`: discovers vaults from `VaultCreated` (from `BETVAULT_FACTORY_BLOCK`), keeps those whose `keeper()` is the
  server key, re-reads vault + market + the game's own price (`poolPriceAt` / `twoFamilyAt`), simulates, sends ONE call per round:
  `claimFor(id, vault)` when a payout waits, else `placeBet(id, side, amount)`. `verifierEnvoiBetVault` refuses anything else before
  signing. Same key (`BUYBACK_KEEPER_KEY`, gas-only keeper), same lock (`verrouCleKeeper`), same bounds/budget (`BORNES_DEFAUT`,
  `budgetOk` from prediction-keeper.js).
- `serveur-web.js`: keeper + `/api/prediction/betvault` + `/sante` entry, all absent while `BETVAULT_FACTORY` is not set.
- `prediction.html` + `betvault-page.js`: "24/7 agent (BetVault)" card, hidden unless the route names a factory: create
  (setAgent offer + factory create), deposit (exact approve), withdraw all, style, pause, stop/restore the server keeper.
- Tests: `node test-betvault-20261125.mjs` (62 checks, written red first).
- Fork preview only: with `TB_RPC_TEST` set (trial mode), `BETVAULT_ESSAI_KEEPER=<anvil dev address>` lets the card name a keeper;
  ignored on Base mainnet.

## Fixes from the fork proofs and the second-pass review (2026-11-25 evening)
- the card's modules were not served (static list) -> the card would never show; fixed + test.
- refusals now read as words; each action ends with "done.".
- keeper: a reverted bet quarantines only that vault for the UTC day (one owner can no longer stop the keeper for all vaults).

## Deploy sequence (each step is Phil's decision; nobody else signs)
1. Own second-pass review done (D:\tmp\forge-betvault\SECURITY-REVIEW.md); fork tests rerun on a clean build and a fresh block.
   **Decide the keeper key first** (SP-3): it is written into every vault at creation (reuse `BUYBACK_KEEPER_KEY` or a dedicated key).
2. **Phil signs** the deploy of `BetVaultFactory(USDC, PredictionMarketV1)` on Base from his wallet (no owner, no admin in the
   contract): `node deploy\serve.mjs` in D:\tmp\forge-betvault, open http://127.0.0.1:9144 with Rabby (deploy\README-DEPLOY.md). Record tx hash, address, block; verify the source on Basescan; read back `USDC()` and `MARKET()`.
3. Railway env: `BETVAULT_FACTORY=<factory>` and `BETVAULT_FACTORY_BLOCK=<deploy block>` (`BUYBACK_KEEPER_KEY` already exists;
   the keeper needs a little ETH for gas as today).
4. Merge `betvault-247` into the app line after the lots in flight, bump `data-build` in app.html, ONE deploy, check `/sante`
   (`betVaultKeeper.etat = ON`) and `GET /api/prediction/betvault`.
5. Phil's live test: create (2 signatures), deposit a small amount, see one keeper bet, withdraw.
