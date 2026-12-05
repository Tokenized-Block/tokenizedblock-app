/* test-prediction-v3-keeper-20261205.mjs -- the server's prediction keeper on PredictionMarketV3 (Grok GB-26 fix): K is locked by
 *   lockStrike(id) within GRACE after strikeAt, markets carry a 16th word (strikeAt), betting closes 1 h before strikeAt, and the opener
 *   plans with the contract's default K. V1 / V2 (15 words, strikeAt null) behave exactly as before.
 *   Parity of defaultStrikeAt with the COMPILED contract: parity-prediction-v3-defaultk-anvil-20261205.mjs (base-anvil, 2163/2163).
 *   DOES NOT PROVE: the live V3 (not deployed), the server switch to it (not written yet). */
import { readFileSync } from 'node:fs';
import { dueAction, decodeMarket, bettingClosesAt, data, SEL, GRACE, TWAP_WINDOW, timeLine } from './prediction.js';
import { verifierEnvoi, planOuvertures, defaultStrikeAt, ouvrableV3, KIND_ID, BORNES_DEFAUT, fromLocal, localDay } from './prediction-keeper.js';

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
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
