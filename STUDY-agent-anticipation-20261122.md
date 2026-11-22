# Étude — un cerveau qui ANTICIPE pour les agents de trading (2026-11-22)

Demande de Phil (2026-11-22) : « l'agent doit anticiper, pas juste suivre le flux comme la mouche : un vrai trader agentique ».
Étude MESURÉE. Aucun code de l'app modifié, aucun commit, aucun déploiement, rien de signé ni d'envoyé, `.env` jamais lu.
Scripts et données brutes : `D:\tmp\claude\edbfc2f18f3ca6d6\d388ad1a-97f0-4e21-81b2-167d59287c84\scratchpad\anticipation\`
(`bt.mjs`, `gap.mjs`, `run-ab.mjs`, `run-ctrl.mjs`, `fwd.mjs`, `gap-run.mjs`, `gap-mech.mjs`, `robust.mjs`, `select.mjs`, `sim.mjs`).

## 0. Verdict en une phrase

Sur 38,6 jours d'historique, **la règle d'aujourd'hui (momentum) perd plus que le hasard**, et **un seul signal tient net des
coûts sur les deux moitiés et sur les 6 semaines** : acheter une action dont la pool est SOUS son prix Chainlink de plus que son
aller-retour + 0,25 %, revendre dès que la pool a rejoint la référence. Il ne couvre que les **10 actions qui ont un feed
Chainlink**. Pour les 20 autres, **aucun avantage mesuré** : l'agent ne doit pas y ouvrir de position.

## 1. L'historique réellement disponible

| Source | Ce qu'elle contient | Verdict |
|---|---|---|
| `/api/fantome/rejouer` (snapshots du mode fantôme) | **24** snapshots horaires, du 2026-11-21 21:43 au 2026-11-22 20:58 UTC, 44 actions (de 6 à 24 snapshots chacune) | **Trop court, et 100 % week-end** (marché US fermé). Inutilisable seul pour conclure. |
| `/api/fly/hold-all` | clôtures 6 h sur 7 jours, 12 actions | trop grossier pour un signal horaire ; non utilisé |
| GeckoTerminal OHLCV horaire (`/networks/base/pools/<pool>/ohlcv/hour`, données tierces, lecture seule) de la **pool réellement tradée** par l'agent (table → `routeAction.pool` ; aero-new → `venues['aero-new'].pool`) | **31** actions achetables (sur 33 repérées dans `actionsChaine.liste` ; MCDc et KOc sans pool lue), **23 834** heures, 19 967 heures avec au moins un trade. 12 actions depuis le 2026-10-12 (plafond 1000 lignes), les pools aero-new depuis le 22/10 ou plus tard (ANTc : 77 h) | **base des backtests** |
| Rounds Chainlink des 10 feeds (`getRoundData` sur l'état courant, pas d'archive nécessaire ; mainnet.base.org) | AAPL 275, AMZN 496, GOOGL 524, META 685, MSFT 457, MSTR 1 845, NVDA 971, SNDK 2 699, SPCX 1 261, TSLA 766, depuis le 07-09/10 | **complet** pour la période |
| Coût aller-retour | `perteBps` (table) / `perteNeuveBps` (aero-new) de `/api/trending` du 2026-11-22 21:13 UTC : 2 à 52 bps, médiane 10 | ⚠️ UNE photo appliquée à tout l'historique |

Faits mesurés en route :
- **Le marché a baissé** sur la fenêtre : 10 $ dans chacune des 10 actions à feed le 15/10 valent **82,02 $** le 22/11 (META
  référence Chainlink 767,6 → 565,7). Tout long-only perd dans ce marché ; on compare donc chaque règle à un **témoin** (entrer à
  n'importe quelle heure, mêmes sorties).
- **Le feed Chainlink bouge à toute heure en semaine** (META : rounds à chaque heure UTC, pic 13-15 h) ; il ne gèle que le week-end.
- **Écart pool / référence** (pool ÷ feed − 1, par jeton, comme `ecartReferenceBps` de l'app) : médiane entre −0,13 % et +0,09 %
  pour les 10 actions, p10/p90 ≈ ±0,5 à 0,7 % en semaine (la bande de 0,5 % du feed), jusqu'à −6,5 % (MSTR) le week-end.
- ⚠️ **SNDK : multiplicateur 8, mais la pool vaut le feed × 1** (écart −87,5 % constant si on multiplie). Le feed est donc PAR
  JETON ; ne jamais multiplier par `multiplicateur` pour comparer.
- **Données sales** : TTWOc cotait 798 $ puis 203 $ le 25/10 21 h (pool mal amorcée) ; WRDc n'a de trade que 20 % des heures.
  Les 72 premières heures de chaque pool sont ignorées, WRDc exclu.

## 2. Backtests (net du coût aller-retour mesuré de chaque action)

Convention : décision sur la clôture de l'heure i, entrée à ce prix, sorties vérifiées sur les clôtures suivantes, une position par
action à la fois, net = brut − coût aller-retour. « Total » = somme des % nets par trade (pas un rendement de portefeuille). H1 = avant
le 2026-10-31 23:00 UTC, H2 = après. ± = erreur-type (sous-estimée : les actions bougent ensemble).

### (a) Règle d'aujourd'hui — momentum (ch1 > 1 % et ch24 > 0), sorties +3 / −3 / 24 h

| Règle | n | Réussite | Moyenne nette | Médiane | Pire | Total | H1 | H2 |
|---|---|---|---|---|---|---|---|---|
| Témoin (n'importe quelle heure), +3/−3/24 h | 1 197 | 42,3 % | −0,73 % ± 0,13 | −0,49 % | −74,6 % | −877 | −0,78 | −0,71 |
| **(a) momentum ch1 > 1, ch24 > 0** | 387 | **36,4 %** | **−1,12 % ± 0,20** | −1,78 % | −31,0 % | −435 | −0,49 | −1,33 |
| (a) momentum ch1 > 2, ch24 > 0 | 156 | 32,7 % | −1,77 % ± 0,37 | −3,21 % | −31,0 % | −276 | −1,18 | −1,91 |

Pourquoi : rendement des heures suivantes selon le mouvement de l'heure passée (excès sur la moyenne, 31 actions, n = 20 611) —
après +2 % ou plus en 1 h : **−0,27 % l'heure suivante, −0,56 % sur 6 h** (H1 −0,25 / H2 −0,27 sur 1 h). Après −1 à −0,3 % :
**+0,13 %** (H1 +0,10 / H2 +0,15). Les pools **reviennent** sur 1 à 6 h : le momentum achète exactement le pire seau.
Simulation d'un seul agent (100 $, 10 $ par achat, tirage parmi les 3 meilleurs comme aujourd'hui) : **91,03 $** à la fin, 78 trades,
32,1 % gagnants.

### (b) Retour à la moyenne (acheter après une baisse)

| Règle | n | Réussite | Moy. nette | Pire | H1 | H2 | Témoin mêmes sorties |
|---|---|---|---|---|---|---|---|
| ch1 ≤ −1 %, +1 / −2 / 12 h | 1 038 | 56,5 % | −0,22 % ± 0,08 | −32,2 % | −0,12 | −0,25 | −0,32 |
| ch1 ≤ −2 %, +1 / −2 / 12 h | 376 | 52,7 % | −0,17 % ± 0,18 | −9,9 % | +0,72 | −0,34 | −0,32 |
| ch1 ≤ −3 %, +1 / −2 / 12 h | 183 | 50,3 % | −0,13 % ± 0,31 | −9,9 % | +1,35 | −0,38 | −0,32 |
| ch24 ≤ −5 %, +2 / −4 / 48 h | 339 | 61,9 % | −0,44 % ± 0,35 | −74,6 % | −2,99 | +0,06 | −0,80 |
| ch24 ≤ −8 %, +2 / −4 / 48 h | 187 | 64,2 % | −0,53 % ± 0,58 | −74,6 % | −5,15 | +0,21 | −0,80 |

Toutes les variantes (27 testées, `run-ab.mjs`) restent **négatives en moyenne** ; certaines battent le témoin de ~0,1 à 0,4 point,
à moins de 1 à 2 erreurs-types, et **changent de signe d'une moitié à l'autre**. Avec une ancre « moyenne mobile » (acheter sous
la moyenne des 6 dernières heures, revendre quand on la rejoint) sur les **20 actions sans feed** : −0,13 % ± 0,11 (H1 −0,65 /
H2 −0,04), 0 variante positive (MA3, 6, 12, 24 ; marges 0,25 / 0,5 / 1). **Pas d'avantage sans référence externe.**

### (c) Écart à la référence Chainlink (les 10 actions à feed, toutes sur la route « table »)

Achat quand `pool ÷ feed − 1 < −(coût aller-retour + marge)` ; vente dès que l'écart revient à ≥ 0 (convergence), ou +3 / −3 / 24 h.

| Règle | n | Réussite | Moy. nette | Médiane | Pire | Total | H1 | H2 |
|---|---|---|---|---|---|---|---|---|
| Témoin 10 actions, +3/−3/24 h | 266 | 38,3 % | −0,54 % ± 0,16 | −0,42 % | −7,7 % | −145 | −0,60 | −0,50 |
| Témoin 10 actions, +1/−2/12 h | 617 | 49,1 % | −0,18 % ± 0,07 | −0,02 % | −7,0 % | −109 | −0,23 | −0,14 |
| **(c) marge 0,25 %** | **945** | **76,6 %** | **+0,40 % ± 0,04** | +0,53 % | **−5,2 %** | **+377** | **+0,47** | **+0,34** |
| (c) marge 0 % | 1 508 | 75,1 % | +0,30 % ± 0,03 | +0,39 % | −6,6 % | +452 | +0,34 | +0,27 |
| (c) marge 0,25 %, coût × 2 | 638 | 71,9 % | +0,28 % ± 0,05 | | −5,3 % | +180 | +0,40 | +0,19 |
| (c) marge 0,25 %, entrée **1 h en retard** | 873 | 64,3 % | +0,19 % ± 0,04 | | −6,1 % | +166 | +0,23 | +0,16 |
| (c) marge 0,25 %, entrée 2 h en retard | 794 | 60,3 % | +0,13 % ± 0,04 | | −6,1 % | +104 | +0,02 | +0,21 |
| (c) marge 0,25 %, **sans** la sortie « convergence » | 380 | 50,8 % | **−0,18 %** ± 0,15 | | −9,3 % | −69 | −0,12 | −0,23 |
| Même structure, ancre = moyenne 6 h au lieu du feed (10 mêmes actions) | 978 | 77,2 % | +0,14 % ± 0,05 | | −9,3 % | +141 | +0,24 | +0,07 |

Ce que ça dit :
- **Le feed apporte une information que la pool n'a pas** : même règle, même actions, l'ancre Chainlink rapporte +0,40 % par
  trade contre +0,14 % pour l'ancre « moyenne mobile ». C'est l'anticipation demandée : la référence (le cours réel) mène, la pool suit.
- **Tout l'avantage tient dans la sortie à la convergence** (médiane 2 h de détention, p90 8 h ; sorties : 888 convergences,
  25 gains +3 %, 22 stops, 10 à 24 h). Sans elle, −0,18 %.
- **Il fond avec le retard** : 1 h de retard divise le gain par deux. L'agent doit décider vite (voir § 3, cadence).
- **Par semaine** (lundi) : 12/10 +0,69 · 19/10 +0,36 · 26/10 +0,48 · 02/11 +0,26 · 09/11 +0,48 · 16/11 +0,27 — **6 semaines sur 6 positives**.
- **Par séance** : week-end +0,60 % (n 225, 91,6 %), nuit/hors séance en semaine +0,39 % (n 575), **séance US ouverte +0,23 %
  (n 217, H2 seulement +0,10)** — le plus faible là où le feed est le plus frais.
- **Par action** : TSLA +0,64, GOOGL +0,49, META +0,47, AMZN +0,47, MSFT +0,45, AAPL +0,44, SPCX +0,38, SNDK +0,34,
  NVDA +0,22 (H2 +0,08), **MSTR +0,10** (57,5 % de réussite). Aucune action négative, deux faibles. Je ne retire aucune action
  (choisir les actions après coup serait sur-ajuster).
- Choix des seuils : classés sur **H1 seulement** (`select.mjs`, 30 combinaisons marge × sortie × week-end) puis lus sur H2. Les 9
  meilleures de H1 restent toutes positives sur H2 (+0,22 à +0,34 %). Marge 0 maximise le total, marge 0,25 maximise le gain par
  trade (+0,47 / +0,34) pour 40 % de trades en moins — retenue parce que le **gas n'est pas dans le coût mesuré**.

### (d) Combinaisons

| Règle | n | Moy. nette | H1 | H2 |
|---|---|---|---|---|
| écart < −(coût+0,25) ET ch1 ≤ −0,3 % | 775 | +0,43 % ± 0,04 | +0,49 | +0,38 |
| écart < −(coût+0,25) ET ch24 ≤ 0 | 654 | +0,42 % ± 0,05 | +0,50 | +0,36 |
| écart < −(coût+0,25) ET ch24 > 0 | 374 | +0,41 % ± 0,06 | +0,45 | +0,38 |
| écart créé par un mouvement du FEED dans l'heure | 921 | +0,41 % | +0,47 | +0,35 |
| écart créé par la POOL seule | 212 | +0,55 % | +0,59 | +0,51 |

Combiner n'apporte rien de mesurable (+0,03 point, dans le bruit) : **une seule condition, l'écart**, suffit.

### Simulation d'un agent unique (même historique, 15/10 → 22/11, 38,6 jours)

100 $ de départ, 10 $ par achat, une décision par heure, au plus un achat par heure (le plus gros écart d'abord), sorties d'abord.

| Cerveau | Valeur finale | Trades clos | Gagnants | Coût aller-retour payé |
|---|---|---|---|---|
| **v2 écart à la référence** | **120,98 $** | 539 | 75,0 % | 7,71 $ |
| Momentum d'aujourd'hui | 91,03 $ | 78 | 32,1 % | 1,15 $ |
| Acheter et garder (10 $ × 10 actions) | 82,02 $ | — | — | — |
| Rester en USDC | 100,00 $ | — | — | — |

⚠️ **Gas NON mesuré, non compté** : 539 trades = 1 078 swaps ; chaque centime de gas par swap retire 10,78 $ au résultat
(calcul, pas mesure).

### Fragilité — ce qui peut rendre ces chiffres faux

1. **38,6 jours, un seul régime** (marché baissier, −18 % en acheter-garder), **6 week-ends**. Les trades sont corrélés entre
   actions : l'erreur-type affichée est optimiste.
2. Prix = clôtures horaires de GeckoTerminal (tiers), pas les lectures de l'app ; le chemin à l'intérieur de l'heure n'est pas
   modélisé (un stop à −3 % a réalisé jusqu'à −6,1 %).
3. Coût = la photo du 22/11 à 10 $ ; une taille plus grande n'est pas testée ; le gas n'est pas compté.
4. Les robots d'arbitrage peuvent fermer l'écart plus vite que l'agent : l'effet « 1 h de retard » montre que la vitesse compte,
   et une cadence sous l'heure n'a **pas** pu être mesurée avec des données horaires.
5. Le mode fantôme ne garde que 168 snapshots (7 jours) : pour suivre ce cerveau en direct il faudra enregistrer, à chaque
   décision, le prix de pool ET le feed lus.

## 3. Cerveau v2 proposé — « reference gap », déterministe et rejouable

Fonction pure `ordreAgentV2(etat)` dans `agent-bloc.js` (le `decider()` du mode fantôme n'est pas modifié). Même entrée → même
décision : aucun hasard, aucune horloge interne, ordre fixe par adresse.

**Entrées lues en direct** (déjà servies par le serveur) :
- prix de la pool **réellement tradée** : `/api/fly/price/<jeton>` (slot0 de la pool table, cache 8 s) — pas `prixUsd` de
  `/api/trending`, qui pour NVDA vient de la pool aero-new ;
- référence : `/api/actions/reference/<jeton>` → `reference.etat`, `prixUsd`, `fraicheur` (cache serveur 60 s ; 10 lectures par décision) ;
- coût : `perteBps` (table) déjà lu par `achetablesMarche()` ;
- caps de l'utilisateur, positions, coûts payés, `depuis` : inchangés.

**Constantes (chacune avec sa preuve)** :
```
REF_GAP = Object.freeze({
  entryMarginPct: 0.25,   // H1 +0,47 % / H2 +0,34 % par trade, n 945 ; marge 0 : +0,34 / +0,27 mais 60 % de trades en plus (gas)
  exitGapPct: 0,          // sortie à la convergence ; sans elle −0,18 % ; à +coût +0,43 % (pas mieux en H2 : +0,36)
  states: ['A_JOUR', 'DERNIERE_VALEUR'],  // FIGE_PAUSE et PERIME exclus (non mesurés) ; DERNIERE_VALEUR = week-end, +0,60 % sur 6 week-ends
});
// AGENT_EXIT reste { takeGainPct: 3, cutLossPct: -3, maxHoldHours: 24 } (25 gains, 22 stops, 10 sorties à 24 h sur 945)
```

**Ordre de décision à chaque créneau** :
1. Arrêt automatique sur perte (`verdictPerte`) — inchangé.
2. Conversion de la moitié des gains en TBLOCK — inchangée.
3. **Sorties** (adresse la plus basse d'abord) : écart ≥ 0 → vente ; sinon `AGENT_EXIT` +3 / −3 / 24 h. Une vente n'est jamais
   bloquée par le plafond de coût. Une référence illisible ne bloque pas une sortie AGENT_EXIT.
4. **Entrée** : candidats = actions à feed, achetables (`achetablesMarche`), non détenues, coût mesuré ≤ plafond de l'utilisateur,
   référence `LU` dans un état permis. Écart = prix pool ÷ référence − 1. Éligible si écart ≤ −(coût + 0,25 %). On achète l'écart le
   plus négatif ; égalité → adresse la plus basse. Montant : la règle d'aujourd'hui (25 % du cash, au moins 1 $, sous `parTrade`,
   `volume24h`, `tradesParJour`).
5. Sinon : attendre.
6. **Les 20 actions sans feed : jamais d'ouverture** (aucun avantage mesuré). Une position déjà détenue sort par `AGENT_EXIT`.
7. **Le momentum est retiré** de l'agent réel (mesuré pire que le témoin).

**Une phrase par décision pour le journal (anglais)** :
- buy : `buys TSLAc: its pool is 0.92 % under the Chainlink price ($347.20 vs $350.45), more than its 0.15 % round trip plus a 0.25 % margin`
- sell (convergence) : `sells TSLAc: its pool caught up with the Chainlink price ($350.60 vs $350.45): +0.83 %`
- sell (règle de sortie) : la phrase d'aujourd'hui (`takes its gain (+3.1 %)`, `cuts its loss (-3.0 %)`, `held 24 hours: back to USDC (…)`)
- attente : `waits: no stock's pool is under its Chainlink price by more than its round trip plus 0.25 % (closest: AAPLc -0.21 %)`
- référence non lue : `waits: the Chainlink price of AAPLc was not read this turn (no guess)`

**Cadence** : décider vite compte (1 h de retard : +0,40 → +0,19 %). Une cadence de quelques minutes est cohérente avec la mesure,
mais son gain réel n'est **pas mesuré** ; 10 lectures de référence par créneau restent dans les bornes du serveur (3 en vol, cache 60 s).

**Rejouabilité** : la décision dépend seulement de (prix pool, référence, état, coût, positions, caps) ; ces lectures doivent être
écrites dans le journal à chaque créneau pour que quiconque rejoue la même décision.

**Avant tout argent réel** : revue de sécurité du nouveau chemin + test sur fork (règle du CLAUDE.md pour la mouche), puis
une période en mode fantôme qui enregistre écart et décisions, pour comparer en direct au § 2.

## 4. Un wallet d'agent peut-il jouer aux jeux pour se qualifier lui-même au vault des holders ?

Lu (sans rien modifier) : `contracts/src/PlayRecorder.sol`, `BlockRollsV3.sol`, `TBlockVaultV2.sol`, `LifeEntry.sol` ;
`D:\tmp\forge-gamepack-v4\src\TBlockVaultV4.sol`, `BlockRollsTB.sol`, `BlockSlotsTB.sol`, `test/vaultdeps/LifeEntryV3.sol`.

**Techniquement oui, aucune règle n'interdit un EOA ni un contrat** :
- Chaque jeu crédite **celui qui paie** (`msg.sender`, ou le payeur passé par le routeur pour BlockRollsV3) : `recordPlay(msg.sender, …)`
  dans BlockRollsTB / BlockSlotsTB / LifeEntryV3. Le wallet de l'agent est un EOA dont la clé vit dans le navigateur
  (`fly-wallet.js`) : son jeu serait crédité **à lui**, pas au propriétaire. Seule mise en garde écrite (BlockRollsV3 F8) : passer
  par un multicall partagé créditerait le multicall.

**Mais il lui faudrait trois choses, et elles cassent les règles de l'agent** :
1. **Locker du TBLOCK à son propre nom** : `recordPlay` n'enregistre RIEN si `activeLockedOf(joueur) < minHold` (≈ 15 $) au moment
   du jeu ; `claim` exige le lock ≥ `needFor(e)` **et** `unlockAtOf ≥ maintenant + 7 jours` (`MIN_COMMIT = 7 days`, V4 l. 155).
   → Des fonds bloqués au moins 7 jours : **contredit « révocable et arrêtable à tout moment »** (Withdraw ne pourrait pas les rendre).
2. **Réclamer depuis le wallet de l'agent** (`claim` paie `msg.sender`) : une transaction de plus, signée par l'agent.
3. **Accepter une perte par construction** : la part d'un joueur est au plus `REBATE_BPS` (≤ 50 %) de son jeu crédité, et la V4
   (règle B) ne crédite jamais plus que le TBLOCK reçu. Jouer « pour se qualifier » rend au mieux la moitié de ce qui est joué
   (plus les gains propres des jeux) : ce n'est pas une stratégie gagnante, c'est un coût.

**Et le périmètre** : `agent-bloc.js` v1 n'exécute que buy/sell d'actions (fail-closed) ; l'exception du CLAUDE.md couvre le
trading délégué, pas les jeux. Faire jouer l'agent = un **nouveau chemin d'argent** : décision de Phil, revue de sécurité, test sur fork.

**Plus simple et sans risque** : le TBLOCK que l'agent accumule (moitié des gains) revient au propriétaire au Withdraw ; c'est le
**propriétaire** qui le locke et joue depuis son propre wallet, et c'est lui qui est qualifié.

## 5. Ratés et limites, à côté des réussites

- ✅ Un signal positif net, sur 6 semaines sur 6, deux moitiés, coût × 2 encore positif. ❌ Seulement 10 actions ; 20 sans aucun avantage.
- ❌ Un seul régime de marché (baissier), 38,6 jours, 6 week-ends ; le meilleur segment (week-end) est le moins échantillonné.
- ❌ Gas non compté ; cadence sous l'heure non mesurée ; taille > 10 $ non testée ; prix tiers (GeckoTerminal).
- ❌ Le mode fantôme (24 snapshots, tous un week-end) ne pouvait rien prouver seul.
- ⚠️ Trouvé en route : comparer pool et feed en multipliant par `multiplicateur` est faux pour SNDK (×8 → −87,5 %) ; l'app ne
  multiplie pas (correct).
