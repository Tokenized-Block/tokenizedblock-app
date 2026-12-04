/* test-sandbox-20261129.mjs -- the PredictionSandbox wiring (contract: D:\tmp\forge-sandbox, base-fork 5/5): the prediction keeper's guard
 *   lets ONE more destination through, keeperOpen exactly as planned to the named sandbox; selectors = the compiled ABI; the server route
 *   and the page card exist only with PREDICTION_SANDBOX. NE PROUVE PAS: the chain (the forge fork tests do), the page in a browser. */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
import { readFileSync, existsSync } from 'node:fs';
import { verifierEnvoi, keeperOpenData, SEL_KEEPER_OPEN, BORNES_DEFAUT } from './prediction-keeper.js';
import { selecteur } from './keccak.js';
import { data as calls } from './prediction.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 200) : '')); } };
const G = '0x' + '2'.repeat(40), SB = '0x' + '5'.repeat(40), X = '0x' + '9'.repeat(40);
const o = { assetId: 3, kind: 0, obsEnd: 1796000400 };
const base = { chainId: 8453, value: 0n, gas: 300000n, maxFeePerGas: 1000000n };
const g = (tx, extra) => { try { verifierEnvoi({ ...base, ...tx }, { contrat: G, chainId: 8453, bornes: BORNES_DEFAUT, ...extra }); return null; } catch (e) { return e.message; } };

t('keeperOpen exactly as planned, to the named sandbox: allowed', g({ to: SB, data: keeperOpenData(3, 0, 1796000400) }, { ouverture: o, sandbox: SB }) === null);
t('another opening to the sandbox (other asset / end): refused', g({ to: SB, data: keeperOpenData(4, 0, 1796000400) }, { ouverture: o, sandbox: SB }) !== null && g({ to: SB, data: keeperOpenData(3, 0, 1796004000) }, { ouverture: o, sandbox: SB }) !== null);
t('no plan: refused even to the sandbox', g({ to: SB, data: keeperOpenData(3, 0, 1796000400) }, { ouverture: null, sandbox: SB }) !== null);
t('no sandbox named: the sandbox address is refused (only the game is a destination)', g({ to: SB, data: keeperOpenData(3, 0, 1796000400) }, { ouverture: o, sandbox: null }) !== null);
t('a token transfer to the sandbox: refused', g({ to: SB, data: '0xa9059cbb' + '0'.repeat(128) }, { ouverture: o, sandbox: SB }) !== null);
t('value or wrong chain to the sandbox: refused', g({ to: SB, data: keeperOpenData(3, 0, 1796000400), value: 1n }, { ouverture: o, sandbox: SB }) !== null && g({ to: SB, data: keeperOpenData(3, 0, 1796000400), chainId: 1 }, { ouverture: o, sandbox: SB }) !== null);
t('the old direct path to the game still works when no sandbox is the operator', g({ to: G, data: calls.openMarket(3, 0, 1796000400) }, { ouverture: o }) === null);
t('an unknown address: refused', g({ to: X, data: keeperOpenData(3, 0, 1796000400) }, { ouverture: o, sandbox: SB }) !== null);

const ABI = 'D:/tmp/forge-sandbox/out/PredictionSandbox.sol/PredictionSandbox.json';
if (existsSync(ABI)) { const m = JSON.parse(readFileSync(ABI, 'utf8')).methodIdentifiers;
  t('selectors = the compiled PredictionSandbox ABI (keeperOpen, create, feeTblock)', SEL_KEEPER_OPEN === '0x' + m['keeperOpen(uint256,uint8,uint256)'] && selecteur('create(uint256,uint8,uint256,uint256)').toLowerCase() === '0x' + m['create(uint256,uint8,uint256,uint256)'] && selecteur('feeTblock()').toLowerCase() === '0x' + m['feeTblock()']); }

const srv = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8'), pg = readFileSync(new URL('./sandbox-page.js', import.meta.url), 'utf8');
t('server: the route answers only with PREDICTION_SANDBOX; the keeper gets the sandbox address; the card is served', srv.includes("if (PREDICTION_SANDBOX && chemin === '/api/prediction/sandbox') {") && srv.includes('exclusif: verrouCleKeeper, sandbox: PREDICTION_SANDBOX });') && srv.includes("'sandbox-page.js',"));
t('page: the card stays hidden without a sandbox; the fee is READ from the sandbox; the approval is the fee + 2 % at most', pg.includes("card.hidden = true;") && pg.includes("data: SEL.fee }") && pg.includes('const cap = (f * 102n) / 100n;') && !/'0x[0-9a-f]{8}'/.test(pg));

/* 2026-11-29 first live run: the wallet's receipt had no contractAddress. The page now computes the CREATE address; checked against the
 *   three real creations of 0x805b...3880 read on chain (nonce 3 = R7-2, 4 = SporeFactory v1.2, 5 = this sandbox), and against a nonce 0. */
const dj = readFileSync(new URL('./deployer-sandbox.js', import.meta.url), 'utf8');
const src = dj.slice(dj.indexOf('export function adresseCreate'), finEol(dj, '\n}\n', dj.indexOf('export function adresseCreate')) - 1).replace('export ', '');
const { keccak256Hex } = await import('./keccak.js');
const adresseCreate = new Function('keccak256Hex', src + '\nreturn adresseCreate;')(keccak256Hex);
const W = '0x805bceb4ded4f647161b000a82c8ae6f37f43880';
t('CREATE address from sender+nonce = the 3 real creations (nonce 3, 4, 5)', adresseCreate(W, '0x3') === '0x443c4486340d2025bdf4d00cf9866ae259126daa' && adresseCreate(W, '0x4') === '0x95aeadde3b2904285b82f318ddc0cc934f6baa80' && adresseCreate(W, '0x5') === '0x6eac7aadabe11e61581eb745330a1eef0e646ad9', [3, 4, 5].map((n) => adresseCreate(W, n)).join(' '));
t('CREATE address, nonce 0 (rlp 0x80) and nonce 1: the classic published vectors', adresseCreate('0x6ac7ea33f8831ea9dcc53393aaa88b25a785dbf0', 0) === '0xcd234a471b72ba2f1ccf0a70fcaba648a5eecd8d' && adresseCreate('0x6ac7ea33f8831ea9dcc53393aaa88b25a785dbf0', 1) === '0x343c43a37d37dff08ae8c4a11544c718abb4fcf8');
t('deployer: the receipt address, else the computed one, kept only if code is there; step 2 refuses the owner wallet pasted as the sandbox', dj.includes('a = adresseCreate(t.from, t.nonce)') && dj.includes("if (!li('Contract code found at ' + a, !!cb && cb.length > 2))") && dj.includes('if (sb === own0) throw new Error('));

/* 2026-11-29 live Sunday: daily/weekly ends reverted NoPrice(5 = STALE_ORACLE); GOOGL hourly 17:00 was already open */
t('page: asks the game first (eth_call keeperOpen as the KEEPER read on chain), says the Why in words, refuses an end already open, and the click re-checks', pg.includes("{ from: keeperAdr, to: cfg.sandbox, data: SEL.open + u(asset) + u(kind) + u(end) }") && pg.includes("keeperAdr = '0x' + low(await eth('eth_call', [{ to: cfg.sandbox, data: SEL.keeper }") && pg.includes('opened.add(key(o.asset, o.kindIdx, o.obsEnd))') && pg.includes("const why = await gameSays(); if (why) throw new Error(why + ' Nothing was sent.');") && /'the price feed is resting/.test(pg));
t('the Why list has the game enum order (STALE_ORACLE = 5) and NoPrice(uint8) is its error', selecteur('NoPrice(uint8)') === '0x0c90205a' && pg.includes("'no price feed', 'the price feed is resting"));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
