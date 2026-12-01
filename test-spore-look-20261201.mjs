/* spore-look.js, the pure parts (2026-12-01, Phil: "faces and DNA strips look almost the same", "I can't see it bought its stocks",
 *   "after Hatch we don't know what is happening", "Next: does nothing"): the face a DNA draws, a child's mix, the named genes, the stock
 *   tiles, the next thing to do, the live hatch steps.
 *   NE PROUVE PAS: the drawing itself (SVG, CSS: seen in a browser, scratch/spore-faces.html), nor the wallet flows of spore-page.js. */
import { genome } from './spore.js';
import { dnaBytes, lookOf, givenBy, coloursOf, geneCards, genesOf, dnaTag, stockTiles, progress, hatchSteps, families,
  EYES, BROWS, MOUTHS, CHEEKS, MARKS, CRESTS, SPOTS, GENE_KEYS } from './spore-look.js';
let ok = 0, ko = 0;
const t = (n, c, d = '') => { if (c) { ok++; console.log('  ok  ' + n); } else { ko++; console.log('KO  ' + n + ' ' + d); } };
const J = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? String(v) : v));
const hex = (n) => '0x' + BigInt(n).toString(16).padStart(64, '0');
const adr = (b) => '0x' + b.repeat(20);
/* sample DNAs: fixed numbers, spread over the 256 bits (not a real Spore's) */
const D1 = 7n ** 90n, D2 = 11n ** 73n, D3 = 13n ** 68n, D4 = 3n ** 160n;
const spore = (a, dna, o = {}) => ({ address: adr(a), owners: [adr('ee')], revealed: true, dna: hex(dna), genome: genome(dna), temperament: 1, picks: [1, 2, 3], grown: 3,
  principal: '13500000', cash: '0', vaults: [], ...o });
const A = spore('a1', D1), B = spore('b2', D2);

/* (A) a face is a pure function of the DNA */
const la = lookOf(A), lb = lookOf(B);
t('the same DNA draws the same face, call after call', J(lookOf(A)) === J(la) && J(lookOf({ ...A })) === J(la));
t('every trait is inside its list', [la, lb, lookOf(spore('c3', D3)), lookOf(spore('d4', D4))].every((l) => l.hue >= 0 && l.hue < 360 && Number.isInteger(l.hue) && l.shade >= 0 && l.shade < 3
  && l.eyes < EYES.length && l.eyeSize < 3 && l.gap < 3 && l.brows < BROWS.length && l.mouth < MOUTHS.length && l.cheeks < CHEEKS.length && l.mark < MARKS.length
  && l.crest < CRESTS.length && l.spots < SPOTS.length && l.spotAt < 4 && l.mark2 === null && l.from === null), J([la, lb]));
const TRAITS = ['hue', 'shade', 'accent', 'eyes', 'eyeSize', 'gap', 'brows', 'mouth', 'cheeks', 'mark', 'markV', 'crest', 'spots', 'spotAt'];
const diff = (x, y) => TRAITS.filter((k) => x[k] !== y[k]);
t('two sample DNAs differ on several traits at once (' + diff(la, lb).join(', ') + ')', diff(la, lb).length >= 5, J([la, lb]));
{ /* over 200 DNAs made by a fixed rule: how many DISTINCT faces, and how far apart two of them are */
  const looks = Array.from({ length: 200 }, (_, i) => lookOf(spore('a1', (D1 * BigInt(2 * i + 1) + D2 * BigInt(i * i + 3)) % (1n << 256n))));
  const distinct = new Set(looks.map((l) => TRAITS.map((k) => l[k]).join('.'))).size;
  let least = 99, sum = 0, n = 0; for (let i = 0; i < looks.length; i++) for (let j = i + 1; j < looks.length; j++) { const d = diff(looks[i], looks[j]).length; least = Math.min(least, d); sum += d; n++; }
  t('200 DNAs draw 200 distinct faces (' + distinct + '); two of them differ on ' + (sum / n).toFixed(1) + ' traits of ' + TRAITS.length + ' on average, never fewer than ' + least, distinct === 200 && least >= 3, distinct + ' / ' + least);
  for (const [k, n2] of [['eyes', EYES.length], ['brows', BROWS.length], ['mouth', MOUTHS.length], ['cheeks', CHEEKS.length], ['crest', CRESTS.length], ['spots', SPOTS.length]])
    t('every kind of ' + k + ' is drawn by some DNA (' + n2 + ')', new Set(looks.map((l) => l[k])).size === n2);
}
t('the face never changes while it trades: a genome drifted by its results draws the same face', J(lookOf({ ...A, genome: genome(D1, 1.3) })) === J(la) && J(lookOf({ ...A, genome: genome(D1, 0.7) })) === J(la));
t('the mark is its strongest taste', (() => { const g = A.genome.tastes, best = MARKS.reduce((m, k) => (g[k] > g[m] ? k : m), MARKS[0]); return MARKS[la.mark] === best; })());
t('an egg (DNA not read) has no face', lookOf({ ...A, revealed: false }) === null && dnaBytes({ ...A, revealed: false }) === null);
t('without the raw DNA, the genome alone still draws ONE face, and another genome another', (() => { const x = lookOf({ ...A, dna: null }), y = lookOf({ ...B, dna: null });
  return !!x && J(x) === J(lookOf({ ...A, dna: null, genome: genome(D1, 1.25) })) && diff(x, y).length >= 3; })());
t('colours: three shades of ITS hue and an accent', (() => { const c = coloursOf(la); return ['top', 'front', 'side'].every((k) => c[k].startsWith('hsl(' + la.hue + ' ')) && /^hsl\(\d+ /.test(c.accent) && c.accent !== c.top; })());

/* (B) a child wears both parents */
const P = spore('b1', D2), Q = spore('a9', D3); /* Q has the lower address: it is the first parent */
const K = spore('cc', D4, { owners: [P.address, Q.address] });
const by = new Map([P, Q, K].map((s) => [s.address, s]));
const lp = lookOf(P, by), lq = lookOf(Q, by), lk = lookOf(K, by);
const PQ = [lq, lp], own = lookOf(K), hd = (x, y) => Math.min((x - y + 360) % 360, (y - x + 360) % 360);
t('child: the eyes (and their spacing) of one parent, the mouth of the OTHER: both always show', lk.from.eyes !== lk.from.mouth && lk.eyes === PQ[lk.from.eyes].eyes && lk.gap === PQ[lk.from.eyes].gap && lk.mouth === PQ[lk.from.mouth].mouth, J(lk));
t('child: the side mark of one parent, the mark of the other on its top', lk.from.mark !== lk.from.mark2 && lk.mark === PQ[lk.from.mark].mark && lk.mark2 === PQ[lk.from.mark2].mark);
t('child: the crest of one parent, the shade of the other; brows and cheeks each from a parent', lk.from.crest !== lk.from.shade && PQ[lk.from.crest].crest === lk.crest && PQ[lk.from.shade].shade === lk.shade && PQ[lk.from.brows].brows === lk.brows && PQ[lk.from.cheeks].cheeks === lk.cheeks);
t('child: its colour lies between theirs, the short way round the wheel', Math.abs(hd(lk.hue, lq.hue) + hd(lk.hue, lp.hue) - hd(lq.hue, lp.hue)) <= 1 && hd(lk.hue, lq.hue) > 0 && hd(lk.hue, lp.hue) > 0, [lq.hue, lp.hue, lk.hue].join(' '));
t('child: its spots, the size of its eyes and its accent are its own (from its own DNA)', lk.spots === own.spots && lk.spotAt === own.spotAt && lk.eyeSize === own.eyeSize && lk.accent === own.accent && lk.from.spots === 'own');
{ /* 40 children of the same two parents: every one is made of its parents' traits, and they are not all twins */
  const kids = Array.from({ length: 40 }, (_, i) => { const c = spore('cc', (D4 * BigInt(2 * i + 1) + D1 * BigInt(i + 5)) % (1n << 256n), { owners: [P.address, Q.address] }); return lookOf(c, new Map([P, Q, c].map((s) => [s.address, s]))); });
  const inh = ['eyes', 'gap', 'mouth', 'brows', 'cheeks', 'crest', 'shade', 'mark'];
  t('40 children of the same parents: each inherited trait comes from a parent, and eyes / mouth always come from different parents', kids.every((l) => inh.every((k) => l[k] === lq[k] || l[k] === lp[k]) && l.from.eyes !== l.from.mouth && [lq.mark, lp.mark].includes(l.mark2)));
  const faces = new Set(kids.map((l) => TRAITS.concat('mark2').map((k) => l[k]).join('.'))).size, mixes = new Set(kids.map((l) => inh.map((k) => l[k]).join('.'))).size;
  t('40 children of the same parents: ' + faces + ' distinct faces, ' + mixes + ' distinct mixes of the parents (brothers are not twins)', faces >= 30 && mixes >= 8, faces + ' / ' + mixes);
  t('each parent gives something that is said under it (givenBy)', kids.every((l) => { const g = givenBy(l); return /eyes|mouth/.test(g[0]) && /eyes|mouth/.test(g[1]) && !(g[0].includes('eyes') && g[1].includes('eyes')); }) && givenBy(la).join('') === '');
}
t('one parent read: its eyes and its mark, the rest its own', (() => { const l = lookOf(K, new Map([Q, K].map((s) => [s.address, s]))), own = lookOf(K); return l.eyes === lq.eyes && l.mark === lq.mark && l.mouth === own.mouth && l.mark2 === own.mark; })());
t('a hatched Spore (its owner is a wallet) wears its own DNA; a loop of owners ends', J(lookOf(P, by)) === J(lookOf(P)) && !!lookOf({ ...P, owners: [P.address, Q.address] }, new Map([[P.address, { ...P, owners: [Q.address] }], [Q.address, { ...Q, owners: [P.address] }]])));
t('families: the child and its two parents, lower address first', (() => { const f = families([P, Q, K]); return f.length === 1 && f[0].child === K && f[0].parents[0] === Q && f[0].parents[1] === P; })());

/* (C) the genes, named */
const ca = geneCards(A);
t('16 genes, in the order spore.js reads the DNA, each = its 2 bytes / 65535', ca.length === 16 && ca.every((c, i) => c.key === GENE_KEYS[i] && c.value === Number((D1 >> BigInt(240 - 16 * i)) & 0xffffn) / 65535));
t('genesOf() = those values', J(genesOf(A)) === J(ca.map((c) => c.value)));
t('each gene says what it means for THIS Spore, from its genome (sell loss, take profit, patience, mood)', ca[0].text === 'sells a falling stock at −' + A.genome.sellLossPct + ' %' && ca[1].text === 'takes its gain at +' + A.genome.takeProfitPct + ' %'
  && ca[3].text === 'rests ' + A.genome.patienceRounds + ' rounds before re-entering' && /the mood$/.test(ca[9].text) && /^\d+ \/ 100$/.test(ca[15].text) && ca.every((c) => c.label && !/undefined|NaN/.test(c.text)), J(ca.map((c) => c.text)));
t('two DNAs: two different strips', genesOf(A).filter((v, i) => Math.abs(v - genesOf(B)[i]) > 0.02).length >= 12);
t('no DNA given: the 12 genes that do not drift, still named; an egg has none', geneCards({ ...A, dna: null }).length === 12 && geneCards({ ...A, revealed: false }).length === 0 && geneCards({ ...A, dna: hex(0n), genome: null }).length === 0);
t('its DNA tag is copied from the two ends of its DNA', dnaTag(A) === A.dna.slice(2, 6) + '…' + A.dna.slice(-4) && dnaTag({ ...A, dna: null }) === null);

/* (D) its stocks as tiles */
const V = (status, value, usdc, priced = true) => ({ address: adr('f0'), status, priced, value: String(value), usdc: String(usdc) });
const S = spore('a1', D1, { cash: '400000', vaults: [V(1, 4_000_000, 1_000_000), V(1, 2_500_000, 2_500_000), V(3, 1_200_000, 1_200_000)] });
const st = stockTiles(S);
t('bought: value - usdc is in the stock, usdc is its cash', st.tiles[0].state === 'bought' && st.tiles[0].stock === 3_000_000n && st.tiles[0].cash === 1_000_000n);
t('cash only: waiting to buy; a stopped vault says stopped', st.tiles[1].state === 'waiting' && st.tiles[1].stock === 0n && st.tiles[2].state === 'stopped');
t('totals: in stocks 3.00, cash in vaults 4.70, pot 0.40, total 8.10 (= the value the card shows)', st.stock === 3_000_000n && st.cash === 4_700_000n && st.pot === 400_000n && st.total === 8_100_000n, J(st));
t('a vault not opened yet: growing', (() => { const x = stockTiles({ ...S, grown: 1, vaults: [S.vaults[0]] }); return x.tiles.length === 3 && x.tiles[1].state === 'growing' && x.tiles[2].state === 'growing' && x.total === 4_400_000n; })());
t('dust (under 0.01 USDC of stock) is not "bought"; a price not read counts its cash only; a paused vault says paused', stockTiles({ ...S, vaults: [V(1, 1_005_000, 1_000_000)] }).tiles[0].state === 'waiting'
  && stockTiles({ ...S, vaults: [V(1, 0, 700_000, false)] }).tiles[0].cash === 700_000n && stockTiles({ ...S, vaults: [V(1, 0, 700_000, false)] }).tiles[0].priced === false && stockTiles({ ...S, vaults: [V(2, 500_000, 500_000)] }).tiles[0].state === 'paused');
t('a braked Spore: every tile stopped', stockTiles({ ...S, cash: '0', vaults: [V(1, 0, 0), V(1, 0, 0), V(1, 0, 0)] }, { stopped: true }).tiles.every((x) => x.state === 'stopped'));

/* (E) the next thing to do */
const pr = (o, opt = { bets: true }) => progress({ ...S, ...o }, opt);
t('DNA not read / vaults growing: it works by itself (wait), and says what is happening', pr({ revealed: false }).act === 'wait' && pr({ revealed: false }).why.length > 20 && pr({ grown: 1 }).act === 'wait' && /1 of 3/.test(pr({ grown: 1 }).next));
t('grown, bets off: the next thing is Start', pr({}).act === 'start' && pr({}).next === 'Next: press Start (one signature).' && pr({}).steps[pr({}).now].key === 'bets');
const playing = { betAdmitted: true, betPerBet: '100000', solo: { perBet: '1300000', perDay: '3900000' } };
t('bets on, pot short, spare USDC in its vaults: it fills its pot by itself (wait)', pr({ ...playing, cash: '0' }).act === 'wait' && /fills its bet pot/.test(pr({ ...playing, cash: '0' }).next));
t('bets on, pot short and its running vaults hold too little: the next thing is Add', (() => { const p = pr({ ...playing, cash: '0', vaults: [V(1, 3_000_000, 20_000), V(3, 900_000, 900_000)] }); return p.act === 'add' && /Add 5 USDC/.test(p.next) && /0\.10/.test(p.next); })());
t('pot pays a bet: playing, nothing to do', pr({ ...playing, cash: '100000' }).act === 'none' && pr({ ...playing, cash: '100000' }).steps.at(-1).state === 'now');
t('asleep or stopped: nothing to press', pr({ asleep: true }).act === 'none' && /^Asleep/.test(pr({ asleep: true }).next) && progress(S, { bets: true, stopped: true }).act === 'none' && /^Stopped/.test(progress(S, { bets: true, stopped: true }).next));
t('a factory without bets: Alive, nothing to press', pr({}, { bets: false }).act === 'none' && pr({}, { bets: false }).steps.at(-1).key === 'alive');

/* (F) the live steps of a hatch */
const now = (h) => h.steps[h.now].key;
t('wallet asked: step 1 is the current one, nothing done', (() => { const h = hatchSteps('sign'); return now(h) === 'sign' && h.steps.every((s, i) => s.state === (i === 0 ? 'now' : 'todo')) && h.title === 'Confirm in your wallet'; })());
t('sent: the wallet step is done, waiting for Base', now(hatchSteps('sent')) === 'hatched' && hatchSteps('sent').steps[0].state === 'done');
t('hatched, not listed yet / not revealed: reading its DNA', now(hatchSteps('mined', null)) === 'dna' && now(hatchSteps('mined', { ...S, revealed: false, grown: 0 })) === 'dna');
t('revealed: growing its stock vaults, 1 of 3 then 2 of 3', (() => { const h1 = hatchSteps('mined', { ...S, grown: 1 }), h2 = hatchSteps('mined', { ...S, grown: 2 }); return now(h1) === 'vaults' && /1 of 3/.test(h1.steps[3].label) && /2 of 3/.test(h2.title) && !h1.ready; })());
t('3 of 3: ready, press Start (a factory without bets: alive)', (() => { const h = hatchSteps('mined', S, { bets: true }); return h.ready && now(h) === 'ready' && h.steps[4].label === 'Ready: press Start' && hatchSteps('mined', S).steps[4].label === 'Alive'; })());
t('a Spore read before the hatch is mined never ticks a step', now(hatchSteps('sign', S)) === 'sign' && now(hatchSteps('sent', S)) === 'hatched'
  && hatchSteps('sign', S).steps.slice(1).every((s) => s.state === 'todo') && hatchSteps('sent', S).steps.slice(2).every((s) => s.state === 'todo') && !hatchSteps('sent', S).ready);

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
