# REPORT GROK — keeper Buy and hold (mission t936u / t937u, 2026-11-23)

Base e561d431 (game636). Aucun commit, aucun push, aucun déploiement, aucune transaction réelle. Le contrat AgentVault n'est pas modifié.

## Tour 2 — corrections de Claude (pt939u + recadrage), 2026-11-23

Ce tour remplace les chiffres du tour 1 plus bas (8 / 15, reverseDelay 6 h, `PerTradeCap` final).

**Ce qui a changé**
- **Défauts.** Vente à perte 8 %, prise de profit 9 %. Les deux sont bornés à 9,5 % partout : la règle signée (`STRATEGY_BOUNDS`), le 24/7 (`checkStrategy`), le navigateur (`GARDE`, `venteAPerteDe`, `gainPctDe` qui ramène 9,5 au-dessus) et le panneau (`max="9.5"`).
- **Pourquoi 9,5 %.** Le panneau le dit en une phrase : « At most 9.5 % for each: beyond that, your vault's own price protection blocks the sale (it refuses any trade once the price is about 10 % from where it started). » C'est `AnchorDrift`, 1 000 ticks.
- **Stop ≥ vente à perte + 3 points.**
  - Le serveur refuse une règle dont le stop n'a pas cet écart (`checkStrategy`).
  - Le panneau refuse Create et Save limits, avec la raison (« raise the stop to 11 % or more »).
  - Si le stop est baissé après la signature, le keeper vend à stop − 3 points.
- **PerTradeCap ou PoolShareCap sur une vente hold.** La vente est redemandée tout de suite avec une part divisée par 2 (jusqu'à 8 fois, jamais sous 1 $ / `DustTrade`). Chaque essai est sa propre décision : `shrink` est dans l'input, donc le rejeu dit MATCH. Si c'est encore refusé, la vente est arrêtée sur cet état avec la raison en clair (`COPY.holdCapHalt`). Un achat n'est jamais réduit.
- **Cadence hold.** reverseDelay 300 s. Le cooldown est le pas choisi.
- **Temps de sortie.** Le panneau affiche « A full exit takes about N min: P sales, one every X. The first sale can come X after the last buy. » Le calcul part de perTrade, de la position et du cooldown, avec les limites du vault s'il existe.

**Tests (box)**

| Suite | Résultat |
|---|---|
| test-keeper-hold | 90/90, 37 mutants tués sur 37 |
| test-agent-hold | 119/119, 42 mutants tués |
| test-agent-vault | 164/170 (les 6 KO : `deploy/admitted.json`, ABI forge, textes SPEC, fichiers absents sur la box) |
| test-agent-page | 176/176 |
| test-agent-bloc | 79/79 |
| test-agent-bloc-v2 | 139/139 |
| test-autonomous-ui | 83 ok, 0 KO |
| test-guide-tour | 133/133 |

**Banc fork : 16/16 vert.** Fork Base au bloc 61 291 986, anvil port 9571 arrêté à la fin. Vraies swaps à chaque pas de 30 min. Journal : `banc-keeper-hold-fork-20261123.log`.
- **A.** 3 achats de 10 $ (139,25 $, 139,45 $, 139,64 $ ; payé en moyenne 139,45 $), puis 2 h tenu sans vente. Rejeu MATCH.
- **B (prise de profit 9 %).** Montée sur 7 h jusqu'à +9,3 %, puis prix tenu.
  - +9,4 % est atteint au pas 14, mais la vente est refusée 6 fois par `TwapDivergence` (le prix 30 min est en avance sur le prix 6 h).
  - Elle passe ensuite : 4 ventes (9,79 $ ×3 et 3,39 $) à +9,23 / +9,24 %.
  - Fin : 32,77 $ USDC, stock 0, Running, aucun rachat.
- **C (vente à perte 8 %).** Descente jusqu'à −8,5 %. 7 refus `TwapDivergence`, puis 3 ventes (9,79 $ ×2 et 7,85 $) à −8,55 / −8,58 %.
  - Fin : 27,43 $, Running : la vente finit avant le stop de 11 %.
  - Aucun rachat sur 2 h.
- **D (PerTradeCap).** Pool tenu à −6 %, prix serveur 5 % sous le pool.
  - Refus `PerTradeCap`, puis « asked again with a part 2 times smaller ».
  - 4 ventes de 5,16 $ (shrink 1), puis le reste de 7,56 $ en entier.
  - Rejeu MATCH, tout vendu.
- **E (chute brutale).** −9,1 % en un seul pas, puis prix tenu à −8,5 %.
  - Refus `TwapDivergence` ×10 (et `PriceDeviation`) : rien n'est vendu au pas 1.
  - Première vente au pas 12 (environ 5,5 h plus tard) : 3 ventes à −8,55 / −8,57 %. Fin : 27,43 $, Running.

**Non prouvé / limites**
- Le délai `TwapDivergence` est mesuré : environ 3 h sur une tendance régulière, 5,5 h après une chute brutale. Pendant ce temps, le prix peut aller plus loin que −8 % ; le stop de 11 % laisse une marge de 3 points, pas une garantie.
- Le banc tient le prix au palier par des swaps. Sur un vrai marché qui continue de baisser, la vente peut n'arriver qu'au stop.
- PoolShareCap : le retry est testé en unitaire (test-keeper-hold), pas sur le fork.
- Chaque nouveau tour retente d'abord la part entière (une simulation `eth_call` perdue par tour en D) ; rien n'est envoyé on-chain pour ça.
- Fork seulement : la clé de test du keeper est envoyée comme le vrai KEEPER() par impersonation anvil.

Tests exécutés sur la box (copie du worktree). Claude doit les relancer avant tout déploiement.

## Livré

- **BUILD 1.** Règles de vente signées (EIP-191, signées par l'OWNER du vault lu on-chain).
  - Fichier : `agent-vault-strategie.js`.
  - Routes : POST et GET `/api/agent-vault/strategy` (`serveur-web.js`).
  - Contrôles : anti-rejeu (horodatage strictement croissant, 10 min maximum), bornes (sell-loss 1..19 et strictement sous stop/100, take-profit 1..100 ou none), corps limité à 4 KB, 10 requêtes/min par IP.
  - Stockage dans `agent-vault-strategies.json`, revérifié au chargement.
  - Sans signature, le vault reste en « active ».
  - Aucune nouvelle dépendance crypto : signature vérifiée par `signeur-secp256k1.js` et `tblock-hold.js`.
- **BUILD 2.** `holdInput` / `holdFromInput` (`agent-vault.js`, entrée v2 rejouable) branchés dans `keeper-agentvault.js`.
  - Un seul achat en morceaux, puis vente totale à ≤ −sellLoss ou ≥ +takeProfit (prix moyen d'achat).
  - Pas de rachat avant un nouvel événement Started.
  - `verifyTrade` rejoue les décisions hold en v2 et les décisions active comme avant.
- **BUILD 3.** Panneau (`agent.html`, `agent-page.js`, `agent-vault-page.js`).
  - Plus de boutons radio : seul « Buy and hold » est proposé. Les anciens enregistrements Active continuent de tourner.
  - Champs 8 / 15 avec le texte « 8 % and 15 % are starting values, not proven to win: change them to fit you ».
  - Signature au Start et au bouton « Save sell rules », puis relecture des règles stockées.
  - Les textes visiteur ne contiennent pas les mots keeper, V7, v2, real ni TWAP.
- **BUILD 4.** Tests : voir ci-dessous.
- **Rapport vente :** `RAPPORT-GROK-vente-risque.md`.

## Comptes exacts (box, 2026-11-23)

| Suite | Résultat |
|---|---|
| test-keeper-hold-20261123 (nouveau) | **67/67**, mutants **24/24 tués** |
| test-agent-vault-20261122 | 162 ok / **6 KO**. Les 6 KO viennent de fichiers absents sur la box (`deploy/admitted.json`, ABI forge, textes SPEC sous `D:/tmp/forge-agentvault`, dossier non autorisé). Avant mes changements : 161/167 avec les mêmes 6 KO. **Non prouvé sur le PC.** |
| test-agent-hold-20261123 | 117/117 |
| test-agent-page-20261121 | 176/176 |
| test-agent-bloc-20261121 | 79/79 |
| test-autonomous-ui-20261122 | 83 ok, 0 KO |
| test-guide-tour-20261121 | 133/133 |

Régression complète, 251 suites (avant et après) : 33 suites rouges dans les deux cas, ce sont les mêmes. 2 différences flaky (EADDRINUSE en parallèle, RPC) ; test-serveur-regles-duels relancé seul : 11/11.

## Banc fork (anvil 9571, `banc-keeper-hold-fork-20261123.mjs`) : 12/14, ROUGE

Anvil a été arrêté après les essais.

**Ce qui passe**
- Vault créé par la factory réelle, 30 $ déposés, état Running.
- Le store accepte les règles signées par l'OWNER et refuse un non-OWNER (401).
- **Phase A :** 3 achats de ≤ 10 $, puis maintien. Chaque achat est rejoué MATCH en v2.

**Ce qui est mesuré sans vente**
- **Phase B (+15 %) :** aucune vente. Le TWAP finit à 2 000–5 000 ticks de l'ancre, au-dessus de la limite de 1 000 ticks du contrat. La liquidité du pool s'arrête vers +6 %. Prise de profit à +15 % **non prouvée** ; elle est très probablement inatteignable.
- **Phase C2 :** quand le prix serveur est 9 % sous le pool, la vente est refusée par `PerTradeCap`, classé final. C'est un risque réel, décrit dans le rapport vente.

**Ce qui échoue (les 2 KO)**
- **Phase C (−8,4 %) :** la vente est refusée par le contrat avec `StalePool` : 0 vente et 0 rachat, mais le vault reste en Running. À −3,2 % et −6,3 %, une vente passe. **La vente à −8 % reste NON PROUVÉE.**

**Ce que le banc ne vérifie pas vraiment**
- Les lignes « pas de rachat » et « vault toujours Running » de la phase C passent, mais elles ne prouvent rien : aucune vente n'a eu lieu.

**Limites du banc**
- Le keeper utilisé est une clé de test. Sur le fork seulement, elle est envoyée comme le vrai `KEEPER()` (impersonation), et deux lectures sont réécrites.
- Les AAPLc vendus par la « baleine » sont pris dans le solde du pool, sur le fork seulement. Un essai à −3 % et −6 % a montré que ce prélèvement ne cause pas le refus.

## À faire par Claude

- Lire `StalePool` dans `AgentVault.sol`. Est-ce un artefact du fork (référence de prix figée) ou un blocage réel ?
- Borner le take-profit et le sell-loss à ~9 % maximum, sous la limite de dérive du contrat.
- Relancer les suites ci-dessus sur le PC.
