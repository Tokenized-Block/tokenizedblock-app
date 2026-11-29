/* test-sandbox-20261129.mjs -- the PredictionSandbox wiring (contract: D:\tmp\forge-sandbox, base-fork 5/5): the prediction keeper's guard
 *   lets ONE more destination through, keeperOpen exactly as planned to the named sandbox; selectors = the compiled ABI; the server route
 *   and the page card exist only with PREDICTION_SANDBOX. NE PROUVE PAS: the chain (the forge fork tests do), the page in a browser. */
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

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
