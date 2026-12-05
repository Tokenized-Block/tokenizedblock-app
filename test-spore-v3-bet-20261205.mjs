/* test-spore-v3-bet-20261205.mjs -- a Spore's bet on a PredictionMarketV3 market whose line K is not read yet (strike '0': K is read at
 *   strikeAt, after the bets close). Before the fix the string '0' passed the filter and the Spore compared the price to 0 (always "above").
 *   Proves: a pending line is never compared to 0; loose mode bets the last hour's trend beyond the dead band (follow / fade by its gene);
 *   strict mode never bets a pending line (the late leader needs a line); no past price = no bet; a read line (V2) is unchanged; the
 *   keeper passes `pasts` read TREND_LOOKBACK_S back. DOES NOT PROVE: any edge (none is claimed), a live round. */
import { readFileSync } from 'node:fs';
import { decideBet, genome } from './spore.js';
import { TREND_LOOKBACK_S, DEAD_BAND_BPS } from './prediction.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const NOW = 1796500000, B = '0x' + 'b'.repeat(40), S1 = '0x' + '1'.repeat(40);
const gene = (want) => { for (let i = 1n; i < 600n; i++) { const d = i * 0x1234567890abcdef1234567890abcdefn * 977n; if ((genome(d).weather >= 0.5) === want) return d; } return null; };
const FOL = gene(true), FADE = gene(false);
const body = (o = {}) => ({ address: B, dna: FOL, asleep: false, grownCount: 3, pickCount: 3, cash: 6_000_000n, betAdmitted: true, betPerBet: 1_000_000n, vaults: [{ stock: S1 }], principal: 13_500_000n, ...o });
const assets = new Map([[S1, 0]]);
const v3 = (o = {}) => ({ id: 7, asset: 0, betting: true, kindIdx: 1, modeIdx: 0, closesAt: NOW + 7200, raw: { strike: '0', potYes: '0', potNo: '0' }, ...o });
const P = 300e8, js = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? String(v) : v));
const run = (o = {}) => decideBet(body(o.body), { nowS: NOW, markets: o.markets || [v3()], prices: new Map([[0, Math.round(o.price ?? P)]]), assets, staked: new Set(), strict: !!o.strict, lateBets: !!o.late, mises: o.mises || null, kin: new Set(), pasts: 'pasts' in o ? o.pasts : new Map([[0, o.past ?? P]]) });

t('fixtures: a follower and a fader gene exist', FOL !== null && FADE !== null);
/* 1. the 05/12 bug, as it would have played */
t('pending line, no trend given (pasts null): no bet (before the fix: a bet, the price compared to 0)', run({ pasts: null }).kind === 'none', js(run({ pasts: null })));
t('pending line, flat hour (price = price 1 h ago): no bet', run({ past: P }).kind === 'none');
/* 2. the trend rule, pool-only band 25 bps */
const up1 = 300e8 * 1.01, dn1 = 300e8 * 0.99;
t('price up 1 % in the hour, follower: YES (0)', (() => { const r = run({ price: up1 }); return r.kind === 'bet' && r.side === 0 && /up in the last hour/.test(r.why); })(), js(run({ price: up1 })));
t('price down 1 %, follower: NO (1)', (() => { const r = run({ price: dn1 }); return r.kind === 'bet' && r.side === 1 && /down in the last hour/.test(r.why); })());
t('price up 1 %, fader: NO (1)', (() => { const r = run({ price: up1, body: { dna: FADE } }); return r.kind === 'bet' && r.side === 1; })());
t('pool band: +0.24 % is noise (no bet), +0.26 % is a trend', run({ price: 300e8 * 1.0024 }).kind === 'none' && run({ price: 300e8 * 1.0026 }).kind === 'bet');
t('two-family band 51 bps: +0.50 % no bet, +0.52 % bet', run({ price: 300e8 * 1.005, markets: [v3({ modeIdx: 1 })] }).kind === 'none' && run({ price: 300e8 * 1.0052, markets: [v3({ modeIdx: 1 })] }).kind === 'bet');
t('the bands are the game\'s DEAD_BAND_BPS (25 / 51)', DEAD_BAND_BPS[0] === 25n && DEAD_BAND_BPS[1] === 51n);
t('past price 0 or missing for that asset: no bet', run({ price: up1, pasts: new Map([[0, 0n]]) }).kind === 'none' && run({ price: up1, pasts: new Map([[3, P]]) }).kind === 'none');
/* 3. strict (hold) mode: a pending line is never a late-leader bet */
t('strict + late bets on, pending line, strong trend, outsider on the other side, in the late window: no bet', (() => { const ms = [v3({ closesAt: NOW + 600 })], mi = [{ id: '7', side: 0, agent: '0x' + '91'.repeat(20), owner: '0x' + '91'.repeat(20), amount: '0.10' }, { id: '7', side: 1, agent: '0x' + '93'.repeat(20), owner: '0x' + '93'.repeat(20), amount: '0.10' }]; const r = run({ price: 300e8 * 1.05, strict: true, late: true, markets: ms, mises: mi }); return r.kind === 'none'; })());
/* 4. a read line (V2, or V3 after lockStrike) is unchanged */
const v2 = v3({ raw: { strike: String(300e8), potYes: '0', potNo: '0' } });
t('read line 300, price 310, follower: YES as before (the line, not the trend)', (() => { const r = run({ markets: [v2], price: 310e8, past: 330e8 }); return r.kind === 'bet' && r.side === 0 && /above the line/.test(r.why); })());
t('read line 300, price 290, follower: NO', run({ markets: [v2], price: 290e8 }).side === 1);
/* 5. the keeper wiring */
const K = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8');
t('keeper reads the pool price TREND_LOOKBACK_S ago for pending lines only', K.includes("String(m.raw.strike) === '0'") && K.includes('spRead.poolPriceAt(aId, ts - TREND_LOOKBACK_S)'));
t('keeper passes pasts to decideBet', K.includes('lateBets: !!lateBets, pasts });'));
t('TREND_LOOKBACK_S is one hour', TREND_LOOKBACK_S === 3600);
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green'));
process.exit(ko ? 1 : 0);
