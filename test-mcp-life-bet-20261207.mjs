// 2026-12-07: the Game of Life bets as one MCP tool (mcp-life-markets.js, tblock_plan_life_bet).
// Pins: crown round = floor((head - genesis) / roundBlocks), refused under BET_MARGIN_BLOCKS of betting left (= the page's 150); finale on
// live.season.de only when opened(de) and head < betsUntil(de) - margin; amount = minBet() x units; approve EXACTLY that to the market when
// the allowance is short, then bet(r, block, amount) (the page's bytes); the block must be playing; a stale price is said; claim needs
// payable_ > 0 and is simulated; unread inputs are NON_MESURE.
// Bound: a fake node; the live chain by the probe after the deploy.
import { readFileSync } from 'node:fs';
import { planLifeBet, LB_SEL, BET_MARGIN_BLOCKS } from './mcp-life-markets.js';
import { OUTILS, validerArguments } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const W = '0x' + '5'.repeat(40), CM = '0x' + 'c'.repeat(40), FM = '0x' + 'f'.repeat(40), TB = '0x' + 'b'.repeat(40), BLK = '0x' + '2'.repeat(40);
const w = (v) => BigInt(v).toString(16).padStart(64, '0');
const G = 38_456_789, RB = 3000, /* a genesis far from 0 and not a multiple of RB: floor(head / RB) must not pass (mutant 07/12) */ DE = G, MIN = 10n ** 21n;
const live = JSON.stringify({ ok: true, season: { de: DE }, world: { blocks: [{ adr: BLK, sym: 'SNDKc' }] } });
const fake = (o = {}) => {
  const st = { head: G + 7 * RB + 100, min: MIN, stale: false, bal: 10n ** 24n, allow: 0n, opened: 1n, betsUntil: DE + 90000, pay: [0n, 0n], revert: null, simDown: false, simSeen: [], ...o };
  const f = async (m, p) => {
    if (m === 'eth_blockNumber') return '0x' + st.head.toString(16);
    /* 2026-12-07: eth_simulateV1 like the real node — state carried call to call: a bet passes only if the wallet's allowance (read, or
     *   raised by an approve EARLIER in the same sequence) covers it; st.revert makes a call with that selector revert */
    if (m === 'eth_simulateV1') {
      if (st.simDown) throw new Error('method not found');
      const calls = p[0].blockStateCalls[0].calls; st.simSeen.push(calls);
      let allow = st.allow;
      return [{ calls: calls.map((c) => {
        if (c.from !== W || (st.revert && c.data.startsWith(st.revert))) return { status: '0x0', error: { message: 'execution reverted' } };
        if (c.data.startsWith(LB_SEL.approve)) { allow = BigInt('0x' + c.data.slice(74, 138)); return { status: '0x1' }; }
        if (c.data.startsWith(LB_SEL.bet)) return BigInt('0x' + c.data.slice(138, 202)) <= allow ? { status: '0x1' } : { status: '0x0', error: { message: 'execution reverted: 0x192b9e4e' } };
        return { status: '0x1' };
      }) }];
    }
    const c = p[0], d = c.data;
    if (c.from) { if (st.revert && d.startsWith(st.revert)) throw new Error('execution reverted'); return '0x'; }
    if (d === LB_SEL.minBet) { if (st.stale) throw new Error('execution reverted: StalePrice()'); return '0x' + w(st.min); }
    if (d.startsWith(LB_SEL.opened)) return '0x' + w(st.opened);
    if (d.startsWith(LB_SEL.betsUntil)) return '0x' + w(st.betsUntil);
    if (d.startsWith(LB_SEL.payable)) return '0x' + w(st.pay[0]) + w(st.pay[1]);
    if (c.to === TB && d.startsWith(LB_SEL.balanceOf)) return '0x' + w(st.bal);
    if (c.to === TB && d.startsWith(LB_SEL.allowance)) return '0x' + w(st.allow);
    throw new Error('unexpected ' + d.slice(0, 10));
  };
  f.st = st;
  return f;
};
const cfg = (o, x = {}) => ({ rpc: fake(o), tblock: TB, crown: { adresse: CM, genesis: G, roundBlocks: RB }, finale: { adresse: FM }, live, ...x });
const plan = (a, o, x) => planLifeBet(cfg(o, x), { wallet: W, ...a });
const wa = (x) => x.slice(2).padStart(64, '0');

let p = await plan({ market: 'crown', action: 'bet', block: BLK, units: '3' });
t('crown: round 7, approve exactly 3 x min to the market, then bet(7, block, 3 x min), the SEQUENCE simulated -> PRET', p.etat === 'PRET' && p.simule === true && p.round === '7' && p.calls.length === 2
  && p.calls[0].to === TB && p.calls[0].data === LB_SEL.approve + wa(CM) + w(3n * MIN) && p.calls[1].to === CM && p.calls[1].data === LB_SEL.bet + w(7) + wa(BLK) + w(3n * MIN));
t('the page\'s bytes: selectors of approve and bet(uint256,address,uint256)', LB_SEL.approve === '0x095ea7b3' && p.amountRaw === String(3n * MIN) && p.symbol === 'SNDKc');
t('allowance enough -> bet only, simulated -> PRET', ((x) => x.etat === 'PRET' && x.calls.length === 1)(await plan({ market: 'crown', action: 'bet', block: BLK }, { allow: 10n ** 30n })));
t('crown second half of the round -> REFUSE', (await plan({ market: 'crown', action: 'bet', block: BLK }, { head: G + 7 * RB + RB / 2 + 1 })).etat === 'REFUSE');
t('crown under the 150-block margin -> REFUSE', BET_MARGIN_BLOCKS === 150 && (await plan({ market: 'crown', action: 'bet', block: BLK }, { head: G + 7 * RB + RB / 2 - 149 })).etat === 'REFUSE'
  && (await plan({ market: 'crown', action: 'bet', block: BLK }, { head: G + 7 * RB + RB / 2 - 150 })).etat !== 'REFUSE');
const page = readFileSync(new URL('./life-block/index.html', import.meta.url), 'utf8');
t('margin = the page\'s BET_MARGIN_BLOCKS', page.includes('const BET_MARGIN_BLOCKS = 150;'));
t('a block not playing -> REFUSE', (await plan({ market: 'crown', action: 'bet', block: '0x' + '9'.repeat(40) })).etat === 'REFUSE');
t('stale price -> REFUSE said as a refresh', (await plan({ market: 'crown', action: 'bet', block: BLK }, { stale: true })).pourquoi.includes('refreshed'));
t('too little TBLOCK -> REFUSE pointing to tblock_plan_swap', (await plan({ market: 'crown', action: 'bet', block: BLK }, { bal: 1n })).pourquoi.includes('tblock_plan_swap'));
t('season not running -> NON_MESURE', (await plan({ market: 'crown', action: 'bet', block: BLK }, {}, { live: null })).etat === 'NON_MESURE');
/* 2026-12-07: the whole approve + bet sequence, from the wallet, in order */
{ const r = fake(); const x = await planLifeBet(cfg({}, { rpc: r }), { wallet: W, market: 'crown', action: 'bet', block: BLK });
  const seq = r.st.simSeen[0] || [];
  t('the simulated sequence = the plan\'s calls, in order, from the wallet', x.etat === 'PRET' && seq.length === 2 && seq[0].from === W && seq[0].data === x.calls[0].data && seq[1].data === x.calls[1].data); }
{ const x = await plan({ market: 'crown', action: 'bet', block: BLK }, { revert: LB_SEL.bet });
  t('bet refused by the chain after its approve -> REFUSE at step 2, no calls', x.etat === 'REFUSE' && /step 2 of 2/.test(x.pourquoi) && x.calls.length === 0); }
{ const x = await plan({ market: 'crown', action: 'bet', block: BLK }, { simDown: true });
  t('node without eth_simulateV1 -> APPROBATIONS said NOT simulated (never PRET, never REFUSE)', x.etat === 'APPROBATIONS' && x.simule === false && /NOT simulated/.test(x.pourquoi) && x.calls.length === 2); }

p = await plan({ market: 'finale', action: 'bet', block: BLK });
t('finale: bet on season de, sequence simulated', p.etat === 'PRET' && p.round === String(DE) && p.calls[1].to === FM && p.calls[1].data === LB_SEL.bet + w(DE) + wa(BLK) + w(MIN));
t('finale not opened -> REFUSE', (await plan({ market: 'finale', action: 'bet', block: BLK }, { opened: 0n })).etat === 'REFUSE');
t('finale too close to betsUntil -> REFUSE', (await plan({ market: 'finale', action: 'bet', block: BLK }, { head: DE + 90000 - 100 })).etat === 'REFUSE');

p = await plan({ market: 'crown', action: 'claim', round: '41' }, { pay: [5n * MIN, 1n] });
t('claim with a refund -> claim(41) simulated, PRET', p.etat === 'PRET' && p.refund === true && p.calls[0].data === LB_SEL.claim + w(41) && p.calls[0].to === CM);
t('claim with nothing -> REFUSE', (await plan({ market: 'finale', action: 'claim', round: String(DE) })).etat === 'REFUSE');
t('claim refused by the chain -> REFUSE', (await plan({ market: 'crown', action: 'claim', round: '41' }, { pay: [1n, 0n], revert: LB_SEL.claim })).etat === 'REFUSE');
t('claim without round -> REFUSE', (await plan({ market: 'crown', action: 'claim' })).etat === 'REFUSE');
t('market not served -> REFUSE', (await plan({ market: 'crown', action: 'claim', round: '1' }, {}, { crown: { adresse: null } })).etat === 'REFUSE');

const o = OUTILS.find((x) => x.name === 'tblock_plan_life_bet');
t('listed read-only; schema refuses a bad market / units', o && o.annotations.readOnlyHint && validerArguments(o, { market: 'moon', action: 'bet', wallet: W }) !== null
  && validerArguments(o, { market: 'crown', action: 'bet', wallet: W, block: BLK, units: '0' }) !== null && validerArguments(o, { market: 'crown', action: 'bet', wallet: W, block: BLK, units: '2' }) === null);
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server: the deployed crown / finale markets, the live season', s.includes('tblock_plan_life_bet: avecBudget((a) => planLifeBet({ rpc: rpcRails, tblock: TBLOCK_JETON, crown: CROWN_MARKET_DEPLOIEMENT, finale: FINALE_MARKET_DEPLOIEMENT, live: LIFE ? LIFE.state() : null }, a)),'));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
