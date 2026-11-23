# Étude 3 — un avantage mesuré pour les agents actions ? (2026-11-23)

Mesure seulement. Aucun code de l'app modifié, aucun commit, aucun déploiement, rien de signé ni d'envoyé, `.env` jamais lu,
**aucune lecture réseau** (tout part des données déjà lues par l'étude 2). Source unique : les logs `Swap` on-chain (prix exact de la
pool après chaque swap, 4,63 M swaps) et les rounds Chainlink. Aucun prix GeckoTerminal ni agrégateur.
Scripts et sorties complètes : `D:\tmp\claude\edbfc2f18f3ca6d6\d388ad1a-97f0-4e21-81b2-167d59287c84\scratchpad\edge3\` (`out-*.txt`).

## 0. Verdict

**Aucune règle ne survit.** Critère : positive sur les deux moitiés des deux fenêtres (A octobre, B novembre) ET sur la majorité des
semaines, nette de l'aller-retour réel sur la venue la moins chère (pool aero-new) + gas, entrée au swap SUIVANT le signal.

| Piste | Combinaisons testées | Survivantes | Meilleur résultat, et ce qui le tue |
|---|---|---|---|
| 1. Retour après impact | 960 × 3 (aero-new 10 $, aero-new 1 000 $, table 10 $) | **0 / 0 / 0** | aero-new, 1 swap ≥ 50 bps, 5 min : B **+0,15 %** (n 53), A **−0,36 %** (n 48) |
| 2. Écart entre venues | 96 | **0** | acheter l'aero-new quand elle est sous la table de plus des 2 coûts : A +0,09 % (n 126, H1 −0,08), B +0,02 % (n 631, H2 −0,005) |
| 3. Séance US / week-end | 8 tranches horaires + 5 règles week-end | **0** | « acheter lundi 00:00 UTC après un week-end baissier » : +1,97 % net (n 21) mais **5 week-ends** seulement, 3 positifs sur 5 |
| 4. Momentum de pool | 288 × 2 (10 $, 1 000 $) | **0 / 0** | gain brut > 0 dans 283/288 combinaisons (A) mais +0,02 à +0,18 %/trade, sous le coût |
| 5. Filtre de tendance | 24 réglages | **0** | bat l'acheter-garder dans un marché baissier **seulement en tenant moins d'actions** ; valeur de timing ≤ 0 dans 7 à 10 sous-périodes sur 10 |

**Défaut honnête pour un agent : ne pas trader sur signal.** Si l'utilisateur veut l'exposition : un achat, sur la pool aero-new
(aller-retour 3–8 bps, AMZN 7, NVDA 21, plat jusqu'à 1 000 $, contre 10–29 bps à 10 $ et 84–2 627 bps à 500 $ sur les pools table),
puis garder. Le seul levier mesuré qui change le résultat est **la part investie**, et son effet est proportionnel (aucun timing). Chiffres § 6.

## 1. Je corrige à voix haute ma première passe (même étude)

La première grille du § 2 sortait **80 à 89 combinaisons « survivantes »** sur les pools table et **+0,47 %/trade** (n 61, 3/3
semaines) sur l'aero-new « premier en file ». **C'était un artefact de ma simulation** : je vendais au prix juste après le swap de
retour (`px[m]`) alors que d'autres swaps partagent le même bloc et repoussent le prix aussitôt ; idem à l'achat. Sur les pools table,
la même règle (1 swap ≥ 75 bps, sortie au retour, latence 0) passait de **+0,17 % / +0,25 %** (A / B) à **−0,14 % / −0,34 %** en
vendant à l'état de la pool **à la fin du bloc**. Tous les chiffres ci-dessous lisent les prix à la fin du bloc (jamais à l'intérieur),
et le compte est **0 survivante partout**. Aussi écarté : 1 682 trades sur des prix de pool table à plus de 20 % du feed (liquidité
hors plage : GOOGL 153 %, NVDA 552 %, SPCX 1 370 % d'écart), où le coût coté ne s'applique pas.

## 2. Retour après impact (`s1-reversal.mjs`, `s1b-candidate.mjs`, `s1c-who-takes.mjs`)

Signal : un swap (N = 0) ou une rafale de N s (10 / 60 / 300) qui baisse la pool de ≥ X bps (10…200). Achat au swap suivant après
signal + L s (0 / 2 / 10 / 30), ou « premier en file » (état de la pool à la fin du bloc du signal). Sortie après H (1 / 5 / 15 / 60 min)
ou au retour au prix d'avant l'impact (plafond 15 / 60 min), vendue à la fin du bloc + L. Une position par pool.

**Qui prend le retour ?** (fenêtres A + B, 10 actions)

| Venue, impact | Événements | Autre swap dans le MÊME bloc | Part de l'impact effacée : fin du bloc / swap suivant / 60 s / 300 s |
|---|---|---|---|
| aero-new ≥ 30 bps | 430 | 80,7 % | 8 % / 19 % / 44 % / 47 % |
| aero-new ≥ 50 bps | 176 | 83,0 % | 21 % / 32 % / 49 % / 46 % |
| aero-new ≥ 100 bps | 35 | 88,6 % | 22 % / 41 % / 69 % / 85 % |
| table ≥ 50 bps | 1 968 | 79,5 % | **59 %** / 66 % / 70 % / 64 % |
| table ≥ 100 bps | 766 | 83,7 % | **70 %** / 63 % / 67 % / 62 % |

Le retour existe en brut sur l'aero-new pour les gros impacts (≥ 100 bps : +0,47 % à 5 min, +0,78 % à 15 min, n 32), mais ces
événements sont rares (13–14 par fenêtre sur 10 actions) et le signe change d'une fenêtre à l'autre. Sur les pools table, la majeure
partie est déjà reprise dans le bloc même de l'impact.

Lignes de référence (aero-new, 10 $, net) :

| Règle | A | B |
|---|---|---|
| 1 swap ≥ 50 bps, garder 5 min, latence 0 | n 48, **−0,359 %** ± 0,189 (H1 −0,06, H2 −0,60, 1/3 sem.) | n 53, **+0,154 %** ± 0,087 (H1 −0,05, H2 +0,30, 2/3) |
| idem, premier en file | n 56, −0,374 % | n 53, +0,263 % (H1 +0,07, H2 +0,40) |
| 1 swap ≥ 100 bps, 5 min, latence 0 | n 13, −0,714 % | n 13, +0,355 % |
| rafale 60 s ≥ 20 bps, 5 min, latence 2 s | n 1 962, −0,125 % ± 0,010 (0/3 sem.) | n 3 961, −0,152 % ± 0,007 (0/4) |

Sélection sur H1 seulement (pools table, grille X × L × H, 72 combinaisons) : choisie sur A-H1 « X 75, L 2 s, 60 min » → A-H2
**−0,13 %**, B **−0,40 %** ; choisie sur B-H1 « X 200, L 30 s, 60 min » → B-H2 **−1,20 %**, A **−0,19 %**. Taille : la plus petite perd
le moins (table, X 75 : 10 $ −0,11 / −0,40 % ; 100 $ −0,30 / −1,41 % ; 500 $ −1,22 / −13,9 %). À 1 000 $ sur l'aero-new (coût
quasi plat, gas négligeable), toujours 0 survivante.

**Latence nécessaire** pour seulement tenter de le prendre : être dans le bloc suivant l'impact (0,2 s sur Base) **devant** le
robot qui, dans 81–89 % des cas, trade déjà dans le même bloc. L'app décide toutes les 60 s sur un prix vieux de jusqu'à 8 s.
Et même « premier en file », A reste négatif.

## 3. Écart entre pools table et aero-new de la même action (`s2-cross.mjs`)

L'écart log(table / aero-new), échantillonné chaque minute, reste **p5 −0,05 à −0,09 %, p95 +0,05 à +0,10 %** (p1/p99 au plus
±0,31 %, NVDA) ; les coûts à 10 $ (gas compris) sont 0,074–0,254 % (aero-new) et 0,144–0,334 % (table). Achat de la pool la moins
chère au-delà de son coût, de son coût + 0,1 %, des deux coûts, des deux coûts + 0,25 % ; vente quand elles se rejoignent ou après
15 min / 1 h / 4 h ; latence 0 / 2 / 10 / 30 s : **0 / 96 survivante**.

| Règle (sortie quand elles se rejoignent, plafond 1 h) | A | B |
|---|---|---|
| acheter l'aero-new, écart > son coût | n 4 007, −0,040 % | n 10 293, −0,062 % (0/4 sem.) |
| acheter l'aero-new, écart > les deux coûts | n 126, +0,093 % (H1 −0,079) | n 631, +0,024 % (H2 −0,005, 2/4) |
| idem, latence 10 s | n 121, −0,061 % | n 582, 0,000 % |
| acheter la table, écart > les deux coûts | n 117, −0,161 % | n 505, −0,087 % |

Le peu qui reste positif à latence 0 disparaît à 10 s.

## 4. Séance US et week-end (`s3-session.mjs`)

**Tranches horaires** (heure de New York, changement d'heure du 01/11 compté ; achat au swap suivant le début, vente à la fin ; aero-new,
10 $ ; n ≈ 90 / 110 = jours × 10 actions, très corrélés entre actions) :

| Tranche | A (21/10 → 04/11) | B (06/11 → 21/11) |
|---|---|---|
| 08:30–09:30 | −0,176 % | −0,097 % (H1 −0,36, H2 +0,22) |
| 09:30–10:00 (ouverture) | −0,036 % (H1 +0,15, H2 −0,09) | +0,287 % (H1 +0,69, H2 −0,20) |
| 10:00–12:00 | +0,163 % (H1 −0,47) | **−1,074 %** |
| 12:00–15:30 | −0,718 % | −0,501 % |
| 15:30–16:00 | −0,104 % | −0,239 % |
| 16:00–17:00 | −0,306 % | +0,015 % |
| séance entière | −0,442 % | −1,212 % |
| nuit 16:00 → 09:30 | −1,094 % | −0,247 % |

Aucune tranche n'a le même signe sur les quatre moitiés ; les chiffres suivent la direction du marché ces jours-là.

**Week-end** (60 action-week-ends, **6 week-ends** : 09/10 → 13/11 ; celui du 20/11 manque, les données s'arrêtent lundi 23/11 01:34 UTC).
Le feed ne publie pas le week-end (aucun round samedi/dimanche) et reprend en médiane **1,01 h** après lundi 00:00 UTC (séance de nuit du
dimanche soir).
- Le mouvement de la pool pendant le week-end **prédit** le premier mouvement du feed : corrélation **0,845**, pente 0,57 ; écart moyen
  |pool| 0,99 %, |feed| 0,89 %. C'est la pool qui a déjà intégré l'information (comme en semaine, étude 2) ; acheter la pool sur cette
  base revient à acheter ce qui est déjà dans son prix.
- Ce qui suit dans la pool : corrélation (week-end, lundi 00:00 UTC → 10:00 heure de NY) **−0,31** (retour partiel).
- Règle « acheter lundi 00:00 UTC, vendre lundi 10:00 NY » : tous les week-ends +0,22 % ± 0,39 (n 60) ; **après un week-end baissier
  +1,97 % ± 0,74 (n 21)** — par week-end 16/10 +4,10, 23/10 +0,10, 30/10 −1,40, 06/11 +3,60, 13/11 −0,64 ; après un week-end haussier
  −0,73 % (n 39). Les actions bougent ensemble : c'est **5 observations**, deux d'entre elles font tout le résultat. Pas de test par
  moitiés possible. **Hypothèse à suivre en ombre, pas une règle.**
- Garder pendant le week-end (vendredi 20:00 → lundi 00:00 UTC) : −0,085 % ± 0,24 (n 60).

## 5. La pool mène le feed : momentum de pool (`s4-momentum.mjs`)

Décision toutes les 10 s : pool en hausse de ≥ Y bps (20 / 40 / 60 / 100) sur M s (60 / 300 / 600), avec ou sans « pool déjà au-dessus
du dernier round du feed de ≥ 0,2 / 0,4 % » ; achat au swap suivant après décision + L (0 / 10 s), garder H (1 / 5 / 10 / 30 min).

- Le prolongement **existe en brut** : gain brut > 0 dans 283/288 combinaisons (A) et 245/288 (B), même dans ce marché baissier.
  Il est petit : +0,02 à +0,18 %/trade.
- Net à 10 $ : > 0 dans 65 (A) et 24 (B) combinaisons ; à 1 000 $ : 103 et 46. **Survivantes : 0 et 0.**
- Meilleure sur A-H1 : « 60 s, +40 bps, pool ≥ 0,2 % au-dessus du feed, 30 min » : A +0,085 % (H1 +0,11, H2 +0,08, 3/3 sem., n 190),
  **B −0,029 %** (H1 +0,10, **H2 −0,157**, 2/4, n 390). Meilleure sur B-H1 : « 300 s, +100 bps, ≥ 0,4 %, 10 min » : B +0,05 %
  (H2 −0,143), A +0,015 %.
- Le filtre « le feed n'a pas encore rattrapé » n'améliore rien de stable : après le round, la pool ne bouge presque plus (étude 2).

## 6. Filtre de tendance contre acheter-garder (`s5-regime.mjs`)

Toutes les 1 h ou 24 h : tenir l'action si la pool a monté de plus de +b % sur T (6 h / 24 h / 72 h), du cash si elle a baissé de plus
de b % (b = 0 / 0,5 / 1 / 2), sinon rester ; chaque bascule paie un demi aller-retour aero-new + gas, 100 $. Moyenne des 10 actions.
« Timing » = résultat de la règle − (part du temps investie × acheter-garder) : ce qu'elle gagne **en plus** d'une exposition fixe
de même taille. Fenêtre A = 21/10 14:43 → 04/11 (données aero-new).

| Réglage | A règle / acheter-garder | B règle / acheter-garder | Part investie A / B | Timing A / B | Bascules/jour/action | Timing > 0 (moitiés + semaines) |
|---|---|---|---|---|---|---|
| 1 h, 6 h, 1 % | −4,05 / −8,72 % | −4,99 / −7,67 % | 49 / 52 % | +0,14 / −1,60 | 1,1–1,2 | 3/10 |
| 1 h, 24 h, 0 % | −3,03 / −5,20 % | −6,30 / −7,67 % | 44 / 44 % | −0,90 / −4,30 | 2,1 | 3/10 |
| 24 h, 24 h, 2 % | −0,70 / −5,20 % | −5,39 / −7,67 % | 12 / 38 % | −0,40 / −3,89 | 0,14–0,29 | 1/10 |
| 24 h, 72 h, 1 % | −2,86 / −3,00 % | +0,34 / −7,67 % | 26 / 32 % | −2,40 / +0,78 | 0,18–0,19 | 0/10 |

(L'acheter-garder change d'une ligne à l'autre parce que la règle ne peut démarrer qu'après T d'historique ; chaque comparaison est
faite sur la même période.) Dans la seule moitié haussière (B-H1, acheter-garder **+2,33 %**), presque toutes les règles font moins
(−0,63 à −4,18 %). **Le filtre bat l'acheter-garder parce qu'il tient ~40 % d'actions dans un marché qui baisse, pas parce qu'il choisit
le moment** : son timing est ≤ 0 dans la grande majorité des sous-périodes, pour les 24 réglages. Le cash (0 %) bat toutes les règles sur
A ; sur B, seuls deux réglages 72 h finissent au-dessus de 0 (+0,32 / +0,34 %), avec un timing de +0,96 / +0,78 et un A négatif.

**Ce qu'un agent peut faire honnêtement** (mesuré, 10 actions, net) :

| Choix | A (13,9 j) | B (17,1 j) |
|---|---|---|
| cash | 0 % | 0 % |
| acheter-garder sur l'aero-new | −5,2 à −8,7 % | −7,7 % |
| la moitié en actions, gardée (calculé = ½ × acheter-garder, pas simulé) | ≈ −2,6 à −4,4 % | ≈ −3,8 % |
| règle écart Chainlink chaque minute, pools table (étude 2, § 7) | −28,6 % (23,5 j) | −22,7 % |

Le meilleur défaut : **pas de trading sur signal ; une seule entrée sur la pool aero-new si l'utilisateur veut l'action, et une part
investie choisie par l'utilisateur.** Aucune règle testée n'ajoute de valeur au-delà de « combien j'investis ».

## 7. Ratés et limites, à côté de ce qui est prouvé

- ✅ Prouvé : 0 survivante sur 5 pistes (≈ 4 900 combinaisons) ; qui prend le retour d'impact (même bloc, 81–89 %) ; écart
  inter-venues sous le coût ; la pool prédit la reprise du feed après le week-end (0,845) ; le filtre de tendance = moins d'exposition.
- ❌ **Ma première passe était fausse** (§ 1) : prix lus à l'intérieur d'un bloc ; corrigé, rien ne survit.
- ❌ Fenêtre A sur l'aero-new = **13,9 jours** seulement (premiers swaps lus au 21/10 14:43).
- ❌ Week-end : 6 week-ends, celui du 20/11 non mesuré ; la piste « après un week-end baissier » n'est pas testable par moitiés.
- ❌ Un seul régime (baissier : acheter-garder −5 à −10 %) ; une règle « achat seulement » y est désavantagée, mais le gain **brut** des
  pistes 1, 2, 4 est petit ou nul indépendamment de la tendance.
- ❌ Coûts : photo des devis du 22–23/11 (un samedi) appliquée à tout l'historique ; l'état d'une pool juste après un gros impact peut
  coûter plus que le devis. Gas = médiane de 20 swaps (0,0022 $).
- ❌ Prix = prix moyen de la pool après chaque swap (pas le prix exécuté d'un vrai ordre) ; l'impact de notre ordre est dans le coût coté.
- ❌ Horodatage interpolé entre ancres (étude 2) ; segment 04/11 12:00 → 06/11 00:00 exclu. L'ordre des swaps et le « même bloc » sont
  exacts (même numéro de bloc ⇒ même horodatage interpolé).
- ❌ Pas étudié ici : INTC / CRCL / ANTc et les 17 actions sans feed (leurs swaps aero-new n'ont pas été lus on-chain par l'étude 2,
  sauf INTC et CRCL).

## 8. Fichiers (scratchpad `edge3\`)

`lib3.mjs` (fenêtres, coûts, stats ; réutilise `edge2\clib.mjs` et `edge2\mlib.mjs`), `s1-reversal.mjs` (→ `out-s1-new-10.txt`,
`out-s1-new-1000.txt`, `out-s1-table-10.txt` ; `VEN=new|table USD=10`), `s1b-candidate.mjs` (→ `out-s1b-table.txt`), `s1c-who-takes.mjs`
(→ `out-s1c.txt`), `s2-cross.mjs` (→ `out-s2-10.txt`), `s3-session.mjs` (→ `out-s3.txt`), `s4-momentum.mjs` (→ `out-s4-new-10.txt`,
`out-s4-new-1000.txt`), `s5-regime.mjs` (→ `out-s5-100.txt`), `chk-aberr.mjs` (prix de pool loin du feed). Note : `out-s1-new-100.txt`
date d'avant la correction du § 1 (prix dans le bloc) — ne pas le citer.
