# RAPPORT GROK — côté VENTE : prise de profit, perte, risques (mission t936u / t937u, 2026-11-23)

Rapport de lecture du code (worktree `wt-grok-keeper-hold`, base e561d431) et des mesures sur un fork local de Base (anvil port 9571, bloc ~61 252 746).

## Tour 2 (2026-11-23) — ce qui est corrigé, ce qui reste

Ce tour remplace les recommandations 2 à 4 plus bas, qui sont faites.

- **Prise de profit et vente à perte bornées à 9,5 %.** Défauts 9 % et 8 %. Au-delà, `AnchorDrift` (1 000 ticks, environ 10 %) bloque toute vente : le panneau le dit en une phrase.
  - Mesuré sur le fork : la vente à +9,24 % passe ; au tour 1, +15 % était refusé.
- **Stop ≥ vente à perte + 3 points**, refusé sinon, côté serveur comme panneau (Create et Save limits). 8 % demande un stop d'au moins 11 %.
  - Mesuré : à −8,5 %, les 3 ventes finissent avec le vault toujours Running.
- **`PerTradeCap` / `PoolShareCap` sur une vente.** Ce n'est plus un blocage : la part est divisée par 2 jusqu'à 1 $, puis la vente s'arrête avec la raison.
  - Mesuré : prix serveur 5 % sous le pool, refus `PerTradeCap`, puis ventes de 5,16 $ (shrink 1), tout vendu.
- **reverseDelay 300 s en hold** (au lieu de 6 h). Le temps de sortie complet est affiché.
- **`StalePool`** (tour 1, à −8,4 %) : c'est un artefact du fork. La dernière observation du pool avait plus de 6 h (`MAX_OBS_AGE`). Avec des swaps toutes les 30 min, il n'apparaît plus.

**Risque qui reste (mesuré) : `TwapDivergence` retarde la vente.** Le contrat refuse tant que |TWAP 30 min − TWAP 6 h| dépasse 100 ticks.
- Sur une tendance régulière (environ 0,6 % par 30 min), le seuil est franchi mais la vente attend environ 3 h (6 à 7 refus).
- Après une chute brutale (−9 % en 30 min), elle attend environ 5,5 h (10 refus), puis passe à −8,55 %.
- Pendant ce délai, le prix peut continuer à baisser. Sur un marché qui baisse toujours, la vente peut n'arriver qu'au stop (11 %), qui arrête le vault sans vendre.
- Ce n'est pas corrigeable côté keeper sans toucher au contrat. Non prouvé sur mainnet.

Aucun chiffre de performance : 8 % et 9 % ne sont pas prouvés gagnants.

Aucun chiffre de performance n'est donné : ni −8 % ni +15 % ne sont prouvés gagnants. Ce sont des valeurs de départ.
Chaque « PROPOSITION » est seulement une proposition. Rien n'est codé côté contrat : le contrat AgentVault ne change pas.
Le source `AgentVault.sol` n'est pas dans ce worktree (il est dans `D:\tmp\forge-agentvault`, dossier non autorisé pour moi). Pour les erreurs du contrat, je ne connais que le nom et les arguments (ABI dans `agent-vault.js`) et les commentaires du dépôt. Je n'ai pas lu leur logique exacte.

## 0. Ce que le fork a montré (mesuré, pas extrapolé)

| Mesure (fork, AAPLc, pool `POOLS_ACTIONS_AERODROME` tickSpacing 10) | Résultat |
|---|---|
| Profondeur à l'achat : USDC→AAPLc par pas croissants | +0,02 % à 11 $, +1,1 % à 542 $, +6 % à 1 492 $, puis **saut à ×127** à 2 089 $ (plus de liquidité au-dessus d'environ +6 %) |
| Profondeur à la vente : AAPLc→USDC | −0,02 % à 11 $, −0,65 % à 403 $, −2,8 % à 3 054 $ |
| Vente du keeper (eth_call `trade(false,…)`) après −3,2 % et −6,3 % du pool + 7 h de marché vivant | **passe** |
| Vente du keeper après −8,4 % et −9,1 % du pool + 7 h de marché vivant | **refusée : `StalePool(23952)` / `StalePool(25754)`** ; aucune vente, la position reste en stock |
| Pool poussé vers +15 % (marché vivant 7 h) | TWAP à 2 000–5 000 ticks de l'ancre (limite on-chain 1 000) : la prise de profit à +15 % ne peut pas passer (`AnchorDrift` / `TwapDivergence` / `PriceDeviation` vus dans les essais) |
| Prix serveur 9 % sous le prix du pool | vente refusée **`PerTradeCap`**, classée FINALE par le keeper : plus de nouvel essai tant que le vault ne change pas |

La cause exacte de `StalePool` à −8,4 % n'est pas prouvée. Le seuil se situe entre −6,3 % et −8,4 %, et l'argument vaut environ 6,6 à 7,2 h, soit à peu près le temps écoulé sur le fork. Hypothèse : une référence de prix externe qui reste figée sur un fork.
Si c'est le cas, c'est un artefact du fork. Si ce n'est pas le cas, **la vente à −8 % est bloquée sur mainnet**. **NON PROUVÉ dans un sens comme dans l'autre** : il faut lire `AgentVault.sol` (Claude).

## 1. stopLossBps du vault (halte) vs vente du keeper

- **Aujourd'hui.** Le stop du contrat arrête le trading, il ne vend pas (COPY.notCovered). Le keeper envoie `checkStop()` quand `lossHit(s)` est vrai (`keeper-agentvault.js` l.258). La vente à perte du « Buy and hold » est faite par le keeper avec `trade()`, à −sellLoss mesuré sur le prix moyen d'achat. Le serveur exige sellLoss < stopLossBps/100 (`checkStrategy`). Si le propriétaire baisse ensuite le stop sous le sellLoss, `ordreGarde` revient à la valeur par défaut (`venteAPerteDe`).
- **Trou.** La vente part en morceaux (perTrade, cooldown). Si le prix continue de baisser pendant la sortie, la valeur au TWAP peut toucher le stop. Le `checkStop()` gèle alors le vault avec du stock restant, donc une **vente partielle puis gel**. L'écart minimal entre sellLoss et stop n'est pas imposé : 9 % vs 10 % est accepté.
- **PROPOSITION.** Exiger un écart d'au moins « une sortie complète » : stop − sellLoss ≥ F × nombre de morceaux, où F vient de `cadenceSentence`. Ou au minimum 3 points. Le dire dans le panneau : « le stop gèle, il ne vend pas ; le sell-loss vend ».

## 2. Plafonds perTrade / cooldown / trades par jour / volume 24 h

- **Aujourd'hui.** Défauts du panneau (`CADENCE_DEFAULT`) : cooldown 3 600 s, reverseDelay 21 600 s, 24 trades par jour. `tradeArgs` coupe chaque vente à perTrade/prix×0,98.
- **Trou.**
  - Une sortie de N × perTrade prend environ N heures.
  - **reverseDelay 6 h** : aucune vente moins de 6 h après le dernier achat, même si −sellLoss est atteint.
  - Le volume 24 h peut aussi bloquer la sortie le jour de l'achat (achat + vente le même jour).
- **PROPOSITION.**
  - Pour la stratégie hold, afficher le temps de sortie complet (« vendre tout prend ~N h ») à côté du sellLoss.
  - Proposer un reverseDelay court (60 s, le minimum du contrat) quand Buy and hold est choisi, puisque le hold n'aller-retourne pas.

## 3. Slippage et min-out des ventes

- **Aujourd'hui.** keeperMinOut = valeur au prix SERVEUR × (1 − slippage − 1 %) (`tradeArgs`). Le contrat prend le MAX avec son plancher TWAP.
- **Trou (mesuré, C2).** Le morceau de vente est dimensionné au prix serveur. Si ce prix est sous celui du vault de plus de 2 %, le morceau vaut plus que perTrade pour le contrat. Résultat : `PerTradeCap`, refus **FINAL** (`ERREURS_FINALES`), aucun nouvel essai tant que l'état ne change pas, donc **position bloquée** pendant une chute. Dans l'autre sens (prix serveur au-dessus du pool), le min-out est trop exigeant et on obtient `TooLittleOut` en boucle.
- **PROPOSITION.**
  - Pour une vente hold, dimensionner le morceau au **max(prix serveur, prix TWAP lu dans state())**.
  - Ou ne pas classer `PerTradeCap` comme final pour une vente : réessayer avec un morceau réduit de moitié.
  - À ajouter dans `holdInput` (v2, donc rejouable). Cela ne change pas le replay Active.

## 4. Liquidité du pool

- **Aujourd'hui.** Garde-fous contrat : `PoolShareCap` (25 % de la profondeur), `PoolTooThin`. Le keeper ne lit pas la profondeur avant de vendre.
- **Trou (mesuré).** La liquidité AAPLc est concentrée : au-dessus d'environ +6 %, plus rien. Une hausse « à +15 % » n'est donc pas un marché normal sur ce pool. Côté vente, ~3 000 $ font −2,8 %.
- **PROPOSITION.** Afficher dans le panneau la profondeur mesurée (« vendre 1 000 $ ici coûte ~x % ») à partir de la mesure aller-retour que le serveur sert déjà (`perteBps`). Limiter perTrade à une fraction de cette profondeur.

## 5. Sortie en morceaux, prix qui bouge pendant la sortie

- **Aujourd'hui.** Après la première vente, `holdFromInput` vend le reste à chaque tour autorisé (`sold` + held ≥ STOCK_DUST), quel que soit le prix. C'est voulu : une sortie engagée va au bout.
- **Trou.** Si le prix remonte au-dessus du coût pendant la sortie, on vend quand même. S'il baisse, on vend plus bas : moyenne de sortie inconnue d'avance. Si le stop gèle au milieu, voir le point 1.
- **PROPOSITION.** Montrer dans le journal le prix moyen de sortie réalisé. Option à étudier (non codée) : vendre plus gros d'un coup pour une sortie à perte (perTrade de sortie dédié), dans les plafonds on-chain.

## 6. Keeper arrêté (serveur down, Railway redéployé)

- **Aujourd'hui.** Pas de vente sans keeper. Les décisions sont gardées en mémoire et les règles signées sont rechargées et revérifiées depuis `agent-vault-strategies.json`. Un vault `fini` est relu au plus toutes les heures (`relireMaxMs`).
- **Trou.** Pendant une panne, le prix peut traverser le sellLoss et le stop sans aucune vente. Si le serveur redémarre sur un nouveau disque, le fichier des règles est perdu et le vault repasse en « active ».
- **PROPOSITION.**
  - Stocker les règles sur un volume persistant (à vérifier sur Railway).
  - Afficher « dernière vérification il y a X min » dans le panneau.
  - Au retour, si des règles manquent, NE PAS trader en Active : rester immobile jusqu'à une nouvelle signature.

## 7. Prix serveur périmé (oracle)

- **Aujourd'hui.** La décision utilise le prix de `/api/trending` (instantané servi par le serveur). S'il n'y a pas de prix, la raison est « no market price right now » et rien n'est fait. Le contrat a ses propres gardes (`StalePool`, `TwapDivergence`, `PriceDeviation`).
- **Trou.**
  - Un prix serveur vieux de plusieurs minutes peut déclencher ou rater le −8 %.
  - Le `StalePool` mesuré au point 0 bloque la vente justement dans une chute de plus de ~8 %. Cause non prouvée.
- **PROPOSITION.**
  - Ajouter l'âge du prix dans `holdInput` et refuser de décider au-delà de N minutes.
  - **Lire AgentVault.sol pour `StalePool`**, puis refaire le banc sur fork en rafraîchissant la référence si c'est elle qui est figée.

## 8. Trou de prix à travers le stop (gap)

- **Aujourd'hui.** `AnchorDrift` : le contrat refuse tout trade si le TWAP est à plus de 1 000 ticks (≈ 10,5 %) de l'ancre (`MAX_ANCHOR_DRIFT_TICKS`). Le keeper alerte au-delà de 500 ticks.
- **Trou.** Après un trou de −11 % ou plus, **aucune vente n'est possible**. Le stock reste, seul le retrait du stock (Withdraw stock) le rend au propriétaire. Avec sellLoss 8 et un stop jusqu'à 19 %, tout sellLoss au-delà d'environ 10 % est inatteignable par trade().
- **PROPOSITION.**
  - Borne serveur et panneau : sellLoss ≤ ~9 % tant que la dérive maximale du contrat est de 1 000 ticks. Aujourd'hui la borne est 19 %.
  - Texte clair : « au-delà d'environ 10 % de chute brutale, le vault ne peut plus vendre ; vous pouvez retirer le stock ».

## 9. Prise de profit totale vs partielle, stop suiveur

- **Aujourd'hui.** Prise de profit TOTALE à ≥ +takeProfit, sur le prix moyen d'achat. Pas de prise partielle, pas de stop suiveur (trailing).
- **Trou.**
  - **+15 % est au-delà de la dérive maximale du contrat (≈ 10,5 %)** : la prise de profit à +15 % est refusée on-chain (point 0, phase B).
  - Le take-profit est à 1..100 % côté serveur, donc toute valeur au-dessus d'environ 10 % est inatteignable telle quelle.
- **PROPOSITION.**
  - Borne take-profit ≤ ~9 % tant que la dérive est de 1 000 ticks.
  - Ou une prise partielle par paliers sous la dérive.
  - Un stop suiveur (vendre si −x % depuis le plus haut) demanderait de garder le plus haut dans l'entrée signée et rejouée (v3) : à étudier, non codé.
  - Les valeurs 8 / 15 restent des propositions de départ.

## 10. Règle de ré-entrée

- **Aujourd'hui.** Après une vente, pas de rachat avant un nouvel événement Started (`soldSinceStart`). Le fork le confirme : 0 rachat, même à −20 %.
- **Trou.** Après une prise de profit, l'USDC dort jusqu'à ce que le propriétaire appuie sur Start. Rien ne le lui signale.
- **PROPOSITION.** Afficher « vendu le …, à … ; appuyez sur Start pour racheter ». Garder l'absence de rachat automatique, plus sûre.

## Top 5 (ordre de gravité estimé)

1. Vente à −8,4 % refusée par `StalePool` sur fork (cause à lire dans `AgentVault.sol`, non prouvé sur mainnet).
2. +15 % est au-delà de `AnchorDrift` (≈ 10,5 %) : la prise de profit est inatteignable. Borner TP et SL à ≤ ~9 %.
3. `PerTradeCap` final quand le prix serveur est sous le prix du vault : position bloquée. Dimensionner sur max(serveur, TWAP) ou réessayer.
4. reverseDelay 6 h + cooldown 1 h : une sortie lente ou bloquée juste après l'achat. Défauts hold plus courts.
5. Stop proche du sellLoss + sortie en morceaux : gel au milieu de la sortie. Imposer un écart.
