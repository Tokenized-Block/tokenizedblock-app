/* test-contest-register-20261121.mjs — prize A of the hearts contest: a creator enters a block from the app (Wallet > Holders > Ranking).
 * CHECKS (reading app.html, running its two pure helpers): (1) the calldata of registerBlock(address, PoolKey) is the selector of the
 *   exact signature + 6 static words (block, currency0, currency1, fee, tickSpacing as int24 two's complement, hooks); (2) a node failure
 *   (429, timeout: no revert bytes) is NEVER said as a refusal, a known revert is said in plain words, an unknown revert as "refused";
 *   (3) the handler simulates (eth_call from the wallet) before proposing, takes the key on the contest's OWN hook (its record), and sends
 *   to the contest's record address; (4) the button and its note are in #wRang.
 * DOES NOT PROVE: a real registration on chain (none yet), what the wallet shows, the layout in a browser. */
import { readFileSync } from 'node:fs';
/* ⛔ the APP's selecteur (pool.js: NO 0x), never keccak.js's (with 0x): a bench on the other one hid game596's malformed draw data */
import { selecteur, poolId } from './pool.js';
import { DESCRIPTEUR_7030 } from './hook-7030-descripteur.js';
import { selecteur as sel0x } from './keccak.js';

const app = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };

const tranche = (debut, fin) => { const i = app.indexOf(debut); return i < 0 ? '' : app.slice(i, app.indexOf(fin, i)); };
const src = tranche("const REG_SIG = ", 'async function regCandidats(');
t('the helpers are found in app.html', src.length > 300);
let rpcFaux = null;
const f = new Function('selecteur', 'poolIdV4', 'DESCRIPTEUR_7030', 'USDC_BASE', 'TBLOCK_REEL', 'rpc', src + '\nreturn { regDonnees, regRefus, REG_SIG, regCleParHook };');
const { regDonnees, regRefus, REG_SIG, regCleParHook } = f(selecteur, poolId, DESCRIPTEUR_7030, '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  '0xb200000000000000000000ba9bf8330307f8830e', (...a) => rpcFaux(...a));

t('(1) the signature is the contract\'s', REG_SIG === 'registerBlock(address,(address,address,uint24,int24,address))');
const B = '0xb2' + '11'.repeat(19), C0 = '0x' + '00'.repeat(20), C1 = B, H = '0x32f3f572dd17625bab9035789c953e1d001864cc';
const d = regDonnees(B, { currency0: C0, currency1: C1, fee: 3000, tickSpacing: -60, hooks: H });
const w = (i) => d.slice(10 + 64 * i, 10 + 64 * (i + 1));
t('(1) 0x + selector + 6 words', d.startsWith(sel0x(REG_SIG)) && d.length === 10 + 64 * 6, d.length);
t('(1) witness: the app\'s selecteur has no 0x', selecteur('enterDraw()') === '5bfd65bd');
t('(1) the draw sends 0x + enterDraw() (game596 sent it without 0x)', app.includes("data: '0x' + selecteur('enterDraw()')") && !/data: selecteur\(/.test(app));
t('(1) block, currency0/1, fee, hooks words', w(0) === B.slice(2).padStart(64, '0') && w(1) === '0'.repeat(64) && w(2) === B.slice(2).padStart(64, '0')
  && BigInt('0x' + w(3)) === 3000n && w(5) === H.slice(2).padStart(64, '0'));
t('(1) a negative tickSpacing is int24 two\'s complement on 256 bits', w(4) === 'f'.repeat(62) + 'c4');
t('(1) a positive tickSpacing', BigInt('0x' + w(4 + 0).slice(0)) !== 60n && BigInt('0x' + regDonnees(B, { currency0: C0, currency1: C1, fee: 3000, tickSpacing: 60, hooks: H }).slice(10 + 256, 10 + 320)) === 60n);

const rev = (sig) => { const e = new Error('execution reverted'); e.data = sel0x(sig); return e; }; /* a node's revert bytes carry 0x */
t('(2) a 429 / timeout (no revert bytes) is not a refusal', regRefus(new Error('HTTP 429 on https://node')) === 'could not be checked right now, try again'
  && regRefus(new Error('The operation was aborted due to timeout')) === 'could not be checked right now, try again');
t('(2) known reverts in plain words', regRefus(rev('AlreadyRegistered()')) === 'already entered (once per block)' && regRefus(rev('NotCreator()')) === 'not created by this wallet'
  && regRefus(rev('NotWired()')) === 'the contest is not open yet');
t('(2) an unknown revert is a refusal, said as one', regRefus(rev('Locked()')) === 'refused by the contest');

/* (5) the key found on the hook when /api/cle has none (measured on chain 2026-11-21: TBOT's ETH key, createurs = its creator) */
{
  const HK = DESCRIPTEUR_7030.adresse.toLowerCase(), MOI = '0x3cbf2111fc6872f425edcc0008f2fd488ae687e9', TB = '0xb200000000000000000000596c351d49425c42a6';
  const cleEth = { currency0: '0x' + '0'.repeat(40), currency1: TB, fee: 0, tickSpacing: 200, hooks: HK };
  const mot = (a) => '0x' + a.slice(2).padStart(64, '0');
  const parPool = (map) => async (_m, [o]) => { const id = '0x' + o.data.slice(10); return map[id] || '0x' + '0'.repeat(64); };
  rpcFaux = parPool({ [poolId(cleEth)]: mot(MOI) });
  const k1 = await regCleParHook(TB, MOI, HK);
  t('(5) the ETH birth key is found by createurs(poolId) = this wallet', k1 && k1.currency0 === cleEth.currency0 && k1.currency1 === TB && k1.tickSpacing === 200 && k1.fee === 0);
  t('(5) another creator: null (not yours)', (await regCleParHook(TB, '0x' + '11'.repeat(20), HK)) === null);
  rpcFaux = parPool({});
  t('(5) no pool at all: null after every currency answered', (await regCleParHook(TB, MOI, HK)) === null);
  rpcFaux = async () => { throw new Error('HTTP 429 on node'); };
  t('(5) a node failure is undefined (could not be checked), never null (no pool)', (await regCleParHook(TB, MOI, HK)) === undefined);
}
const h = tranche('async function regCandidats(', 'async function envoyerAppels(');
t('(3) undefined from the hook read is said as "could not be checked"', /if \(k === undefined\) \{ non\.push\(b \+ ': could not be checked right now, try again'\)/.test(h));
t('(3) simulated from the wallet before anything is proposed', /await rpc\('eth_call', \[\{ from: moi, to: HEARTS_CONTEST_DEPLOIEMENT\.adresse, data/.test(h)
  && h.indexOf("rpc('eth_call'") < h.indexOf('envoyerAppels('));
t('(3) the key on the contest\'s own hook, sent to the contest\'s record address', /String\(HEARTS_CONTEST_DEPLOIEMENT\.hook\)\.toLowerCase\(\)/.test(h)
  && /envoyerAppels\(\[\{ to: HEARTS_CONTEST_DEPLOIEMENT\.adresse, data, value: '0x0' \}\], compte\)/.test(h));
const rang = tranche('id="wRang"', '</section>');
t('(4) the button and its note are in #wRang', /id="wRegEntrer"/.test(rang) && /id="wRegNote"/.test(rang) && /id="wRegChoix"/.test(rang));

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
