/* test-spore-ledger-head-20261206.mjs -- game880. Live 06/12: the Spore ledger asked eth_getLogs with toBlock '0xNaN' (named by game878's
 *   /sante.santeRpc.logsMalformes: spore-ledger.js win <- avancer). A node that answers eth_blockNumber with no result made `head` NaN; the
 *   loop never stopped on it and every window went to every node, the paid archive last. Now a head not read is the round's error.
 *   RED on HEAD's version (_tmp/spore-ledger.old.mjs). DOES NOT PROVE: which node answered with no result. */
import { creerRegistre } from './spore-ledger.js';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + d : '')); } };
const SP = [{ address: '0x' + '11'.repeat(20), owners: [] }];
async function run(mod, tete) {
  const logs = [];
  const rpc = async (m, p) => { if (m === 'eth_blockNumber') return tete; if (m === 'eth_getLogs') { logs.push(p[0]); return []; } throw new Error('unexpected ' + m); };
  const r = mod.creerRegistre({ from: 1000, lag: 10, step: 100, windows: 3 });
  await r.avancer(rpc, SP);
  return { logs, etat: r.etat() };
}
let OLD = null; try { OLD = await import('./_tmp/spore-ledger.old.mjs'); } catch (_) { OLD = null; }
if (OLD) {
  const o = await run(OLD, undefined);
  t('W RED on the old ledger: no head -> it sent windows with toBlock 0xNaN', o.logs.some((q) => q.toBlock === '0xNaN'), JSON.stringify(o.logs.slice(0, 2)));
} else console.log('  --  old version not found');
const NEW = { creerRegistre };
const a = await run(NEW, undefined);
t('S1 no head (result missing): NOTHING sent', a.logs.length === 0, JSON.stringify(a.logs));
t('S2 the round says why, and the cursor did not move', a.etat.error === 'head not read' && a.etat.cursor === 1000 && a.etat.complete === false, JSON.stringify(a.etat));
const b = await run(NEW, 'garbage');
t('S3 a head that is not a number: the same', b.logs.length === 0 && b.etat.error === 'head not read');
const c = await run(NEW, '0x' + (1200).toString(16));
t('S4 WITNESS: a real head (1200, lag 10 -> 1190, inclusive): windows 1000..1099, 1100..1190, two queries each, cursor 1191', c.logs.length === 4 && c.logs[0].fromBlock === '0x3e8' && c.logs[3].toBlock === '0x' + (1190).toString(16) && c.etat.cursor === 1191 && c.etat.error === null,
  JSON.stringify({ n: c.logs.length, e: c.etat }));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
