/* test-spore-cushion-20261206.mjs -- P1 (PLAN-spore-stabilite-20261206.md): in hold mode a Spore keeps half of what was put in OUT of the
 *   stock market. Pure rule (spore.js cushionPull / cushionHolds / cushionFeedOver), the keeper step, the buy gate on the server.
 *   DOES NOT PROVE: a live pull (the first keeper round after deploy does: its log line "cushion"), the vault keeper's real timing, any return. */
import { readFileSync } from 'node:fs';
import { cushionPull, cushionHolds, cushionFeedOver, cushionAllowed, CUSHION_BPS, CUSHION_DUST } from './spore.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + JSON.stringify(d, (k, v) => (typeof v === 'bigint' ? v.toString() : v)).slice(0, 300) : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const NOW = 1796560000, DAY = Math.floor(NOW / 86400);
/* a cash-only running vault holding `usdc` (priced: value = usdc, base = usdc, stop 6 %) */
const cv = (addr, usdc, o = {}) => ({ address: addr, status: 1, priced: true, usdcBalance: BigInt(usdc), valueAtTwap: BigInt(usdc), base: BigInt(usdc), stopLossBps: 600, stockBalance: 0n, tradeCount: 0, ...o });
/* principal and vault USDC as /api/spores showed 0xb5cc on 06/12; its weights were NOT read on chain: these are illustrative (sum 10000) */
const body = (o = {}) => ({ address: '0xb5cc', dna: 7n, asleep: false, braked: false, picks: [2, 5, 0], pickCount: 3, grownCount: 3, principal: 5710347n, weightsBps: [1765, 3756, 4479],
  pullDay: BigInt(DAY), pulledToday: 0n, vaults: [cv('0xa1', 1007877), cv('0xa2', 2144828), cv('0xa3', 2080280)], ...o });

t('the cushion is half (5000 bps), dust 0.10 USDC', CUSHION_BPS === 5000n && CUSHION_DUST === 100000n);
const b = body();
t('allowed market share = principal x 50 % x weight (vault 1: 5.710347 x 0.5 x 0.3756 = 1.072403)', cushionAllowed(b, 1) === 1072403n, cushionAllowed(b, 1));
const d1 = cushionPull(b, NOW);
t('first pull: the vault most above its share (vault 1), all its excess (2.144828 - 1.072403)', d1 && d1.kind === 'pull' && d1.i === 1 && d1.amount === 2144828n - 1072403n, d1);
/* play the pulls until none: what is left in the vaults = the market share, the rest is in the body */
let x = body(), pulled = 0n, n = 0;
for (let d; (d = cushionPull(x, NOW)) && n < 10; n++) {
  const vs = x.vaults.map((v, i) => (i === d.i ? cv(v.address, v.usdcBalance - d.amount) : v));
  x = { ...x, vaults: vs, pulledToday: x.pulledToday + d.amount }; pulled += d.amount;
}
const left = x.vaults.reduce((s, v) => s + v.usdcBalance, 0n);
const share = [0, 1, 2].reduce((s, i) => s + cushionAllowed(b, i), 0n);
t('all pulls of one day: ' + n + ' calls, ' + pulled + ' back in the body, ' + left + ' left for the market = exactly the 3 shares (' + share + ', half of 5.710347 to 3 units of rounding)',
  n >= 2 && n <= 3 && pulled + left === 5232985n && left === share && share <= 5710347n / 2n && share >= 5710347n / 2n - 3n, { n, pulled, left, share });
t('within the contract\'s daily pull room (50 % of principal)', x.pulledToday <= 5710347n * 5000n / 10000n);
t('once taken: no more pull, and no vault holds its buy any more', cushionPull(x, NOW) === null && x.vaults.every((v) => cushionHolds(x, v.address) === null));
t('before: each vault above its share holds its buy, with the amount in words', /keeps 1072425 of it in USDC/.test(String(cushionHolds(b, '0xa2'))) && cushionHolds(b, '0xA2') !== null, cushionHolds(b, '0xa2'));
/* never touched */
t('a vault that holds stock is never pulled (it would mean selling) and never held back', (() => { const y = body({ vaults: [cv('0xa1', 0, { stockBalance: 5n, valueAtTwap: 1007877n }), cv('0xa2', 1072403), cv('0xa3', 1040140)] }); return cushionPull(y, NOW) === null && cushionHolds(y, '0xa1') === null; })());
t('a vault that already traded is not cash-only: untouched', cushionPull(body({ vaults: b.vaults.map((v) => ({ ...v, tradeCount: 2 })) }), NOW) === null);
t('a stopped vault (status 3) never trades again: all of its USDC is cushion', (() => { const y = body({ vaults: [cv('0xa1', 500000, { status: 3 }), cv('0xa2', 1072403), cv('0xa3', 1040140)] }); const d = cushionPull(y, NOW); return cushionAllowed(y, 0) === 0n && d && d.i === 0 && d.amount === 500000n; })());
t('a paused vault (status 2, body asleep) keeps its share', cushionAllowed(body({ vaults: [cv('0xa1', 1007877, { status: 2 }), ...b.vaults.slice(1)] }), 0) === cushionAllowed(b, 0) && cushionAllowed(b, 0) > 0n);
t('no pull: asleep, braked, not revealed, not fully grown', cushionPull(body({ asleep: true }), NOW) === null && cushionPull(body({ braked: true }), NOW) === null && cushionPull(body({ dna: 0n }), NOW) === null && cushionPull(body({ grownCount: 2 }), NOW) === null);
t('no pull: the daily counter not read (never guessed), or less than 0.10 left today', cushionPull(body({ pullDay: null }), NOW) === null && cushionPull(body({ pulledToday: 5710347n * 5000n / 10000n - 99999n }), NOW) === null);
t('the pull is cut to today\'s room', (() => { const d = cushionPull(body({ pulledToday: 5710347n * 5000n / 10000n - 300000n }), NOW); return d && d.amount === 300000n; })());
t('no pull pullSafe refuses (running, priced, base not read)', cushionPull(body({ vaults: b.vaults.map((v) => ({ ...v, base: undefined })) }), NOW) === null);
t('an excess under 0.10 USDC is left (more gas than it moves)', (() => { const a = [0, 1, 2].map((i) => cushionAllowed(b, i)); return cushionPull(body({ vaults: [cv('0xa1', a[0] + 99999n), cv('0xa2', a[1]), cv('0xa3', a[2])] }), NOW) === null
    && cushionPull(body({ vaults: [cv('0xa1', a[0] + 100000n), cv('0xa2', a[1]), cv('0xa3', a[2])] }), NOW)?.amount === 100000n; })());
t('feed: above its market share = refused, within = allowed', cushionFeedOver(x, 1, 1n) === true && cushionFeedOver(body({ vaults: [cv('0xa1', 0), ...b.vaults.slice(1)] }), 0, 500000n) === false);

/* the keeper and the server */
const k = lire('spore-keeper.js'), srv = lire('serveur-web.js');
t('keeper: the cushion step runs in hold mode only, with its option, skips a moved body, sends Spore.pull', /if \(HOLD && cushion\) \{\n\s+for \(const e of etats\) \{\n\s+if \(deplace\(e\.address\)\) continue;\n\s+const d = cushionPull\(e, ts\);/.test(k) && /data: spData\.pull\(d\.i, d\.amount\), quoi: 'cushion '/.test(k));
t('keeper: the cushion step comes BEFORE the lending step (the lending rule then lends what came back)', k.indexOf('if (HOLD && cushion) {') > 0 && k.indexOf('if (HOLD && cushion) {') < k.indexOf('/* 8. (v1.11, a lending factory only)'));
t('keeper: a growing-up feed above the market share is refused (no pull / feed loop)', /if \(HOLD && cushion && d\.kind === 'feed' && cushionFeedOver\(e, d\.i, d\.amount\)\)/.test(k));
t('keeper: coussinAttend answers only in hold mode with the cushion on', /coussinAttend: \(vault\) => \{ if \(!HOLD \|\| !cushion\) return null;/.test(k));
t('server: v1.11 keeper gets cushion on unless SPORE_CUSHION=off', /cushion: process\.env\.SPORE_CUSHION !== 'off'/.test(srv));
t('server: a Spore vault\'s buy waits for its cushion, before the gas check', /avantAchat: \(\{ vault, owner \}\) => \(typeof keeperSpore111 !== 'undefined' && keeperSpore111 && keeperSpore111\.coussinAttend \? keeperSpore111\.coussinAttend\(vault\) : null\) \|\| gazSpores\.check\(/.test(srv));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
