/* test-create-lock-reel-368-20261111.mjs — game368 (Phil 2026-11-11: Create's "open the lock" opened the "?" guide — its lienLearn class made the
 *   global learn handler catch it — "faut ajouter un bouton de lock réel"). AFFIRME on the REAL app.html:
 *   - Create has a real button that opens the SAME lock form as the Wallet (peindreLock) in place, hidden until TBlockLock is deployed;
 *     2026-11-19 (owner): that button is now step 4 of the birth card ("Lock TBLOCK", carte-naissance.js onLock), the separate
 *     #cLockOuvrir is gone, the form container #cLockCarte stays;
 *   - no lienLearn-classed lock link left (the guide never opens from it);
 *   - the Wallet route lands on the lock form itself. Checked in a browser (game368): the click opens the form in Create, the guide stays closed. */
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('./app.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CARTE = readFileSync(new URL('./carte-naissance.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let ok = 0, ko = 0;
const t = (m, c) => { if (c) ok++; else { ko++; console.log('KO', m); } };
t('the lock form container stays in Create; the separate button is gone', !APP.includes('id="cLockOuvrir"') && APP.includes('<div class="wCoeurs" id="cLockCarte" hidden></div>'));
t('step 4 of the card has the real button, handing back to the caller', /if \(onLock\) \{[\s\S]{0,200}'🔒 Lock TBLOCK now'[\s\S]{0,200}addEventListener\('click', \(\) => onLock\(b\)\)/.test(CARTE));
t('no lienLearn lock link left (it opened the guide)', !APP.includes('id="cLockAller"'));
const w0 = APP.indexOf('function ouvrirLockCreate(btn) {');
const fin = /\r?\n\}\r?\n/.exec(APP.slice(w0)); /* end of the block, any line ending */
const w = w0 >= 0 && fin ? APP.slice(w0, w0 + fin.index + fin[0].length) : '';
t('the button paints the SAME lock form (peindreLock) in place', w.includes("const c = $('#cLockCarte'); if (!c) return;") && w.includes('void peindreLock(c);') && !w.includes('ouvrirWalletVault'));
t('shown only when TBlockLock is deployed', w.includes('if (!LK.LOCK) return;') && (APP.match(/onLock: LK\.LOCK \? ouvrirLockCreate : null/g) || []).length === 2);
t('one retry when the shared painter was busy', w.includes("if (!c.hidden && !c.textContent.trim()) { c.dataset.lu = '0'; void peindreLock(c); }"));
t('one lock form at a time: once the offer under the card shows, step 4 goes to it', w.includes("const o = $('#cLockOffre');") && /if \(o && !o\.hidden\) \{[^\n]*scrollIntoView[^\n]*return; \}/.test(w)
  && APP.includes("const c4 = $('#cLockCarte'); if (c4 && !c4.hidden) c4.hidden = true;"));
t('the Wallet route lands on the lock form', APP.includes("const cible = l && !l.hidden && l.offsetParent !== null ? l : (v && !v.hidden ? v : null);"));
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
