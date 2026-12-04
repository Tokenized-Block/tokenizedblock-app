/* test-spore-genes-20261203.mjs -- game824: the dormant genes. Awake they only make a Spore pickier; not awake, nothing changes. */
import { readFileSync } from 'node:fs';
import { REST_MIN_S, REST_MAX_S, restOf, trendFloor, wishesOn, paysFor, sectorOf, tasteFor, awakeGenes } from './spore-genes.js';
import { genome, SELL_LOSS_MIN, sporeHoldRuleFromGenome, REBUY_REST_S, decideSoloOpen, SOLO_MIN_MOVE_TICKS, choosePartner } from './spore.js';
import { toolsGate } from './spore-tools.js';
let ok = 0, ko = 0; const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
/* a DNA from 16 genes 0..1, in the order spore.js reads them */
const dna = (o) => { const K = ['sellLoss', 'takeProfit', 'drift', 'patience', 'sleepAt', 'wakeAt', 'breedHealth', 'breedEager', 'mateLike', 'weather', 'tech', 'consumer', 'media', 'chips', 'voiceTone', 'curiosity'];
  return '0x' + K.map((k) => Math.round((o[k] ?? 0.5) * 65535).toString(16).padStart(4, '0')).join(''); };
const G = (o) => genome(dna(o));
t('rest: 12 h to 24 h', restOf(G({ patience: 0 })) === REST_MIN_S && restOf(G({ patience: 1 })) === REST_MAX_S && restOf({}) === REST_MIN_S);
t('rest: 12 h for everyone while asleep, its own once awake', sporeHoldRuleFromGenome(G({ patience: 1 })).restS === REBUY_REST_S && sporeHoldRuleFromGenome(G({ patience: 1 }), true).restS === 86400 && sporeHoldRuleFromGenome(G({ patience: 0 }), true).restS === 43200);
t('trend floor: never under the base, double when undecided', trendFloor({ weather: 0 }, 10) === 10 && trendFloor({ weather: 1 }, 10) === 10 && trendFloor({ weather: 0.5 }, 10) === 20);
{ const rate = (e) => { let n = 0; for (let d = 0; d < 20000; d++) if (wishesOn(dna({ breedEager: e }), e, 20000 + d)) n += 1; return n / 20000; };
  const a = rate(0), b = rate(0.5); t('wish: about 40 % of the days, 70 %, every day', Math.abs(a - 0.4) < 0.02 && Math.abs(b - 0.7) < 0.02 && rate(1) === 1, a + ' ' + b);
  t('wish: the same day gives the same answer, two Spores do not share their days', wishesOn('0x12', 0.3, 5) === wishesOn('0x12', 0.3, 5) && Array.from({ length: 60 }, (_, d) => wishesOn('0x12', 0.3, d)).join() !== Array.from({ length: 60 }, (_, d) => wishesOn('0x13', 0.3, d)).join()); }
t('tools: news and calendar always; ratings from 0.3, results from 0.6', paysFor({ curiosity: 0 }, 'news') && paysFor({ curiosity: 0 }, 'macro') && !paysFor({ curiosity: 0.2 }, 'analyst') && paysFor({ curiosity: 0.3 }, 'analyst') && !paysFor({ curiosity: 0.5 }, 'earnings') && paysFor({ curiosity: 0.6 }, 'earnings'));
{ const ids = ['news', 'analyst', 'earnings', 'macro'], o = { canPay: true, listed: new Set(ids), usable: new Set(ids), amount: 10000000n }, fresh = { at: 999, signal: { verdict: 'quiet' } }, bad = { at: 999, signal: { verdict: 'bad' } }, m = new Map([['news', fresh], ['macro', fresh]]);
  const pays = (id) => paysFor({ curiosity: 0 }, id);
  t('not curious: it acts without paying for ratings; before, it asked them', toolsGate(m, 1000, { ...o, pays }).kind === 'go' && toolsGate(m, 1000, o).tool === 'analyst');
  t('a bad rating already read still holds it back', toolsGate(new Map([...m, ['analyst', bad]]), 1000, { ...o, pays }).kind === 'wait'); }
t('tastes: the stocks of the game have a family, SpaceX has none', ['AAPLc', 'AMZNc', 'GOOGLc', 'METAc', 'MSFTc', 'NVDAc', 'PLTRc', 'SNDKc', 'TSLAc', 'NFLXc'].every(sectorOf) && sectorOf('SPCXc') === null && tasteFor(G({ chips: 1 }), 'NVDA') === 1 && tasteFor(G({ chips: 1 }), 'SPCX') === 0.5);
{ const A = '0x' + '1'.repeat(40), body = (o, g) => ({ address: A, dna: dna(o), grownCount: 3, pickCount: 3, picks: [1, 2], principal: 10000000n, cash: 5000000n, vaults: [], engaged: 0n, solo: { desk: '0x' + '2'.repeat(40), perBet: 1300000n, perDay: 5000000n, day: 0n, today: 0n }, ...(g ? { genes: { day: 1 } } : {}) });
  const T = (a, b) => [{ pair: 1, stock: A, move: a, ticker: 'NVDA' }, { pair: 2, stock: A, move: b, ticker: 'AAPL' }], d = (o, g, tr) => decideSoloOpen(body(o, g), { nowS: 90000, trends: tr });
  t('undecided Spore: a 0.15 % move is enough while asleep, not once awake; 0.20 % is', d({ weather: 0.5 }, false, T(15, 0)).kind === 'soloFund' && d({ weather: 0.5 }, true, T(15, 0)).kind === 'none' && d({ weather: 0.5 }, true, T(20, 0)).kind === 'soloFund');
  t('a decided one keeps the floor', d({ weather: 1 }, true, T(SOLO_MIN_MOVE_TICKS, 0)).kind === 'soloFund');
  const l = { weather: 1, chips: 0, tech: 1 };
  t('its taste breaks a close call, never a clear one', d(l, false, T(32, 30)).pair === 1 && d(l, true, T(32, 30)).pair === 2 && d(l, true, T(60, 30)).pair === 1);
  t('the amount is the same awake or not', d(l, true, T(32, 30)).amount === d(l, false, T(32, 30)).amount); }
{ const P = '0x' + '9'.repeat(40), b = (n, eager, day) => ({ address: '0x' + String(n).repeat(40), dna: dna({ breedEager: eager, breedHealth: 1 }), owners: [P], asleep: false, breedLeft: 2, breedMaxUsdc: 1500000n, cash: 2000000n, principal: 20000000n, vaults: [], picks: [1], temperament: 1, engaged: 0n, ...(day === undefined ? {} : { genes: { day } }) });
  const full = (x) => ({ ...x, cash: 22000000n }), pick = (e, day) => choosePartner(full(b(1, e, day)), [full(b(2, e, day))]);
  const no = Array.from({ length: 60 }, (_, i) => i).find((i) => !wishesOn(dna({ breedEager: 0, breedHealth: 1 }), 0, i)), yes = Array.from({ length: 60 }, (_, i) => i).find((i) => wishesOn(dna({ breedEager: 0, breedHealth: 1 }), 0, i));
  t('child: asleep genes as before; awake, only on a day it wishes one', !!pick(0) && pick(0, no) === null && !!pick(0, yes) && !!pick(1, no));
  t('child: it must wish it itself', choosePartner(full(b(1, 0, no)), [full(b(2, 1, no))]) === null);
  t('child: the partner must wish it too', choosePartner(full(b(1, 1, no)), [full(b(2, 0, no))]) === null); }
t('page numbers', JSON.stringify(awakeGenes(G({ patience: 0, weather: 1, breedEager: 1, curiosity: 1 }), 10)) === JSON.stringify({ restH: 12, trendBp: 10, wishPct: 100, ratings: true, results: true }));
{ const S = readFileSync('serveur-web.js', 'utf8'); t('spore-genes.js is served and part of the page code', (S.match(/'spore-genes[.]js'/g) || []).length === 2); }
/* 2026-12-04 (Phil: lose as little as possible; live: 0x4f32 sold at -2.2 %, 0xfa1b at -4.4 %, their losses had tightened it) */
{ const ds = Array.from({ length: 400 }, (_, i) => (7n ** BigInt(60 + i)) % (1n << 256n));
  const sl = ds.map((d) => genome(d).sellLossPct);
  t('sell-loss: 5 to 9.5 %, both ends reached by some DNA', SELL_LOSS_MIN === 5 && sl.every((x) => x >= 5 && x <= 9.5) && Math.min(...sl) < 5.2 && Math.max(...sl) > 9.3, Math.min(...sl) + ' ' + Math.max(...sl));
  t('sell-loss: a loss (or a gain) never moves it', ds.every((d) => genome(d, 0.5).sellLossPct === genome(d).sellLossPct && genome(d, 1.4).sellLossPct === genome(d).sellLossPct));
  t('sell-loss: the gene at 0 -> 5 %, at 1 -> 9.5 %', genome(0n + 1n).sellLossPct === 5 && genome((0xffffn << 240n) | 1n).sellLossPct === 9.5);
  t('take-profit still moves with results (only the sell-loss is fixed)', ds.some((d) => genome(d, 0.5).takeProfitPct !== genome(d).takeProfitPct));
  t('the vault rule never sells under 5 %, even from a hand-made genome', sporeHoldRuleFromGenome({ ...genome(ds[0]), sellLossPct: 2.2 }).sellLossPct === 5 && sporeHoldRuleFromGenome(genome(ds[3])).sellLossPct === genome(ds[3]).sellLossPct); }
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
