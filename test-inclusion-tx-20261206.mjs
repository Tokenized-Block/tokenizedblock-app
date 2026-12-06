/* test-inclusion-tx-20261206.mjs -- ONE reading of "is my tx in a block?" (inclusion-tx.js) and every keeper wired to it.
 *   Live: tx 0xbb50a44e... (settle 515) and 0xef2210ec... (Spore pull) were mined with status 1 and reported "not included".
 *   DOES NOT PROVE: a node's real lag (only how its answers are read). prediction-keeper.js keeps its own nonce-based reading
 *   (test-prediction-keeper-inclusion-20261206.mjs); slots-regleur.js keeps its reviewed rule (an unreadable receipt counts as a failure). */
import { readFileSync } from 'node:fs';
import { lireInclusion, INCLUSION_PATIENCE } from './inclusion-tx.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + JSON.stringify(d).slice(0, 300) : '')); } };
const W = 120000, H = '0x' + 'ab'.repeat(32);
const KO = async () => { throw new Error('429 Too Many Requests'); };
const node = ({ recu = null, tx = null } = {}) => async (m) => (m === 'eth_getTransactionReceipt' ? recu : m === 'eth_getTransactionByHash' ? tx : null);

t('patience is 5 windows', INCLUSION_PATIENCE === 5);
t('a receipt on the read node: it is the answer', (await lireInclusion([node({ recu: { status: '0x1' } })], H, 999999999, W)).recu?.status === '0x1');
t('a receipt only on the SEND node: it is the answer', (await lireInclusion([node(), node({ recu: { status: '0x1' } })], H, 10, W)).recu?.status === '0x1');
t('no receipt inside the window: wait', (await lireInclusion([node()], H, W - 1, W)).attendre === true);
let r = await lireInclusion([KO], H, 3 * W, W);
t('every read fails, 3 windows in: wait (a read failure proves nothing) -- the live bug', r.attendre === true && !r.nonInclus, r);
r = await lireInclusion([KO], H, 6 * W, W);
t('every read fails for more than 5 windows: reported, and says the node did not answer', r.nonInclus === true && /no node answered/.test(r.why), r);
r = await lireInclusion([async (m) => { if (m === 'eth_getTransactionReceipt') throw new Error('429'); return null; }], H, 3 * W, W);
t('mixed: the receipt read FAILS, the tx lookup says "unknown", 3 windows in: still wait (the receipt was never read)', r.attendre === true && !r.nonInclus, r);
r = await lireInclusion([node({ tx: { blockNumber: '0x10' } })], H, 3 * W, W);
t('no receipt yet, the tx is in a block: wait for its receipt (not a failure)', r.attendre === true && !r.nonInclus, r);
r = await lireInclusion([node({ tx: { blockNumber: '0x10' } })], H, 6 * W, W);
t('in a block, receipt never read in 5 windows: "mined", NOT a failure', r.mine === true && !r.nonInclus, r);
r = await lireInclusion([node({ tx: { blockNumber: null } })], H, 3 * W, W);
t('known, no block (pending), 3 windows: wait', r.attendre === true, r);
r = await lireInclusion([node({ tx: { blockNumber: null } })], H, 6 * W, W);
t('known, still pending after 5 windows: reported', r.nonInclus === true && /still pending/.test(r.why), r);
r = await lireInclusion([node()], H, W + 1, W);
t('NEGATIVE WITNESS: no receipt, unknown to a node that answers, past the window: "not included" at once', r.nonInclus === true && /unknown to the node/.test(r.why), r);
r = await lireInclusion([KO, node()], H, W + 1, W);
t('one node fails, the other answers "unknown": not included (the answer that came counts)', r.nonInclus === true, r);
let budget = null; try { await lireInclusion([async () => { throw Object.assign(new Error('budget'), { budget: true }); }], H, 10, W); } catch (e) { budget = e; }
t('a read-budget error is thrown up (the agent vault keeper stops its round), never swallowed', budget && budget.budget === true);
t('the read node and the send node being the same function: asked once', (await (async () => { let c = 0; const f = async (m) => { c++; return null; }; await lireInclusion([f, f], H, 1, W); return c; })()) === 1);

/* every keeper reads inclusion through it; none turns a failed receipt read into "absent" any more */
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const K = ['spore-keeper.js', 'betvault-keeper.js', 'buyback-keeper.js', 'close-keeper.js', 'hearts-price-keeper.js', 'spin-dev-keeper.js', 'crown-resolver.js', 'finale-resolver.js', 'lp-lock-keeper.js', 'keeper-agentvault.js'];
for (const f of K) {
  const s = lire(f);
  const send = /lireInclusion\(\[rpc, envoi\]/.test(s);
  t(f + ': imports and calls lireInclusion' + (send ? ' (read + send node)' : '') + '; a mined tx is never echec()', /import \{ lireInclusion \} from '\.\/inclusion-tx\.js';/.test(s) && /lireInclusion\(\[(rpc|rpc, envoi|lire)\], /.test(s)
    && /if \(li\.mine\) \{[^}]*\}/.test(s) && !/if \(li\.mine\) \{[^}]*echec/.test(s));
  t(f + ': no receipt read swallowed into "absent" for the tx in flight', !/eth_getTransactionReceipt', \[(v|st\.enVol)\.hash\]\)\.catch\(\(\) => null\);\n\s+if \(!recu\)/.test(s));
}
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
