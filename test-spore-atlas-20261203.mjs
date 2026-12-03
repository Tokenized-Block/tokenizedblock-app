/* test-spore-atlas-20261203.mjs -- game826: the DNA Atlas. */
import { readFileSync } from 'node:fs';
import { atlasOf, live, withGene, readPrices, createAtlas, ATLAS_GENES, REPLAYED, LEVELS } from './spore-atlas.js'; import { atlasRows, ELSEWHERE, PACE, ASK, curveOf, pathOf } from './spore-atlas-view.js';
import { GENE_KEYS, geneCards } from './spore-look.js'; import { genome } from './spore.js';
let ok = 0, ko = 0; const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
const D = '0x7463bf8ccb4e50e288dd5245f889fefbd9f5e67bc432a638780c1e310960685d', S = readFileSync('serveur-web.js', 'utf8'), P = readPrices(JSON.parse(readFileSync('spore-atlas-prices.json', 'utf8')));
t('the genes are in the order the pages read them', ATLAS_GENES.join() === GENE_KEYS.join());
t('one gene changed, the 15 others untouched', ATLAS_GENES.every((_, g) => { const d = withGene(D, g, 'ffff'); return d.length === 66 && [...Array(16).keys()].every((i) => (i === g ? d.slice(2 + 4 * i, 6 + 4 * i) === 'ffff' : d.slice(2 + 4 * i, 6 + 4 * i) === D.slice(2 + 4 * i, 6 + 4 * i))); }));
t('that change reaches the genome', genome(withGene(D, 0, 'ffff')).sellLossPct === 9.5 && genome(withGene(D, 1, '0000')).takeProfitPct === 2);
{ const flat = { X: Array.from({ length: 400 }, (_, i) => [1e9 + i * 3600 * 4, 100]) }, up = { X: Array.from({ length: 400 }, (_, i) => [1e9 + i * 3600 * 4, 100 * 1.0005 ** i]) };
  const keep = genome(D, 1).cashReserveBps / 10000; t('flat prices: it loses only the cost of its first buy', Math.abs(live(D, ['X'], 1e9, flat) - (1 - 0.001 * (1 - keep))) < 1e-9, live(D, ['X'], 1e9, flat));
  t('rising prices: it gains, less than the stock', live(D, ['X'], 1e9, up) > 1.03 && live(D, ['X'], 1e9, up) < 1.0005 ** 180);
  const a = await atlasOf(D, ['X'], flat); t('flat prices: no gene but the cash one moves anything', a.genes.filter((g) => g.key !== 'patience').every((g) => g.impact === 0)); }
const A = await atlasOf(D, ['TSLA', 'PLTR', 'AAPL', 'MSFT', 'SPCX'], P);
t('its atlas: three genes, five levels, the same twice', A.genes.length === 3 && A.genes.every((g) => g.levels.length === LEVELS.length && g.impact > 0) && JSON.stringify(A) === JSON.stringify(await atlasOf(D, ['TSLA', 'PLTR', 'AAPL', 'MSFT', 'SPCX'], P)));
t('a stock with no prices is said', A.noPrices.join() === 'SPCX' && !A.stocks.includes('SPCX') && (await atlasOf(D, ['SPCX'], P)) === null && (await atlasOf('0x12', ['AAPL'], P)) === null);
t('the impact is never smaller than the signed average', A.genes.every((g) => g.impact + 0.02 >= Math.max(...g.levels.map(Math.abs)) / 5));
{ const c = geneCards({ revealed: true, dna: D, genome: genome(D) }), r = atlasRows(A, c); t('rows: strongest first, named', r[0].impact >= r[1].impact && r[1].impact >= r[2].impact && r[0].share === 1 && r.every((x) => x.label && x.text)); }
t('every other gene is either placed elsewhere or not claimed at all', [...REPLAYED, ...Object.keys(ELSEWHERE)].every((k) => ATLAS_GENES.includes(k)) && !['curiosity', 'voiceTone', 'breedEager'].some((k) => k in ELSEWHERE) && PACE.length === 3);
{ const z = createAtlas({ prices: () => JSON.parse(readFileSync('spore-atlas-prices.json', 'utf8')) }); const f = z.get(D, ['AAPL']); let g = f; for (let i = 0; i < 200 && !g.ready; i++) { await new Promise((o) => setTimeout(o, 20)); g = z.get(D, ['AAPL']); } t('asked: not ready, then kept', f.ready === false && g.ready && g.atlas.stocks.join() === 'AAPL'); 
  const b = createAtlas({ prices: () => { throw new Error('no file'); } }); b.get(D, ['AAPL']); await new Promise((o) => setTimeout(o, 50)); t('no price file: no atlas, no crash', b.get(D, ['AAPL']).ready && b.get(D, ['AAPL']).atlas === null); }
t('served: the view, not the prices nor the engine', /'spore-why[.]js', 'spore-atlas-view[.]js'/.test(S) && (S.match(/spore-atlas-prices[.]json/g) || []).length === 1 && !/^  .*'spore-atlas[.]js',/m.test(S), (S.match(/spore-atlas-prices[.]json/g) || []).length);
{ const c = curveOf([-1, 2, 3, -2, 1], 0.26); t('game827: the curve passes by its own DNA at 0, the replay next to it gives way', c.length === 5 && c[1].own && c[1].y === 0 && c.every((p, i) => !i || p.x > c[i - 1].x) && curveOf([1, 1, 1, 1, 1], 0.4).length === 6); t('each replayed gene has its question', REPLAYED.every((k) => ASK[k].length === 5) && !/NaN|undefined/.test(pathOf([[0, 1], [5, 2]]))); }
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
