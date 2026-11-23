# REPORT — refonte UX de agent.html (mission #5, 2026-11-23)

Worktree : `D:\tmp\wt-grok-ux-agent` (détaché, base 6b11a74d). Rien n'est commité, rien n'est poussé ni déployé. Aucune signature, aucun envoi. Pas de .env lu.
signed:0 sent:0 commits:0

## Ce qui a changé
- **agent.html** (réécrit, mobile d'abord, 375 px, thème sombre) :
  - En-tête : visage, nom, prix live (squelette au chargement), variation du jour, UNE pastille de statut (Not started / Running 24/7 / Running / Paused / Stopped / Sold).
  - Flux en 4 étapes, une carte à la fois, avec progression : 1 Connect → 2 Amount → 3 Your limits → 4 Review & start.
    - Amount : un grand champ USDC, le solde du wallet (lu par eth_call), les puces $10 / $25 / $50 / Max.
    - Limits : 3 champs seulement (−8 / +9 / −11, avec des boutons − et +), la règle « stop ≥ vente + 3, max 20 % » vérifiée en direct, l'erreur à côté de son champ, une seule ligne de résumé. Tout le reste est sous « Advanced ».
    - Review : la phrase calculée depuis les caps signés, le pire cas, la phrase de perte et l'avertissement de redémarrage, UNE case de risque et UN bouton « Start » (même chaîne qu'avant).
  - Tableau de bord une fois lancé : valeur, P&L en $ et en %, position avec le prix moyen payé, prochain contrôle, mini-graphe SVG (prix, prix payé, ligne de vente à perte, ligne de prise de gain), 5 dernières décisions (+ « Show all »). Stop / Pause et Withdraw all toujours visibles ; le reste est sous « More ».
  - Textes obligatoires du vault (SPEC 11.1, P3, P5, P6, P7) : toujours présents. Ils sont en Review ou sous « Details ».
  - Visuel : échelle d'espacements --s1..--s6, une seule couleur d'accent, cibles tactiles de 44 px, anneau de focus.
- **agent-ux.js** (nouveau) :
  - Affichage seulement : il ne signe rien et n'envoie rien. Son seul appel au wallet est un eth_call.
  - Les nœuds sont écrits en textContent ou créés avec createElementNS.
  - La phrase de Review vient de `capsFromPanel`, la même fonction que celle qui signe.
- **agent-page.js / agent-vault-page.js** :
  - Ils peignent le tableau de bord, la pastille et le prix live.
  - `lireVue()` relit la valeur et la position à l'ouverture de la page. C'est une lecture seulement, jamais une décision.
  - Les gardes (checkPlanCalls / refusPlan, P4 / P1, caps, règles signées par le propriétaire) n'ont pas changé.
- **agent-vault.js** : COPY ne change que pour le libellé « Start ». Le contrat n'a pas changé.
- **guide-tour.js** : TOUR_AGENT suit le nouveau parcours (Four steps, Your limits, Start, Your agent…).

## Tests (node ; PC de Phil après synchro, et box)

| Suite | PC | Box |
|---|---|---|
| test-ux-agent-20261123 (nouveau) | **54/54**, mutants tués 16/16 | 54/54 |
| test-agent-page-20261121 | 176/176 | 176/176 |
| test-agent-vault-20261122 | **183/183** | 165/171 |
| test-agent-hold-20261123 | 119/119 | 119/119 |
| test-keeper-hold-20261123 | 90/90 | 90/90 |
| test-guide-tour-20261121 | 133/133 | 133/133 |
| test-autonomous-ui-20261122 | 83 ok, 0 KO | 83 ok, 0 KO |
| test-agent-bloc | 79/79 | 79/79 |
| test-agent-bloc-v2 | 139/139 | 139/139 |
| test-agent-heartbeat | 18/18 | 18/18 |
| test-agents-local | 36/36 | 36/36 |
| test-agent-registry | 110/110 | 110/110 |
| test-skins-tblock | **149 ok, 0 KO** | 125 ok, 1 KO |

- **test-ux-agent-20261123** vérifie :
  - l'ordre des étapes et que seules 3 limites sont visibles par défaut ;
  - la règle des limites face à `checkStrategy`, sur une grille de 6321 cas ;
  - les nombres de la Review face aux mots de `create()` et à la formule de perte du vault, sur une grille de 120 cas ;
  - l'absence des mots interdits et de l'adresse du fee wallet ;
  - la présence des textes obligatoires ;
  - les règles 375 px ;
  - le flux exécuté sur une fausse page.
- **test-agent-vault**, box seulement : les 6 KO sont propres à la box (fichiers SPEC / ABI / deploy absents), comme avant la modification.
- **test-skins-tblock**, box seulement : le KO est le même avant la modification (l'ABI compilée est absente sur la box).

## Captures (box, Chrome headless, faux wallet qui refuse toute signature, serveur mock sur 127.0.0.1:9337 / 9338)
- Après :
  - fichiers `ux-shots/after-{375,desktop}-{0-start,1-connect,2-amount,3-limits,3b-advanced,4-review,5-dashboard}.png` ;
  - 375 px et 1280 px, agent NVDAc en mode navigateur.
- Avant :
  - fichiers `ux-shots/before-{375,desktop}-{0-start,1-connected,5-dashboard}.png` ;
  - page de la base 6b11a74d.
- Copies sur la box : `/workspace/ux-agent-shots/` (20 PNG).
- Vérification dans le texte rendu de chaque capture : 0 mot interdit, 0 adresse de fee wallet, pas de « Fees for Dev », aucun débordement horizontal.

## Non prouvé
- Le vrai `serveur-web.js` n'a pas tourné : les captures utilisent un serveur mock propre à la box, avec des prix et des soldes inventés.
- Le mode 24/7 (vault) n'a pas de capture : ni ses étapes, ni son tableau de bord. Le mock ne sait pas lire un vault. Ce mode n'est testé qu'en node (test-agent-vault, avec un faux wallet).
- Pas de vrai wallet, pas de chaîne, pas de trade, pas de signature. Aucun test sur un vrai téléphone (iOS / Android).
- Le guide tour n'a pas été vu dans un navigateur sur la nouvelle mise en page. Seuls ses cibles et ses textes sont testés.
- Le « pire cas » est une estimation (formule P7), pas une garantie.

## Manques
- La ligne « Why at most +9.5 %: the vault refuses… » s'affiche aussi en mode navigateur, où il n'y a pas de vault.
- Les captures « avant » n'ont pas d'étapes : l'ancienne page n'en avait pas.
