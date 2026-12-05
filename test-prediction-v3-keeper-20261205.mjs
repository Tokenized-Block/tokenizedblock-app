/* test-prediction-v3-keeper-20261205.mjs -- the server's prediction keeper on PredictionMarketV3 (Grok GB-26 fix): K is locked by
 *   lockStrike(id) within GRACE after strikeAt, markets carry a 16th word (strikeAt), betting closes 1 h before strikeAt, and the opener
 *   plans with the contract's default K. V1 / V2 (15 words, strikeAt null) behave exactly as before.
 *   Parity of defaultStrikeAt with the COMPILED contract: parity-prediction-v3-defaultk-anvil-20261205.mjs (base-anvil, 2163/2163).
 *   DOES NOT PROVE: the live V3 (not deployed), the server switch to it (not written yet). */
import { readFileSync } from 'node:fs';
import { dueAction, decodeMarket, bettingClosesAt, data, SEL, GRACE, TWAP_WINDOW, timeLine } from './prediction.js';
import { marketRow, autoPick, questionUp, TREND_LOOKBACK_S } from './prediction.js';
import { planBet } from './betvault.js';
import { resoudreJeu, FICHIER_FLUX } from './prediction-switch.js';
import { verifierEnvoi, planOuvertures, defaultStrikeAt, ouvrableV3, FERIES_AVANT, FERIES_APRES, routeOuverture, SEL_MARKET, KIND_ID, BORNES_DEFAUT, fromLocal, localDay } from './prediction-keeper.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const K_AT = 1_796_317_200, OBS = 1_796_328_000;   /* 2026-12-03 12:00 / 15:00 EST (Grok's fork test) */
const m3 = (o = {}) => ({ id: 7, state: 1, obsEnd: OBS, strike: 0n, strikeAt: K_AT, ...o });

/* (A) what is due */
t('A1 V3, K not locked: lockStrike from strikeAt to strikeAt + GRACE, not before, not after', dueAction(m3(), K_AT - 1) === null && dueAction(m3(), K_AT) === 'lockStrike' && dueAction(m3(), K_AT + GRACE) === 'lockStrike' && dueAction(m3(), K_AT + GRACE + 1) === null);
t('A2 V3, K locked: nothing until obsEnd, then settle / expire as before', dueAction(m3({ strike: 5n }), K_AT + 10) === null && dueAction(m3({ strike: 5n }), OBS + 1) === 'settle' && dueAction(m3({ strike: 5n }), OBS + GRACE + 1) === 'expire');
t('A3 V3, K never locked: settle at obsEnd (the contract refunds NO_STRIKE)', dueAction(m3(), OBS + 1) === 'settle');
t('A4 V2 (strikeAt null, strike 0): never lockStrike', dueAction(m3({ strikeAt: null }), K_AT + 5) === null && dueAction(m3({ strikeAt: null }), OBS + 1) === 'settle');
t('A5 betting closes 1 h before strikeAt on V3, 1 h before obsEnd on V2', bettingClosesAt(m3()) === K_AT - TWAP_WINDOW && bettingClosesAt(m3({ strikeAt: null })) === OBS - TWAP_WINDOW);
t('A6 the page clock uses the row\'s close time when given', timeLine(K_AT - TWAP_WINDOW - 60, OBS, String, K_AT - TWAP_WINDOW).betting === true && timeLine(K_AT - TWAP_WINDOW + 1, OBS, String, K_AT - TWAP_WINDOW).betting === false && timeLine(K_AT, OBS, String).betting === true);
{ const w = (x) => BigInt(x).toString(16).padStart(64, '0');
  const hex = '0x' + [0, 0, 1, 1, 0, 1, OBS, 10, 0, 0, 0, 0, 0, 0, 0].map(w).join('');
  t('A7 a 16-word market decodes strikeAt; 15 words: null', decodeMarket(hex + w(K_AT), 1).strikeAt === K_AT && decodeMarket(hex, 1).strikeAt === null); }

/* (B) the guard */
{ const C = '0x' + 'c'.repeat(40), base = { to: C, value: 0n, chainId: 8453, gas: 200000n, maxFeePerGas: 1000000n };
  const g = (d, o = {}) => { try { verifierEnvoi({ ...base, data: d, ...o }, { contrat: C, chainId: 8453, bornes: BORNES_DEFAUT }); return null; } catch (e) { return e.message; } };
  t('B1 lockStrike(id) to the game: allowed', g(data.lockStrike(7)) === null);
  t('B2 lockStrike with extra bytes, to another address, or with value: refused', g(data.lockStrike(7) + '00') !== null && g(data.lockStrike(7), { to: '0x' + 'd'.repeat(40) }) !== null && g(data.lockStrike(7), { value: 1n }) !== null);
  t('B3 the selector is lockStrike(uint256)', SEL.lockStrike === data.lockStrike(0).slice(0, 10)); }

/* (C) the opener */
{ const ferie = () => false;
  t('C1 default K mirror: hourly 15:00 EST in session -> 12:00 EST (Grok\'s fork value)', defaultStrikeAt(KIND_ID.HOURLY, OBS, ferie) === K_AT);
  const d = localDay(OBS), close = (x) => fromLocal(x, 57600);
  t('C2 daily at a close -> the previous trading day\'s close', defaultStrikeAt(KIND_ID.DAILY, close(d), ferie) === close(d - 1));
  t('C3 nothing openable when betting would end too soon', ouvrableV3(K_AT - TWAP_WINDOW - 60, KIND_ID.HOURLY, OBS, true, ferie, 600) === null && ouvrableV3(K_AT - TWAP_WINDOW - 3600, KIND_ID.HOURLY, OBS, true, ferie, 600) === K_AT);
  const actifs = [{ id: 0, feed: '0x' + '1'.repeat(40), capOff: 5n, capSession: 5n, capLong: 5n }];
  const now = K_AT - 4 * 3600;
  const p2 = planOuvertures({ nowS: now, actifs, ferie }), p3 = planOuvertures({ nowS: now, actifs, ferie, v3: true });
  const h2 = p2.find((p) => p.kind === 0), h3 = p3.find((p) => p.kind === 0);
  t('C4 V2 planning unchanged (no strikeAt field)', p2.length > 0 && p2.every((p) => !('strikeAt' in p)));
  t('C5 V3 plans the hourly 3 h further out, every planned market openable with its default K', h2 && h3 && h3.obsEnd - h2.obsEnd === 3 * 3600 && p3.every((p) => p.strikeAt && p.strikeAt - TWAP_WINDOW - now >= 600), JSON.stringify(p3.map((p) => [p.kind, p.obsEnd, p.strikeAt])));
  t('C6 V3 daily / weekly: their K is still ahead (never the past close)', p3.filter((p) => p.kind !== 0).every((p) => p.strikeAt > now + TWAP_WINDOW));
  /* Thu 2026-12-03 = d; Mon 2026-12-07 = d + 4 */
  const at = (x, hh, mm = 0) => fromLocal(x, hh * 3600 + mm * 60);
  t('C7 session hourly whose K would be pre-market (11:00 EST -> 08:00): the previous close instead', defaultStrikeAt(KIND_ID.HOURLY, at(d, 11), ferie) === close(d - 1));
  t('C8 a Monday daily: K = the FRIDAY close (the weekend skipped)', defaultStrikeAt(KIND_ID.DAILY, close(d + 4), ferie) === close(d + 1));
  t('C9 a holiday is skipped too (the Wednesday flagged: Thursday\'s daily K = Tuesday close)', defaultStrikeAt(KIND_ID.DAILY, close(d), (x) => x === d - 1) === close(d - 2));
  const pm = planOuvertures({ nowS: at(d, 6), actifs, ferie, v3: true });
  t('C10 at 06:00 EST the 11:00 hourly (K = yesterday close, past) is NOT planned', !pm.some((p) => p.kind === 0 && p.obsEnd === at(d, 11)) && pm.every((p) => p.strikeAt), JSON.stringify(pm.map((p) => [p.kind, p.obsEnd, p.strikeAt])));
  const pd = planOuvertures({ nowS: at(d, 14), actifs, ferie, v3: true }).find((p) => p.kind === KIND_ID.DAILY);
  t('C11 at 14:00 EST the daily planned is TOMORROW\'s close (today\'s K, yesterday close, is past)', pd && pd.obsEnd === close(d + 1) && pd.strikeAt === close(d), JSON.stringify(pd, (k, v) => typeof v === 'bigint' ? String(v) : v)); }

/* (D) wiring */
{ const kp = readFileSync('prediction-keeper.js', 'utf8'), bv = readFileSync('betvault.js', 'utf8');
  t('D1 the keeper sends lockStrike for that action, and plans with its v3 option', kp.includes("action === 'lockStrike' ? calls.lockStrike(k.id)") && kp.includes('horaires: hor, v3 })'));
  t('D2 the 24/7 BetVault keeper stops betting at the V3 close', bv.includes('bettingClosesAt({ ...m, obsEnd: Number(m.obsEnd), strikeAt: m.strikeAt ? Number(m.strikeAt) : null }) - MIN_LEFT_S')); }
/* (I) where an opening goes (live 05/12: V3's operator was the V2-bound sandbox; 2 openings landed on V2) */
{ const ME = '0x' + 'a'.repeat(40), SBX = '0x' + 'b'.repeat(40), V3G = '0x' + 'c'.repeat(40), V2G = '0x' + 'd'.repeat(40);
  const R = (o) => routeOuverture({ moi: ME, sandbox: SBX, contrat: V3G, ...o });
  t('I1 the sandbox bound to ANOTHER game: nothing is opened, and the reason names both games', R({ operateur: SBX, marcheDuSandbox: V2G }).via === null && R({ operateur: SBX, marcheDuSandbox: V2G }).pourquoi.includes(V2G) && R({ operateur: SBX, marcheDuSandbox: V2G }).pourquoi.includes(V3G));
  t('I2 the sandbox game not read: nothing is opened', R({ operateur: SBX, marcheDuSandbox: null }).via === null);
  t('I3 the sandbox bound to THIS game: via the sandbox; the keeper itself as operator: direct', R({ operateur: SBX, marcheDuSandbox: V3G.toUpperCase().replace('0X', '0x') }).via === 'sandbox' && R({ operateur: ME }).via === 'direct');
  t('I4 another operator, or none read: nothing', R({ operateur: V2G }).via === null && R({ operateur: null }).via === null && routeOuverture({ operateur: SBX, moi: ME, sandbox: null, contrat: V3G }).via === null);
  const kp = readFileSync('prediction-keeper.js', 'utf8'), sv = readFileSync('serveur-web.js', 'utf8');
  t('I5 the keeper reads the sandbox MARKET() and routes with it', kp.includes("if (SB && opA === SB) { const w = mot(await rpc('eth_call', [{ to: SB, data: SEL_MARKET }, 'latest']), 0);") && kp.includes('const route = routeOuverture({ operateur: opA, moi, sandbox: SB, marcheDuSandbox: marcheSb, contrat: C });') && kp.includes("const viaSandbox = route.via === 'sandbox';"));
  t('I6 the visitor card is offered only when the sandbox game is the game served', sv.includes('if (sbJeu !== PREDICTION_ADR) { res.end(JSON.stringify({ ok: false') && sv.includes("data: '0xf46f16c2' /* MARKET() */") && SEL_MARKET === '0xf46f16c2'); }
/* (H) the holiday window the keeper reads covers every day the V3 planner asks (live 05/12: a weekly's K asked 3 days back, outside d-1) */
{ let lo = Infinity, hi = -Infinity, outside = 0, plans = 0;
  const actifs = [{ id: 0, feed: '0x' + '1'.repeat(40), capOff: 5n, capSession: 5n, capLong: 5n }];
  for (let now = K_AT - 40 * 86400; now <= K_AT + 40 * 86400; now += 1800) {
    const d0 = localDay(now);
    const ferie = (d) => { lo = Math.min(lo, d - d0); hi = Math.max(hi, d - d0); if (d < d0 - FERIES_AVANT || d > d0 + FERIES_APRES) outside++; return false; };
    plans += planOuvertures({ nowS: now, actifs, ferie, v3: true }).length;
  }
  t('H1 80 days, every 30 min: the V3 planner asks holiday() only inside [today - FERIES_AVANT, today + FERIES_APRES]', outside === 0 && plans > 0, 'asked from ' + lo + ' to ' + hi + ' days, ' + outside + ' outside');
  t('H2 and it does reach back (the window had to grow): it asked at least 3 days back', lo <= -3, 'min ' + lo);
  const kp = readFileSync('prediction-keeper.js', 'utf8');
  t('H3 lireFeries reads that window', kp.includes('for (let d = d0 - FERIES_AVANT; d <= d0 + FERIES_APRES; d++) {')); }
/* (G) the 24/7 BetVault keeper on a pending line */
{ const bv = readFileSync('betvault-keeper.js', 'utf8');
  const v = { keeper: '0x' + 'a'.repeat(40), paused: false, admitted: true, stopped: false, style: 1, perBet: 100000n, leftToday: 1000000n };
  const mk = { id: 1, asset: 0, kind: 0, mode: 1, state: 1, obsEnd: OBS, cap: 10000000n, strike: 0n, pot: [0n, 0n], strikeAt: K_AT };
  const pb = (pastE8) => planBet({ vault: v, me: v.keeper, market: mk, nowS: K_AT - 7200, priceE8: 10100000000n, pastE8 });
  t('G1 planBet passes the price 1 h ago: a rise bet (style 1), no past = skip', pb(10000000000n).side === 0 && pb(10200000000n).side === 1 && pb(null).skip && /trend not read/.test(pb(null).skip), JSON.stringify([pb(10000000000n), pb(null)], (k, x) => typeof x === 'bigint' ? String(x) : x));
  t('G2 the keeper reads that past price from the GAME, TREND_LOOKBACK_S earlier, only for a pending V3 line, and hands it to planBet', bv.includes('if (m.strikeAt && BigInt(m.strike) === 0n) past = decodePrice(await call(C, m.mode === 0 ? bvRead.poolPriceAt(m.asset, ts - TREND_LOOKBACK_S) : bvRead.twoFamilyAt(m.asset, ts - TREND_LOOKBACK_S)));') && bv.includes('ownerSide: os, pastE8: past });'));
  t('G3 the lookback is one hour', TREND_LOOKBACK_S === 3600); }
/* (E) the server switch: PREDICTION_V3_* on top of V2 */
{ const rec = { chain: 8453, address: '0x' + '1'.repeat(40), block: 100 }, V2 = { PREDICTION_V2_ADDRESS: '0x' + '2'.repeat(40), PREDICTION_V2_BLOCK: '200' };
  const A3 = '0x' + '3'.repeat(40);
  const j = resoudreJeu({ record: rec, env: { ...V2, PREDICTION_V3_ADDRESS: A3, PREDICTION_V3_BLOCK: '300', BETVAULT_FACTORY_LEGACY: '0x' + '4'.repeat(40), BETVAULT_FACTORY_LEGACY_BLOCK: '201' } });
  t('E1 V2 + V3 env: serves v3, the V2 game becomes the legacy (its feed file and its factory), recordJs points at v3', j.version === 'v3' && j.actif.address === A3 && j.legacy && j.legacy.address === V2.PREDICTION_V2_ADDRESS && j.fichierActif === FICHIER_FLUX.v3 && j.fichierLegacy === FICHIER_FLUX.v2 && j.factoryLegacy && j.factoryLegacy.block === 201 && j.recordJs.includes(A3) && j.pourquoi === null, JSON.stringify(j));
  const bad = (e) => resoudreJeu({ record: rec, env: { ...V2, ...e } });
  t('E2 a bad V3 env never half-switches: stays on v2 and says why', [{ PREDICTION_V3_ADDRESS: A3 }, { PREDICTION_V3_ADDRESS: A3, PREDICTION_V3_BLOCK: '200' }, { PREDICTION_V3_ADDRESS: V2.PREDICTION_V2_ADDRESS, PREDICTION_V3_BLOCK: '300' }, { PREDICTION_V3_ADDRESS: rec.address, PREDICTION_V3_BLOCK: '300' }, { PREDICTION_V3_ADDRESS: 'x', PREDICTION_V3_BLOCK: '300' }, { PREDICTION_V3_ADDRESS: A3, PREDICTION_V3_BLOCK: '300', PREDICTION_V3_TX: '0x12' }].every((e) => { const r = bad(e); return r.version === 'v2' && /no v3 switch/.test(r.pourquoi || ''); }));
  t('E3 no V3 env: exactly the V2 result; legacy off honoured on v3', JSON.stringify(resoudreJeu({ record: rec, env: V2 })).includes('"version":"v2"') && resoudreJeu({ record: rec, env: { ...V2, PREDICTION_V3_ADDRESS: A3, PREDICTION_V3_BLOCK: '300', PREDICTION_LEGACY_V1: 'off' } }).legacy === null);
  const srv = readFileSync('serveur-web.js', 'utf8');
  t('E4 the server runs the keeper in v3 mode only when the v3 game is served', srv.includes("v3: JEU.version === 'v3'")); }
/* (F) what the page and the agents see while the line is not read */
{ const mk = (o = {}) => ({ id: 3, asset: 0, kind: 0, mode: 1, state: 1, outcome: 0, venues: 1, obsEnd: OBS, cap: 10000000n, strike: 0n, price: 0n, fee: 0n, pot: [0n, 0n], paid: 0n, claimedStake: 0n, strikeAt: K_AT, ...o });
  const r = marketRow(mk(), K_AT - 7200, ['AAA']), r2 = marketRow(mk({ strike: 12345678900n }), K_AT + 60, ['AAA']), r1 = marketRow(mk({ strikeAt: null, strike: 12345678900n }), OBS - 7200, ['AAA']);
  t('F1 V3 before lockStrike: kPending, the window names the time the line is read (never "0.00 USD")', r.kPending === true && r.kAt === K_AT && /price read at/.test(r.window) && !/0.00 USD/.test(r.window), r.window);
  t('F2 once K is locked, or on V2: not pending, the line in USD', r2.kPending === false && /USD$/.test(r2.window) && r1.kPending === false && r1.kAt === null);
  const P = (style, price, pastPrice, o = {}) => autoPick({ price, strikeE8: 0n, modeIdx: 1, style, pastPrice, ...o });
  t('F3 pending line, follow = the last hour trend: up -> YES, down -> NO', P('follow', 101, 100).side === 0 && P('follow', 99, 100).side === 1);
  t('F3b fade = the opposite: up -> NO, down -> YES', P('fade', 101, 100).side === 1 && P('fade', 99, 100).side === 0);
  t('F3c a move inside the refund band (51 bps two-family, 25 bps pool) is no trend: sit out', P('follow', 100.5, 100).side === null && /no clear trend/.test(P('fade', 100.5, 100).why) && P('follow', 100.3, 100, { modeIdx: 0 }).side === 0 && P('follow', 100.2, 100, { modeIdx: 0 }).side === null);
  t('F3d no price 1 h ago (or now): sit out, never a guess', P('follow', 101, null).side === null && P('follow', 101, 0).side === null && P('fade', NaN, 100).side === null && /trend not read/.test(P('follow', 101, null).why));
  t('F3e balance needs no line: faces the bigger pot, waits when equal', P('balance', 0, null, { potYes: 1n, potNo: 5n }).side === 0 && P('balance', 0, null, { potYes: 5n, potNo: 1n }).side === 1 && P('balance', 0, null).side === null);
  t('F3f a read line keeps the old rule (price vs K, pastPrice ignored)', autoPick({ price: 130, strikeE8: 12345678900n, modeIdx: 1, style: 'follow', pastPrice: 999 }).side === 0 && autoPick({ price: 120, strikeE8: 12345678900n, modeIdx: 1, style: 'follow', pastPrice: 1 }).side === 1);
  t('F4 the question for a pending line is a move between two times', questionUp('AAA', '12:00', '15:00') === 'Will AAA be higher at 15:00 than at 12:00?');
  const ph = readFileSync('prediction.html', 'utf8');
  t('F5 the page uses it: tile, tooltip, price cell and the stock row', ph.includes("r.kPending ? 'Higher at '") && ph.includes('r.kPending ? questionUp(') && ph.includes("px.textContent = r.kPending ?") && ph.includes("nxt.kPending ? ' · line read at '") && ph.includes('row.kPending ?')); }
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
