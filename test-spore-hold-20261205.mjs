/* test-spore-hold-20261205.mjs -- "hold USDC" mode (GB-24 round 2, Phil t1062u / t1064u): the Spores stop opening NEW risk, they keep what they hold.
 *   Study: STUDY-spore-paris-20261205.md (no rule wins after costs; late-bet hole; gas is the leak). What it proves: the strict bet rule
 *   (a bet only where a NON-Phil wallet already holds the other side; never on an unread book; Daily / Weekly no longer exempt), Phil's wallet list,
 *   the vault rule that never re-buys after an exit (restS), and the wiring (solo not opened, no cash into a stock vault, server on by default).
 * NE PROUVE PAS: a live round (the keeper log after the deploy does), any edge (none is claimed). */
import { readFileSync } from 'node:fs';
import { decideBet, genome, PHIL_WALLETS, HOLD_REST_S, holdRule, sporeHoldRuleFromGenome } from './spore.js';
import { soldInCycle } from './agent-vault.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const NOW = 1795981034, B = '0x' + 'b'.repeat(40), G = '0x2d61d09e1ea8bf9892c3ea038892348ffb6cc989', S1 = '0x' + '1'.repeat(40);
let FOL = null; for (let i = 1n; i < 400n && FOL === null; i++) { const d = i * 0x1234567890abcdef1234567890abcdefn * 977n; if (genome(d).weather >= 0.5) FOL = d; }
const body = (o = {}) => ({ address: B, dna: FOL, asleep: false, grownCount: 3, pickCount: 3, cash: 6_000_000n, betAdmitted: true, betPerBet: 1_000_000n, betGame: G, vaults: [{ stock: S1 }], principal: 13_500_000n, ...o });
const assets = new Map([[S1, 0]]);
/* closesAt 10 min ahead: inside the late window (spore-late.js), so the strict cases test the counterparty rule, not the clock */
const mk = (id, kindIdx, closesAt = NOW + 600) => ({ id, asset: 0, betting: true, kindIdx, modeIdx: 0, closesAt, raw: { strike: String(300e8) } });
const prices = new Map([[0, 310e8]]);
const OUT = '0x' + '91'.repeat(20), KIN = '0x' + '92'.repeat(20);
const row = (id, side, agent, owner = agent) => ({ id: String(id), side, agent, owner, amount: '0.10' });
const strict = (mises, ms, kin = new Set([KIN])) => decideBet(body(), { nowS: NOW, markets: ms, prices, assets, staked: new Set(), mises, kin, strict: true, lateBets: true });
const loose = (mises, ms) => decideBet(body(), { nowS: NOW, markets: ms, prices, assets, staked: new Set(), mises, kin: new Set([KIN]) });
const side = loose([], [mk(175, 1)]).side;   /* the side it would take (follower, 310 above 300 -> YES = 0) */

/* 1. Phil's wallets, as the repo records them */
t('Phil wallet list: the DEV wallet, the second dev wallet, the former fee wallet, agent 0xb991', ['0x264496cc303f8dbe49a241ea84cd42be8392bc80', '0x31e0dbc9038c82184b9fa6a90057a3ed500bde3b', '0x37eb9b7ce0b51fe12fbf092026e001918128580a', '0xb991e2bc78bbb5a5105b522ef4aab69517b5b740'].every((a) => PHIL_WALLETS.includes(a)));
t('every entry is a lower-case 20-byte address', PHIL_WALLETS.every((a) => /^0x[0-9a-f]{40}$/.test(a)));
t('the fee wallet a6cf is never written in the list', !PHIL_WALLETS.some((a) => a.startsWith('0xa6cf')));

/* 2. the strict bet rule */
t('as before (not strict): an empty Daily is bet on', loose([], [mk(175, 1)]).kind === 'bet');
t('STRICT, late bets OFF (the default): an outsider in front, in the last minutes, far past the line -> still no bet', decideBet(body(), { nowS: NOW, markets: [mk(175, 1)], prices, assets, staked: new Set(), mises: [row(175, 1, OUT)], kin: new Set([KIN]), strict: true }).kind === 'none');
t('STRICT: an empty Daily is NOT bet on', strict([], [mk(175, 1)]).kind === 'none');
t('STRICT: an empty Weekly is NOT bet on', strict([], [mk(175, 2)]).kind === 'none');
t('STRICT: an empty Hourly is NOT bet on', strict([], [mk(175, 0)]).kind === 'none');
t('STRICT: an unread book (mises null) -> no bet, whatever the market', strict(null, [mk(175, 1)]).kind === 'none' && strict(null, [mk(175, 0)]).kind === 'none');
t('STRICT: an outsider in front on a Daily -> bet', strict([row(175, side ^ 1, OUT)], [mk(175, 1)]).kind === 'bet');
t('STRICT: an outsider in front on an Hourly -> bet', strict([row(175, side ^ 1, OUT)], [mk(175, 0)]).kind === 'bet');
t('STRICT LATE: the same outsider, but 2 h before the cutoff -> no bet (too early, the price can still come back)', strict([row(175, side ^ 1, OUT)], [mk(175, 1, NOW + 7200)]).kind === 'none');
t('STRICT LATE: 1 min before the cutoff -> no bet (the tx could land after the close)', strict([row(175, side ^ 1, OUT)], [mk(175, 1, NOW + 60)]).kind === 'none');
t('STRICT LATE: the side is the leader (310 over a 300 line -> YES 0), the stake is the 0.10 USDC minimum', (() => { const r = strict([row(175, 1, OUT)], [mk(175, 1)]); return r.kind === 'bet' && r.side === 0 && r.amount === 100000n; })(), JSON.stringify(strict([row(175, 1, OUT)], [mk(175, 1)]), (k, v) => typeof v === 'bigint' ? String(v) : v));
t('STRICT LATE: a contrarian genome still takes the leader (no bet against a ~98 % side)', (() => { let C = null; for (let i = 1n; i < 400n && C === null; i++) { const d = i * 0xfedcba0987654321n * 131n; if (genome(d).weather < 0.5) C = d; } const r = decideBet(body({ dna: C }), { nowS: NOW, markets: [mk(175, 1)], prices, assets, staked: new Set(), mises: [row(175, 1, OUT)], kin: new Set([KIN]), strict: true, lateBets: true }); return C !== null && r.kind === 'bet' && r.side === 0; })());
t('STRICT LATE: price too close to the line (300.9 over 300, 0.3 %) -> no bet', decideBet(body(), { nowS: NOW, markets: [mk(175, 1)], prices: new Map([[0, 300.9e8]]), assets, staked: new Set(), mises: [row(175, 1, OUT)], kin: new Set([KIN]), strict: true, lateBets: true }).kind === 'none');
t('STRICT: an outsider on ITS OWN side is no counterparty', strict([row(175, side, OUT)], [mk(175, 1)]).kind === 'none');
t('STRICT: the family in front (by agent or owner) is no counterparty', strict([row(175, side ^ 1, KIN)], [mk(175, 1)]).kind === 'none' && strict([row(175, side ^ 1, OUT, KIN)], [mk(175, 1)]).kind === 'none');
for (const w of PHIL_WALLETS) {
  t('STRICT: Phil wallet ' + w.slice(0, 8) + ' in front (as agent or as owner) is no counterparty, even with an empty kin', strict([row(175, side ^ 1, w)], [mk(175, 1)], new Set()).kind === 'none' && strict([row(175, side ^ 1, OUT, w)], [mk(175, 1)], new Set()).kind === 'none');
}
t('STRICT: a Phil wallet AND an outsider in front -> still none (it never takes the side against Phil)', strict([row(175, side ^ 1, PHIL_WALLETS[3]), row(175, side ^ 1, OUT)], [mk(175, 1)], new Set()).kind === 'none');
t('STRICT: the real book of 2026-12-05 (80 bets, agent 0xb991 owner 0x2644) gives no bet', strict([row(175, side ^ 1, '0xb991e2bc78bbb5a5105b522ef4aab69517b5b740', '0x264496cc303f8dbe49a241ea84cd42be8392bc80')], [mk(175, 1)], new Set()).kind === 'none');
t('STRICT does not weaken the older guards (asleep, under 5 USDC, no price)', decideBet(body({ asleep: true }), { nowS: NOW, markets: [mk(175, 1)], prices, assets, staked: new Set(), mises: [row(175, side ^ 1, OUT)], kin: new Set(), strict: true, lateBets: true }).kind === 'none'
  && decideBet(body({ cash: 6_000_000n, principal: 1n, vaults: [] }), { nowS: NOW, markets: [mk(175, 1)], prices: new Map(), assets, staked: new Set(), mises: [row(175, side ^ 1, OUT)], kin: new Set(), strict: true, lateBets: true }).kind === 'none');

/* 3. the vault rule: after an exit it never buys again; existing take-profit / stop-loss untouched */
const gn = genome(FOL), base = sporeHoldRuleFromGenome(gn, true), hr = holdRule(base);
t('holdRule keeps strategy, take-profit, stop-loss, reserve', hr.strategy === 'hold' && hr.sellLossPct === base.sellLossPct && hr.takeProfitPct === base.takeProfitPct && hr.keepBps === base.keepBps);
t('holdRule: restS = HOLD_REST_S, ten years', hr.restS === HOLD_REST_S && HOLD_REST_S === 10 * 365 * 86400 && base.restS !== HOLD_REST_S);
const sess = { lastStart: { blockNumber: 1, logIndex: 0 }, trades: [{ buy: true, blockNumber: 2, logIndex: 0, decisionHash: '0x' + '0'.repeat(64) }, { buy: false, blockNumber: 3, logIndex: 0, decisionHash: '0x' + '0'.repeat(64) }] };
const sold = (restS, ago) => soldInCycle(sess, { nowSec: 2_000_000_000, lastTradeAt: 2_000_000_000 - ago, restS, holds: false });
t('before: 13 h after a sale a normal Spore vault is out of its rest (it may buy again)', sold(base.restS, 13 * 3600 + 1) === (13 * 3600 + 1 < base.restS));
t('HOLD: one year after a sale the vault is STILL in its exit (no re-buy)', sold(HOLD_REST_S, 365 * 86400) === true);
t('HOLD: a vault with no trade yet is unchanged (the first entry is the hatch itself)', soldInCycle({ lastStart: null, trades: [] }, { nowSec: 5, lastTradeAt: 0, restS: HOLD_REST_S, holds: false }) === false);

/* 4. the wiring (source anchors: the keeper rounds need a node, the live log after the deploy shows them) */
const kp = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8'), sv = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('keeper: option holdUsdc, default OFF (older callers unchanged)', /holdUsdc\s*=\s*false/.test(kp));
t('keeper: solo is not opened in hold mode, but open solo bets still sell / close', /ouvrables = HOLD \? \[\]/.test(kp) && /decideSoloStep\(v, ts\)/.test(kp));
t('keeper: cash is not put into a stock vault in hold mode (feed skipped)', /HOLD && d\.kind === 'feed'/.test(kp));
t('keeper: the bet rule is strict in hold mode', /strict: HOLD/.test(kp));
t('keeper: the vault rule goes through holdRule in hold mode', /HOLD \? holdRule : /.test(kp));
t('keeper: a Spore does not open a paid market in hold mode (no spend for no edge)', /HOLD && JEU && etats\.some/.test(kp) && /!HOLD && JEU && etats\.some/.test(kp));
t('keeper: the page can say it (features.holdUsdc)', /holdUsdc: HOLD/.test(kp));
const pg = readFileSync(new URL('./spore-page.js', import.meta.url), 'utf8'), ht = readFileSync(new URL('./spore.html', import.meta.url), 'utf8');
/* 2026-12-05 (Phil: retire le): the Holding USDC tile is gone from the hatch card; the mode itself and features.holdUsdc stay */
t('page: no Holding USDC tile any more; the server still reports the mode', !ht.includes('quickHold') && !pg.includes('quickHold') && !ht.includes('Holding USDC') && sv.includes('holdUsdc: !!(k && k.hold && k.hold.on)'));
t('server: hold mode ON unless SPORE_HOLD_USDC=off', /holdUsdc: process\.env\.SPORE_HOLD_USDC !== 'off'/.test(sv));
t('wiring: keeper passes lateBets, server reads SPORE_LATE_BETS === on (off by default)', /strict: HOLD, lateBets: !!lateBets, pasts \}/.test(readFileSync('./spore-keeper.js', 'utf8')) && /lateBets: process\.env\.SPORE_LATE_BETS === 'on'/.test(sv));

console.log('\n' + ok + ' ok, ' + ko + ' ko'); process.exit(ko ? 1 : 0);