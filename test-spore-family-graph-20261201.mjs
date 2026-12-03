/* test-spore-family-graph-20261201.mjs -- spore-family.js, the pure parts of the "Your family" panel of spore.html: the graph built from
 *   the Spores read (sibling / parent / upgraded links), its layout (375 px: no node outside the box), the family's lines of the feed and
 *   their wording, what is lit while fresh; and the wiring: the page calls it, the server serves the module and the feed.
 *   NE PROUVE PAS: the drawing in a browser (checked by eye on scratch/spore-mock-server.mjs), the live server, the keepers' sends
 *   (test-spore-keeper-v16 covers the history they keep). */
import { readFileSync } from 'node:fs';
import { familyGraph, kinLayout, familyFeed, feedLine, marks, ago, usdcWords, edgeKey, FRESH_MS, FEED_SHOWN } from './spore-family.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 400) : '')); } };
const j = (x) => JSON.stringify(x, (k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : typeof v === 'bigint' ? String(v) : v));
const a = (c) => '0x' + c.repeat(40 / c.length);
const ME = a('26'), OTHER = a('99');
const OLD1 = a('a1'), OLD2 = a('a2'), S1 = a('b1'), S2 = a('b2'), S3 = a('b3'), CO = a('c0'), KID = a('d1'), GKID = a('d2'), THEIRS = a('e1'), KID2 = a('d3'), ALIEN = a('f1');
const sp = (address, owners, more = {}) => ({ address, owners, revealed: true, dna: '0x' + '11'.repeat(32), ...more });
const has = (g, from, to, kind) => g.edges.some((e) => e.from === from && e.to === to && e.kind === kind);
const node = (g, x) => g.nodes.find((n) => n.address === x);

/* (A) the graph */
{
  const spores = [sp(OLD1, [ME], { movedTo: S1 }), sp(OLD2, [ME], { movedTo: S2 }), sp(S1, [ME]), sp(S2, [ME]), sp(S3, [ME]), sp(CO, [ME, OTHER]),
    sp(KID, [S1, S2]), sp(GKID, [KID, THEIRS]), sp(THEIRS, [OTHER]), sp(ALIEN, [OTHER]), sp(KID2, [THEIRS, ALIEN])];
  const g = familyGraph(spores, ME.toUpperCase().replace('0X', '0x'));
  t('the wallet\'s Spores are in, another person\'s are not (unless a partner)', ['mine', 'mine', 'mine', 'mine'].join() === [S1, S2, S3, CO].map((x) => node(g, x) && node(g, x).role).join() && !node(g, ALIEN) && !node(g, KID2), j(g.nodes.map((n) => [n.address.slice(0, 6), n.role])));
  t('siblings = the living Spores of the same SOLE owner (S1, S2, S3), chained (dotted) in the order drawn: 2 links for 3', has(g, S3, S1, 'sibling') && has(g, S1, S2, 'sibling') && g.edges.filter((e) => e.kind === 'sibling').length === 2
    && [S1, S2, S3].every((x) => g.edges.some((e) => e.kind === 'sibling' && (e.from === x || e.to === x))), j(g.edges.filter((e) => e.kind === 'sibling')));
  t('the order drawn: the wallet Spores that have a child come last among its own (S3, CO, then S1, S2)', g.nodes.filter((n) => n.role === 'mine').map((n) => n.address).join() === [S3, CO, S1, S2].join(), g.nodes.map((n) => n.address.slice(0, 6)).join());
  t('a co-owned Spore is no sibling; an upgraded old body is no sibling', !g.edges.some((e) => e.kind === 'sibling' && [CO, OLD1, OLD2].some((x) => e.from === x || e.to === x)));
  t('parent -> child (solid), from the child\'s owners: S1 -> KID and S2 -> KID', has(g, S1, KID, 'parent') && has(g, S2, KID, 'parent') && node(g, KID).role === 'child' && node(g, KID).gen === 1);
  t('a grandchild is found (generation 2); its other parent, another person\'s Spore, is shown as a partner, one row above it',
    node(g, GKID) && node(g, GKID).gen === 2 && has(g, KID, GKID, 'parent') && node(g, THEIRS).role === 'partner' && node(g, THEIRS).gen === 1 && has(g, THEIRS, GKID, 'parent'), j(g.nodes.map((n) => [n.address.slice(0, 6), n.role, n.gen])));
  t('a partner brings none of its own family in (its other child stays out)', !node(g, KID2));
  /* 01/12 (Phil: "do not add the upgraded ones"): an old body that moved is not drawn, its new body stands for it */
  t('upgraded: the old bodies are NOT drawn, no upgraded link; their new bodies are', !node(g, OLD1) && !node(g, OLD2) && !!node(g, S1) && !!node(g, S2) && g.edges.filter((e) => e.kind === 'upgraded').length === 0);
  t('every link joins two nodes of the graph', g.edges.every((e) => node(g, e.from) && node(g, e.to)));
  t('no wallet, an unknown wallet, no Spore: an empty graph', familyGraph(spores, null).nodes.length === 0 && familyGraph(spores, a('77')).nodes.length === 0 && familyGraph(null, ME).nodes.length === 0 && familyGraph([], ME).edges.length === 0);
  t('a moved body whose new body is not read yet: not drawn either', (() => { const g2 = familyGraph([sp(OLD1, [ME], { movedTo: S1 })], ME); return g2.nodes.length === 0 && g2.edges.length === 0; })());
  t('one Spore alone: one node, no link', (() => { const g1 = familyGraph([sp(S1, [ME])], ME); return g1.nodes.length === 1 && g1.edges.length === 0; })());
  t('Spores that list each other as owners (malformed): the build ends', (() => { const g3 = familyGraph([sp(S1, [ME]), sp(KID, [S1, GKID]), sp(GKID, [KID])], ME); return g3.nodes.length === 3; })());

  /* (B) the layout */
  for (const width of [311, 375, 640, 900]) {
    const L = kinLayout(g, width);
    const xs = [...L.pos.values()];
    t(width + ' px: every node is placed, inside the box (48 px = half a node each side), nothing wider than the box', L.pos.size === g.nodes.length && xs.every((p) => p.x >= 48 && p.x <= width - 48 && p.y >= 28 && p.y <= L.height - 60) && L.width === width, j({ L: [...L.pos], h: L.height }));
    t(width + ' px: no two nodes share a place (at least 96 px apart on a row)', xs.every((p, i) => xs.every((q, k) => k === i || p.y !== q.y || Math.abs(p.x - q.x) >= 96)), j(xs));
    t(width + ' px: generations go down: a child sits under its parents (old bodies are not drawn since 01/12)',
      L.pos.get(KID).y > L.pos.get(S1).y && L.pos.get(KID).y > L.pos.get(S2).y && L.pos.get(GKID).y > L.pos.get(KID).y && !L.pos.has(OLD1) && !L.pos.has(OLD2));
  }
  t('375 px wide panel (311 px inside): 3 per row, the 4 Spores of the wallet wrap onto a second row', kinLayout(g, 311).cols === 3 && new Set([S1, S2, S3, CO].map((x) => kinLayout(g, 311).pos.get(x).y)).size === 2);
  t('a wrapped row keeps its LAST row full: the two parents stand on the same row, the one right above their child', (() => { const p = kinLayout(g, 311).pos; return p.get(S1).y === p.get(S2).y && p.get(S3).y < p.get(S1).y && p.get(KID).y - p.get(S1).y === 142; })(), j([...kinLayout(g, 311).pos]));
  t('room allowing, a child sits under the middle of its two parents', (() => { const g2 = familyGraph([sp(S3, [ME]), sp(S1, [ME]), sp(S2, [ME]), sp(KID, [S1, S2])], ME), p = kinLayout(g2, 640).pos; return p.get(KID).x === Math.round((p.get(S1).x + p.get(S2).x) / 2); })());
  t('an empty graph takes no room; a width not read yet (0) still places one column', kinLayout({ nodes: [], edges: [] }, 300).height === 0 && kinLayout(g, 0).cols === 1);

  /* (C) the family's lines of the feed */
  const H = (n) => '0x' + String(n).padStart(64, '0'), NOW = Date.parse('2026-12-01T12:00:00.000Z'), at = (s) => new Date(NOW - s * 1000).toISOString();
  const feed = [
    { at: at(600), hash: H(1), kind: 'fundPurse', body: S1, to: null, amount: '650000' },
    { at: at(30), hash: H(2), kind: 'familyGive', body: S1, to: S2, amount: '500000' },
    { at: at(50), hash: H(3), kind: 'bet', body: ALIEN, to: null, amount: '100000' },           /* another person's Spore */
    { at: at(40), hash: H(4), kind: 'familyGive', body: ALIEN, to: S3, amount: '250000' },      /* a gift FROM outside TO the family: shown */
    { at: at(20), hash: 'not-a-hash', kind: 'revive', body: S2, to: null, amount: null },      /* malformed: dropped */
    { at: 'yesterday', hash: H(5), kind: 'revive', body: S2, to: null, amount: null },          /* malformed: dropped */
    { at: at(10), hash: H(6).toUpperCase().replace('0X', '0x'), kind: 'revive', body: S2.toUpperCase().replace('0X', '0x'), to: null, amount: null },
    { at: at(90), hash: H(7), kind: 'breed', body: S1, to: S2, amount: null },
    { at: at(3000), hash: H(8), kind: 'approvePayment', body: S3, to: a('ee'), amount: '7500' },
    { at: at(5), hash: H(9), kind: 'flush', body: null, to: null, amount: null },               /* the factory's own: not a Spore's */
  ];
  const evs = familyFeed(feed, g);
  t('the feed keeps the family\'s lines only, newest first', evs.map((e) => Number(BigInt(e.hash))).join() === '6,2,4,7,1,8', evs.map((e) => Number(BigInt(e.hash))).join());
  t('a line with a malformed hash or date never reaches the page (its link is built from the hash)', evs.every((e) => /^0x[0-9a-f]{64}$/.test(e.hash)));
  t('addresses and hashes are lower-cased; "inside" = both ends are family', evs[0].body === S2 && evs[0].hash === H(6) && evs.find((e) => e.hash === H(2)).inside === true && evs.find((e) => e.hash === H(4)).inside === false && evs.find((e) => e.hash === H(8)).inside === false);
  t('at most ' + FEED_SHOWN + ' lines; a feed not read (null / not a list) = no line', familyFeed(Array.from({ length: 80 }, (_, i) => ({ at: at(i), hash: H(100 + i), kind: 'bet', body: S1 })), g).length === FEED_SHOWN && familyFeed(null, g).length === 0 && familyFeed({}, g).length === 0);

  /* (D) the wording */
  const name = (x) => x.slice(0, 6) + '…';
  const L = (e) => feedLine(e, name);
  t('a family gift: "Spore 0xb1b1… gave 0.50 USDC to Spore 0xb2b2…"', L(feed[1]) === 'Spore 0xb1b1… gave 0.50 USDC to Spore 0xb2b2…', L(feed[1]));
  t('made its purse / put USDC in its purse', L({ kind: 'makePurse', body: S1, amount: '100000' }) === 'Spore 0xb1b1… made its purse' && L(feed[0]) === 'Spore 0xb1b1… put 0.65 USDC in its purse', L(feed[0]));
  t('news: the transaction is an approval, said as one, with its amount (under a cent: 4 decimals)', L(feed[8]) === 'Spore 0xb3b3… paid 0.0075 USDC to read the news', L(feed[8]));
  t('revived / had a child with', L({ kind: 'revive', body: S2 }) === 'Spore 0xb2b2… revived' && L(feed[7]) === 'Spore 0xb1b1… had a child with Spore 0xb2b2…', L(feed[7]));
  t('the other kinds the keeper sends each have their words', ['reveal', 'grow', 'feed', 'pull', 'sleep', 'wake', 'bet', 'claim', 'predict', 'soloFund', 'soloBuy', 'soloSell', 'soloClose'].every((k) => { const s = L({ kind: k, body: S1, amount: '1000000' }); return s.startsWith('Spore 0xb1b1… ') && !/made a move/.test(s); }));
  t('an amount not read is never shown as 0 or NaN', !/NaN|undefined|null| 0\.00/.test(['familyGive', 'fundPurse', 'approvePayment', 'feed', 'pull', 'bet', 'soloFund'].map((k) => L({ kind: k, body: S1, amount: null })).join(' | ')) && usdcWords('abc') === '' && usdcWords(null) === '', ['familyGive', 'fundPurse', 'bet'].map((k) => L({ kind: k, body: S1 })).join(' | '));
  t('an unknown kind still reads as a sentence; no internal word reaches the line', L({ kind: 'somethingNew', body: S1 }) === 'Spore 0xb1b1… made a move' && !/familyGive|fundPurse|approvePayment|keeper|undefined/.test(feed.filter((e) => e.body).map(L).join(' ')));
  t('amounts: 2 decimals, thousands grouped', usdcWords('500000') === '0.50' && usdcWords('1234567890') === '1,234.57' && usdcWords('0') === '0.00');
  t('how long ago, in words', ago(NOW - 10e3, NOW) === 'just now' && ago(NOW - 120e3, NOW) === '2 min ago' && ago(NOW - 2 * 3600e3, NOW) === '2 h ago' && ago(NOW - 3 * 86400e3, NOW) === '3 d ago' && ago(NOW + 5e3, NOW) === 'just now');

  /* (E) what is lit while fresh */
  const mk = marks(evs, g, NOW);
  t('a fresh gift inside the family is lit, giver -> receiver, with its amount; a gift from outside is not drawn', mk.gifts.length === 1 && mk.gifts[0].from === S1 && mk.gifts[0].to === S2 && mk.gifts[0].amount === '500000', j(mk.gifts));
  t('a fresh revive rings on the revived; a fresh breed lights the child of both', mk.revived.has(S2) && mk.revived.size === 1 && mk.born.has(KID) && mk.born.size === 1, j(mk));
  t('whoever acted is marked; a Spore outside the family never is', mk.acted.has(S1) && mk.acted.has(S2) && !mk.acted.has(ALIEN) && !mk.acted.has(S3), j([...mk.acted]));
  t('nothing older than ' + FRESH_MS / 1000 + ' s is lit; "until" = the first to go out', (() => { const later = marks(evs, g, NOW + FRESH_MS); return later.gifts.length === 0 && later.revived.size === 0 && later.born.size === 0 && later.acted.size === 0 && later.until === 0 && mk.until === NOW - 90e3 + FRESH_MS; })(), String(mk.until - NOW));
  t('two gifts on the same pair while fresh: one arc (the newest)', marks([{ ...evs[1] }, { ...evs[1], hash: H(50), amount: '1' }], g, NOW).gifts.length === 1);
  t('the key of a link does not depend on its direction', edgeKey(S1, S2) === edgeKey(S2.toUpperCase(), S1));
}

/* (F) the wiring: the page, the server, the keeper */
{
  const R = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
  const page = R('spore-page.js'), html = R('spore.html'), srv = R('serveur-web.js'), mod = R('spore-family.js');
  t('the page draws the panel from the feed it already loads: paintKin() in the refresh, no new request', /familyFeed\(data\.feed, g\)/.test(page) && /\n  paintKin\(\);/.test(page) && (page.match(/fetch\('\/api\/spores'/g) || []).length === 1);
  t('the module asks no host: no fetch, no XMLHttpRequest, no WebSocket; its only URL is the Basescan link of a transaction', !/fetch\(|XMLHttpRequest|WebSocket|EventSource/.test(mod) && (mod.match(/https?:\/\/[^'"\s)]+/g) || []).every((u) => u === 'https://basescan.org/tx/' || u === 'http://www.w3.org/2000/svg'), j(mod.match(/https?:\/\/[^'"\s)]+/g)));
  t('the link of a line is built from its checked hash, opened apart (noopener)', /'https:\/\/basescan\.org\/tx\/' \+ e\.hash/.test(mod) && /noopener/.test(mod));
  t('no server talk on the page; an empty list says what to expect and links the whole story', !/restart/i.test(html.replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>/g, '')) && /Quiet for now/.test(html) && /href="family\.html">Their whole story/.test(html));
  t('reduced motion: no travelling dot (reduced), and the panel\'s CSS animations are off', /if \(!reduced\)[^\n]*animateMotion/.test(mod) && /reduced: noMotion\(\)/.test(page) && /prefers-reduced-motion:reduce\)\{[^}]*\.kGift[^}]*\.kNode \.spore::after\{animation:none!important\}/.test(html));
  t('the panel has its hooks in the page', ['id="kinCard"', 'id="kin"', 'id="kinFeed"', 'id="kinNone"', 'id="kinKey"'].every((x) => html.includes(x)));
  t('the server serves the module and the feed: both keepers, newest first, 100 at most, no internal text', srv.includes("'spore-family.js'") && /keeperSpore\.historique\(\)/.test(srv) && /keeperSpore16\.historique\(\)/.test(srv) && /\.slice\(0, 100\)\.map\(\(h\) => \(\{ at: h\.at, hash: h\.hash, kind: h\.kind, body: h\.body, to: h\.to, amount: h\.amount, i: /.test(srv));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
