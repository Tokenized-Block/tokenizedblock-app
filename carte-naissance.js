// carte-naissance.js — CREATE-ONE-PATH (game343): Grok's v5.3 card. ONE component, painted from etat-naissance.js's answer only,
// used on Create (#cTipApercu) and on the block page (#bOne). 3 steps, each signature done / next / waiting; one Continue button whose
// two lines name the step and "Signature 1 of M · <signature>". The card never decides anything and never builds a call: Continue
// hands back to the caller, which runs the existing flow for that step (each of its calls simulated before the wallet opens).
// DOM built with textContent only (no innerHTML of read values).
// 2026-11-19: step 4 "Lock TBLOCK" (optional, read from the chain by the same reader). Its button hands back to the caller (onLock),
// which opens the app's existing lock card; the card itself still builds no call.
import { libelleContinue, LOCK_DIT } from './etat-naissance.js';
import { displayShort } from './frais-creation.js'; /* the one shortener: a fee wallet address is never displayed */

const court = (a) => (/^0x[0-9a-fA-F]{40}$/.test(String(a)) ? displayShort(a) : '');
const STAT = { FAIT: 'DONE', SUIVANT: 'NEXT', ATTENTE: 'WAITING' };
const SOUS = {
  1: 'Only if this wallet lacks it · no app fee',
  2: 'Part of your $5 Instant Birth, $5 in all', /* 2026-11-19 (Grok live test): the price the Create card says, not the old ETH + deposit line */
  3: 'The rest of your $5, in TBLOCK, to the holders vault',
  4: 'Optional · never blocks your birth',
};
/** whole TBLOCK of a raw amount (18 decimals), rounded down, with thousands commas */
const virgules = (n) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const tb = (raw) => virgules(BigInt(raw) / 10n ** 18n);
/** a minimum is rounded UP, so "at least" stays true in whole TBLOCK */
const tbHaut = (raw) => virgules((BigInt(raw) + 10n ** 18n - 1n) / 10n ** 18n);
/** step 4's pill and its one line of state, from the reader's e.lock (etatEtapeLock; amounts as bigint or decimal strings) */
export function etatLockTexte(lk) {
  const k = lk && lk.cle;
  if (k === 'fait') return { pill: 'DONE', ligne: 'Read on the chain: ' + tb(lk.actif) + ' TBLOCK locked, at least the hearts minimum (' + tbHaut(lk.min) + ' TBLOCK).' };
  if (k === 'sous_min') return { pill: 'WAITING', ligne: 'Read on the chain: ' + (BigInt(lk.actif) > 0n ? tb(lk.actif) + ' TBLOCK locked, under the hearts minimum of ' : 'nothing locked yet; the hearts minimum is ') + tbHaut(lk.min) + ' TBLOCK.' };
  if (k === 'non_lu') return { pill: 'NOT READ', ligne: 'Your lock or the hearts minimum was not read just now: this step is not judged.' };
  return { pill: 'WAITING', ligne: 'Connect your wallet: this step then reads your lock on the chain.' };
}
function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
/* step 4: what the lock gives (LOCK_DIT, nothing more), its state, and — while not done — its signatures and the one button */
function etape4(e, { onLock, lockOuvert }) {
  const lt = etatLockTexte(e.lock);
  const box = el('div', 'cnEtape cnOptionnel cn' + e.statut);
  box.dataset.etape = '4';
  const tete = el('div', 'cnTete');
  tete.append(el('span', 'cnNum', e.statut === 'FAIT' ? '✓' : '4'));
  const t = el('div', 'cnNom'); t.append(el('b', null, '4 · ' + e.nom)); t.append(el('small', null, SOUS[4]));
  tete.append(t, el('span', 'cnPill', lt.pill));
  box.append(tete);
  box.append(el('div', 'cnFait', lt.ligne));
  const ul = el('ul', 'cnLockDit'); for (const x of LOCK_DIT) ul.append(el('li', null, x)); box.append(ul);
  if (e.statut !== 'FAIT') {
    for (const s of e.signatures) {
      const l = el('div', 'cnSig cnATTENTE');
      l.append(el('span', 'cnPuce', ''));
      const d = el('div', 'cnSigTxt'); d.append(el('b', null, s.nom)); d.append(el('small', null, (court(s.to) ? court(s.to) + ' · ' : '') + s.raison));
      l.append(d); box.append(l);
    }
    if (onLock) {
      const b = el('button', 'bouton sec cnLockBtn', lockOuvert ? 'Hide the lock' : '🔒 Lock TBLOCK now'); b.type = 'button'; b.id = 'cnLockBtn';
      b.addEventListener('click', () => onLock(b));
      box.append(b);
    }
  }
  return box;
}

/**
 * peindreCarteNaissance(hote, r, { titre, onContinue, occupe })
 *  r        : the reader's answer (or { etat:'NON_MESURE' })
 *  occupe   : { secondes, essai } while Base nodes are busy (Continue greyed, band shown)
 */
export function peindreCarteNaissance(hote, r, { titre = 'Your birth, in one card — $5 in all, TBLOCK first', onContinue = null, occupe = null, bouton = null, onLock = null, lockOuvert = false } = {}) {
  if (!hote) return;
  const carte = el('div', 'cnCarte');
  const tout = r && r.etat === 'LU' && r.restantes === 0;
  carte.append(el('div', 'cnTitre', tout ? 'Born · market open · vault paid' : titre));
  carte.append(el('p', 'cnLead', r && r.apercu ? 'Connect your wallet: this card then reads the chain and shows exactly what is left. Up to 10 signatures without batching (e.g. Rabby), each named; you can stop and come back.'
    : tout ? 'Nothing left to sign. Every step below was read on the chain just now.'
    : 'Three steps, then an optional lock. One Continue button. ' + (r && r.etat === 'LU' ? r.restantes + ' signature' + (r.restantes > 1 ? 's' : '') + ' left' : 'Up to 10 signatures')
      + ' without batching (e.g. Rabby), each named. The app reads the chain before every step, so you can stop and come back: this card picks up where you are.'));
  if (occupe || !r || r.etat !== 'LU') {
    const b = el('div', 'cnOccupe');
    b.append(el('b', null, 'Base nodes are busy' + (occupe && occupe.secondes ? ' — retrying in ' + occupe.secondes + ' s' : ' — retrying')));
    b.append(el('span', null, ' The chain did not answer. Everything already signed is safe on-chain; nothing is lost.' + (occupe && occupe.essai ? ' Attempt ' + occupe.essai + '.' : '')));
    carte.append(b);
  }
  if (r && r.etat === 'LU') {
    for (const e of r.etapes) {
      if (e.optionnel) { carte.append(etape4(e, { onLock, lockOuvert })); continue; }
      const box = el('div', 'cnEtape cn' + e.statut);
      const tete = el('div', 'cnTete');
      tete.append(el('span', 'cnNum', e.statut === 'FAIT' ? '✓' : String(e.n)));
      const t = el('div', 'cnNom'); t.append(el('b', null, e.n + ' · ' + e.nom)); t.append(el('small', null, SOUS[e.n] || ''));
      tete.append(t);
      tete.append(el('span', 'cnPill', STAT[e.statut] + (e.statut === 'FAIT' ? '' : ' · ' + e.faites + '/' + e.signatures.length)));
      box.append(tete);
      if (e.statut === 'FAIT') box.append(el('div', 'cnFait', '› ' + e.signatures.length + ' signature' + (e.signatures.length > 1 ? 's' : '') + ' done — read on the chain'));
      else for (const s of e.signatures) {
        const l = el('div', 'cnSig cn' + s.statut);
        l.append(el('span', 'cnPuce', s.statut === 'FAIT' ? '✓' : s.statut === 'SUIVANT' ? (s.expire ? '↻' : '→') : ''));
        const d = el('div', 'cnSigTxt');
        d.append(el('b', null, s.nom));
        d.append(el('small', null, court(s.to) + (s.nonLu ? ' · not read yet' : '')));
        if (s.statut === 'SUIVANT') d.append(el('em', null, s.expire ? 'Permit expired — sign it again; nothing else is repeated.' : s.raison));
        l.append(d);
        l.append(el('span', 'cnEtat', STAT[s.statut]));
        box.append(l);
      }
      carte.append(box);
    }
  }
  const lib = occupe ? { l1: 'Waiting for Base nodes…', l2: 'Continue comes back by itself' } : r && r.apercu ? { l1: '', l2: '' } : libelleContinue(r);
  let btn;
  if (bouton) {
    /* Create: the page's own #cCreer (its flow, its label) is MOVED into the card — one button, never two; the signature line under it */
    carte.append(bouton);
    if (lib.l2) carte.append(el('small', 'cnSousBouton', lib.l2));
    btn = bouton;
  } else {
    btn = el('button', 'bouton cnContinue'); btn.type = 'button';
    btn.append(el('b', null, lib.l1)); if (lib.l2) btn.append(el('small', null, lib.l2));
    btn.disabled = !!occupe || !r || r.etat !== 'LU' || (!r.prochaine && r.restantes !== 0);
    if (onContinue) btn.addEventListener('click', () => onContinue(r));
    carte.append(btn);
  }
  carte.append(el('p', 'cnPied', 'Your progress is read from the chain, not from this page: closing it loses nothing.'));
  hote.replaceChildren(carte);
  hote.hidden = false;
  return btn;
}
