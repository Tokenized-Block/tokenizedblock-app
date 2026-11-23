# Étude 2 — rendre l'agent plus fort, honnêtement (2026-11-23)

Mesure seulement. Aucun code de l'app modifié, aucun commit, aucun déploiement, rien de signé ni d'envoyé, `.env` jamais lu.
Lectures réseau : GeckoTerminal (API publique), nœuds Base publics (`eth_call`, `eth_getLogs`, reçus), annuaire Chainlink, API
publique de l'émetteur, docs.base.org. Scripts, données brutes et sorties complètes :
`D:\tmp\claude\edbfc2f18f3ca6d6\d388ad1a-97f0-4e21-81b2-167d59287c84\scratchpad\edge2\` (`out-*.txt` = les tableaux ci-dessous).

## 0. Verdict — je corrige l'étude 1 à voix haute

**La règle « écart Chainlink » (+0,40 %/trade, étude 1, live en ombre dans game634) est un artefact de la donnée.** Les prix
GeckoTerminal ne sont pas les prix des pools : leur « close » s'écarte du vrai prix de pool (lu dans chaque log `Swap` on-chain) de
**0,27 % en médiane (p90 0,50 %), écart-type 0,33 %**, sur **21 pools sur 21**, et cette erreur **persiste plusieurs minutes**. Une
règle qui achète « sous la référence » achète en fait le bruit de GT, et le revend quand le bruit revient.

Rejouée sur les **vrais prix on-chain** (1,84 M de swaps sur les 10 pools « table », 4,63 M avec les autres pools, 29/09 → 23/11),
avec les mêmes seuils :

| Fenêtre | Décision horaire (réglage de l'étude 1) | Décision chaque minute (lecture 8 s, exécution 4 s) |
|---|---|---|
| A : 12/10 → 04/11 (23,5 j) | n 147, **−0,245 %** ± 0,071 / trade | n 1 605, **−0,186 %** ± 0,011, 22,6 % gagnants |
| B : 06/11 → 23/11 (17,1 j) | n 135, **−0,057 %** ± 0,131 | n 1 394, **−0,178 %** ± 0,016, 25,7 % gagnants |

Les **10 actions sont négatives** sur les deux fenêtres et les deux moitiés de chacune ; **0 semaine positive sur 7**. Le gain brut
est ≈ 0 : la perte nette ≈ aller-retour + gas. **Plus l'agent est rapide, plus il perd** (il trade plus). Sur les mêmes actions et
les mêmes seuils, le moteur GT (21/10 → 22/11) donne +0,444 % (minute, exécution immédiate) et +0,351 % (horaire) : la seule
différence est la source du prix.

**Pour l'agent : aucune règle testée n'a d'avantage sur les vrais prix** (écart Chainlink, cadence, taille, sorties, croisement de
pools, feeds 24/7, 3 nouveaux feeds, momentum d'aujourd'hui, achat après baisse). **Recommandation : garder `SHADOW_ONLY = true` et ne
pas offrir l'opt-in.** Le registre d'ombre lit `slot0` (vrai prix) : il devrait montrer la même perte en quelques jours de semaine.
Le momentum qui passe les vrais ordres aujourd'hui fait **pire que le hasard** (§ 7). Dans ce marché, ne pas trader bat chaque règle.

Je ne propose donc **pas** de règle combinée à déployer : la sélection sur H1 n'en laisse aucune qui tienne sur H2 (§ 6).

## 1. D'où viennent les chiffres

| Source | Contenu | Usage |
|---|---|---|
| Logs `Swap` on-chain (base-rpc.publicnode.com, `fetch-swaps.mjs`) | 20 pools : 10 « table » (celles que l'agent trade) + 9 aero-new des mêmes actions + INTC ; prix exact après chaque swap (`sqrtPriceX96`, token0 = USDC lu, décimales lues = 8) ; 29/09 → 23/11 | **base de l'étude** |
| Horodatage des blocs | ancres lues tous les 50 000 blocs, interpolées ; 2 s/bloc puis 0,2 s/bloc (Denim, 05/11) | ⚠️ segment du changement non linéaire : **04/11 12:00 → 06/11 00:00 exclu** |
| Rounds Chainlink (`getRoundData`) | 10 feeds de l'étude 1 + **INTC, CRCL, ANT** + **GOOGL/NVDA/TSLA 24/7** (annuaire Chainlink Base, adresses copiées du fichier) | référence |
| GT OHLCV minute (`fetch-gtm.mjs`) | 23 pools, 13 à 35 k minutes chacune, 20/10 → 23/11 | seulement pour **mesurer son erreur** |
| Devis de taille (`quote-size.mjs`) | `coterVenueCL` de l'app, bloc 61 007 705 (23/11, week-end), 10 / 50 / 100 / 500 / 1 000 $ | coût par taille |
| Gas (`gas-probe.mjs`) | 20 reçus de vrais swaps sur ces pools : médiane **1,264e-6 ETH** (max 1,22e-5, tx à 5 swaps) × ETH/USD 1 718,9 (Chainlink) = **0,0022 $ / swap** | compté : 0,044 % par aller-retour à 10 $ |
| Coût aller-retour à 10 $ | `perteBps` de l'étude 1 (22/11) | ⚠️ une photo appliquée à tout l'historique |

Contrôle de la lecture on-chain : pool table ÷ pool aero-new de la même action, au même instant : p5 −0,05 à −0,10 %, p95 +0,05 à
+0,12 % (9 actions). Deux pools décodées séparément concordent à < 0,1 % ; GT s'écarte de chacune de 0,27 %.

L'erreur de GT (`gt-vs-chain.mjs`, `gt-noise.mjs`, `gt-lag.mjs`) : médiane −0,11 à −0,14 %, p5 −0,51 %, p95 +0,47 % ; elle ne vient
pas d'un décalage d'horloge (même erreur à −10…+10 min) ; elle change de 0,06–0,10 % en 1 min, 0,21–0,27 % en 5 min, puis plus
(décorrélée vers 15 min). Cause **non expliquée** — mesurée seulement. C'est exactement ce qui fabriquait l'« avantage » : sur GT, une
exécution 1 min plus tard garde +0,18 %, 5 min plus tard −0,05 %.

## 2. CADENCE — 1 / 5 / 15 / 60 min (et 10 s), vrais prix, net d'aller-retour et de gas

Pools table, 10 actions, marge 0,25 %, sortie à écart ≥ 0, +3/−3/24 h. Fenêtre B (A dans `out-A-oct.txt`, même sens) :

| Décision | Exécution | n | Gagnants | Moy. nette | H1 | H2 |
|---|---|---|---|---|---|---|
| 60 min | immédiate | 135 | 48,1 % | −0,057 % ± 0,131 | −0,183 | +0,047 |
| 15 min | immédiate | 332 | 40,4 % | −0,129 % ± 0,058 | −0,119 | −0,138 |
| 5 min | immédiate | 659 | 35,7 % | −0,171 % ± 0,035 | −0,165 | −0,177 |
| 1 min | immédiate | 1 415 | 25,3 % | −0,185 % ± 0,016 | −0,166 | −0,202 |
| 1 min (l'app : prix lu 8 s avant, exécution +4 s) | | 1 394 | 25,7 % | −0,178 % ± 0,016 | −0,165 | −0,191 |
| 10 s | immédiate | 2 061 | 22,1 % | −0,200 % ± 0,011 | −0,199 | −0,201 |

Fenêtre A : 60 min −0,245 %, 15 min −0,201 %, 5 min −0,181 %, 1 min (app) −0,186 %. Le délai d'exécution (0 à 60 s) ne change rien
(−0,18 ± 0,01) : il n'y a rien à attraper. Par séance (B, app) : ouverte −0,192 (n 674), hors séance −0,185 (n 628), week-end
−0,033 ± 0,135 (n 92 ; A : +0,09 ± 0,10, n 59) — le week-end n'est pas distinguable de zéro.

**Vitesse de fermeture d'un écart** (événement = le swap qui met l'écart ≤ −(coût + 0,25 %), B, 5 301 événements) :
- 5 293 sur 5 301 sont ouverts par une **vente** de l'action dans la pool ;
- premier swap revenu à écart ≥ 0 : médiane **146 s**, p10 22 s, p90 45 min ; 3,9 % en ≤ 1 s, 29,7 % en ≤ 60 s, 63,5 % en ≤ 5 min ;
  séance ouverte médiane 93 s, hors séance 278 s, week-end 26 min ;
- **fermé par le FEED dans 3 551 cas sur 5 301 (67 %)**, par la pool dans 1 750. A : 3 562 sur 5 166.

**Qui mène ?** (`feed-lead.mjs`, 8 650 rounds en semaine) : avant un round à la hausse ≥ 0,4 %, la pool a déjà monté de **+0,47 %
en 10 min** ; après le round (dès +5 s) elle ne bouge plus que de +0,017 % (1 min), +0,042 % (5 min), +0,002 % (30 min). À la baisse :
−0,51 % avant, −0,03 % après 5 min. **La pool mène, le feed suit** (il ne publie qu'à 0,5 % d'écart). Un écart pool < feed veut
surtout dire « le feed n'a pas encore baissé », pas « la pool est bon marché ». Acheter au round haussier quand la pool est encore
≥ 0,4 % dessous : +0,09 à +0,14 % en 5 min **avant** coût (~0,17 %), n 56–61 : négatif net.

## 3. TAILLE — impact par action (devis lus le 23/11, bloc 61 007 705)

Aller-retour (bps) sur la pool **table** (celle que l'agent trade) / sur la pool **aero-new** de la même action :

| Action | 10 $ | 50 $ | 100 $ | 500 $ | 1 000 $ | aero-new 10 → 1 000 $ |
|---|---|---|---|---|---|---|
| META | 12 | 23 | 37 | 147 | 303 | 3 → 5 |
| SNDK | 13 | 29 | 48 | 200 | 384 | 6 → 6 |
| MSTR | 11 | 17 | 24 | 84 | 157 | 4 → 5 |
| GOOGL | 14 | 34 | 58 | 228 | 401 | 4 → 5 |
| AAPL | 11 | 18 | 26 | 103 | 232 | 4 → 4 |
| SPCX | 16 | 42 | 74 | 339 | 1 764 | 4 → 4 |
| TSLA | 15 | 35 | 59 | 176 | 306 | 4 → 5 |
| MSFT | 14 | 34 | 59 | 247 | 579 | 4 → 5 |
| NVDA | 29 | 106 | 206 | 2 627 | 6 292 | 21 → 22 |
| AMZN | 10 | 11 | 12 | 22 | 35 | 7 → 8 |

Pour les actions sans feed, la pool table est vide ou presque (MUc 96,6 %, PLTRc 96,4 % d'aller-retour à 10 $) ; l'aero-new coûte
3 à 17 bps à 10 $ (CRWVc 125, AAOIc 34, WDCc 30).

Résultat (B, règle de l'app) : table 10 $ −0,173 % (n 1 409) · 50 $ −0,225 % · 100 $ −0,279 % · 500 $ −0,593 % (n 79) · 1 000 $
−1,365 % (n 32) ; A : 10 $ −0,184 · 100 $ −0,281 · 1 000 $ −0,723 %. **Aucune taille ne rend la règle positive ; la plus petite perd
le moins.** Sur les pools aero-new des 10 (coût 3–8 bps, NVDA 21, plat jusqu'à 1 000 $) : B 10 $ −0,107 % · 100 $ −0,069 % · 1 000 $
−0,071 % (n ≈ 1 950, 0/3 semaines positives) ; A 10 $ −0,112 · 100 $ −0,073 · 1 000 $ −0,076 % : moins mauvais car moins cher,
toujours négatif. ⚠️ Devis d'un samedi appliqués à tout l'historique.

## 4. SORTIES (B, règle de l'app)

| Variante | n | Moy. nette |
|---|---|---|
| sortie à écart ≥ −0,25 / −0,1 / 0 / +0,1 / +0,25 % | 1 736 / 1 530 / 1 394 / 1 246 / 1 071 | −0,177 / −0,179 / −0,178 / −0,179 / −0,187 |
| sortie à écart ≥ +coût de l'action | 1 208 | −0,178 |
| arrêt au temps 5 min / 30 min / 2 h / 6 h / 24 h | 6 133 / 2 386 / 1 618 / 1 444 / 1 394 | −0,180 / −0,180 / −0,179 / −0,177 / −0,178 |
| sans +3/−3 ; stop −1 % | 1 376 ; 1 446 | −0,178 ; −0,176 |
| ré-entrée après sortie : 0 / 5 / 60 min d'attente | 1 394 / 1 344 / 796 | −0,178 / −0,176 / −0,185 |

Aucune sortie ne change le signe : il n'y a pas de gain brut à mieux récolter. La ré-entrée n'aide pas.

## 5. COUVERTURE — les 20 actions sans feed

- ⭐ **Trois feeds de plus existent** : l'annuaire Chainlink de Base liste « Coinbase INTC », « Coinbase CRCL », « Coinbase ANT / USD »
  (absents du tableau de docs.base.org) ; `description()` lue on-chain, et leur dernière réponse est **égale au chiffre et à la seconde**
  au `nav_price` de l'API de l'émetteur (INTC 52,915 $ 2026-11-20T23:50:55Z ; CRCL 48,795 $ 2026-11-21T00:12:04Z ; ANT 87,595 $
  2026-11-21T00:56:41Z).
  L'API de l'émetteur liste 415 jetons, **13** ont un `nav_price` : les 10 + ces 3. Aussi « Coinbase COIN » (pas de jeton COINc
  dans la liste) et des feeds **24/7** pour GOOGL, NVDA, TSLA (depuis le 04-05/11).
  Règle sur leurs pools aero-new (B) : INTC +0,018 % ± 0,048 (n 254), CRCL −0,200 % (n 206) ; ANTc non lu on-chain (raté, § 9).
  Pas d'avantage. ⚠️ CRCL : écart p90 +9,67 % hors séance — lecture ou feed anormal, non investigué.
- **Feeds 24/7** (GOOGL/NVDA/TSLA, B) : 24/5 −0,208 % (n 259) contre 24/7 −0,184 % (n 261) ; week-end −0,05 / −0,08 (n 26 / 33).
- **Écart croisé entre pools** (table vs aero-new de la même action, 9 actions) : les deux pools restent à ±0,05–0,12 % (p5/p95),
  moins que l'aller-retour ; marge 0,25 % : n 12 seulement (+0,09 ± 0,29) ; marge 0 : −0,130 % (n 463). **Pas une référence utile.**
- **Autres pools des 17 restantes** (GT, toutes les pools par jeton) : la seule pool USDC profonde est l'aero-new (105 k–1 M $) ;
  les autres sont des v4 USDC de 9–60 k$ à 3–8 % de frais, une v3 1 %, ou des paires contre des mèmes. Aucune ne peut servir de
  référence honnête. **Pour ces 17 : toujours aucun avantage mesuré, ne pas ouvrir de position.**

## 6. Règle combinée (seuils choisis sur H1, lus sur H2)

Grille : décision 10 / 60 / 300 s × marge 0 / 0,1 / 0,25 / 0,5 × sortie −0,1 / 0 / +0,1 × durée 30 min / 24 h × week-end oui/non
(144 combinaisons, lecture 8 s, exécution 4 s).
- A : 141 combinaisons avec n ≥ 50 sur H1 : **0 positive sur H1, 0 sur H2.**
- B : 138 : **3 positives sur H1** (toutes « 300 s, marge 0,5, 24 h », n 55–57, +0,04 à +0,08 %) ; sur H2 : −0,031, −0,054 et
  **+0,028** (n 76). Une sur 138, dans le bruit, et la même combinaison est négative sur A.

**Rien à déployer.** La seule règle « déterministe » défendable par la mesure est : *ne pas ouvrir de position*.

## 7. Agent simulé et règles de l'étude 1 sur les vrais prix

Un agent, 100 $, 10 $ par achat, sorties d'abord, au plus un achat par décision, net d'aller-retour et de gas :

| Fenêtre | Écart, horaire | Écart, chaque minute (app) | Écart, 10 s | aero-new, 1 min | Acheter-garder 10 × 10 $ |
|---|---|---|---|---|---|
| A (23,5 j) | 97,34 $ (131 trades) | **71,41 $** (1 531, 22,5 % gagnants, 20,38 $ d'aller-retour + 6,74 $ de gas) | 56,48 $ | 90,20 $ (9 pools, sans MSTR) | 89,37 $ |
| B (17,1 j) | 99,80 $ (115) | **77,26 $** (1 306, 25,8 %, 18,05 $ + 5,75 $) | 60,67 $ | 80,90 $ (10 pools) | 90,74 $ |

Règles horaires de l'étude 1, vrais prix, sorties +3/−3/24 h (`mom.mjs`) :

| Règle | A | B |
|---|---|---|
| témoin (n'importe quelle heure) | −0,672 % (n 275) | −0,522 % (n 219) |
| **momentum d'aujourd'hui** (ch1 > 1, ch24 > 0) | **−0,889 %** (n 53) | **−1,410 %** (n 52) |
| achat après −1 % en 1 h | −0,982 % (n 100) | −1,131 % (n 92) |

Le momentum qui passe les vrais ordres fait pire que le témoin sur les deux fenêtres (erreur-type ~0,4–0,45 : l'écart au témoin
n'est pas significatif, la perte l'est).

## 8. Ce qui ferait échouer en direct n'importe quelle règle de ce type (mesuré)

1. **Le feed est en retard sur la pool**, pas l'inverse (+0,47 % de pool avant un round haussier) : la référence n'anticipe rien.
2. **Les robots ferment l'écart** : 29,7 % des écarts fermés en ≤ 60 s, médiane 93 s en séance ; ce qui reste est surtout un feed
   pas encore à jour.
3. **Le coût domine** : aller-retour 10–29 bps à 10 $ sur les pools table + gas 4,4 bps à 10 $ ; il grimpe vite avec la taille
   (NVDA 206 bps à 100 $).
4. **La donnée de backtest** : un prix tiers (GT) a fabriqué +0,40 %/trade. Toute étude future doit partir des logs `Swap` on-chain.

## 9. Ratés et limites, à côté de ce qui est prouvé

- ✅ Prouvé : erreur de GT (21 pools, 4 000–35 000 minutes chacune) ; perte de la règle sur vrais prix (2 fenêtres, 10 actions,
  2 moitiés, 7 semaines) ; feed en retard ; tailles ; 3 feeds de plus.
- ❌ **ANTc non lu on-chain** (requête trop lourde : relancée, pas finie avant ce rapport) ; ANTc seulement sur GT. MSTR aero-new
  arrivé après les §§ 2, 4, 5, 6 (pools table, non concernés) : inclus dans § 3 et § 7 (B ; pas dans la colonne aero-new de A en § 7).
- ❌ INTC/CRCL en fenêtre A : prix de pool aberrants avant leur liquidité (écarts de +40 %, voire 1e40 : pool pas amorcée) — seule B est lue.
- ❌ Segment 04/11 12:00 → 06/11 00:00 exclu (horodatage interpolé non linéaire au passage à 0,2 s/bloc).
- ❌ Un seul régime (baissier : acheter-garder −10,6 % sur A, −9,3 % sur B) ; une règle « long seulement » y est désavantagée, mais le
  gain **brut** de l'écart est ≈ 0 indépendamment de la tendance.
- ❌ Coûts : photo du 22/11 (10 $) et devis d'un samedi (tailles) appliqués à tout l'historique ; gas = médiane de 20 swaps.
- ❌ Fermeture d'un écart mesurée au premier swap à écart ≥ 0 ; un round de feed qui la ferme sans swap est compté au swap suivant.
- ❌ La cause de l'erreur de GT n'est pas expliquée.
- ⚠️ À corriger côté app (je n'y touche pas) : les commentaires de `REF_GAP` dans `agent-bloc.js` citent les chiffres GT de l'étude 1
  (+0,47 / +0,34, « +0,60 % sur 6 week-ends ») ; ils ne tiennent pas sur les vrais prix. `SHADOW_ONLY` doit rester `true`.

## 10. Fichiers (scratchpad `edge2\`)

`fetch-swaps.mjs` (logs Swap → `swaps/`), `fetch-cl2.mjs`, `fetch-cl-new.mjs` (+ `cl-new-meta.json`), `fetch-gtm.mjs` (→ `gtm/`,
`gt-token-pools.json`), `cb-all.mjs` (→ `cb-all.json`), `quote-size.mjs` (→ `size.json`), `gas-probe.mjs` (→ `gas.json`),
`clib.mjs` + `canalyze.mjs` (moteur on-chain), `mlib.mjs` + `analyze.mjs` (moteur GT minute, pour montrer l'artefact),
`feed-lead.mjs`, `mom.mjs`, `gt-vs-chain.mjs`, `gt-noise.mjs`, `gt-lag.mjs`, `check-price.mjs` ; sorties `out-A-oct.txt`,
`out-B-nov.txt`, `out-feed-lead.txt`, `out-mom.txt`, `out-gt-vs-chain.txt`, `out-gt-noise.txt`, `out-gt-minute.txt`.
Rejouer : `FROM=2026-11-06T00:00:00Z node canalyze.mjs` et `FROM=2026-10-12T00:00:00Z TO=2026-11-04T12:00:00Z node canalyze.mjs`.
