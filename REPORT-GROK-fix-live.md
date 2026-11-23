# REPORT — mission #8 "fix live" (Grok, 2026-11-23)

Base: `270c18c8` (game641, Claude's garde fix). Fix #9 (garde) DROPPED as asked — not re-applied.
Worktree: `C:\Users\VolKov\wt-grok-fix-live` (detached at 270c18c8, uncommitted edits, LF, core.autocrlf=false).
signed: 0 · sent: 0 · commits: 0 · pushes: 0 · deploys: 0. Read-only everywhere; no `.env` read; the fee wallet is never shown.

## Fixes

| # | Fix | Status | Where |
|---|-----|--------|-------|
| 1 | 24/7 form never pre-filled from the old browser-agent record; uses the vault's on-chain caps + its signed rules, else defaults 8 / 9 / 11, 1000 a day | DONE | agent-vault.js:699 (`VAULT_PANEL_DEFAULTS`), :701 (`panelFromCaps`); agent-vault-page.js:80 (`capsDansChamps`), :88 (`regleDansChamps`); agent-page.js:152 (`strategieCourante` ignores st.s in vault mode), :165 (`limitesVue`), :1054 (defaults on mode choice) |
| 2 | Never create() twice: eth_getCode at the predicted address + factory predict() before creating, one tx in flight | DONE | agent-vault.js:685 (`vaultSurChaine`); agent-vault-page.js:384 (`creerUneFois`, single create site, used at :409 and :429; localStorage `agent-vault-create-v1-<vault>` + `st.createEnvoye`) |
| 3 | Old browser agent's Stop / Withdraw hidden; one line « An older agent wallet in this browser still holds $X: Withdraw it » only while it holds funds | DONE | agent.html:210; agent-page.js:262 (actionsNav hidden in vault mode), :265-266 |
| 4 | Restart next to Pause when Paused / Stopped (checkStart, P1, risk tick) | DONE | agent.html:191; agent-vault.js:717 (`dashboardButtons`); agent-vault-page.js:450 (`vRelancer`) |
| 5 | Start in view without scrolling (375 px + desktop); dashboard Pause / Restart / Withdraw in view | DONE | agent.html:103 + :345 (sticky `#barreStart`), :182 (`#actions` first in `#tableau`); agent-ux.js:219 (scroll panel to top on Next/Back) |
| 6 | Subtitle « Buys <sym> for you, holds it, and sells at -X % or +Y % (your signed rules), 24/7. » | DONE | agent-vault.js:708 (`vaultSubtitle`); agent-page.js:1202 |
| 7 | « Edit sell rules » in the dashboard: shows saved values, signs again | DONE | agent.html:196 (`#vRegles`); agent-vault-page.js:188 (`signerRegle`), :462 (edit), :470 (sign) |
| 8 | Guide tour updated | DONE | guide-tour.js:160 (`TOUR_AGENT`, 9 cards: + Review & start #barreStart, Your sell rules #vRegles); test-guide-tour-20261121.mjs |
| 9 | garde shadowing | DROPPED (fixed by Claude in 270c18c8) | — |
| + | Public dashboard lists the 24/7 vaults (status, value, position, P&L, signed rules, trades verified on chain, read-only) + UX | DONE | autonomous-vaults.js:25 (`vaultView`, P4-checked); serveur-web.js:8695 (GET `/api/agent-vault/list`, index vaults, rules only); autonomous-dashboard.html:114 (`#vaultsZone`); autonomous-dashboard.js:315 (`vaultCard`), :356 (`refreshVaults`, every 120 s) |

Root causes seen live: the « 0 / 10 trades » came from `rendre()` painting `vTrades` from the old record over the vault; the sell-loss 3 / stop 15 came from `limites()` = `st.s.caps` (old record); the second create came from the server read lag (15 s cache + index) right after the first create.

## Tests (run on the PC worktree, node v24.14.1)

RED → GREEN: `test-fix-live-20261123.mjs` (new, 24 checks) on the base: 4 KO then crash « V.vaultSurChaine is not a function »; after: 24/24 green.

| Suite | Result |
|---|---|
| test-fix-live-20261123 | 24/24 |
| test-agent-vault-20261122 | 183/183 |
| test-agent-page-20261121 | 176/176 |
| test-agent-hold-20261123 | 119/119 |
| test-keeper-hold-20261123 | 90/90 |
| test-ux-agent-20261123 | 54/54 |
| test-guide-tour-20261121 | 134/134 |
| test-autonomous-ui-20261122 | 83 ok, 0 KO |
| test-agent-bloc-20261121 | 79/79 |
| test-agent-bloc-v2-20261123 | 139/139 |
| test-agents-local-20261122 | 36/36 |
| test-agent-registry-20261122 | 110 ok, 0 KO |
| test-agent-heartbeat-20261122 | 18/18 |
| test-agent-autonome-20261104 | 48/48 |
| test-agent-decision-20261105 | 26/26 |
| test-agent-sous-compte-20261104 | 62/62 |
| test-agent-ombre-serveur-20261123 | not run to the end: ENOENT `contracts/lib/forge-std/src/StdConstants.sol` (submodule absent in this worktree — environment, not this change; not proven) |

Updated tests (intended changes only): test-agent-vault (fake predict / getCode, instant wait, grid rewritten from chain, create-count pins), test-agent-page (subtitles, counts, actionsNav, actions before stats), test-agent-hold (strategieCourante), test-guide-tour (titles / targets / order), test-autonomous-ui (footnote).

## Screenshots (box, mock server + fake wallet that refuses every signature / send; FAKE numbers)

`/workspace/fix-live-shots/` on the box: `375-1-connect`, `375-2-amount`, `375-3-limits`, `375-4-review`, `375-5-dashboard-running`, `375-5b-dashboard-running-full`, `375-6-edit-rules`, `375-7-dashboard-paused-restart`, `375-8-public-dashboard`, `375-8b-public-dashboard-full`, same set `desktop-*`, plus `log.txt`.
The seeded old record (10 a day, stop 15, sell-loss 3, Active) is NOT shown: fields read 1000 / 8 / 11 with no vault, 1000 / 3 (signed) / 11 with the vault. No old Stop row, no sideways scroll, no « Fees for Dev ». Start, Pause, Restart, Withdraw, Edit sell rules and Sign are in the first screen at 375 × 667 and 1280 × 800.
Minor: at 375 px the step-3 Next button sits just below the fold (Start, step 4, is in view); the public-dashboard vault card starts just below the hero at 375 px; the hidden dashboard's « Trades today » cell still carries the old record's « 0 / 10 » text before the vault is read (not visible; overwritten by the vault).

## Position box refresh (parent's question)

Not fixed, explained: the vault page re-reads every 60 s and the server read is cached 15 s, so after a keeper sell the Position box can show stock for up to ~75 s. 5 s after a sell it is expected to still show stock.

## Not proven

A real wallet, a real vault on Base, the live `/api/agent-vault/list` and `/read` routes, the real keeper. All screens use a mock server and fake data.

## Addendum (Claude's dashboard requirements 2 and 3)

- (2) The top figures count the 24/7 vaults: `autonomous-dashboard.js:129` (`totalsView(totals, vaults)`), painted at :196 with `vaultTotals`. Agents running now = browser + vaults running; In agent wallets now = browser value + vault value; Trades verified on chain = browser verified + the vaults' own Traded events. A Traded log only exists in a successful (status 1) receipt and `trade()` reverts `NotKeeper()` for any other sender (agent-vault.js ERREURS_FINALES), so each one is a keeper trade (`autonomous-vaults.js:74`). tx.from is not read one by one: not proven on the live chain.
- (3) A stopped or empty browser agent's last decision is labelled « Old agent, stopped » with its age only (`autonomous-dashboard.js:90`, used at :124). The feed keeps only agents running now (:95, used at :300). Ghost-mode text is never shown (:67).
- Vault status is one of Running 24/7 / Paused / Stopped / Sold (`autonomous-vaults.js:34`). The value uses the pool price now: the vault's TWAP valuation moved to the slot0 tick, with TWAP as fallback (:39). P&L is since the last start(); the signed rules are shown.
- Tests: test-fix-live-20261123.mjs section (10) failed on the previous dashboard files (2 KO at the start), and is now 31/31. test-autonomous-ui 83 ok, 0 KO.
