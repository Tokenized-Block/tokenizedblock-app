/* 2026-12-08 (Phil: "family.html is not up to date with what really happens"): /api/spores/story told 30 of its 197 moves as "Pays 1.54
 *   USDC." with no word of what: they are bets the Spores placed on the PREVIOUS prediction game (V2, 0x2d61d09e…c989, read from each
 *   tx receipt on 08/12), and the story knew only the game served now (V3). Every game this server ever served now counts as a game.
 *   PROVES: the pure list (prediction-switch.js jeuxConnus) and storyOf on it; the server wiring by text. DOES NOT PROVE: the live page. */
import { readFileSync } from 'node:fs';
import { jeuxConnus } from './prediction-switch.js';
import { storyOf } from './spore-ledger.js';

let ok = 0, ko = 0;
const t = (nom, v, d) => { if (v) { ok++; console.log('  ok  ' + nom); } else { ko++; console.log('  KO  ' + nom + (d === undefined ? '' : ' -- ' + d)); } };

const A1 = '0x' + '1'.repeat(40), A2 = '0x2d61d09e1ea8bf9892c3ea038892348ffb6cc989', A3 = '0x' + '3'.repeat(40);
const record = { chain: 8453, address: A1, block: 100 };
const env = { PREDICTION_V2_ADDRESS: A2, PREDICTION_V2_BLOCK: '200', PREDICTION_V3_ADDRESS: A3, PREDICTION_V3_BLOCK: '300' };
const j = jeuxConnus({ record, env });
t('v1, v2 and v3 are all known games', [A1, A2, A3].every((a) => j.includes(a)), j);
t('with the legacy pass OFF, the v2 game is still a known game (bets were placed on it)', jeuxConnus({ record, env: { ...env, PREDICTION_LEGACY_V1: 'off' } }).includes(A2));
t('v1 only (no switch): one game', JSON.stringify(jeuxConnus({ record, env: {} })) === JSON.stringify([A1]));
t('nothing recorded: no game, no throw', jeuxConnus({}).length === 0);

/* storyOf: a Spore's USDC to the old game is a bet, its return a betBack */
const S = '0x' + 'a'.repeat(40), O = '0x' + 'b'.repeat(40);
const sp = [{ address: S, owners: [O], vaults: [] }];
const rows = [{ b: 1, li: '0x0', tx: '0x01', from: O, to: S, v: '5000000' }, { b: 2, li: '0x0', tx: '0x02', from: S, to: A2, v: '100000' }, { b: 3, li: '0x0', tx: '0x03', from: A2, to: S, v: '150000' }];
const ev = storyOf(sp, rows, { games: new Set(j) });
t('a bet on the old game reads "bet", not "out"', ev.some((e) => e.tx === '0x02' && e.kind === 'bet'), JSON.stringify(ev));
t('its return reads "betBack", not "putIn"', ev.some((e) => e.tx === '0x03' && e.kind === 'betBack'), JSON.stringify(ev));
t('witness: with only v3 known it was "out" (the live defect)', storyOf(sp, rows, { games: new Set([A3]) }).some((e) => e.tx === '0x02' && e.kind === 'out'));

const W = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server: the story counts every known game', /games: new Set\(JEUX_CONNUS\)/.test(W) && /const JEUX_CONNUS = jeuxConnus\(/.test(W));

console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
