# Bascule V4 (skins K, rolls R, slots S en TBLOCK) — rapport Grok, 23/11/2026

Worktree `D:\tmp\wt-grok-switch-v4` (détaché, 34e773e0). Rien commité, rien poussé, rien déployé, aucune transaction réelle,
aucun `.env` lu, aucune clé affichée. Adresses importées de `economie-v4-pack-deploye.js`, jamais retapées.
Méthode : modifs faites sur une copie (box) par remplacements exacts (1 occurrence vérifiée, LF), puis recopiées ici par tar ;
hash git identiques vérifiés des deux côtés.

## Fichiers
Nouveaux :
- `jeux-v4.js` — module pur : adresses K/R/S/V/Wk/G depuis les reçus, règles V4 (prix = ceil($·1e18/prix stocké), cap +2 %),
  approve exact (refuse 0 et illimité), appels roll/rollMany/spin/settle/settleMany, plan TBLOCK direct, plan USDC (swap avec
  minimum reçu ≥ cap → approve exact → jeu, en un lot ; sinon étapes une par une re-vérifiées), état du règlement (dont auto-règlement
  si le keeper est en retard), lecteurs d'événements, vaults à réclamer [V4, V3], textes.
- `test-switch-v4-20261123.mjs`, `muter-switch-v4-20261123.mjs`, `banc-switch-v4-fork-20261123.mjs`.

Modifiés :
- `skins-tblock.js` — skins en vente = K (importé), l'ancien BlockSkinsTB retiré de la vente mais toujours lu (juste avant K),
  cap mint +2 % par défaut, texte « A skin counts for the holders vault this week. »
- `app.html` — rolls/slots version 4 : « Pay with TBLOCK / USDC », plan V4, textes en dollars de TBLOCK, Settle par le joueur.
- `serveur-web.js` — sert la version 4 (après sonde on-chain), keeper : slots V4 principal + slots V3 en « avant », rolls V4
  (même variable de clé, jamais lue), route `/api/jeux-v4/swap-usdc` (sans frais d'interface, ≤ 50 USDC), sert `jeux-v4.js` et
  `economie-v4-pack-deploye.js` (sinon 404 = pages mortes — trouvé par test-imports-servis), un seul lecteur de pot (le jeu servi,
  remis à zéro au changement de contrat), /api/slots attend la 1re sonde V4 (8 s max).
- `slots-regleur.js` — le contrat « avant » peut être en parts du pot avec sa propre fenêtre.
- `frais-risques.js`, `holders.html`, `v3-live.js` — chiffres et vault V4 pour les skins.
- Tests mis à jour (épinglaient V3 / l'ancien contrat de skins) : bascule-pack-economie-v2, blockskins-module, deployer-skins-tblock,
  guide-tour, holders-vault-game, pass-illisible-autoroll, rolls-slots-v3-live, rolls-v3-pay, skin-numerotation-390, skins-tblock,
  slots-v3-app, slots-v3-pay, slots-v3-serveur, v3-switch.

## Tests (PC, Node 24.14.1, 71 suites)
59 vertes, 12 rouges — les 12 rouges le sont déjà à 34e773e0, avec les mêmes messages (comparé sur la copie box, pas sur le PC) :
bascule-pack-economie-v2 (75/76, F), buyback-vault, carte-lock-356 (15/16), copy-pack-375 (23/26), duels-gate-fix2, duels-v2-app,
frais-360 (22/24), game-boutons, lock-weekly-app, slots-app, tests-portables (7/8), tip-live-vault-377 (22/24).

Comptes exacts des suites demandées / touchées :
| suite | résultat |
|---|---|
| test-switch-v4-20261123 | 47 ok, 0 KO |
| test-agent-page-20261121 | 176/176 |
| test-guide-tour-20261121 | 133/133 |
| test-autonomous-ui-20261122 | 83 ok, 0 KO |
| test-skins-tblock-20261122 | 149 ok, 0 KO (ABI BlockSkinsTB2 du forge-gamepack-v4) |
| test-blockskins-module-20261011 | 67 assertions ok |
| test-skin-numerotation-390-20261113 | 37/37 |
| test-bascule-skins-spin-20261112 | 59/59 |
| test-frais-et-risques-20261018 | 157 ok |
| test-holders-vault-game-20261119 | 50/50 |
| test-bascule-pack-economie-v2-20261112 | 75/76 (le KO F existait déjà) |
| test-lock-weekly-app | plante comme avant (artefact contracts/out absent) |
| test-slots-regleur-20261023 | 165 ok |
| test-slots-v3-serveur-20261119 | 25 ok, 12/12 mutants |
| test-slots-v3-app-20261119 | 41 ok, 19/19 mutants |
| test-slots-v3-pay-20261119 | 42 ok, 19/19 mutants |
| test-rolls-slots-v3-live-20261120 | 45 ok, 17/17 mutants |
| test-rolls-v3-pay-20261119 | 24 ok, 10/10 mutants |
| test-pass-illisible-autoroll-20261018 | 13 ok |
| test-imports-servis | 37 ok |
| test-copy-sans-jargon-375-20261112 | 15/15 |
| test-block-contest-ui-20261110 | 385 ok |

Lancées sur la box seulement (elles lisent d'autres dossiers `D:\tmp` non autorisés) :
test-v3-switch-20261119 57/57 ; test-deployer-skins-tblock-20261122 55/75 (= 34e773e0 sur la box : artefacts forge absents) — non prouvé sur le PC.

## Mutations (muter-switch-v4, PC)
20 tués / 0 survivant / 0 non appliqué sur 20 (montant, arrondi, cap +2 %, approve exact, minimum du swap, allowance vs cap,
fenêtre, retirés, textes). Le survivant du premier passage (« allowance comparée au dû au lieu du cap ») est tué par un cas ajouté.

## Fork (anvil base v1.1.1 sur 9572, fork Base bloc 61232110, compte anvil jetable) — 31 OK, 0 KO
- prix : rollPrice = spinPrice = 85770837676212086357010, mintPrice = 171541675352424172714020 (= calcul jeux-v4).
- skin sur K : playOf 0 → 154387507817181755442618 (90 % exact).
- roll ×2 TBLOCK : approve exact du cap 174972508859472656168301, payé = dû 171541675352424172714020, reste autorisé = cap − dû ;
  playOf → 231581261725772633163928. Spin TBLOCK : → 270178138680068072024583.
- roll payé en USDC (swap → approve → roll, étapes séparées re-vérifiées) : 519861 unités USDC, minimum reçu
  87489506541412199588506 ≥ cap 87486254429736328084151 ; playOf → 308775015634363510885238.
- settleMany rolls : #1 score 2 gain 231581261725772633163, #2 score 1 gain 0 ; settleMany spin : #1 points 2 gain 0.
- anvil arrêté à la fin (plus rien sur 9572).

## Non fait / non prouvé
- Page claim V3 + V4 (éligibilité, jeu, claim, Wk et G V4) : NON FAIT. Rien à réclamer en V4 avant la fin de la semaine 1
  (30/11/2026) ; `jeux-v4.js` a déjà VAULTS_CLAIM et les appels, mais claim-vue.js / claim.html / la liste VAULTS d'economie-pack.js
  restent V2+V3.
- Les rolls V3 en attente ne sont plus surveillés par le keeper (son emplacement rolls suit R V4) : le joueur règle lui-même
  (8000 blocs). Le Spin d'avant V3 n'est plus non plus dans « avant » du keeper.
- Lot atomique wallet_sendCalls : non prouvé. Re-vérification étape par étape dans la page : non prouvée (prouvée seulement dans le banc).
- Aucun test dans un vrai navigateur ni avec un vrai wallet : non prouvé.
- Liste « what counts as play » : « a skin » reste hors de la liste des jeux, la phrase ajoutée dit qu'un skin compte.
