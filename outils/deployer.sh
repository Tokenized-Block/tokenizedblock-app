#!/bin/bash
# outils/deployer.sh — deploie l ARBRE LOCAL de ce depot sur Railway (UN envoi) et attend que /sante montre le tampon attendu.
# Usage (Windows : Git Bash, PAS le bash de WSL ou le CLI railway ne repond pas) :
#     "D:\PROG\Git\bin\bash.exe" outils/deployer.sh 20261127-game701        (le tampon est deja dans app.html : attribut ET <code>)
#     ... outils/deployer.sh 20261127-game701 --verifier                     (tout controler, ne rien envoyer)
#
# 2026-11-27 (Phil : « fix deployer.sh so it works ») : le script tombait sur le bash de WSL (C:\Windows\system32\bash.exe), ou
#   `railway` est le lanceur npm de Windows et ne repond rien ; et il pouvait renvoyer jusqu a 4 fois. Maintenant :
#   - il verifie que le CLI railway REPOND et que le service lie est tokenized-block, sinon il dit d utiliser Git Bash ;
#   - tampon au format YYYYMMDD-gameNNN, present dans app.html (attribut ET <code>) ;
#   - refus si un fichier SUIVI est modifie (railway up envoie l arbre local, pas le commit) ;
#   - refus si /sante sert deja ce tampon (deja deploye) ou si un deploiement est en cours (BUILDING / DEPLOYING / INITIALIZING) ;
#   - UN SEUL envoi. « operation timed out » n est PAS un echec : l envoi peut etre passe, on LIT /sante (jusqu a 10 min) sans renvoyer.
# Apres : lire /sante.sondes (naissance, marche, echange, cerveau = PRET ; 45 s apres le redemarrage, puis toutes les 10 min).
BUILD="$1"; MODE="$2"
cd "$(dirname "$0")/.." || exit 2
[ -n "$BUILD" ] || { echo "usage : bash outils/deployer.sh <tampon YYYYMMDD-gameNNN> [--verifier]"; exit 2; }
echo "$BUILD" | grep -Eq '^[0-9]{8}-game[0-9]+$' || { echo "tampon $BUILD : format attendu YYYYMMDD-gameNNN"; exit 2; }
grep -q "data-build=\"$BUILD\"" app.html || { echo "le tampon $BUILD n est pas dans app.html (attribut data-build)"; exit 2; }
grep -q "<code>$BUILD</code>" app.html || { echo "le tampon $BUILD n est pas affiche dans app.html (<code>)"; exit 2; }
railway --version > /dev/null 2>&1 || { echo "le CLI railway ne repond pas dans ce shell (bash de WSL ?) : lancer avec Git Bash, \"D:\\PROG\\Git\\bin\\bash.exe\" outils/deployer.sh $BUILD"; exit 4; }
railway status 2>&1 | grep -q "Service: tokenized-block" || { echo "ce dossier n est pas lie au service tokenized-block (railway status)"; exit 4; }
git diff --quiet HEAD -- || { echo "des fichiers suivis sont modifies : committer ou stasher d abord (railway up envoie l arbre local)"; git status --short | grep -v '^??' | head -10; exit 5; }
lire() { curl -s -m 20 -H "x-ms-monitor: 1" https://tokenizedblock.space/sante | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.parse(s).build)}catch(e){console.log('')}})"; }
B=$(lire)
[ "$B" = "$BUILD" ] && { echo "DEJA SERVI : $B (rien envoye)"; exit 0; }
EN_COURS=$(railway deployment list --service tokenized-block 2>&1 | head -4 | grep -E "BUILDING|DEPLOYING|INITIALIZING|QUEUED")
[ -n "$EN_COURS" ] && { echo "un deploiement est deja en cours, rien envoye :"; echo "$EN_COURS"; exit 6; }
node vendor-xmtp.mjs > /dev/null 2>&1 || { echo "vendor-xmtp a echoue"; exit 3; }
git diff --quiet HEAD -- || { echo "vendor-xmtp a modifie un fichier suivi : rien envoye"; exit 5; }
echo "en ligne : $B -> envoi de $BUILD ($(git rev-parse --short HEAD))"
[ "$MODE" = "--verifier" ] && { echo "VERIFIE : tout est pret, rien envoye (--verifier)"; exit 0; }
SORTIE=$(railway up --no-gitignore --detach --service tokenized-block 2>&1); CODE=$?
echo "$SORTIE" | tail -2
if [ $CODE -ne 0 ] || echo "$SORTIE" | grep -q -i -E "timed out|error|Caused by"; then
  echo "le CLI dit que l envoi a rate (code $CODE) : ce n est pas un echec tant que /sante n est pas lu. AUCUN renvoi automatique."
fi
for i in $(seq 1 60); do
  sleep 10
  B=$(lire)
  if [ "$B" = "$BUILD" ]; then echo "SERVI : $B (~$((i*10)) s)"; exit 0; fi
done
echo "pas servi apres 600 s (vu : $B). NE PAS renvoyer sans lire : railway deployment list --service tokenized-block"
exit 1