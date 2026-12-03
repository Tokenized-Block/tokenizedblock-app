/* test-spore-keeper-v16-20261201.mjs -- spore-keeper.js on a Spore v1.6 factory: the send guard for revive / fundPurse / familyGive, the
 *   feature detection (a v1.5 factory: no purse read at all), and scripted rounds: a living sibling refills a braked one through its purse
 *   (familyGive when the purse holds enough, fundPurse first otherwise), a braked Spore holding 1 USDC is revived, and nothing is sent to
 *   another person's Spore or through a purse the maker does not vouch for. A throw-away key generated here (never a real key).
 *   NE PROUVE PAS: a real node, the contracts themselves (forge-spore fork tests do), the page. */
import { randomBytes } from 'node:crypto';
import { adresseDe } from './signeur-secp256k1.js';
import { verifierEnvoiSpore, creerKeeperSpore, HISTORIQUE_MAX } from './spore-keeper.js';
import { SP_SEL, SP_TOPIC, spData } from './spore.js';
import { deskSel, deskData } from './spore-gasdesk.js';
import { BORNES_DEFAUT } from './prediction-keeper.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const F = '0x' + 'f'.repeat(40), A = '0x' + 'a'.repeat(40), S = '0x' + 'b'.repeat(40), X = '0x' + 'e'.repeat(40), U = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const PA = '0x' + 'ab'.repeat(20), PS = '0x' + 'cd'.repeat(20), M = '0x' + '4d'.repeat(20), P = '0x' + '11'.repeat(20), Q = '0x' + '22'.repeat(20);
const DSK = '0x' + '5d'.repeat(20);

/* (A) the guard */
{
  const base = { chainId: 8453, value: 0n, gas: 300000n, maxFeePerGas: 1000000n };
  const purses = { braked: new Set([S]), byBody: new Map([[A, { purse: PA, balance: 1_000_000n, fundCap: 850_000n + 1_000_000n, budgetLeft: 750_000n }], [S, { purse: PS, balance: 0n, fundCap: 100_000n, budgetLeft: 0n }]]) };
  const g = (tx, prevu, ps = purses) => { try { verifierEnvoiSpore({ ...base, ...tx }, { spores: new Set([A, S]), factory: F, chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu, purses: ps }); return null; } catch (e) { return e.message; } };
  const give = (to, amt, dest = S) => ({ to, data: spData.familyGive(dest, amt) });
  const pv = (amt, dest = S, body = A) => ({ kind: 'familyGive', body, to: dest, amount: amt });
  t('familyGive on the body\'s own purse, to a known Spore, within budget and balance: allowed', g(give(PA, 500_000n), pv(500_000n)) === null);
  t('familyGive to an UNKNOWN address: refused', g(give(PA, 500_000n, X), pv(500_000n, X)) !== null);
  t('familyGive sent on ANOTHER body\'s purse (S\'s purse for a gift planned from A): refused', g(give(PS, 500_000n), pv(500_000n)) !== null);
  t('familyGive sent to the body itself or to an unknown contract instead of its purse: refused', g(give(A, 500_000n), pv(500_000n)) !== null && g(give(X, 500_000n), pv(500_000n)) !== null);
  t('familyGive to the giver itself, or to its own purse: refused', g(give(PA, 500_000n, A), pv(500_000n, A)) !== null && g(give(PA, 500_000n, PA), pv(500_000n, PA)) !== null);
  t('familyGive above the day\'s family budget left (0.75): refused', g(give(PA, 800_000n), pv(800_000n)) !== null);
  t('familyGive above what the purse holds: refused', g(give(PA, 500_000n), pv(500_000n), { byBody: new Map([[A, { purse: PA, balance: 400_000n, fundCap: 2_000_000n, budgetLeft: 750_000n }]]) }) !== null);
  t('familyGive data not as planned (other amount / other recipient): refused', g(give(PA, 400_000n), pv(500_000n)) !== null && g({ to: PA, data: spData.familyGive(X, 500_000n) }, pv(500_000n)) !== null);
  t('familyGive from a body with no purse made yet, or an unknown body: refused', g(give(PA, 1n), pv(1n), { byBody: new Map([[A, { purse: null, balance: 0n, fundCap: 600_000n, budgetLeft: 500_000n }]]) }) !== null
    && g(give(PA, 1n), pv(1n, S, X)) !== null);
  t('familyGive / fundPurse / revive with NO purse data (a v1.5 factory): purse calls refused', g(give(PA, 1n), pv(1n), null) !== null && g({ to: A, data: spData.fundPurse(1n) }, { kind: 'fundPurse', body: A, amount: 1n }, null) !== null);
  t('fundPurse to a known body, within fundCap - balance: allowed', g({ to: A, data: spData.fundPurse(850_000n) }, { kind: 'fundPurse', body: A, amount: 850_000n }) === null);
  t('fundPurse above fundCap - balance: refused', g({ to: A, data: spData.fundPurse(850_001n) }, { kind: 'fundPurse', body: A, amount: 850_001n }) !== null);
  t('fundPurse to an unknown address, to a purse, or 0: refused', g({ to: X, data: spData.fundPurse(1n) }, { kind: 'fundPurse', body: X, amount: 1n }) !== null
    && g({ to: PA, data: spData.fundPurse(1n) }, { kind: 'fundPurse', body: A, amount: 1n }) !== null && g({ to: A, data: spData.fundPurse(0n) }, { kind: 'fundPurse', body: A, amount: 0n }) !== null);
  t('fundPurse with data not as planned: refused', g({ to: A, data: spData.fundPurse(2n) }, { kind: 'fundPurse', body: A, amount: 1n }) !== null);
  t('revive to a known Spore read braked: allowed; to a known Spore NOT read braked: refused; no purse data (v1.5): refused', g({ to: S, data: spData.revive() }, { kind: 'revive', body: S }) === null
    && g({ to: A, data: spData.revive() }, { kind: 'revive', body: A }) !== null && g({ to: S, data: spData.revive() }, { kind: 'revive', body: S }, null) !== null);
  t('revive to an unknown one or unplanned: refused', g({ to: X, data: spData.revive() }, { kind: 'revive', body: X }) !== null && g({ to: S, data: spData.revive() }, { kind: 'wake', body: S }) !== null);
  t('a USDC transfer dressed as a family gift: refused', g({ to: PA, data: '0xa9059cbb' + S.slice(2).padStart(64, '0') + (500000).toString(16).padStart(64, '0') }, pv(500_000n)) !== null);
  t('value / gas caps still apply to the new calls', g({ ...give(PA, 1n), value: 1n }, pv(1n)) !== null && g({ ...give(PA, 1n), gas: 9000000n }, pv(1n)) !== null);
}

/* (B) scripted chains */
const cle = '0x' + randomBytes(32).toString('hex'), moi = adresseDe(cle).toLowerCase();
const word = (x) => BigInt(x).toString(16).padStart(64, '0');
const DNA = 7n ** 90n;
const TS = 20_000 * 86400 + 3600, DAY = BigInt(Math.floor(TS / 86400));
function chaine(o = {}) {
  const c = { brakedS: true, v15: false, maker: M, makerFactory: F, purseA: PA, purseOfA: PA, purseBal: 1_000_000n, ownerS: P, cashS: 200_000n, famille: true, seule: true, ...o };
  const sent = [], lus = [];
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') { c.blocs = (c.blocs || 0) + 1; return { number: '0x64', timestamp: '0x' + (TS + c.blocs).toString(16), baseFeePerGas: '0x100000' }; }
    if (m === 'eth_getLogs' && c.logs) return p[0].fromBlock === '0xa' ? c.logs : [];
    if (m === 'eth_getLogs') return p[0].fromBlock === '0xa' ? [A, S].map((s) => ({ topics: [SP_TOPIC.Hatched, '0x' + word(P)], data: '0x' + word(s) + word(15000000), blockNumber: '0xa' })) : [];
    if (m === 'eth_call') {
      const { to, data, from } = p[0], d = data.toLowerCase(), tl = to.toLowerCase();
      lus.push(d.slice(0, 10));
      if (from) return '0x';                                              /* every simulation passes */
      if (tl === F && d === SP_SEL.KEEPER) return '0x' + word(moi);
      if (tl === F && d === SP_SEL.purseMaker) { if (c.v15) throw new Error('execution reverted'); return '0x' + word(c.maker); }
      if (tl === M && d === SP_SEL.FACTORY) return '0x' + word(c.makerFactory);
      if (tl === M && d.startsWith(SP_SEL.purseOf)) return '0x' + word(d.endsWith(A.slice(2)) ? c.purseOfA : 0);
      if (tl === U) { const who = d.slice(-40); return '0x' + word(who === A.slice(2) ? 20_000_000n : who === S.slice(2) ? c.cashS : who === PA.slice(2) ? c.purseBal : who === DSK.slice(2) ? c.deskBal || 0n : 0n); }
      if (tl === DSK && d === deskSel.KEEPER) return '0x' + word(moi);
      if (tl === PA) {
        if (d === SP_SEL.familyBudget) return '0x' + word(750_000n);
        if (d === SP_SEL.fundCap) return '0x' + word(850_000n);
        if (d === SP_SEL.familyDay) return '0x' + word(DAY);
        if (d === SP_SEL.familyToday) return '0x' + word(0);
        if (d.startsWith(SP_SEL.isFamily)) return '0x' + word(c.famille ? 1 : 0);
        if (d.startsWith(SP_SEL.soleSamePerson)) return '0x' + word(c.seule ? 1 : 0);
      }
      if (tl === A || tl === S) {
        const isA = tl === A;
        if (d === SP_SEL.dna) return '0x' + word(DNA);
        if (d === SP_SEL.picks) return '0x' + word(32) + word(isA ? 0 : 1) + (isA ? '' : word(3));
        if (d === SP_SEL.grownCount) return '0x' + word(isA ? 0 : 1);
        if (d === SP_SEL.keeper) return '0x' + word(moi);
        if (d === SP_SEL.principal) return '0x' + word(isA ? 10_000_000n : 0n);
        if (d === SP_SEL.asleep) return '0x' + word(isA ? 0 : 1);
        if (d === SP_SEL.braked) return '0x' + word(isA ? 0 : (c.brakedS ? 1 : 0));
        if (d === SP_SEL.owners + word(0)) return '0x' + word(isA ? P : c.ownerS);
        if (d === SP_SEL.purse) return '0x' + word(isA ? c.purseA : 0);
        return '0x' + word(0);
      }
      return '0x' + word(0);
    }
    if (m === 'eth_estimateGas') return '0x30000';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x0';
    if (m === 'eth_sendRawTransaction') { sent.push(p[0].toLowerCase()); return '0x' + 'ab'.repeat(32); }
    if (m === 'eth_getTransactionReceipt') return c.recu === undefined ? { status: '0x1' } : c.recu;
    throw new Error('unexpected ' + m);
  };
  const k = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc, corpsParTour: c.corpsParTour || 12, ...(c.plus || {}) });
  return { k, sent, lus, c };
}
const has = (raw, hex) => raw.includes(hex.replace(/^0x/, '').toLowerCase());
const PURSE_SELS = [SP_SEL.braked, SP_SEL.purse, SP_SEL.familyBudget, SP_SEL.fundCap, SP_SEL.familyDay, SP_SEL.familyToday, SP_SEL.purseOf, SP_SEL.isFamily, SP_SEL.soleSamePerson, SP_SEL.childCount];

{ /* v1.5 factory: purseMaker() reverts -> no purse read, ever; read once */
  const { k, sent, lus } = chaine({ v15: true });
  await k.tour(); await k.tour();
  t('v1.5 factory: not one purse / family read in two rounds', !lus.some((s) => PURSE_SELS.includes(s)), lus.filter((s) => PURSE_SELS.includes(s)).join(','));
  t('v1.5 factory: purseMaker() read once, then cached as absent', lus.filter((s) => s === SP_SEL.purseMaker).length === 1, String(lus.filter((s) => s === SP_SEL.purseMaker).length));
  t('v1.5 factory: nothing sent (the braked Spore stays braked), features.purse false', sent.length === 0 && k.etat().features && k.etat().features.purse === false, JSON.stringify(k.etat().features));
}
{ /* v1.6 not linked yet (purseMaker 0): no purse read; asked again next round */
  const { k, sent, lus } = chaine({ maker: '0x' + '0'.repeat(40) });
  await k.tour(); await k.tour();
  t('v1.6 not linked (purseMaker 0): no purse read, nothing sent, purseMaker asked again each round', !lus.some((s) => PURSE_SELS.includes(s)) && sent.length === 0 && lus.filter((s) => s === SP_SEL.purseMaker).length === 2);
}
{ /* the purse holds enough: familyGive on A's purse, to S, 0.75 (the day's budget), not 0.80 */
  const { k, sent } = chaine();
  const r = await k.tour();
  t('v1.6: a living sibling refills its braked sibling: familyGive(S, 0.75) sent ON A\'s purse', r.fait === true && sent.length === 1 && has(sent[0], spData.familyGive(S, 750_000n)) && has(sent[0], PA) && /family gift/.test(r.quoi), JSON.stringify(r));
  t('the keeper reports the purse for the page (strings)', (() => { const a = k.corps().find((x) => x.address === A); return a && a.purse && a.purse.address === PA && a.purse.budgetLeft === '750000'; })(), JSON.stringify(k.corps().map((x) => x.purse)));
}
{ /* the purse is short: fundPurse first, of what is missing, within fundCap */
  const { k, sent } = chaine({ purseBal: 100_000n });
  const r = await k.tour();
  t('v1.6: purse short (0.10 for a 0.75 gift): fundPurse(0.65) sent to A first, no gift yet', r.fait === true && sent.length === 1 && has(sent[0], spData.fundPurse(650_000n)) && !has(sent[0], SP_SEL.familyGive), JSON.stringify(r));
}
{ /* no purse yet: the body makes it on its first fundPurse; the defaults (5 % of principal) bound it */
  const { k, sent } = chaine({ purseA: '0x' + '0'.repeat(40) });
  const r = await k.tour();
  /* 01/12 (Phil: "the Spore handles its x402 tools itself"): a grown awake Spore with no purse makes it first, 0.10 of its own cash */
  t('v1.6: no purse yet: the Spore makes its purse by itself, fundPurse(0.10) sent to A', r.fait === true && sent.length === 1 && has(sent[0], spData.fundPurse(100_000n)) && /make purse/.test(r.quoi), JSON.stringify(r));
}
{ /* the braked Spore holds 1 USDC: revive() first */
  const { k, sent } = chaine({ cashS: 1_000_000n });
  const r = await k.tour();
  t('v1.6: a braked Spore holding 1 USDC (keeper still set): revive() sent to it, before any gift', r.fait === true && sent.length === 1 && has(sent[0], SP_SEL.revive) && has(sent[0], S), JSON.stringify(r));
}
{ /* principal 0 but braked() false (emptied by its child, review R4-3): no gift, no revive even holding 1 USDC */
  const a = chaine({ brakedS: false }); await a.k.tour();
  const b = chaine({ brakedS: false, cashS: 1_000_000n }); await b.k.tour();
  t('v1.6: principal 0 but braked() false: no refill, no revive (braked() is the test, not principal)', a.sent.length === 0 && b.sent.length === 0);
}
{ /* one body a round: the braked sibling was read in an earlier round; it got 1 USDC since. Its balance is read again before deciding */
  const { k, sent, c } = chaine({ corpsParTour: 1 });
  await k.tour(); await k.tour();   /* round 1 reads A (no family known yet), round 2 reads S (0.20, nothing to do) */
  const avant = sent.length; c.cashS = 1_000_000n;
  await k.tour();                   /* round 3 reads A only: S is stale (0.20) in its last read */
  t('a braked sibling read in an earlier round is re-read before a gift (no gift on a stale 0.20 once it holds 1 USDC)', avant === 0 && sent.length === 0, avant + ' / ' + sent.length);
}
{ /* another person's Spore: nothing */
  const { k, sent } = chaine({ ownerS: Q });
  await k.tour();
  t('v1.6: the braked Spore belongs to another person: nothing sent', sent.length === 0);
}
{ /* the purse says "not family" / "not one same person": nothing */
  const a = chaine({ famille: false }); await a.k.tour();
  const b = chaine({ seule: false }); await b.k.tour();
  t('v1.6: the purse answers isFamily false, or soleSamePerson false: nothing sent', a.sent.length === 0 && b.sent.length === 0);
}
{ /* the body names a purse the maker does not vouch for: ignored */
  const { k, sent } = chaine({ purseOfA: X });
  await k.tour();
  t('v1.6: body.purse() differs from maker.purseOf(body): no gift, no funding', sent.length === 0 && k.etat().erreurs.some((e) => /purseOf/.test(e.t)), JSON.stringify(k.etat().erreurs));
}
{ /* a maker that names another factory: no purse used */
  const { k, sent, lus } = chaine({ makerFactory: X });
  await k.tour();
  t('v1.6: a purseMaker naming another factory: no purse read, nothing sent', sent.length === 0 && !lus.some((s) => s === SP_SEL.purse));
}
{ /* 01/12: Phil's Spore 2 moved (Migrated(old indexed, spore indexed, amount)) and the keeper, reading only Hatched/Bred, never saw it */
  const OLD = '0x' + 'cc'.repeat(20);
  const logs = [{ topics: [SP_TOPIC.Migrated, '0x' + word(OLD), '0x' + word(A)], data: '0x' + word(13188200), blockNumber: '0xa' },
    { topics: [SP_TOPIC.Hatched, '0x' + word(P)], data: '0x' + word(S) + word(15000000), blockNumber: '0xa' }];
  const { k } = chaine({ logs });
  await k.tour();
  t('a MIGRATED Spore is found (topic 2), next to a hatched one; old -> new is kept for the page', k.etat().spores === 2 && k.deplaces()[OLD] === A, JSON.stringify({ n: k.etat().spores, d: k.deplaces() }));
}

/* (C) 01/12 (Phil: "see the transactions between them live"): what got INCLUDED is kept for the page, in memory, HISTORIQUE_MAX at most */
{
  const { k, sent } = chaine();
  t('history: empty before anything is sent', Array.isArray(k.historique()) && k.historique().length === 0);
  const r = await k.tour();
  t('history: a gift SENT but not yet seen included is not in it', r.fait === true && sent.length === 1 && k.historique().length === 0, JSON.stringify(k.historique()));
  await k.tour();   /* this round follows the transaction in flight: its receipt says included */
  const h = k.historique(), g = h.find((x) => x.kind === 'familyGive');
  t('history: the included familyGive is there with its giver, its recipient Spore and its raw USDC amount (a string)', !!g && g.body === A && g.to === S && g.amount === '750000' && g.hash === r.hash && /^0x[0-9a-f]{64}$/.test(g.hash) && Number.isFinite(Date.parse(g.at)), JSON.stringify(h));
  t('history: it carries the reason the keeper gave, and its newest line is what etat().dernier says', !!g && typeof g.why === 'string' && g.why.length > 0 && k.etat().dernier.hash === h[0].hash, JSON.stringify(g));
  t('history: a copy is handed out (a reader cannot write the keeper\'s own)', (() => { const x = k.historique(); const n = x.length; x.length = 0; if (k.historique()[0]) k.historique()[0].kind = 'x'; return n > 0 && k.historique().length === n && k.historique()[0].kind !== 'x'; })());
}
{ /* a reverted transaction is not history; nor one never included */
  const { k, sent } = chaine({ recu: { status: '0x0' } });
  await k.tour(); await k.tour();
  t('history: a REVERTED gift is not in it', sent.length >= 1 && k.historique().length === 0, JSON.stringify(k.historique()));
  const b = chaine({ recu: null });
  await b.k.tour(); await b.k.tour();
  t('history: a gift with no receipt yet is not in it', b.sent.length === 1 && b.k.historique().length === 0);
}
{ /* the first fundPurse of a Spore is told apart: it made its purse */
  const { k } = chaine({ purseA: '0x' + '0'.repeat(40) });
  await k.tour(); await k.tour();
  const m = k.historique().find((x) => x.kind === 'makePurse');
  t('history: a Spore making its purse is kept as "makePurse", 0.10, no recipient', !!m && m.body === A && m.amount === '100000' && m.to === null, JSON.stringify(k.historique()));
}
{ /* bounded: each round sees the last gift included and sends one more */
  const { k, sent } = chaine();
  for (let i = 0; i < HISTORIQUE_MAX + 60 && sent.length < HISTORIQUE_MAX + 15; i++) await k.tour();
  const h = k.historique();
  t('history: bounded to ' + HISTORIQUE_MAX + ' (' + sent.length + ' sent here), newest first', HISTORIQUE_MAX === 200 && sent.length > HISTORIQUE_MAX && h.length === HISTORIQUE_MAX && h.every((x, i) => i === 0 || Date.parse(h[i - 1].at) >= Date.parse(x.at)), sent.length + ' sent, ' + h.length + ' kept, waiting ' + JSON.stringify(k.etat().attente) + ' ' + k.etat().etat);
}


{ /* 2026-12-03 review: a gas desk call that throws never stops the keeper (5 failed rounds would end every trade and loss stop) */
  const gaz = (boom) => ({ check: ({ kind }) => { if (boom && kind === 'convert') { n++; throw new Error('refused by the guard'); } return null; }, spend() {}, waitOf: () => null, owed: () => 0n, paid() {}, payment: () => null });
  let n = 0;
  const o = (boom) => ({ famille: false, brakedS: false, deskBal: 2_000_000n, plus: { gasDesk: DSK, gaz: gaz(boom) } });
  { const { k, sent } = chaine(o(false)); const r = await k.tour(); t('gas desk: 2 USDC in it, a quiet round sends convert()', r.fait === true && sent.length === 1 && has(sent[0], deskData.convert()), JSON.stringify(r)); }
  const { k, sent } = chaine(o(true)); for (let i = 0; i < 7; i++) await k.tour();
  const e = k.etat(); t('gas desk: 7 rounds where its call throws: the keeper stays ON, the error is said', n === 7 && sent.length === 0 && e.etat === 'ON' && e.echecsSuite === 0 && e.erreurs.some((x) => /gas desk convert/.test(x.t)), n + ' ' + JSON.stringify(e.etat) + JSON.stringify(e.erreurs));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
