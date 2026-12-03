/* test-spore-predict-20261129.mjs -- Spore v1.3: the block opens its own price predictions (spore.js decidePredict / predictReserve,
 *   spore-keeper.js guard + wiring). Contract side proven in D:\tmp\forge-spore (unit 13, mutants 11/12, Base fork e2e: market 175, vault V4
 *   +1,061,910 TBLOCK). NE PROUVE PAS: a full keeper round on a node (only the brain, the guard and the wiring here), the page. */
import { readFileSync, existsSync } from 'node:fs';
import { decidePredict, predictAllowed, nextPredictAt, predictReserve, nextHourlyEnd, decideBody, spData, SP_SEL, voice } from './spore.js';
import { verifierEnvoiSpore } from './spore-keeper.js';
import { BORNES_DEFAUT } from './prediction-keeper.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const NOW = 1795981034, GAP = 15 * 86400; /* budget 11 = 2 x 5.50: the contract's predictGap() is 15 days */
const G = '0x' + '6'.repeat(40), S1 = '0x' + '1'.repeat(40), S2 = '0x' + '2'.repeat(40), S3 = '0x' + '3'.repeat(40), B = '0x' + 'b'.repeat(40);
const assets = new Map([[S1, 0], [S2, 4]]);  /* S3 is not in the game */
const body = (o = {}) => ({ address: B, dna: 7n, asleep: false, grownCount: 3, pickCount: 3, cash: 6_000_000n, principal: 13_500_000n, breedLeft: 0, breedMaxUsdc: 0n,
  predict: G, predictPrice: 5_500_000n, predictBudget: 11_000_000n, predictGap: GAP, lastPredictAt: NOW - GAP,
  vaults: [{ stock: S1, status: 1, usdcBalance: 0n }, { stock: S2, status: 1, usdcBalance: 7_000_000n }, { stock: S3, status: 1, usdcBalance: 0n }], weightsBps: [4000, 3000, 3000], ...o });

/* (A) the brain */
const d0 = decidePredict(body(), { nowS: NOW, assets, open: new Set() });
t('a grown Spore with budget and cash predicts on ONE OF ITS OWN stocks, hourly, at the page\'s first end', d0.kind === 'predict' && [0, 4].includes(d0.assetId) && d0.predKind === 0 && d0.obsEnd === nextHourlyEnd(NOW), JSON.stringify(d0, (k, v) => typeof v === 'bigint' ? String(v) : v));
t('replayable: same state, same choice; the stock depends on DNA + day', JSON.stringify(decidePredict(body(), { nowS: NOW, assets, open: new Set() })) === JSON.stringify(d0)
  && decidePredict(body({ dna: 8n }), { nowS: NOW, assets, open: new Set() }).assetId !== d0.assetId);
const other = d0.assetId === 0 ? 4 : 0;
t('the stock whose hourly market is already open is skipped (the game has no duplicate guard)', decidePredict(body(), { nowS: NOW, assets, open: new Set([d0.assetId + ':0:' + d0.obsEnd]) }).assetId === other);
t('both open: none', decidePredict(body(), { nowS: NOW, assets, open: new Set(['0:0:' + d0.obsEnd, '4:0:' + d0.obsEnd]) }).kind === 'none');
t('no budget (the default 0): none', decidePredict(body({ predictBudget: 0n }), { nowS: NOW, assets, open: new Set() }).kind === 'none');
t('before its gap since the last one (read from the chain): none; at the gap: allowed', decidePredict(body({ lastPredictAt: NOW - GAP + 1 }), { nowS: NOW, assets, open: new Set() }).kind === 'none'
  && decidePredict(body({ lastPredictAt: NOW - GAP }), { nowS: NOW, assets, open: new Set() }).kind === 'predict' && decidePredict(body({ lastPredictAt: 0 }), { nowS: NOW, assets, open: new Set() }).kind === 'predict');
t('gap 0 (budget below one price): none', decidePredict(body({ predictGap: 0 }), { nowS: NOW, assets, open: new Set() }).kind === 'none');
t('asleep / not revealed / still growing / no game: none', ['asleep', 'dna', 'grow', 'game'].every((k) => decidePredict(body(k === 'asleep' ? { asleep: true } : k === 'dna' ? { dna: 0n } : k === 'grow' ? { grownCount: 2 } : { predict: '0x' + '0'.repeat(40) }), { nowS: NOW, assets, open: new Set() }).kind === 'none'));
t('none of its stocks in the game: none', decidePredict(body({ vaults: [{ stock: S3, status: 1, usdcBalance: 0n }] }), { nowS: NOW, assets, open: new Set() }).kind === 'none');
const dp = decidePredict(body({ cash: 2_000_000n }), { nowS: NOW, assets, open: new Set() });
t('cash short: it first pulls the missing idle USDC (3.5) from a vault that has it, never a sale', dp.kind === 'pull' && dp.i === 1 && dp.amount === 3_500_000n);
t('cash short and no idle USDC anywhere: none', decidePredict(body({ cash: 2_000_000n, vaults: [{ stock: S1, status: 1, usdcBalance: 0n }] }), { nowS: NOW, assets, open: new Set() }).kind === 'none');
t('a STOPPED vault (loss stop) is never pulled for a prediction', decidePredict(body({ cash: 0n, vaults: [{ stock: S1, status: 3, usdcBalance: 9_000_000n }] }), { nowS: NOW, assets, open: new Set() }).kind === 'none');
t('reserve: one price kept while predictions are allowed (gap > 0), 0 otherwise; next = last + gap', predictReserve(body(), NOW) === 5_500_000n && predictReserve(body({ predictGap: 0 }), NOW) === 0n
  && predictAllowed(body()) && !predictAllowed(body({ predict: '0x' + '0'.repeat(40) })) && nextPredictAt(body({ lastPredictAt: 100 })) === 100 + GAP && nextPredictAt(body({ lastPredictAt: 0 })) === 0);
t('nextHourlyEnd = the sandbox route\'s h0 (same formula as serveur-web.js)', nextHourlyEnd(NOW) === Math.ceil((NOW + 3600 + 900) / 3600) * 3600 && nextHourlyEnd(NOW) % 3600 === 0);
t('the voice has a line for each temperament', [0, 1, 2].every((x) => voice(x, 'predict', 'GOOGL').includes('GOOGL')));

/* (B) feeding keeps the prediction money: decideBody reserves one price */
const src = readFileSync(new URL('./spore.js', import.meta.url), 'utf8');
t('decideBody reserves the next prediction\'s price (else feeding the vaults would spend it first)', src.includes("+ predictReserve(body, nowS);") && /export function decideBody\(body, nowBlock, nowS = null\)/.test(src));

/* (C) the send guard */
const base = { chainId: 8453, value: 0n, gas: 900000n, maxFeePerGas: 1000000n };
const g = (tx, prevu) => { try { verifierEnvoiSpore({ ...base, ...tx }, { spores: new Set([B]), factory: '0x' + 'f'.repeat(40), chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu }); return null; } catch (e) { return e.message; } };
const pv = { kind: 'predict', body: B, assetId: 4, predKind: 0, obsEnd: 1795989600 };
t('predict exactly as planned to a known Spore: allowed', g({ to: B, data: spData.predict(4, 0, 1795989600) }, pv) === null);
t('another asset / end / kind than planned: refused', g({ to: B, data: spData.predict(0, 0, 1795989600) }, pv) !== null && g({ to: B, data: spData.predict(4, 0, 1795993200) }, pv) !== null && g({ to: B, data: spData.predict(4, 1, 1795989600) }, pv) !== null);
t('setPredictBudget is never in the keeper\'s list (only the owners set it)', g({ to: B, data: spData.setPredictBudget(1000000000n) }, pv) !== null && g({ to: B, data: spData.setPredictBudget(1000000000n) }, { kind: 'setPredictBudget', body: B }) !== null);
t('predict to an unknown address: refused', g({ to: '0x' + 'e'.repeat(40), data: spData.predict(4, 0, 1795989600) }, { ...pv, body: '0x' + 'e'.repeat(40) }) !== null);

/* (D) wiring */
const kp = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8'), srv = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('an open-market list NOT read stops every prediction (never read as "nothing open")', kp.includes('if (!Array.isArray(l)) return null;') && kp.includes('if (act && ouv) for (const e of etats) {') && !kp.includes('(await marchesOuverts()) || []'));
t('a v1.2 body (no PREDICT) never predicts: its v1.3 reads are in a try', kp.includes('} catch (e) { absent(e); /* v1.2 body */ }'));
t('the server gives the keeper the game and the open markets', srv.includes('jeuPrediction: PREDICTION_ADR, marchesOuverts: async () => { const s = await lecteurPrediction.read(); return s && s.ok && Array.isArray(s.open) ? s.open : null; },'));

const pg = readFileSync(new URL('./spore-page.js', import.meta.url), 'utf8'), ht = readFileSync(new URL('./spore.html', import.meta.url), 'utf8');
/* 2026-11-30 (Phil: no menus): price questions are no longer offered; the box shows only for a body that ALREADY has a budget (to turn it off) */
t('page: the budget box only for a v1.3 body with a price read AND a budget already set; steps 0/1/2/4 x the price READ; signed by the owner (setPredictBudget)',
  pg.includes("if (sp.predict && BigInt(sp.predictPrice || 0) > 0n && BigInt(sp.predictBudget || 0) > 0n) c.append(predictBox(sp));") && pg.includes('PREDICT_STEPS = Object.freeze([0, 1, 2, 4])')
  && pg.includes('spData.setPredictBudget(price * BigInt(k))') && pg.includes('your Spore gets nothing back from it'));
t('page: the price-question rule is hidden unless THIS factory has a PREDICT game (a v1.2 factory never shows it)',
  /* 2026-11-30: price questions no longer offered: the rule stays hidden on every factory */
  ht.includes('<li id="rulePredict" hidden>') && pg.includes("$('#rulePredict').hidden = NO_PRICE_QUESTIONS || !(g && g > 0n)") && pg.includes('const NO_PRICE_QUESTIONS = true;'));

/* 29/11 Phil: "remove the little ball on its head", "the text is not right any more" (it said 8 stocks offered; the R7 in use lists 11) */
const hero = (ht.match(/<div class="spore egg" id="heroSpore"[^\n]*<\/div>/) || [''])[0];
t('the cube has no ball on its head (no <b> in the hero, none built by face(), no .spore.egg b rule)', !!hero && !hero.includes('<b>') && !/f\.append\(el\('b'\)\)/.test(pg) && !ht.includes('.spore.egg b{'));
t('the number of stocks offered is READ from the R7 of the factory (pairCount), never written as a number', !/out of the \d+ offered/.test(ht) && ht.includes('out of the <span id="pairCount">ones</span> offered')
  && pg.includes('word(await pubCall(r7, SP_SEL.pairCount))') && pg.includes('FACTORY = low(r.factory); paintPairCount();'));
const R7ABI = 'D:/tmp/forge-spore/out/AgentVaultFactory.sol/AgentVaultFactory.json';
if (existsSync(R7ABI)) t('pairCount() selector = the compiled AgentVaultFactory (R7) ABI', SP_SEL.pairCount === '0x' + JSON.parse(readFileSync(R7ABI, 'utf8')).methodIdentifiers['pairCount()']);
else t('compiled R7 ABI present', false, R7ABI);

/* (E) selectors = the compiled Spore v1.3 ABI */
const ABI = 'D:/tmp/forge-spore/out/Spore.sol/SporeBody.json';
if (existsSync(ABI)) { const m = JSON.parse(readFileSync(ABI, 'utf8')).methodIdentifiers;
  t('predict / setPredictBudget / PREDICT / predictBudget / predictGap / lastPredictAt = the compiled ABI',
    ['predict(uint256,uint8,uint256)', 'setPredictBudget(uint256)', 'PREDICT()', 'predictBudget()', 'predictGap()', 'lastPredictAt()']
      .every((s) => Object.values(SP_SEL).includes('0x' + m[s])), JSON.stringify(m).slice(0, 200)); }
else t('compiled Spore ABI present', false, ABI);
const GABI = 'D:/tmp/forge-payrouter/out/PredictionPayGame.sol/PredictionPayGame.json';
if (existsSync(GABI)) { const m = JSON.parse(readFileSync(GABI, 'utf8')).methodIdentifiers; t('PRICE_USDC() = the compiled PredictionPayGame ABI', SP_SEL.PRICE_USDC === '0x' + m['PRICE_USDC()']); }
else t('compiled game ABI present', false, GABI);

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
