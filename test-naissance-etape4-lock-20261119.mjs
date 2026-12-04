// test-naissance-etape4-lock-20261119.mjs — step 4 of the birth card, "Lock TBLOCK" (owner 2026-11-19: the separate "Lock TBLOCK now"
// becomes step 4). A fake node plays each state through the ONE reader (etat-naissance.js), and the card (carte-naissance.js) is painted
// on a tiny fake DOM.
// Proves: step 4 is OPTIONAL — it is never the next signature, never counted in M, the Continue button and "step k of 3" ignore it, and a
//   birth with everything else done reads Done whatever the lock; it is DONE only when activeLockedOf >= Hearts.minHold (and > 0);
//   under the minimum it is offered; no wallet -> "connect"; the lock or the minimum not read -> "NOT READ", never DONE, and the rest of
//   the card still reads; no lock contract -> no step 4. The card says the 4 true things, shows the button only while not done, rounds
//   the minimum UP, and hands the click back to the caller (onLock). Then mutants of both modules, each one must turn a check red.
// Does NOT prove: a real lock (the fork check in the task report does), the look of the card (a browser does).
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { selecteur, poolId } from './pool.js';
import { JEUX_COURT } from './v3-live.js';

const W = '0x' + '11'.repeat(20), B = '0xb2' + '00'.repeat(18) + 'ab', E18 = 10n ** 18n, NOW = 1_800_000_000;
const LOCKA = '0x' + '4c'.repeat(20), HEARTSA = '0x' + '4e'.repeat(20);
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const S = (sig) => '0x' + selecteur(sig).replace(/^0x/, '');
const OFFRE = 10n ** 27n;

/* the same fake chain as test-etat-naissance-20261110.mjs, plus the lock (activeLockedOf) and the hearts (minHold) */
function noeud(N, s, { panne = null } = {}) {
  return async (m, p) => {
    if (panne && panne(m, p)) throw new Error('HTTP 429');
    if (m === 'eth_getCode') return s.code ? '0x6000' : '0x';
    const to = String(p[0].to).toLowerCase(), d = String(p[0].data).toLowerCase();
    const sel = d.slice(0, 10);
    if (to === LOCKA && sel === S('activeLockedOf(address)')) { if (s.actif === 'panne') throw new Error('HTTP 429'); return '0x' + w(s.actif || 0); }
    if (to === HEARTSA && sel === S('minHold()')) { if (s.min === 'panne') throw new Error('execution reverted'); return '0x' + w(s.min || 0); }
    if (to === N.HOOK_7030) {
      if (sel === S('payee(bytes32)')) return '0x' + w(s.payee ? 1 : 0);
      if (sel === S('createurs(bytes32)')) return '0x' + w(s.createur ? BigInt(W) : 0);
      if (sel === S('prixInscrit(bytes32)')) return '0x' + w(0);
    }
    if (to === N.STATE_VIEW) {
      if (sel === S('getSlot0(bytes32)')) return '0x' + w(s.sqrt || 0) + w(0) + w(0) + w(0);
      if (sel === S('getLiquidity(bytes32)')) return '0x' + w(s.liq || 0);
      if (sel === S('getTickLiquidity(bytes32,int24)')) return '0x' + w(s.tickLiq || 0) + w(0);
    }
    if (sel === S('balanceOf(address)')) return '0x' + w(to === N.TBLOCK ? s.tbl || 0 : to === N.WTCOIN ? s.wt || 0 : to === B.toLowerCase() ? s.blkBal || 0 : 0);
    if (sel === S('allowance(address,address)')) return '0x' + w(to === N.WTCOIN ? s.wtAllow || 0 : s.blkAllow || 0);
    if (to === N.PERMIT2 && sel === S('allowance(address,address,address)')) {
      const tok = '0x' + d.slice(10 + 64 + 24, 10 + 128);
      const [a, e] = tok === N.WTCOIN ? (s.wtP2 || [0, 0]) : (s.blkP2 || [0, 0]);
      return '0x' + w(a) + w(e) + w(0);
    }
    return '0x' + w(0);
  };
}
/* the views the server passes (lock.js VIEW.activeLockedOf, economie-pack.js VIEW.minHold), on the fake addresses */
const pad = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
const LOCK_VUE = { activeLockedOf: (a) => ({ to: LOCKA, data: S('activeLockedOf(address)') + pad(a) }), minHold: () => ({ to: HEARTSA, data: S('minHold()') }) };

/* a tiny DOM: enough for carte-naissance.js (createElement, append, textContent, replaceChildren, click listeners) */
function faireDom() {
  const mk = (tag) => {
    const n = { tag, className: '', id: '', type: '', hidden: false, disabled: false, dataset: {}, enfants: [], ecoute: {}, _t: null,
      append(...xs) { for (const x of xs) this.enfants.push(typeof x === 'string' ? { texte: x } : x); },
      replaceChildren(...xs) { this.enfants = []; this.append(...xs); },
      addEventListener(k, f) { (this.ecoute[k] = this.ecoute[k] || []).push(f); },
      click() { for (const f of this.ecoute.click || []) f(); },
      get textContent() { return this._t != null && !this.enfants.length ? this._t : this.enfants.map((e) => (e.texte != null ? e.texte : e.textContent)).join(''); },
      set textContent(v) { this._t = String(v); this.enfants = []; },
    };
    return n;
  };
  return { createElement: mk };
}
const tous = (n, f, acc = []) => { if (n && n.tag) { if (f(n)) acc.push(n); for (const e of n.enfants) tous(e, f, acc); } return acc; };

/* every check, on the modules given (the real ones, or a mutant) */
async function verifier(N, C) {
  let ok = 0, ko = 0; const rouges = [];
  const t = (n, c, x = '') => { if (c) ok++; else { ko++; rouges.push(n + (x ? ' :: ' + x : '')); } };
  const lire = (s, opts = {}) => N.lireEtatNaissance({ rpc: noeud(N, s, opts), compte: 'compte' in opts ? opts.compte : W, bloc: B, partTblock: 500000n * E18,
    coffrePaye: 'coffre' in opts ? opts.coffre : false, maintenantSec: NOW, lock: 'lock' in opts ? opts.lock : LOCK_VUE });
  const e4 = (r) => (r && r.etapes ? r.etapes.find((e) => e.n === 4) : undefined);
  const MIN = 3_000_000n * E18;

  /* the pure rule */
  t('rule: no wallet -> connect state, not done', N.etatEtapeLock({ compte: null, actif: MIN, min: MIN }).cle === 'sans_portefeuille' && N.etatEtapeLock({}).statut !== 'FAIT');
  t('rule: under the minimum -> offered', N.etatEtapeLock({ compte: W, actif: MIN - 1n, min: MIN }).statut === 'OPTION');
  t('rule: at the minimum -> done', N.etatEtapeLock({ compte: W, actif: MIN, min: MIN }).statut === 'FAIT');
  t('rule: above the minimum -> done', N.etatEtapeLock({ compte: W, actif: MIN + 1n, min: MIN }).statut === 'FAIT');
  t('rule: minimum not read -> not read, never done', N.etatEtapeLock({ compte: W, actif: MIN, min: null }).cle === 'non_lu' && N.etatEtapeLock({ compte: W, actif: MIN, min: null }).nonLu === true);
  t('rule: lock not read -> not read', N.etatEtapeLock({ compte: W, actif: null, min: MIN }).cle === 'non_lu');
  t('rule: nothing locked is never done, even with a zero minimum', N.etatEtapeLock({ compte: W, actif: 0n, min: 0n }).statut === 'OPTION');

  /* the reader: fresh wallet (step 1 next), lock under, at, above the minimum, and not read */
  const base = await lire({}, { lock: null });
  t('no lock contract: no step 4, the 3 steps as before', base.etat === 'LU' && base.etapes.length === 3 && !e4(base), JSON.stringify(base.etapes && base.etapes.map((e) => e.n)));
  let r = await lire({ actif: MIN - 1n, min: MIN });
  t('under: step 4 present, offered, optional', r.etat === 'LU' && e4(r) && e4(r).statut === 'OPTION' && e4(r).optionnel === true && e4(r).lock.cle === 'sous_min');
  t('under: next and M unchanged by step 4', r.prochaine.cle === base.prochaine.cle && r.restantes === base.restantes && r.faites === base.faites && r.restantes === 10);
  t('under: the button still says step 1 of 3', N.libelleContinue(r).l1 === N.libelleContinue(base).l1 && N.libelleContinue(r).l2 === 'Signature 1 of 10 · ETH → wtCOIN');
  t('under: none of step 4 is NEXT', e4(r).signatures.every((s) => s.statut !== 'SUIVANT'));
  r = await lire({ actif: MIN, min: MIN });
  t('at the minimum: step 4 DONE, read from the chain', e4(r).statut === 'FAIT' && e4(r).lock.actif === MIN && e4(r).lock.min === MIN && e4(r).signatures.every((s) => s.statut === 'FAIT'));
  t('at the minimum: still not counted in faites / M', r.faites === base.faites && r.restantes === base.restantes);
  r = await lire({ actif: MIN * 2n, min: MIN });
  t('above the minimum: DONE', e4(r).statut === 'FAIT');
  r = await lire({ actif: MIN * 2n, min: 'panne' });
  t('minimum not read: NOT READ, never DONE, the rest of the card read', r.etat === 'LU' && e4(r).lock.cle === 'non_lu' && e4(r).statut !== 'FAIT' && r.prochaine && r.prochaine.cle === 'buy1');
  r = await lire({ actif: MIN * 2n }, { lock: { activeLockedOf: LOCK_VUE.activeLockedOf, minHold: null } });
  t('no hearts contract: minimum not read', e4(r).lock.cle === 'non_lu');
  r = await lire({ actif: 'panne', min: MIN });
  t('lock not read: NOT READ', r.etat === 'LU' && e4(r).lock.cle === 'non_lu');
  t('step 4 names the lock contract it reads', e4(r).signatures[1].to === LOCKA);
  /* everything else done, lock under the minimum: Done — the lock never blocks the birth */
  const fini = { tbl: 0, code: true, blkBal: OFFRE, blkAllow: OFFRE, blkP2: [OFFRE, NOW + 600], payee: true, createur: true, sqrt: 1n << 96n, tickLiq: 5, actif: 0, min: MIN };
  r = await lire(fini, { coffre: true });
  t('all 3 done, no lock: Done, nothing next', r.restantes === 0 && r.prochaine === null && N.libelleContinue(r).l1 === 'Done — see it on the map' && e4(r).statut === 'OPTION');
  r = await lire({ ...fini, actif: 'panne' }, { coffre: true });
  t('all 3 done, lock not read: still Done', r.restantes === 0 && N.libelleContinue(r).l1 === 'Done — see it on the map');
  /* no wallet: the whole reader asks for one (the card preview then shows step 4 in its connect state) */
  r = await lire({}, { compte: null });
  t('no wallet: the reader answers NON_MESURE, no step', r.etat === 'NON_MESURE');

  /* the card */
  globalThis.document = faireDom();
  const peindre = async (s, opts = {}, carteOpts = {}) => { const hote = document.createElement('div'); const rr = opts.r || await lire(s, opts); C.peindreCarteNaissance(hote, rr, carteOpts); return { hote, rr }; };
  let clics = 0;
  let { hote } = await peindre({ actif: MIN - 1n, min: MIN + E18 / 2n }, {}, { onLock: () => { clics++; } });
  let box = tous(hote, (n) => n.dataset && n.dataset.etape === '4')[0];
  const txt = box ? box.textContent : '';
  t('card: step 4 drawn, titled', !!box && txt.includes('4 · Lock TBLOCK') && txt.includes('Optional · never blocks your birth'), txt.slice(0, 200));
  t('card: the 4 true things, word for word', N.LOCK_DIT.length === 4 && N.LOCK_DIT.every((x) => txt.includes(x)) && txt.includes('hearts ♥ ask for') && txt.includes('holders vault (' + JEUX_COURT + ')') /* 2026-11-19: JEUX_COURT with V3 live; 2026-12-04: read from v3-live.js, never retyped */ && txt.includes('7 days minimum') && txt.includes('no owner: only you take it back'));
  t('card: under the minimum -> WAITING (same pill as steps 1-3), the minimum rounded up', txt.includes('WAITING') && txt.includes('2,999,999 TBLOCK locked, under the hearts minimum of 3,000,001 TBLOCK'), txt);
  const btn = tous(hote, (n) => n.tag === 'button' && n.id === 'cnLockBtn')[0];
  t('card: one lock button, handing the click back', !!btn && btn.textContent === '🔒 Lock TBLOCK now' && (btn.click(), clics === 1));
  t('card: the lock does not change the lead count', hote.textContent.includes('10 signatures left') && hote.textContent.includes('Three steps, then an optional lock.'));
  ({ hote } = await peindre({ actif: MIN, min: MIN }, {}, { onLock: () => {} }));
  box = tous(hote, (n) => n.dataset && n.dataset.etape === '4')[0];
  t('card: at the minimum -> DONE, no button', box.textContent.includes('DONE') && box.textContent.includes('3,000,000 TBLOCK locked, at least the hearts minimum (3,000,000 TBLOCK)') && !tous(box, (n) => n.tag === 'button').length);
  ({ hote } = await peindre({ actif: MIN, min: 'panne' }, {}, { onLock: () => {} }));
  box = tous(hote, (n) => n.dataset && n.dataset.etape === '4')[0];
  t('card: minimum not read -> NOT READ, never DONE', box.textContent.includes('NOT READ') && !box.textContent.includes('DONE'));
  /* the JSON the server sends (bigints as strings) paints the same */
  const rj = JSON.parse(JSON.stringify(await lire({ actif: MIN, min: MIN }), (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
  ({ hote } = await peindre(null, { r: rj }, {}));
  box = tous(hote, (n) => n.dataset && n.dataset.etape === '4')[0];
  t('card: from the server JSON (strings) -> same DONE line', box.textContent.includes('3,000,000 TBLOCK locked, at least the hearts minimum (3,000,000 TBLOCK)'));
  /* the no-wallet preview, as app.html builds it */
  const apercu = N.modeleEtapes(null).filter((e) => !e.optionnel).map((e) => ({ ...e, statut: 'ATTENTE', faites: 0, signatures: e.signatures.map((s) => ({ ...s, statut: 'ATTENTE' })) }));
  apercu.push(N.etapeLock(N.etatEtapeLock({ compte: null }), LOCKA));
  ({ hote } = await peindre(null, { r: { etat: 'LU', apercu: true, etapes: apercu, prochaine: null, restantes: 10, faites: 0 } }, { onLock: () => {} }));
  box = tous(hote, (n) => n.dataset && n.dataset.etape === '4')[0];
  t('card: no wallet -> connect line, OPTIONAL, button offered', box.textContent.includes('Connect your wallet: this step then reads your lock on the chain.') && box.textContent.includes('WAITING') && tous(box, (n) => n.tag === 'button').length === 1);
  t('card: without onLock, no button (nothing invented)', await (async () => { const { hote: h } = await peindre({ actif: 0, min: MIN }); return !tous(h, (n) => n.id === 'cnLockBtn').length; })());
  t('card: the chain rule line stays', hote.textContent.includes('Your progress is read from the chain, not from this page: closing it loses nothing.'));
  return { ok, ko, rouges };
}

const N = await import('./etat-naissance.js');
const C = await import('./carte-naissance.js');
const vrai = await verifier(N, C);
for (const x of vrai.rouges) console.log('RED', x);

/* mutants: a copy of the module next to it (its relative imports resolve), loaded, checked, removed. A copy that does not load is NOT a kill. */
const MUT = [
  ['etat-naissance.js', 'if (actif > 0n && actif >= min) return', 'if (actif >= min) return', 'zero lock counts'],
  ['etat-naissance.js', 'if (actif > 0n && actif >= min) return', 'if (actif > 0n && actif > min) return', 'equal is not enough'],
  ['etat-naissance.js', "if (typeof actif !== 'bigint' || typeof min !== 'bigint') return", "if (typeof actif !== 'bigint') return", 'minimum not read ignored'],
  ['etat-naissance.js', 'if (v && v.to) min = mot(await call(v.to, v.data), 0); } catch (_) { min = null; }', 'if (v && v.to) min = mot(await call(v.to, v.data), 0); } catch (_) { min = 0n; }', 'unread minimum = 0'],
  ['etat-naissance.js', "if (lock && typeof lock.activeLockedOf === 'function') {", 'if (false) {', 'step 4 never read'],
  ['etat-naissance.js', "return { n: 4, nom: m.nom, optionnel: true,", "return { n: 4, nom: m.nom, optionnel: false,", 'step 4 not optional'],
  ['etat-naissance.js', "if (!ADR.test(String(compte || ''))) return { cle: 'sans_portefeuille'", "if (false) return { cle: 'sans_portefeuille'", 'no-wallet state lost'],
  ['carte-naissance.js', "if (e.statut !== 'FAIT') {\n    for (const s of e.signatures) {", 'if (true) {\n    for (const s of e.signatures) {', 'button when done'],
  ['carte-naissance.js', "if (k === 'non_lu') return { pill: 'NOT READ',", "if (k === 'non_lu') return { pill: 'DONE',", 'not read shown done'],
  ['carte-naissance.js', "the hearts minimum is ') + tbHaut(lk.min)", "the hearts minimum is ') + tb(lk.min)", 'minimum rounded down'],
  ['carte-naissance.js', 'const ul = el(\'ul\', \'cnLockDit\'); for (const x of LOCK_DIT) ul.append(el(\'li\', null, x)); box.append(ul);', '', 'the 4 truths dropped'],
  ['carte-naissance.js', "b.addEventListener('click', () => onLock(b));", '', 'button does nothing'],
];
let tues = 0, invalides = 0;
for (const [fic, de, vers, nom] of MUT) {
  const src = readFileSync(new URL('./' + fic, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  if (!src.includes(de)) { invalides++; console.log('MUTANT NOT APPLIED', nom); continue; }
  const tmp = fic.replace('.js', '.mutant-tmp.js');
  writeFileSync(new URL('./' + tmp, import.meta.url), src.replace(de, () => vers));
  let M = null;
  try { M = await import('./' + tmp + '?' + Math.random()); } catch (e) { invalides++; console.log('MUTANT DID NOT LOAD', nom, String(e && e.message).slice(0, 100)); }
  try {
    /* a mutant of the reader is painted by the real card fed by it; a mutant of the card reads with the real reader.
     * A check that THROWS on the mutant is a red check (the real modules pass every check without throwing). */
    if (M) { let res; try { res = fic === 'etat-naissance.js' ? await verifier(M, C) : await verifier(N, M); } catch (e) { res = { ko: 1 }; }
      if (res.ko > 0) tues++; else console.log('MUTANT SURVIVED', nom); }
  }
  finally { try { unlinkSync(new URL('./' + tmp, import.meta.url)); } catch (_) { /* gone */ } }
}
console.log('MUTANTS: ' + tues + '/' + MUT.length + ' killed' + (invalides ? ', ' + invalides + ' invalid' : ''));
const vert = vrai.ko === 0 && tues === MUT.length && invalides === 0;
console.log(vert ? 'GREEN' : 'RED', vrai.ok + '/' + (vrai.ok + vrai.ko));
process.exit(vert ? 0 : 1);
