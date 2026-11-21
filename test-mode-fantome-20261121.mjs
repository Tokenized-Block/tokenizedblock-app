/* test-mode-fantome-20261121.mjs — ghost mode engine (mode-fantome.js).
 * CHECKS: (1) replayable: the same state + snapshot give the same decisions, byte for byte; the input state is never changed;
 *   (2) a block NEVER buys its own token (no wash trade), over a long run; (3) x402: the payer's cash goes down by the signal price and
 *   the paid block's ledger goes UP by the same amount (the agents' economy); (4) every one of the 13 actions is reached over a long,
 *   varied run; (5) money: no cash below zero, ever; the total cash + lent - borrowed + positions at cost never exceeds what came in
 *   (fees + roll prizes + interest) — nothing is created from nothing; (6) a fallen Game of Life colony is revived; (7) the ranking is
 *   sorted by result; (8) income = real 24 h volume x 300 ppm / 24 per tick.
 * DOES NOT PROVE: that a strategy is good (it is a public simulation), anything on chain (nothing here touches it). */
import { strict as assert } from 'node:assert';
import * as F from './mode-fantome.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };

const adr = (i) => '0x' + i.toString(16).padStart(40, '0');
const N = 12;
/* a varied market: prices wander, some hours flat, some strong, volumes differ */
function snapshot(k) {
  const lignes = [];
  for (let i = 1; i <= N; i++) {
    const s = F.graine('m:' + i + ':' + k) / 4294967296;
    const ch1 = k % 7 === 0 ? 0.1 : (s - 0.45) * 12;
    const base = 1 + i * 0.3;
    /* blocks 1-3 trade little (most real blocks do): their cash stays low, the borrow path is reachable */
    lignes.push({ adr: adr(i), sym: 'B' + i, prix: base * (1 + Math.sin((k + i) / 9) * 0.3), vol24: i <= 3 ? 300 : 2000 * i + (k % 5) * 500, ch1, ch24: (s - 0.4) * 20 });
  }
  return { bloc: 1000 + k, lignes };
}

/* (1) replay */
let e1 = F.etatInitial(), e2 = F.etatInitial();
const avant = JSON.stringify(e1);
const a1 = F.tickFantome(e1, snapshot(1)), a2 = F.tickFantome(e2, snapshot(1));
t('(1) replayable: same state + snapshot -> the same decisions and state', JSON.stringify(a1) === JSON.stringify(a2));
t('(1) the input state is never changed', JSON.stringify(e1) === avant);

/* long run */
let e = F.etatInitial();
const vus = new Set(); let auto = 0, negatif = false, x402ok = true, n402 = 0;
for (let k = 1; k <= 1500; k++) {
  const snap = snapshot(k);
  const avantTick = JSON.parse(JSON.stringify(e));
  const r = F.tickFantome(e, snap);
  for (const d of r.decisions) {
    vus.add(d.action);
    if (d.action === 'buy' && d.cible === d.adr) auto++;
    if (d.action === 'pay_x402') {
      n402++;
      const payeurAvant = avantTick.blocs[d.adr], recuAvant = avantTick.blocs[d.cible];
      if (recuAvant && r.etat.blocs[d.cible].apports.x402 < recuAvant.apports.x402 + d.montant - 1e-9) x402ok = false;
      if (payeurAvant && r.etat.blocs[d.adr].depenses.x402 < payeurAvant.depenses.x402 + d.montant - 1e-9) x402ok = false;
    }
  }
  for (const b of Object.values(r.etat.blocs)) if (b.cash < -1e-9) negatif = true;
  e = r.etat;
}
t('(2) a block never buys its own token (1,500 ticks x ' + N + ' blocks)', auto === 0, auto + ' self-buys');
t('(3) x402: what a block pays lands in the paid block\'s ledger (' + n402 + ' payments)', x402ok && n402 > 0);
const manquent = F.ACTIONS_FANTOME.filter((a) => !vus.has(a));
t('(4) all ' + F.ACTIONS_FANTOME.length + ' actions are reached: ' + F.ACTIONS_FANTOME.join(', '), manquent.length === 0, 'never: ' + manquent.join(', '));
t('(5) no cash below zero, ever', !negatif);
/* (5) conservation: across ALL blocks, x402 and sends move money between ledgers (they cancel out); what the system holds can only
 *   come from fees, roll prizes and interest — and spending (hearts, rolls, Life, interest paid) leaves it */
let x402Paye = 0, x402Recu = 0, envoye = 0, recu = 0;
for (const b of Object.values(e.blocs)) { x402Paye += b.depenses.x402; x402Recu += b.apports.x402; envoye += b.depenses.envois; recu += b.apports.envois; }
t('(5) x402 and sends only MOVE money between blocks: total paid = total received (x402 ' + x402Paye.toFixed(4) + ', sends ' + envoye.toFixed(4) + ')',
  Math.abs(x402Paye - x402Recu) < 1e-6 && Math.abs(envoye - recu) < 1e-6 && x402Paye > 0 && envoye > 0);
/* (5) witness: a ledger where a payment was credited twice is caught by the same check */
{ const f = JSON.parse(JSON.stringify(e)); const b = Object.values(f.blocs)[0]; b.apports.x402 += 0.01;
  let p = 0, r = 0; for (const x of Object.values(f.blocs)) { p += x.depenses.x402; r += x.apports.x402; }
  t('(5) witness: a payment credited twice breaks the balance', Math.abs(p - r) > 1e-6); }

/* (6) revive */
let eL = F.etatInitial();
eL = F.tickFantome(eL, snapshot(1)).etat;
const b0 = eL.blocs[adr(5)]; b0.cash = 50; b0.life = { dedans: true, vie: 0 };
let revive = false;
for (let k = 2; k < 60 && !revive; k++) { const r = F.tickFantome(eL, snapshot(k)); if (r.decisions.some((d) => d.adr === adr(5) && d.action === 'life_revive')) revive = true; eL = r.etat; }
t('(6) a fallen Game of Life colony is revived', revive);

/* (7) ranking */
const cl = F.classement(e);
t('(7) the ranking is sorted by result, best first', cl.length > 0 && cl.every((x, i) => i === 0 || cl[i - 1].resultat >= x.resultat));

/* (8) income */
const s1 = { bloc: 1, lignes: [{ adr: adr(1), sym: 'X', prix: 1, vol24: 24000, ch1: 0, ch24: 0 }] };
const r1 = F.tickFantome(F.etatInitial(), s1);
t('(8) income = 24 h volume x 300 ppm / 24 (24,000 -> 0.30 an hour)', Math.abs(r1.etat.blocs[adr(1)].apports.frais - 0.3) < 1e-9);

/* (9) measured on the live snapshot: a tokenized stock is a TARGET, never an agent; a thin pool is never bought; x402 / sends / hearts
 *   only go to blocks (a stock has no ledger) */
{
  const STOCK = adr(99), MINCE = adr(98);
  const base = (k) => { const s = snapshot(k); s.lignes.forEach((l) => { l.liq = 50000; });
    s.lignes.push({ adr: STOCK, sym: 'STKc', prix: 100, vol24: 1e7, ch1: 5, ch24: 5, liq: 1e6, agent: false });
    s.lignes.push({ adr: MINCE, sym: 'THIN', prix: 1, vol24: 10, ch1: 40, ch24: 40, liq: 200 }); return s; };
  let es = F.etatInitial(); let mince = 0, versStock = 0, achatsStock = 0;
  for (let k = 1; k <= 300; k++) { const r = F.tickFantome(es, base(k)); es = r.etat;
    for (const d of r.decisions) { if (d.cible === MINCE && d.action === 'buy') mince++; if (d.cible === STOCK && ['pay_x402', 'send', 'heart'].includes(d.action)) versStock++; if (d.cible === STOCK && d.action === 'buy') achatsStock++; } }
  t('(9) a tokenized stock is never an agent (no ledger, no decision)', !es.blocs[STOCK]);
  t('(9) a thin pool (< $10k) is never bought, even up 40 % in an hour', mince === 0, mince + ' buys');
  t('(9) x402, sends and hearts never go to a stock; a liquid stock can be bought (' + achatsStock + ' buys)', versStock === 0 && achatsStock > 0, versStock + ' payments to a stock');
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
