/* test-spore-factory-list-20261203.mjs -- game829: the newest factory's own list finds its Spores when the logs are refused; off by default. */
import { readFileSync } from 'node:fs';
import { creerKeeperSpore } from './spore-keeper.js';
import { adresseDe } from './signeur-secp256k1.js';
import { SP_SEL, SP_TOPIC } from './spore.js';
let ok = 0, ko = 0; const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
const KEY = '0x' + '3'.repeat(64), me = adresseDe(KEY).toLowerCase(), F = '0x' + 'f'.repeat(40), W = (x) => BigInt(x).toString(16).padStart(64, '0'), B = (i) => '0x' + (i + 1).toString(16).padStart(40, 'b');
async function run({ list, n = 3, logs = null, opt = {}, bad = null }) {
  let asked = 0; const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') return { number: '0x64', timestamp: '0x66000000', baseFeePerGas: '0x100000' };
    if (m === 'eth_getLogs') { if (logs) return logs; throw new Error('budget'); }
    if (m === 'eth_call' && p[0].to.toLowerCase() === F) { const d = p[0].data;
      if (d.startsWith(SP_SEL.KEEPER)) return '0x' + W(me);
      if (d.startsWith(SP_SEL.sporeCount)) { asked++; return '0x' + W(n); }
      if (d.startsWith(SP_SEL.spores)) { asked++; const i = Number(BigInt('0x' + d.slice(10))); if (bad === i) throw new Error('busy'); return '0x' + W(B(i)); } }
    throw new Error('not scripted');
  };
  const k = creerKeeperSpore({ cle: KEY, factory: F, factoryBlock: 10, usdc: '0x' + '2'.repeat(40), keeperAttendu: me, chaine: 8453, rpc, ...(list === undefined ? {} : { factoryList: list }), ...opt });
  await k.tour(); await k.tour(); return { n: k.etat().spores, asked, from: k.etat().compteurs.fromList || 0 };
}
t('off by default: nothing seen, the list never asked', JSON.stringify(await run({})) === '{"n":0,"asked":0,"from":0}');
{ const r = await run({ list: true }); t('logs refused: the three are seen, each read once', r.n === 3 && r.from === 3 && r.asked === 2 + 3, JSON.stringify(r)); }
{ const log = (i) => ({ topics: [SP_TOPIC.Hatched, '0x' + W(1)], data: '0x' + W(B(i)) + W(1), blockNumber: '0x20' }), r = await run({ list: true, logs: [0, 1, 2].map(log) }); t('logs read: the same three, none twice, no list entry read', r.n === 3 && r.from === 0 && r.asked === 2, JSON.stringify(r)); }
{ const r = await run({ list: true, bad: 1 }); t('one entry not read: the others stay, it is asked again', r.n === 1 && r.from === 1, JSON.stringify(r)); }
t('an empty factory: nothing', (await run({ list: true, n: 0 })).n === 0);
t('never above the bound', (await run({ list: true, n: 50, opt: { maxSpores: 4 } })).n === 4);
const S = readFileSync('serveur-web.js', 'utf8'); t('on for v1.9, v1.10 and v1.11 only (game832, 05/12; a body moved earlier is known by a log)', (S.match(/factoryList: true/g) || []).length === 3 && S.includes('SPORE_FACTORY_V111_BLOCK || 0)), factoryList: true') && S.includes('SPORE_FACTORY_V110_BLOCK || 0)), factoryList: true') && S.includes('SPORE_FACTORY_V19_BLOCK || 0)), /* game832: v1.9 keeps betting once v1.10 runs (moving its family is optional: 42 signatures in the rehearsal) */ factoryList: true'));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
