/* spore-look.js, the pure parts (2026-12-01, Phil: "faces and DNA strips look almost the same", "I can't see it bought its stocks",
 *   "after Hatch we don't know what is happening", "Next: does nothing"): the face a DNA draws, a child's mix, the named genes, the stock
 *   tiles, the next thing to do, the live hatch steps. 2026-12-01 (2): the DNA strip as a double helix (helixOf), and Revive on a stopped
 *   Spore (reviveOffer, reviveFlow with a scripted wallet and the REAL planRevive / sendPlan of spore-setup.js).
 *   NE PROUVE PAS: the drawing itself nor that it turns smoothly (SVG, CSS: seen in a browser; here only that the rules exist in
 *   spore.html), nor the wallet flows of spore-page.js beyond Revive (the page's wiring of Revive is read as text, its flow is run).
 *   A real wallet, a real chain: not here (fork: rehearsal-spore-revive-fork-20261201.mjs). */
import { readFileSync } from 'node:fs';
import { genome, SP_SEL } from './spore.js';
import { planRevive, sendPlan, reviveMin, REVIVE_DEFAULT, USDC } from './spore-setup.js';
import { dnaBytes, lookOf, givenBy, coloursOf, geneCards, genesOf, dnaTag, stockTiles, progress, hatchSteps, families,
  helixOf, strandPath, HELIX, reviveOffer, reviveFlow, usdcRaw, REVIVE_LINE,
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

/* (G) the DNA strip is a double helix (2026-12-01, Phil: "the bars do not look like DNA") */
{
  const ha = helixOf(A), hb = helixOf(B);
  t('helix: the same DNA gives the same helix, call after call; a genome drifted by its results does not move its shape', J(helixOf(A)) === J(ha) && J(helixOf({ ...A })) === J(ha)
    && J(helixOf({ ...A, genome: genome(D1, 1.3) }).rungs.map((r) => [r.x, r.theta, r.cos, r.hue, r.width])) === J(ha.rungs.map((r) => [r.x, r.theta, r.cos, r.hue, r.width])) && helixOf({ ...A, genome: genome(D1, 1.3) }).phase === ha.phase);
  const shape = (h) => J([h.turns, h.phase, h.period, h.strands, h.rungs.map((r) => [r.hue, r.width, r.cos])]);
  t('helix: two DNAs give two different helices (rung colours on ' + ha.rungs.filter((r, i) => r.hue !== hb.rungs[i].hue).length + ' of 16, phase ' + ha.phase + ' / ' + hb.phase + ', strands)', shape(ha) !== shape(hb)
    && ha.rungs.filter((r, i) => r.hue !== hb.rungs[i].hue).length >= 12 && ha.phase !== hb.phase && ha.strands[0] !== hb.strands[0], shape(ha) + ' ' + shape(hb));
  t('helix: 16 rungs, one per gene, in the order of the DNA, each named like its gene card', ha.rungs.length === 16 && ha.rungs.every((r, i) => r.key === GENE_KEYS[i] && r.label === ca[i].label && r.text === ca[i].text && r.value === ca[i].value));
  t('helix: a rung is coloured and sized by its gene (hue 10..310, width 2..6), and the families of genes stay apart', ha.rungs.every((r) => r.hue === Math.round(10 + r.value * 300) && Math.abs(r.width - (2 + r.value * 4)) < 0.001)
    && J(ha.rungs.filter((r) => r.gap).map((r) => r.key)) === J(['patience', 'breedHealth', 'tech', 'voiceTone']));
  t('helix: the rungs go left to right inside the strip, wider apart where a family of genes opens', ha.rungs.every((r, i) => r.x >= HELIX.PAD - 0.01 && r.x <= HELIX.W - HELIX.PAD + 0.01 && (i === 0 || r.x > ha.rungs[i - 1].x))
    && Math.abs(ha.rungs[0].x - HELIX.PAD) < 0.01 && Math.abs(ha.rungs[15].x - (HELIX.W - HELIX.PAD)) < 0.01 && (ha.rungs[3].x - ha.rungs[2].x) > (ha.rungs[2].x - ha.rungs[1].x) * 1.3);
  /* a DOUBLE helix: at each rung the two strands are at CY -/+ AMP cos(theta): opposite phases, and the rung spans exactly between them */
  const yAt = (h, which, x) => HELIX.CY + (which ? 1 : -1) * HELIX.AMP * Math.cos(((2 * Math.PI * h.turns) / HELIX.W) * x + h.phase);
  t('helix: two strands in opposite phase, and each rung ends ON the two strands (its cos = their half gap / AMP)', ha.rungs.every((r) => Math.abs(yAt(ha, 0, r.x) + yAt(ha, 1, r.x) - 2 * HELIX.CY) < 1e-9
    && Math.abs((yAt(ha, 1, r.x) - yAt(ha, 0, r.x)) / (2 * HELIX.AMP) - r.cos) < 0.003) && ha.rungs.some((r) => r.cos > 0.5) && ha.rungs.some((r) => r.cos < -0.5));
  const pts = (d) => d.slice(1).split(' L').map((p) => p.split(',').map(Number));
  t('helix: a strand is drawn one wave length past the strip (it slides by lambda and still covers it), and the two paths mirror each other', (() => { const p0 = pts(strandPath(ha, 0)), p1 = pts(strandPath(ha, 1));
    return p0.length === p1.length && p0[0][0] <= 0 && p0.at(-1)[0] >= HELIX.W + ha.lambda && p0.every(([x, y], i) => p1[i][0] === x && Math.abs(y + p1[i][1] - 2 * HELIX.CY) < 0.11 && y >= HELIX.CY - HELIX.AMP - 0.01 && y <= HELIX.CY + HELIX.AMP + 0.01)
      && Math.abs(ha.lambda * ha.turns - HELIX.W) < 0.01; })());
  t('helix: turns 1.5..2.5, a period of 6..10 s: both from the DNA', [ha, hb, helixOf(spore('c3', D3)), helixOf(spore('d4', D4))].every((h) => h.turns >= 1.5 && h.turns <= 2.5 && h.period >= 6 && h.period <= 10 && Number.isInteger(h.period)));
  { const hs = Array.from({ length: 200 }, (_, i) => helixOf(spore('a1', (D1 * BigInt(2 * i + 1) + D2 * BigInt(i * i + 3)) % (1n << 256n))));
    t('helix: 200 DNAs draw 200 distinct helices; every number of turns (5) and every period (5) is drawn by some DNA', new Set(hs.map(shape)).size === 200 && new Set(hs.map((h) => h.turns)).size === 5 && new Set(hs.map((h) => h.period)).size === 5); }
  t('helix: an egg has none; without the raw DNA, 12 rungs', helixOf({ ...A, revealed: false }) === null && helixOf({ ...A, dna: null }).rungs.length === 12);
  /* a child (K, parents Q then P): one strand per parent */
  const hk = helixOf(K, by), hue = (l) => 'hsl(' + l.hue + ' 88% 66%)';
  t('helix, child: strand 0 wears the colour of its first parent, strand 1 of its second; a hatched Spore wears its own and its accent', J(hk.strands) === J([hue(lq), hue(lp)]) && J(hk.from) === J([Q.address, P.address])
    && helixOf(P, by).from === null && J(helixOf(P, by).strands) === J([hue(lp), coloursOf(lp).accent]) && helixOf(K).from === null);
  const gq = genesOf(Q), gp = genesOf(P), gk = genesOf(K);
  t('helix, child: each rung leans to the parent whose gene is the closest (' + hk.rungs.filter((r) => r.near === 0).length + ' to the first, ' + hk.rungs.filter((r) => r.near === 1).length + ' to the second); a hatched Spore leans nowhere',
    hk.rungs.every((r, i) => r.near === (Math.abs(gq[i] - gk[i]) < Math.abs(gp[i] - gk[i]) ? 0 : Math.abs(gp[i] - gk[i]) < Math.abs(gq[i] - gk[i]) ? 1 : null)) && hk.rungs.some((r) => r.near === 0) && hk.rungs.some((r) => r.near === 1)
    && ha.rungs.every((r) => r.near === null) && J(hk.rungs.map((r) => [r.x, r.hue, r.width, r.cos])) === J(helixOf(K).rungs.map((r) => [r.x, r.hue, r.width, r.cos])));
  /* the page: the CSS that turns it, and that stops it */
  const css = readFileSync(new URL('./spore.html', import.meta.url), 'utf8'), look = readFileSync(new URL('./spore-look.js', import.meta.url), 'utf8');
  const rm = [...css.matchAll(/@media \(prefers-reduced-motion:\s*reduce\)\s*\{([^@]*)\}\s*\n/g)].map((m) => m[1]).join('\n');
  t('reduced motion: the CSS stops BOTH animations of the helix (strands and rungs)', /(^|[,{}\s])\.helix \.hxS[^{}]*\{[^}]*animation:none/.test(rm) && /\.helix \.hxT[^{}]*\{[^}]*animation:none/.test(rm), rm.slice(0, 300));
  t('standing still, a rung keeps its own angle: its resting transform is scaleY(--c), set by helix() from the rung\'s cosine', /\.helix \.hxT\{transform:scaleY\(var\(--c\)\)/.test(css) && /setProperty\('--c', String\(r\.cos\)\)/.test(look));
  t('the two animations share one period (--T) and exist: hx-slide by one wave length, hx-turn from 1 to -1 and back', /@keyframes hx-slide\{to\{transform:translateX\(calc\(var\(--lam\) \* -1px\)\)\}\}/.test(css) && /@keyframes hx-turn\{0%,100%\{transform:scaleY\(1\)\}50%\{transform:scaleY\(-1\)\}\}/.test(css)
    && /\.helix \.hxS\{[^}]*animation:hx-slide calc\(var\(--T\) \* 1s\) linear infinite/.test(css) && /\.helix \.hxT\{[^}]*animation:hx-turn calc\(var\(--T\) \* 1s\)/.test(css));
  t('out of the window it is paused (.off), and nothing is animated from JS (no requestAnimationFrame, no timer in spore-look.js)', /\.helix\.off \.hxS,\.helix\.off \.hxT\{animation-play-state:paused\}/.test(css) && /IntersectionObserver/.test(look)
    && !/requestAnimationFrame|setInterval|setTimeout/.test(look));
  t('the old bars are gone from the page (.dna i)', !/\.dna i/.test(css) && !/dna-w/.test(css));
}

/* (H) Revive: offered only on a stopped Spore of the connected wallet, and wired to planRevive / sendPlan of spore-setup.js */
{
  const ME = adr('ee'), OTHER = adr('99');
  const Vz = [V(1, 0, 0), V(1, 0, 0), V(1, 0, 0)];
  const dead = spore('d4', D4, { principal: '0', cash: '0', vaults: Vz });
  t('Revive is offered on a stopped Spore of the connected wallet', reviveOffer(dead, { owner: ME, stopped: true }).show === true && reviveOffer(dead, { owner: ME.toUpperCase().replace('0X', '0x'), stopped: true }).show === true);
  t('not on a living Spore, not without a wallet, not on someone else\'s, not on an egg, not without vaults, not while it still counts money put in',
    reviveOffer(S, { owner: ME, stopped: false }).show === false && reviveOffer(dead, { owner: null, stopped: true }).show === false && reviveOffer(dead, { owner: OTHER, stopped: true }).show === false
    && reviveOffer({ ...dead, revealed: false }, { owner: ME, stopped: true }).show === false && reviveOffer({ ...dead, vaults: [] }, { owner: ME, stopped: true }).show === false
    && reviveOffer({ ...dead, principal: '5' }, { owner: ME, stopped: true }).show === false && reviveOffer(dead, { owner: ME }).show === false);
  t('wherever Revive is offered, planRevive accepts the default amount (the two rules agree)', planRevive(dead, REVIVE_DEFAULT).ok === true && planRevive(S, REVIVE_DEFAULT).ok === false);
  const pv = progress(dead, { bets: true, stopped: true, revive: true });
  t('its Next line points to Revive (a button); without the offer it stays a sentence', pv.act === 'revive' && /^Stopped/.test(pv.next) && /revive it\.$/.test(pv.next) && progress(dead, { bets: true, stopped: true }).act === 'none'
    && progress(S, { bets: true, revive: true }).act === 'start');
  t('the amount typed: "3" -> 3000000, "2.5" -> 2500000, "1,5" -> 1500000; not an amount -> null', usdcRaw('3') === 3000000n && usdcRaw(' 2.5 ') === 2500000n && usdcRaw('1,5') === 1500000n && usdcRaw('0.000001') === 1n
    && [null, '', 'abc', '-3', '1e3', '1.2345678', '3 USDC'].every((x) => usdcRaw(x) === null));
  /* the amounts are those of spore-setup.js as it stands (01/12: 5 USDC by default, at least reviveMin(vaults) = 4.29 for 3 vaults) */
  const DEF = REVIVE_DEFAULT, LEAST = reviveMin(3), txt = (raw) => (Number(raw) / 1e6).toFixed(6), u2 = (raw) => (Number(raw) / 1e6).toFixed(2), MORE = DEF + 1500000n;
  t('the balance selector is balanceOf(address) of spore.js; planRevive accepts its least amount and refuses one unit under (' + u2(LEAST) + ' USDC for 3 vaults, default ' + u2(DEF) + ')', SP_SEL.balanceOf === '0x70a08231'
    && planRevive(dead, LEAST).ok === true && planRevive(dead, LEAST - 1n).ok === false && DEF >= LEAST);
  t('the line under the button is the one asked for', REVIVE_LINE === 'It comes back to life: 70 % goes back into its stocks (at least 1 USDC each), it can have a child. The brake still returns everything.');

  /* a scripted wallet: it records what it is asked; `bal` = its USDC, `batch` = it takes wallet_sendCalls */
  const wallet = ({ bal = 100_000_000n, batch = true, chainOk = true } = {}) => {
    const log = [];
    const eth = async (method, params) => { log.push({ method, params });
      if (method === 'eth_call') { if (bal === null) throw new Error('rpc down'); return hex(bal); }
      if (method === 'wallet_sendCalls') { if (!batch) { const e = new Error('Method not supported'); e.code = 4200; throw e; } return { id: '1' }; }
      if (method === 'eth_sendTransaction') return '0x' + String(log.length).padStart(64, '0');
      if (method === 'eth_getTransactionReceipt') return { status: '0x1' };
      throw new Error('not scripted: ' + method); };
    return { log, eth, onBase: async () => chainOk };
  };
  const fast = (o) => sendPlan({ ...o, sleep: async () => {} });
  const signed = (w) => w.log.filter((x) => x.method === 'wallet_sendCalls' || x.method === 'eth_sendTransaction');
  const run = async (w, text, sp = dead, send = fast) => { try { return { r: await reviveFlow({ eth: w.eth, owner: ME, sp, text, onBase: w.onBase, planRevive, sendPlan: send }) }; } catch (e) { return { e: String(e.message) }; } };
  {
    const w = wallet(), x = await run(w, txt(DEF)), want = planRevive(dead, DEF).calls, asked = signed(w);
    t('Revive ' + u2(DEF) + ': ONE batch is handed to the wallet, and its calls are exactly planRevive(sp, that amount) (approve, topUp, wake, feed x 3, one child)', !!x.r && x.r.amount === DEF && x.r.batched === true && asked.length === 1 && asked[0].method === 'wallet_sendCalls'
      && J(asked[0].params[0].calls) === J(want) && want.length === 7 && asked[0].params[0].from === ME, J(x));
    const balRead = w.log.find((c) => c.method === 'eth_call');
    t('before it: the wallet\'s USDC balance is read (balanceOf(owner) on Base USDC), and nothing is signed before that read', !!balRead && balRead.params[0].to === USDC && balRead.params[0].data === SP_SEL.balanceOf + ME.slice(2).padStart(64, '0')
      && w.log.indexOf(balRead) < w.log.indexOf(asked[0]));
  }
  { const w = wallet(), x = await run(w, txt(MORE)); t('Revive ' + u2(MORE) + ': the amount typed is the amount planned', !!x.r && x.r.amount === MORE && J(signed(w)[0].params[0].calls) === J(planRevive(dead, MORE).calls) && J(planRevive(dead, MORE).calls) !== J(planRevive(dead, DEF).calls)); }
  { const w = wallet({ bal: 500_000n }), x = await run(w, txt(DEF));
    t('a wallet holding 0.50 USDC: refused in a clear sentence, NOTHING sent', !!x.e && /holds 0\.50 USDC/.test(x.e) && x.e.includes('needs ' + u2(DEF) + ' USDC') && /nothing was sent\.$/.test(x.e) && signed(w).length === 0, J(x)); }
  { const w = wallet({ bal: DEF - 1n }), x = await run(w, txt(DEF)); t('a wallet one unit short: refused, nothing sent', !!x.e && /nothing was sent\.$/.test(x.e) && signed(w).length === 0, J(x)); }
  { const w = wallet({ bal: DEF }), x = await run(w, txt(DEF)); t('a wallet holding exactly the amount: sent', !!x.r && signed(w).length === 1); }
  { const w = wallet({ bal: null }), x = await run(w, txt(DEF)); t('a balance that cannot be read: refused, nothing sent', !!x.e && /could not be read: nothing was sent/.test(x.e) && signed(w).length === 0, J(x)); }
  { const w = wallet({ chainOk: false }), x = await run(w, txt(DEF)); t('a wallet not on Base: refused before any read, nothing sent', !!x.e && /Switch your wallet to Base first: nothing was sent\./.test(x.e) && w.log.length === 0, J(x)); }
  for (const bad of ['0', '', 'abc', '-3']) { const w = wallet(), x = await run(w, bad); t('amount "' + bad + '": refused, the wallet is not even asked', !!x.e && /^Type an amount in USDC: nothing was sent\.$/.test(x.e) && w.log.length === 0, J(x)); }
  { const w = wallet(), x = await run(w, txt(LEAST - 1n)); t('one unit under the least amount: refused in the words of planRevive (' + (x.e || '') + '), the wallet is not even asked',
    !!x.e && x.e === 'Not revived: ' + planRevive(dead, LEAST - 1n).why + '. Nothing was sent.' && x.e.includes('at least ' + u2(LEAST) + ' USDC') && w.log.length === 0, J(x)); }
  { const w = wallet(), x = await run(w, txt(LEAST)); t('the least amount itself: sent', !!x.r && x.r.amount === LEAST && signed(w).length === 1, J(x)); }
  { const w = wallet(), x = await run(w, txt(DEF), S); t('a living Spore: planRevive refuses, nothing sent', !!x.e && /not stopped/.test(x.e) && /Nothing was sent\.$/.test(x.e) && w.log.length === 0, J(x)); }
  { const w = wallet({ batch: false }), x = await run(w, txt(DEF)), tx = w.log.filter((c) => c.method === 'eth_sendTransaction'), want = planRevive(dead, DEF).calls;
    t('a wallet without batches: the same 7 calls, one by one, in order', !!x.r && x.r.batched === false && tx.length === 7 && tx.every((c, i) => c.params[0].to === want[i].to && c.params[0].data === want[i].data && c.params[0].from === ME), J(x)); }
  { const w = wallet(), e4001 = Object.assign(new Error('User rejected the request.'), { code: 4001 });
    const x = await reviveFlow({ eth: w.eth, owner: ME, sp: dead, text: txt(DEF), onBase: w.onBase, planRevive, sendPlan: async () => { throw e4001; } }).then(() => null, (e) => e);
    t('declined in the wallet: the wallet\'s own error comes back to the page untouched (the page says "You declined")', x === e4001); }

  /* the page: where the control is, and what it calls */
  const page = readFileSync(new URL('./spore-page.js', import.meta.url), 'utf8');
  const cardSrc = page.slice(page.indexOf('async function card(sp, kids, by)'), page.indexOf('/* v1.4 (Phil 29/11: the Spores replace the agent prediction)'));
  t('page: Revive is built only under reviveOffer(sp, { owner, stopped }) (the page\'s own stopped(sp)), with a wallet', /const off = stopped\(sp\)|, off = stopped\(sp\)/.test(cardSrc) && /const canRevive = !!window\.ethereum && reviveOffer\(sp, \{ owner, stopped: off \}\)\.show;/.test(cardSrc)
    && cardSrc.split('reviveFlow(').length === 2 && cardSrc.indexOf('if (canRevive) {') > 0 && cardSrc.indexOf('if (canRevive) {') < cardSrc.indexOf('reviveFlow('));
  t('page: the button sends reviveFlow with the page\'s wallet, its onBase, and planRevive / sendPlan imported from spore-setup.js',
    /reviveFlow\(\{ eth, owner, sp, text: amt\.value, onBase, planRevive, sendPlan, say: tell \}\)/.test(cardSrc) && /import \{[^}]*\bplanRevive\b[^}]*\bsendPlan\b[^}]*\} from '\.\/spore-setup\.js';/.test(page)
    && /b\.onclick = \(\) => act\(b, sp, 'start', async \(tell\) => \{\s*const res = await reviveFlow/.test(cardSrc));
  t('page: the field starts at REVIVE_DEFAULT, its minimum is reviveMin(its vaults) of spore-setup.js, and the line above it is REVIVE_LINE', /SETUP\.reviveMin\(\(sp\.vaults \|\| \[\]\)\.length\)/.test(cardSrc) && /amt\.min = String\(least\)/.test(cardSrc)
    && /amt\.value = reviveAmt\.get\(me\) \|\| String\(Number\(REVIVE_DEFAULT\) \/ 1e6\)/.test(cardSrc) && /el\('p', REVIVE_LINE, 'note'\)/.test(cardSrc) && /import \* as SETUP from '\.\/spore-setup\.js'/.test(page));
  t('page: Start is not offered on a stopped card (it is the else of Revive, and needs !off)', /\} else if \(owner && V14 && window\.ethereum && !off\) \{\s*const plan = planStart\(/.test(cardSrc) && cardSrc.split('planStart(').length === 2);
  t('page: the Next line of a stopped Spore presses the Revive button', /progressBar\(sp, \{[^}]*revive: canRevive[^}]*\}\)/.test(cardSrc) && /a === 'add' \|\| a === 'revive' \? c\.querySelector\('button\[data-act="' \+ a \+ '"\]:not\(\.stepNext\)'\)/.test(cardSrc) && /b\.dataset\.act = 'revive'/.test(cardSrc));
}

/* (I) Upgrade (01/12, forge-spore 70d9893): a v1.5 Spore moves to the v1.6 factory with its DNA. Hidden unless the page knows a v1.6
 *   factory (window.SPORE_V16 or v16Factory in /api/spores), shown only to the Spore's one owner; upgradeFlow with a scripted wallet and
 *   the REAL planUpgrade / oldIndexOf / sendPlan of spore-setup.js */
{
  const { v16FactoryOf, upgradeOffer, upgradeFlow, UPGRADE_LINE } = await import('./spore-look.js');
  const SETUP = await import('./spore-setup.js');
  const { planUpgrade, oldIndexOf, UPGRADE_MIN, SEL_OLD_FACTORY, SEL_OLD_COUNT, SEL_MIGRATED, SEL_SPORES, SEL_MIGRATE } = SETUP;
  const ME = adr('ee'), OTHER = adr('99'), F15 = adr('15'), F16 = adr('16');
  const mine = spore('e5', D2, { owners: [ME], principal: '0', cash: '0', vaults: [V(1, 0, 0)] });
  t('no v1.6 factory anywhere (no window.SPORE_V16, no v16Factory in /api/spores): none known, so Upgrade is hidden even to the owner',
    v16FactoryOf({ factory: F15 }, {}) === null && v16FactoryOf({ factory: F15 }, null) === null && v16FactoryOf({ factory: F15, v16Factory: 'nope' }, { SPORE_V16: '' }) === null
    && upgradeOffer(mine, { owner: ME, v16Factory: null, factory: F15 }).show === false);
  t('a v1.6 factory from window.SPORE_V16 (first) or the v16Factory field of /api/spores', v16FactoryOf({ factory: F15 }, { SPORE_V16: F16.toUpperCase().replace('0X', '0x') }) === F16
    && v16FactoryOf({ factory: F15, v16Factory: F16 }, {}) === F16 && v16FactoryOf({ v16Factory: adr('77') }, { SPORE_V16: F16 }) === F16);
  t('Upgrade is shown to the Spore\'s one owner (living or stopped) once a v1.6 factory is known', upgradeOffer(mine, { owner: ME, v16Factory: F16, factory: F15 }).show === true
    && upgradeOffer({ ...mine, principal: '13500000' }, { owner: ME, v16Factory: F16, factory: F15 }).show === true);
  t('hidden: to another wallet, without a wallet, on a two-owner child, on an egg, when the "v1.6" factory IS the served one',
    upgradeOffer(mine, { owner: OTHER, v16Factory: F16, factory: F15 }).show === false && upgradeOffer(mine, { owner: null, v16Factory: F16, factory: F15 }).show === false
    && upgradeOffer({ ...mine, owners: [ME, OTHER] }, { owner: ME, v16Factory: F16, factory: F15 }).show === false && upgradeOffer({ ...mine, revealed: false }, { owner: ME, v16Factory: F16, factory: F15 }).show === false
    && upgradeOffer(mine, { owner: ME, v16Factory: F15, factory: F15 }).show === false);
  t('the line under it is the one asked for', UPGRADE_LINE === 'Same Spore, same DNA, new powers: it can help its family and pay for services. It sells its stocks and starts again from USDC.');
  t('spore-look.js reads oldFactory() / migrated(address) with the selectors of spore-setup.js', /SEL_OLD_FACTORY = '0x1bd6dfe1', SEL_MIGRATED = '0x4ba0a5ee'/.test(readFileSync(new URL('./spore-look.js', import.meta.url), 'utf8'))
    && SEL_OLD_FACTORY === '0x1bd6dfe1' && SEL_MIGRATED === '0x4ba0a5ee');

  /* a scripted chain + wallet: the v1.6 factory names F15 (linked), oldCount 3, the Spore at index 1; bal = the wallet USDC */
  const word = (v) => '0x' + BigInt(v).toString(16).padStart(64, '0');
  const wallet = ({ bal = 50_000_000n, linked = F15, moved = 0n, count = 3n, batch = true } = {}) => {
    const log = [];
    const eth = async (method, params) => { log.push({ method, params });
      if (method === 'eth_call') { const { to, data } = params[0];
        if (to === F16 && data === SEL_OLD_FACTORY) return word(linked);
        if (to === F16 && data.startsWith(SEL_MIGRATED)) return word(moved);
        if (to === F16 && data === SEL_OLD_COUNT) return word(count);
        if (to === F15 && data.startsWith(SEL_SPORES)) return word([adr('a0'), mine.address, adr('a2')][Number(BigInt('0x' + data.slice(10)))] || 0);
        if (data.startsWith(SP_SEL.balanceOf)) return word(bal);
        throw new Error('not scripted ' + to + ' ' + data.slice(0, 10)); }
      if (method === 'wallet_sendCalls') { if (!batch) { const e = new Error('Method not supported'); e.code = 4200; throw e; } return { id: '1' }; }
      if (method === 'eth_sendTransaction') return '0x' + String(log.length).padStart(64, '0');
      if (method === 'eth_getTransactionReceipt') return { status: '0x1' };
      throw new Error('not scripted: ' + method); };
    return { log, eth, onBase: async () => true };
  };
  const fast = (o) => sendPlan({ ...o, sleep: async () => {} });
  const signed = (w) => w.log.filter((x) => x.method === 'wallet_sendCalls' || x.method === 'eth_sendTransaction');
  const go = async (w, text, sp = mine, owner = ME) => { try { return { r: await upgradeFlow({ eth: w.eth, owner, sp, text, v16Factory: F16, factory: F15, onBase: w.onBase, planUpgrade, oldIndexOf, sendPlan: fast }) }; } catch (e) { return { e: String(e.message) }; } };
  { const w = wallet(), x = await go(w, '12'), want = planUpgrade(mine, { v16Factory: F16, amountRaw: 12000000n, index: 1n }).calls, asked = signed(w);
    t('Upgrade a braked Spore with 12 USDC: ONE batch, its calls exactly planUpgrade(sp, 12, index read on chain = 1): approve then migrate(1, 12)', !!x.r && x.r.amount === 12000000n && x.r.braked === true && asked.length === 1
      && J(asked[0].params[0].calls) === J(want) && want.length === 2 && want[1].data === SEL_MIGRATE + word(1).slice(2) + word(12000000n).slice(2), J(x)); }
  { const w = wallet({ bal: 9_000_000n }), x = await go(w, '10');
    t('a braked Spore: the wallet must hold the amount (9 < 10 USDC): refused, nothing sent', !!x.e && /holds 9\.00 USDC/.test(x.e) && /Nothing was sent\.$/.test(x.e) && signed(w).length === 0, J(x)); }
  { const living = { ...mine, principal: '13500000', cash: '6000000', vaults: [V(1, 0, 0)] };
    living.vaults = [{ usdc: '4000000', value: '9000000', priced: true }];
    const w = wallet({ bal: 1_000_000n }), x = await go(w, '10', living), asked = signed(w);
    t('a living Spore: the brake in the same batch brings back 6 + 4 = 10 USDC, so 1 USDC in the wallet + 10 back covers 10: sent, withdrawAll FIRST', !!x.r && x.r.braked === false && asked.length === 1
      && asked[0].params[0].calls.length === 3 && asked[0].params[0].calls[0].data === SP_SEL.withdrawAll && asked[0].params[0].calls[0].to === living.address, J(x));
    const w2 = wallet({ bal: 1_000_000n }), x2 = await go(w2, '12', living);
    t('the same living Spore with 12 USDC: 1 + 10 back < 12: refused, nothing sent, says both numbers', !!x2.e && /holds 1\.00 USDC/.test(x2.e) && /brings back about 10\.00/.test(x2.e) && signed(w2).length === 0, J(x2)); }
  { const w = wallet(), x = await go(w, '2.99');
    t('under 3 USDC: refused in the words of planUpgrade, the wallet not even asked', !!x.e && x.e === 'Not moved: at least 3.00 USDC. Nothing was sent.' && w.log.length === 0, J(x)); }
  /* 01/12 (Phil: "Upgrade needs only gas"): a living Spore with readSales types nothing; the batch sells its stocks; the wallet's USDC is not read */
  { const living = { ...mine, principal: '13500000', cash: '2450000', vaults: [{ usdc: '392750' }] };
    const RT = '0x9ee35bf1bd69a03c6f0393582030fce8bb93d418', ST = '0x' + 'b2'.repeat(20), pad = (v) => BigInt(v).toString(16).padStart(64, '0');
    const sales = { back: 5440000n, sales: [{ token: ST, units: 764691n, minOut: 2218972n, venue: 'aero-new', calls: [{ to: ST, data: SP_SEL.approve + pad(RT) + pad(764691n) }, { to: RT, data: '0xa026383e' + pad(1) }] }], kind: [{ token: '0x' + 'b3'.repeat(20), units: 4n, why: 'no sale route in this app' }] };
    const said = [], seen = [];
    const goS = async (w, rs) => { try { return { r: await upgradeFlow({ eth: w.eth, owner: ME, sp: living, text: '', v16Factory: F16, factory: F15, onBase: w.onBase, planUpgrade, oldIndexOf, sendPlan: fast, readSales: rs, say: (m) => said.push(m) }) }; } catch (e) { return { e: String(e.message) }; } };
    const w = wallet({ bal: 0n }), x = await goS(w, async (o) => { seen.push(o); return sales; }), asked = signed(w), calls = asked.length ? asked[0].params[0].calls : [];
    t('living + readSales: no amount typed, the wallet holds 0 USDC, ONE batch: withdrawAll, approve stock, swap, approve USDC, migrate(1, 5.44 + 2.218972)', !!x.r && x.r.amount === 7658972n && x.r.sold === 1 && asked.length === 1
      && calls.length === 5 && calls[0].data === SP_SEL.withdrawAll && calls[2].to === RT && calls[4].data === SEL_MIGRATE + word(1).slice(2) + word(7658972n).slice(2)
      && seen.length === 1 && seen[0].owner === ME.toLowerCase() && !w.log.some((l) => l.method === 'eth_call' && l.params[0].data.startsWith(SP_SEL.balanceOf)), J(x));
    t('living + readSales: one line says the stock with no route comes back as it is, one says only gas', said.some((m) => /^1 stock has no sale route: it comes back to your wallet as it is\.$/.test(m)) && said.some((m) => /You pay only gas/.test(m)), J(said));
    const w2 = wallet(), x2 = await goS(w2, async () => ({ back: 1000000n, sales: [], kind: [] }));
    t('living + readSales: under 3 USDC even after the sales: refused before anything is sent', !!x2.e && /only 1\.00 USDC/.test(x2.e) && /Nothing was sent\.$/.test(x2.e) && signed(w2).length === 0, J(x2));
    const w3 = wallet(), x3 = await goS(w3, async () => { throw new Error('the chain could not be read'); });
    t('living + readSales: the sales cannot be read: refused, nothing sent', !!x3.e && /could not be read/.test(x3.e) && signed(w3).length === 0, J(x3)); }
  { const w = wallet({ linked: '0x0' }), x = await go(w, '10');
    t('the v1.6 factory not linked to the served v1.5 factory: refused, nothing sent', !!x.e && /does not take v1\.5 Spores yet/.test(x.e) && signed(w).length === 0, J(x)); }
  { const w = wallet({ moved: 1n }), x = await go(w, '10');
    t('already moved (migrated(old) = true): refused, nothing sent', !!x.e && /already moved/.test(x.e) && signed(w).length === 0, J(x)); }
  { const w = wallet({ count: 1n }), x = await go(w, '10');
    t('hatched after the link (not among oldCount()): refused, nothing sent', !!x.e && /after the new factory opened/.test(x.e) && signed(w).length === 0, J(x)); }
  { const w = wallet(), x = await go(w, '10', mine, OTHER);
    t('another wallet: refused before any read', !!x.e && /one owner/.test(x.e) && w.log.length === 0, J(x)); }

  /* the page: hidden unless a v1.6 factory is known, only through upgradeOffer, wired to the spore-setup.js plan / index / sender */
  const page = readFileSync(new URL('./spore-page.js', import.meta.url), 'utf8');
  const cardSrc = page.slice(page.indexOf('async function card(sp, kids, by)'), page.indexOf('/* v1.4 (Phil 29/11: the Spores replace the agent prediction)'));
  /* 01/12: the server serves v1.6 as `factory` and the old one as v15Factory: Upgrade is offered against the OLD factory, only to its Spores */
  t('page: Upgrade is built only under upgradeOffer(sp, { owner, v16Factory, factory: the v1.5 factory }), for a Spore of that factory, with a wallet',
    /const V16 = v16FactoryOf\(data\);/.test(cardSrc) && /const OLD = low\(\(data && data\.v15Factory\) \|\| FACTORY\);/.test(cardSrc)
    && /const canUpgrade = !!window\.ethereum && \(!sp\.factory \|\| low\(sp\.factory\) === OLD\) && upgradeOffer\(sp, \{ owner, v16Factory: V16, factory: OLD \}\)\.show;/.test(cardSrc)
    && cardSrc.split('upgradeFlow(').length === 2 && cardSrc.indexOf('if (canUpgrade) {') > 0 && cardSrc.indexOf('if (canUpgrade) {') < cardSrc.indexOf('upgradeFlow('));
  t('page: the button sends upgradeFlow with planUpgrade / oldIndexOf / readUpgradeSales (public node) of spore-setup.js and the page\'s sendPlan; the field (braked only) starts at upgradeDefault(sp), min UPGRADE_MIN',
    /upgradeFlow\(\{ eth, owner, sp, text: amt\.value, v16Factory: V16, factory: OLD, onBase, planUpgrade, oldIndexOf, sendPlan, readSales, say: tell \}\)/.test(cardSrc)
    && /const readSales = \(o\) => readUpgradeSales\(\{ \.\.\.o, rpc: pubRpc \}\);/.test(cardSrc) && /if \(braked\) r\.append\(lab\);/.test(cardSrc) && /You pay only gas/.test(cardSrc)
    && /import \{[^}]*\bplanUpgrade\b[^}]*\boldIndexOf\b[^}]*\} from '\.\/spore-setup\.js';/.test(page) && /upgradeDefault\(sp\)/.test(cardSrc) && /UPGRADE_MIN/.test(cardSrc)
    && /el\('p', UPGRADE_LINE, 'note'\)/.test(cardSrc) && /el\('button', 'Upgrade'/.test(cardSrc));
  t('page: no v1.6 factory is hardcoded (it comes only from window.SPORE_V16 or data.v16Factory)', !/v16Factory\s*[:=]/.test(page.replace(/v16Factory: V16/g, '')));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
