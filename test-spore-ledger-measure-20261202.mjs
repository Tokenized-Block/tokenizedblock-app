/* test-spore-ledger-measure-20261202.mjs -- the account of a Spore (spore-ledger.js), the measure of its tools (spore-measure.js), the OBSERVED
 *   tool (spore-tools.js). Pure, fake logs. NE PROUVE PAS: the live node's logs (read after the deploy). */
import { ledgerOf, creerRegistre, doorsOf, storyOf } from './spore-ledger.js';
import { creerMesure, ENOUGH } from './spore-measure.js';
import { technicalSignal, toolsGate, SPORE_TOOLS, SHADOW_TOOLS, KEEPER_TOOLS, toolById } from './spore-tools.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + JSON.stringify(d ?? null)); } };
const A = (c) => '0x' + c.repeat(40), B = A('1'), OW = A('9'), GAME = A('7'), TOOL = A('8'), KID = A('2'), VA = A('a'), PU = A('b'), DE = A('c'), X = A('d');
const sp = { address: B, owners: [OW], cash: '1000000', engaged: '200000', purse: { address: PU, balance: '90000' }, solo: { desk: DE, vaults: [A('e')] }, vaults: [{ address: VA, priced: true, value: '1000000', usdc: '0' }] };
const r = (from, to, v, tx = '0x1') => ({ tx, li: '0x0', from, to, v: String(v) });
const L = (rows, o = {}) => ledgerOf(sp, rows, { spores: [sp, { address: KID, owners: [B], vaults: [] }], games: new Set([GAME]), payees: new Set([TOOL]), ...o });
{ const l = L([r(OW, B, 1378721), r(OW, B, 1000000), r(B, VA, 500000), r(B, PU, 97000), r(PU, TOOL, 3000), r(B, GAME, 300000), r(GAME, B, 100000), r(PU, KID, 60000)]);
  t('Phil\'s plain transfer of 1 USDC is "put in", not a gain; moves between its own parts count for nothing', l.putIn === '2378721' && l.tools === '3000' && l.betsOut === '300000' && l.betsBack === '100000' && l.giftsOut === '60000' && l.otherOut === '0', l);
  t('result = worth - put in + gifts given: 2.29 - 2.378721 + 0.06', l.worth === '2290000' && l.result === String(2290000 - 2378721 + 60000), l); }
{ const l = L([r(OW, B, 2000000), r(B, OW, 500000), r(KID, B, 40000), r(X, B, 3000, '0xsale'), r(B, X, 10000)], { sales: new Set(['0xsale']) });
  t('taken out, a gift received, a read sold, an unknown payment out', l.takenOut === '500000' && l.giftsIn === '40000' && l.sold === '3000' && l.otherOut === '10000' && l.putIn === '2000000', l); }
t('the same payment without a verified sale counts as money put in (never as income)', L([r(X, B, 3000, '0xsale')]).putIn === '3000');
t('doors: body, purse, desk, its vaults', doorsOf(sp).join() === [B, PU, DE, VA, A('e')].join());
{ const POOL = A('6'), l = L([r(OW, B, 2000000), r(B, VA, 500000), r(VA, POOL, 500000), r(POOL, VA, 520000), r(A('e'), POOL, 1300000)]); t('its trades with a pool are neither money put in nor taken out', l.putIn === '2000000' && l.otherOut === '0', l);
  const R = (b, from, to, v, tx = '0x' + b) => ({ b, li: '0x0', from, to, v: String(v), tx }), all = [sp, { address: KID, owners: [B], vaults: [] }];
  const s = storyOf(all, [R(1, OW, B, 2000000), R(2, B, VA, 500000), R(3, VA, POOL, 500000), R(4, OW, B, 1000000), R(5, PU, TOOL, 3000), R(6, B, GAME, 100000), R(7, GAME, B, 190000), R(8, B, KID, 60000), R(9, A('e'), POOL, 1300000), R(10, POOL, VA, 520000), R(11, B, OW, 10000), R(12, X, B, 3000, '0xsale')], { games: new Set([GAME]), payees: new Map([[TOOL, 'News search']]), sales: new Set(['0xsale']) });
  t('the story, newest first, each with its transaction', s.map((e) => e.kind).join() === 'sold,takenOut,sell,soloBuy,gift,betBack,bet,tool,putIn,buy,born' && s.find((e) => e.kind === 'buy').i === 0 && s.find((e) => e.kind === 'gift').with === KID && s.find((e) => e.kind === 'tool').tool === 'News search' && s.every((e) => e.tx), s); }
/* the index */
{ const pad = (a) => '0x' + a.slice(2).padStart(64, '0'), chain = [[1010, B, OW, true], [1500, B, OW, true], [4000, PU, B, true]], calls = []; let head = 9000, fail = 0, disk = null;
  const rpc = async (m, p) => { if (m === 'eth_blockNumber') return '0x' + head.toString(16); calls.push(p[0]); if (fail && fail-- > 0) throw new Error('node down');
    const f = parseInt(p[0].fromBlock, 16), to = parseInt(p[0].toBlock, 16), set = p[0].topics[2] || p[0].topics[1], inb = !!p[0].topics[2];
    return chain.filter(([b, dst, src]) => b >= f && b <= to && set.includes(pad(inb ? dst : src))).map(([b, dst, src], i) => ({ transactionHash: '0xt' + b, logIndex: '0x' + i, topics: ['0x', pad(src), pad(dst)], data: '0x64', blockNumber: '0x' + b.toString(16) })); };
  const mk = () => creerRegistre({ from: 1000, lag: 0, windows: 2, lire: () => disk, ecrire: (o) => { disk = JSON.parse(JSON.stringify(o)); } }), g = mk(), one = { address: B };
  await g.avancer(rpc, [one]); t('two windows read, not complete yet, no figure shown before the end', !g.etat().complete && g.rows().length === 3, g.etat());
  fail = 1; const c0 = g.etat().cursor; await g.avancer(rpc, [one]); t('a window that cannot be read is not skipped', g.etat().cursor === c0 && /node down/.test(g.etat().error) && !g.etat().complete);
  for (let i = 0; i < 5; i++) await g.avancer(rpc, [one]); t('read to the head: complete', g.etat().complete && g.etat().cursor === 9001, g.etat());
  const n0 = g.rows().length; for (let i = 0; i < 8; i++) await g.avancer(rpc, [{ address: B, purse: { address: PU } }]); t('a purse seen late: its earlier logs are read back, nothing twice', g.rows().length === n0 && g.etat().complete && g.rows().filter((x) => x.to === PU).length === 1, g.rows());
  t('restart: goes on from the volume', mk().etat().cursor === g.etat().cursor && mk().rows().length === g.rows().length);
  t('another factory block on the volume is not reused', creerRegistre({ from: 2000, lire: () => disk }).rows().length === 0); }
/* the measure */
{ const m = creerMesure(), S = A('5'), c = (o) => ({ at: 1000, spore: B, stock: S, bullish: true, use: 'a bet up', decision: 'go', tools: [{ id: 'news', verdict: 'good' }, { id: 'technical', verdict: 'bad', shadow: true }], ...o });
  t('noted once within the hour; no price, no note', m.noter(c({}), 100) && !m.noter(c({ at: 2000 }), 101) && !m.noter(c({ at: 9000 }), 0) && m.lignes().length === 1);
  m.noter(c({ bullish: false, decision: 'wait' }), 100); m.suivre(() => 103, 1000 + 3600); m.suivre(() => 110, 1000 + 86400);
  const b = m.bilan(); t('go up +3 % = right; a held-back bet DOWN with the price up = the wait was right (its wanted move is -3 %)', b.h1.go.right === 1 && b.h1.go.meanMovePct === 3 && b.h1.wait.meanMovePct === -3 && b.h24.go.meanMovePct === 10, b);
  t('each tool is scored on its own verdict, the observed one too', b.h24.tools.news.right === 2 && b.h24.tools.technical.right === 0 && b.h24.tools.technical.observedOnly && !b.h24.tools.news.observedOnly, b.h24.tools);
  t('two decisions are not enough to say anything', b.enough === false && ENOUGH === 30);
  const l = creerMesure(); l.noter(c({}), 100); l.suivre(() => null, 1000 + 3600); t('no price yet: asked again', l.lignes()[0].h1 === null); l.suivre(() => 120, 1000 + 3600 + 1801); t('too late: missed, never a later price', l.lignes()[0].h1 === 'missed' && l.bilan().h1.go.missed === 1); }
/* the server's knot: the Spores body reads the sales, the list for sale reads the Spores body */
{ const { creerVendeur } = await import('./spore-seller.js'), { readFileSync } = await import('node:fs'); let v = null, n = 0;
  v = creerVendeur({ fetch: null, rpc: null, spores: () => { if (++n > 5) throw new Error('knot'); return { spores: [], txs: v.ventes() }; }, read: () => null, journal: { lignes: () => [{ verified: true, tx: '0xs', amount: '3000' }, { verified: false, tx: '0xn', amount: '3000' }], ajouter() {} } });
  t('ventes(): verified sales only, and never asks for the Spores', v.ventes().join() === '0xs' && n === 0); t('liste() asks for the Spores once', v.liste().sales.count === 1 && n === 1, n);
  const S = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8'), a = S.indexOf('function corpsSporesApi()'), b = S.indexOf("if (chemin === '/x402/spores')", a); t('the Spores body never calls vendeurSpores.liste()', a > 0 && b > a && !S.slice(a, b).includes('vendeurSpores.liste(')); }
/* the observed tool */
t('technicalSignal: bullish good, bearish bad, neutral quiet, unknown null', technicalSignal({ signal: { overall: 'bullish', bullish_count: 3, bearish_count: 1 } }).verdict === 'good' && technicalSignal({ signal: { overall: 'bearish' } }).verdict === 'bad' && technicalSignal({ signal: { overall: 'neutral' } }).verdict === 'quiet' && technicalSignal({}) === null && technicalSignal(null) === null);
t('it is paid to a payee already on the list, at its listed price; the 4 deciding tools are unchanged', SHADOW_TOOLS.every((x) => x.shadow && SPORE_TOOLS.some((y) => y.payTo === x.payTo && y.price === x.price)) && SPORE_TOOLS.length === 4 && KEEPER_TOOLS.length === 5 && toolById('technical').id === 'technical');
{ const all = new Set(KEEPER_TOOLS.map((x) => x.id)), N = 1000000, reads = (x = {}) => new Map(SPORE_TOOLS.map((y) => [y.id, { at: N, signal: x[y.id] || { verdict: 'quiet' } }])), g = (rd, amount, o = {}) => toolsGate(rd, N, { bullish: true, canPay: true, listed: all, usable: all, amount, ...o });
  t('observed: asked last, on an action worth it (1.30), not for a 0.10 bet', g(reads(), 1300000n).tool === 'technical' && g(reads(), 100000n).kind === 'go');
  const withT = reads(); withT.set('technical', { at: N, signal: { verdict: 'bad' } }); t('its bad verdict decides NOTHING', g(withT, 1300000n).kind === 'go');
  const bad = reads({ news: { verdict: 'bad', why: 'x' } }); bad.set('technical', { at: N, signal: { verdict: 'good' } }); t('its good verdict lifts nothing either', g(bad, 1300000n).kind === 'wait'); }
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
