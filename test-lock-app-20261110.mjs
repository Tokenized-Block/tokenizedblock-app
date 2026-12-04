/* test-lock-app-20261110.mjs — game349 wiring of TBlockLock in the page (Phil 2026-11-10: "propose the lock right after Create"; holder stage
 *   = locked >= 7 days). Reads the REAL files. NE PROUVE PAS: the rendering, nor a lock on mainnet (not deployed: every lock UI stays hidden;
 *   the calls themselves are proved on a fork by banc-lock-fork-20261110.mjs, the helpers by test-lock-20261110.mjs). */
import { readFileSync } from 'node:fs';
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const APP = lire('app.html'), SRV = lire('serveur-web.js'), DEP = lire('deployer-lock.html'), LD = lire('lock-deploiement.js');
let ok = 0, ko = 0;
const t = (m, c) => { if (c) ok++; else { ko++; console.log('KO', m); } };
const corps = (sig) => { const i = APP.indexOf(sig); const m = /\n\}\n/.exec(APP.slice(i)); return i < 0 || !m ? '' : APP.slice(i, i + m.index + 2); };
const P = corps('async function peindreLock(');

t('page imports lock.js', /import \* as LK from '\.\/lock\.js';/.test(APP));
t('server SERVES lock.js, lock-deploiement.js and deployer-lock.html', /'lock\.js', 'lock-deploiement\.js', 'deployer-lock\.html'/.test(SRV));
t('game352: the frozen data carries the VERIFIED address (verifier 6/6)', /adresse: '0xec46b02bb1f3a58ce37c023f8668f2207bc2b0aa',/.test(LD));
t('every lock UI hidden while LK.LOCK is null', /if \(!hote \|\| !LK\.LOCK\) \{ if \(hote\) hote\.hidden = true; return; \}/.test(P));
t('game357: Create offers the lock once the market is open (no step-2 signature left), not only after all 10', /if \(LK\.LOCK && lu && r\.ne && !\(r\.prochaine && r\.prochaine\.etape === 2\)\) \{/.test(APP));
/* 2026-12-04: the points line (peindrePointsWallet) now sits between the hearts and the lock; any painter order, the lock is painted */
t('the Wallet vault card paints the lock', /void peindreCoeursWallet\(\);(?: void \w+\(\);)* void peindreLock\(\$\('#wLock'\)\);|void peindreLock\(\$\('#wLock'\)\);\n/.test(APP) && /id="wLock" hidden/.test(APP));
t('the lock is built by lock.js (exact approve + lock), never by hand', /LK\.lockBatch\(\{ amount: montant, jours, maintenantSec:/.test(P) && !/approve\(/.test(P.replace(/approve \+ lock/g, '')));
t('checked before the wallet opens', /const chk = LK\.lockCheck\(\{ balance: bal, amount: montant \}\);\n\s+if \(!chk\.ok\)/.test(P));
t('a way back, in two steps (7-day period): request / cancel / take back, the ONE action etatLock chooses',
  /demander: \{[^\n]*LK\.requestWithdrawCall\(\)/.test(P) && /annuler: \{[^\n]*LK\.cancelWithdrawCall\(\)/.test(P) && /retirer: \{[^\n]*LK\.withdrawCall\(\)/.test(P)
  && /const s = e\.action \? SORTIES\[e\.action\] : null;/.test(P));
t('the exit reads the request and its date', /LK\.VIEW\.requestedAtOf\(moi\)/.test(P) && /LK\.VIEW\.withdrawableAtOf\(moi\)/.test(P) && /LK\.etatLock\(\{ locked, active, unlockAt, requestedAt, withdrawableAt,/.test(P));
t('deploy page states the withdrawal period', /D\.retraitSecondes \/ 86400 \+ ' days later/.test(DEP));
t('gates read activeLockedOf (SEC-001)', /LK\.VIEW\.activeLockedOf\(moi\)/.test(P));
t('says never to send TBLOCK to the lock directly (review SEC-003)', /Never send TBLOCK to the lock address yourself/.test(P));
/* game356: the duration is the pill chosen (jours), the pills come from lock.js */
t('durations from lock.js (+ 60 days while the monthly lock rewards are live)', /* 2026-12-04: and NOT once the monthly rewards are retired (MENSUEL_RETIRE) */ /const durees = EP\.REWARDS && !MENSUEL_RETIRE \? \[\.\.\.new Set\(\[\.\.\.LK\.DUREES_JOURS, EP\.MOIS_MIN_JOURS\]\)\]\.sort\(\(x, y\) => x - y\) : LK\.DUREES_JOURS;/.test(P) && /for \(const j of durees\)/.test(P)); /* 2026-11-12 */
t('deploy page checks the sha256 before its button opens', /const ok = \(await sha256Hex\(D\.creation\)\) === D\.sha256Creation;/.test(DEP) && /\$\('#d1'\)\.disabled = !\(chain === 8453 && ok && !D\.adresse\);/.test(DEP));
t('deploy page sends exactly the frozen data', /params: \[\{ from: acct, data: D\.creation \}\]/.test(DEP));
/* 2026-12-04: the stamp's DATE moves with every build: any date, game number >= 349 */
const st = APP.match(/\d{8}-game\d+/g) || [];
t('stamp game349 or later, both equal', st.length === 2 && st[0] === st[1] && Number(st[0].slice(13)) >= 349);
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
