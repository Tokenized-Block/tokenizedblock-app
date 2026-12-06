/* test-fenetres-bornees-20261206.mjs -- game876: tenderly's public gateway refuses an eth_getLogs wider than 1,000 blocks, and each refused
 *   window went on to the PAID archive node. fenetresBornees cuts such a window into 1,000-block pieces for that node (<= 3 pieces), or does not
 *   send it at all (wider). Part A: a fake node with tenderly's rule. Part B (LIVE, read-only, x-ms-monitor): the same 2,000-block window on the
 *   real tenderly gateway, cut, against publicnode answering it whole -- the two lists must be equal.
 *   DOES NOT PROVE: how many archive calls this saves on prod (measured after the deploy, /sante.santeRpc.decoupeTenderly vs archive.appels). */
import { fenetresBornees, avecRepliLogs, blocsMalformes } from './repli-logs.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const h = (n) => '0x' + n.toString(16);

/* A -- a fake node with tenderly's rule: > 1,000 blocks -> "invalid params"; one log per block */
function faux() {
  const envois = [];
  const lire = async (m, p) => {
    envois.push([m, p]);
    if (m !== 'eth_getLogs') return '0x1';
    const de = parseInt(p[0].fromBlock, 16), a = parseInt(p[0].toBlock, 16);
    if (a - de + 1 > 1000) throw new Error('invalid params');
    return Array.from({ length: a - de + 1 }, (_, i) => ({ blockNumber: h(de + i) }));
  };
  return { lire, envois };
}
{
  const f = faux();
  let refus = null; try { await f.lire('eth_getLogs', [{ fromBlock: h(100), toBlock: h(2099) }]); } catch (e) { refus = e.message; }
  t('W WITNESS: the bare node refuses a 2,000-block window', refus === 'invalid params', refus);
}
{
  const f = faux(), c = { decoupees: 0, morceaux: 0, nonEnvoyees: 0 };
  const r = await fenetresBornees(f.lire, { compte: c })('eth_getLogs', [{ address: '0xab', topics: ['0x1'], fromBlock: h(100), toBlock: h(2099) }]);
  t('A1 a 2,000-block window is served: 2,000 logs, in block order', r.length === 2000 && r.every((x, i) => parseInt(x.blockNumber, 16) === 100 + i));
  t('A2 sent as 2 pieces [100..1099] [1100..2099], filter kept', f.envois.length === 2 && f.envois[0][1][0].toBlock === h(1099) && f.envois[1][1][0].fromBlock === h(1100)
    && f.envois[1][1][0].address === '0xab' && f.envois[1][1][0].topics[0] === '0x1', JSON.stringify(f.envois.map((e) => e[1][0])));
  t('A3 counted', c.decoupees === 1 && c.morceaux === 2 && c.nonEnvoyees === 0, JSON.stringify(c));
}
{
  const f = faux(), c = { decoupees: 0, morceaux: 0, nonEnvoyees: 0 };
  const r = await fenetresBornees(f.lire, { compte: c })('eth_getLogs', [{ fromBlock: h(1), toBlock: h(2501) }]);
  t('A4 an odd span (2,501 blocks): 3 pieces, last one short, nothing lost or doubled', r.length === 2501 && f.envois.length === 3 && new Set(r.map((x) => x.blockNumber)).size === 2501);
}
{
  const f = faux(), c = { decoupees: 0, morceaux: 0, nonEnvoyees: 0 };
  let e = null; try { await fenetresBornees(f.lire, { compte: c })('eth_getLogs', [{ fromBlock: h(0), toBlock: h(3000) }]); } catch (x) { e = x.message; }
  t('A5 wider than 3 pieces (3,001 blocks): thrown, NOTHING sent', /too wide/.test(e || '') && f.envois.length === 0 && c.nonEnvoyees === 1, JSON.stringify({ e, n: f.envois.length }));
  await fenetresBornees(f.lire, { compte: c })('eth_getLogs', [{ fromBlock: h(0), toBlock: h(59999) }]).catch(() => null);
  t('A5b game877: the width of a window not sent is counted by bucket', c.tailles && c.tailles['<=10k'] === 1 && c.tailles['>50k'] === 1, JSON.stringify(c));
}
{
  const f = faux();
  await fenetresBornees(f.lire)('eth_getLogs', [{ fromBlock: h(5), toBlock: h(1004) }]);
  await fenetresBornees(f.lire)('eth_getLogs', [{ fromBlock: 'latest', toBlock: 'latest' }]);
  await fenetresBornees(f.lire)('eth_getLogs', [{ blockHash: '0x' + '1'.repeat(64) }]).catch(() => null);
  await fenetresBornees(f.lire)('eth_call', [{ to: '0x1' }, 'latest']);
  t('A6 exactly 1,000 blocks, a tag, a blockHash, another method: passed through once, untouched', f.envois.length === 4 && f.envois[0][1][0].toBlock === h(1004) && f.envois[1][1][0].fromBlock === 'latest');
}
{
  let n = 0;
  const lire = async (m, p) => { n++; if (n === 2) throw new Error('rate limit'); return [{ x: p[0].fromBlock }]; };
  let e = null; try { await fenetresBornees(lire)('eth_getLogs', [{ fromBlock: h(0), toBlock: h(1999) }]); } catch (x) { e = x.message; }
  t('A7 a failed piece fails the whole window (never half a list)', e === 'rate limit', e);
  const notList = async () => null; let e2 = null;
  try { await fenetresBornees(notList)('eth_getLogs', [{ fromBlock: h(0), toBlock: h(1999) }]); } catch (x) { e2 = x.message; }
  t('A8 a piece that is not a list fails the window', e2 === 'not a list', e2);
}
{
  /* the chain as wired in serveur-web.js: principal fails -> tenderly (cut) -> archive. The archive must NOT be called. */
  const f = faux(); let archive = 0;
  const rpc = avecRepliLogs(async () => { throw new Error('principal down'); }, [fenetresBornees(f.lire), async () => { archive++; return []; }]);
  const r = await rpc('eth_getLogs', [{ fromBlock: h(0), toBlock: h(1999) }]);
  t('A9 in the fallback chain, a 2,000-block window is served by the cut node, the archive is not called', r.length === 2000 && archive === 0, JSON.stringify({ n: r.length, archive }));
  const rpc0 = avecRepliLogs(async () => { throw new Error('principal down'); }, [f.lire, async () => { archive++; return []; }]);
  await rpc0('eth_getLogs', [{ fromBlock: h(0), toBlock: h(1999) }]);
  t('A10 WITNESS (old wiring): the same window goes to the archive', archive === 1);
}

/* C -- game878: a malformed block range is named, never sent */
{
  const ok1 = blocsMalformes('eth_getLogs', [{ fromBlock: '0x3fc757b', toBlock: '0x3fc7b62' }]), ok2 = blocsMalformes('eth_getLogs', [{ fromBlock: 'latest', toBlock: 'latest' }]);
  const ok3 = blocsMalformes('eth_getLogs', [{ blockHash: '0x' + '1'.repeat(64) }]), ok4 = blocsMalformes('eth_call', [{ to: '0x1' }, '0xNaN']), ok5 = blocsMalformes('eth_getLogs', [{ fromBlock: '0x00a', toBlock: '0x0' }]);
  t('C1 well formed: hex, tags, blockHash, another method, a leading zero -> null', ok1 === null && ok2 === null && ok3 === null && ok4 === null && ok5 === null, JSON.stringify([ok1, ok2, ok3, ok4, ok5]));
  const nan = blocsMalformes('eth_getLogs', [{ fromBlock: '0x3fc757b', toBlock: '0xNaN', address: '0x' + 'ab'.repeat(20), topics: ['0x1', ['0x2', '0x3']] }]);
  t('C2 the prod case (toBlock 0xNaN) is named', nan === 'toBlock 0xNaN', nan);
  t('C3 negative, fraction, empty, a number type: named', !!blocsMalformes('eth_getLogs', [{ fromBlock: '0x-1f' }]) && !!blocsMalformes('eth_getLogs', [{ toBlock: '0x4d2.8' }])
    && !!blocsMalformes('eth_getLogs', [{ toBlock: '0x' }]) && !!blocsMalformes('eth_getLogs', [{ toBlock: 1234 }]));
}

/* B -- LIVE, read-only */
if (process.env.HORS_LIGNE !== '1') {
  const post = (url) => async (m, p) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: p }) });
    const j = await r.json(); if (j.error) throw new Error(j.error.message + ' ' + (j.error.data || '')); return j.result;
  };
  const ten = post('https://gateway.tenderly.co/public/base'), pub = post('https://base-rpc.publicnode.com');
  const tete = parseInt(await pub('eth_blockNumber', []), 16) - 50;
  const q = { address: '0x498581fF718922c3f8e6A244956aF099B2652b2b', fromBlock: h(tete - 1999), toBlock: h(tete) }; /* Uniswap v4 PoolManager: busy enough, not USDC-heavy */
  let brut = null; try { await ten('eth_getLogs', [q]); brut = 'served'; } catch (e) { brut = e.message; }
  t('B0 WITNESS (live): tenderly refuses the 2,000-block window whole', /too large|invalid params/i.test(brut), brut);
  const coupe = await fenetresBornees(ten)('eth_getLogs', [q]), entier = await pub('eth_getLogs', [q]);
  const k = (x) => x.transactionHash + ':' + x.logIndex;
  t('B1 (live) tenderly cut in 2 == publicnode whole (' + entier.length + ' logs)', coupe.length === entier.length && coupe.every((x, i) => k(x) === k(entier[i])),
    JSON.stringify({ coupe: coupe.length, entier: entier.length }));
} else console.log('  --  B skipped (HORS_LIGNE=1)');
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
