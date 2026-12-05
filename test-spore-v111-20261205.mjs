/* test-spore-v111-20261205.mjs -- Spore v1.11 = the v1.10 contracts with a purse that may lend idle USDC to ONE Morpho vault. Static checks of
 *   the kit, the deploy page, the checks and the server wiring. The chain behaviour is proven by rehearsal-spore-v111-kit-anvil-20261205.mjs
 *   (59/59 on a Base fork) and forge-spore v111-lend 7ca573b (LendPurse 9/9, V111 5/5 incl. Grok GB-25 1b child case, regression 83/83).
 *   DOES NOT PROVE: a wallet prompt, the live deploy, the keeper's lending rule (not written yet: the keeper does not lend). */
import { readFileSync } from 'node:fs';
import { SPORE_V111_KIT as K } from './spore-v111-kit.js';
import { SPORE_V110_KIT as K10 } from './spore-v110-kit.js';
let ok = 0, ko = 0; const t = (m, c, d = '') => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + d); } };
const low = (x) => String(x).toLowerCase();
const meta = (hex) => { const n = parseInt(hex.slice(-4), 16); return hex.slice(0, hex.length - (n + 2) * 2); };
t('kit: body, factory, vault factory and both chunks are the v1.10 code, byte for byte', ['vaultFactory', 'factory', 'chunk1', 'chunk2'].every((k) => K[k].sha256 === K10[k].sha256) && K.body.keccak === K10.body.keccak);
t('kit: the tools list differs from v1.10 only by its metadata hash (same source file as the purse)', K.registry.sha256 !== K10.registry.sha256 && meta(K.registry.code) === meta(K10.registry.code));
t('kit: the maker changed (the lending purse inside)', K.maker.sha256 !== K10.maker.sha256);
t('kit: the same tools as v1.10, the gas desk included', JSON.stringify(K.tools) === JSON.stringify(K10.tools));
t('kit: SAVINGS = Morpho Gauntlet USDC Prime (as proven by the fork tests)', K.args.SAVINGS === '0xee8f4ec5672f09119b96ab6fb59c27e1b7e44b61');
t('kit: from forge-spore v111-lend, the maker cap leaves margin over the 4,338,150 measured', K.source.branch === 'v111-lend' && BigInt(K.maker.gasCap) >= 5000000n && BigInt(K.maker.gasCap) <= 16777216n);
const P = readFileSync('deployer-spore-v111.js', 'utf8'), H = readFileSync('deployer-spore-v111.html', 'utf8');
t('page: the v1.11 kit and checks, its own browser keys (never resumes a v1.10 deploy)', P.includes("from './spore-v111-kit.js'") && P.includes("from './spore-v111-checks.js'") && P.includes("'spore111-sent-'") && P.includes("'spore111-'") && !P.includes("'spore110-") && H.includes('src="deployer-spore-v111.js"'));
t('page: says lent money can be lost and that the keeper does not lend yet', H.includes('Lent money can be lost if that vault loses money') && H.includes('The keeper does not lend until its lending rule is switched on separately'));
{ const C = await import('./spore-v111-checks.js');
  const d = C.donneesMaker17(K, '0x' + '2'.repeat(40));
  t('checks: the maker is built with USDC, the tools list, then SAVINGS', d === K.maker.code + low(K.args.USDC).slice(2).padStart(64, '0') + '2'.repeat(40).padStart(64, '0') + K.args.SAVINGS.slice(2).padStart(64, '0'));
  const l = C.lignesEnv({ factory: '0x' + '1'.repeat(40), block: 5, registry: '0x' + '2'.repeat(40), vaultFactory: '0x' + '3'.repeat(40), maker: '0x' + '4'.repeat(40) }).join(' ');
  t('checks: the server lines name V111, never V110', /^SPORE_FACTORY_V111=0x1{40} SPORE_FACTORY_V111_BLOCK=5 /.test(l) && !/_V110/.test(l), l);
  const Ck = readFileSync('spore-v111-checks.js', 'utf8');
  t('checks: the maker reads 4 immutables and its vault\'s asset() = USDC', Ck.includes("['DEPLOYER()', 'USDC()', 'TOOLS()', 'SAVINGS()']") && Ck.includes("call(K.args.SAVINGS, 'asset()')")); }
const S = readFileSync('serveur-web.js', 'utf8');
t('server: v1.11 only behind SPORE_FACTORY_V111 and after v1.10', S.includes('const SPORE_V111_ADR = sporeFactoryFromEnv(process.env.SPORE_FACTORY_V111);') && S.includes('const keeperSpore111 = SPORE_V111_ADR && SPORE_V110_ADR && SPORE_V111_ADR !== SPORE_V110_ADR && keeperSpore110 &&'));
t('server: hatches and Upgrade go to v1.11 once it runs, from v1.10', S.includes('const sporeNewest = () => (keeperSpore111 ? SPORE_V111_ADR : keeperSpore110 ? SPORE_V110_ADR :') && S.includes('const sporePrevious = () => (keeperSpore111 ? SPORE_V110_ADR : keeperSpore110 ? SPORE_V19_ADR :'));
t('server: its Spores are listed, have an account and a story', S.includes('...tag(keeperSpore111, SPORE_V111_ADR)]') && S.split('(SPORE_V111_ADR && c.factory === SPORE_V111_ADR)').length === 3 && S.includes('v111Factory: keeperSpore111 ? SPORE_V111_ADR : null') && S.includes('moved111[') && S.includes('k11 && k11.dernier'));
t('server: the deploy page is served', ['deployer-spore-v111.html', 'deployer-spore-v111.js', 'spore-v111-kit.js', 'spore-v111-checks.js'].every((f) => S.includes("'" + f + "'")));
t('server/keeper: lending only through spore-lend.js, the rule only with SPORE_LEND=on (test-spore-lend-20261205.mjs)', !/spData\.lend|['"]lend\(uint256\)/.test(readFileSync('spore-keeper.js', 'utf8')) && S.includes("lendRule: process.env.SPORE_LEND === 'on'"));
/* 05/12 evening: v1.11 is deployed against the served V3 (rehearsal-spore-v111-kit-anvil-20261205.mjs proves it on a fork, 73/73) */
{ const Ck = readFileSync('spore-v111-checks.js', 'utf8');
  t('page: the factory settings come from configV111 (GAME = served V3, PREDICT = 0), never configV17 directly', !/configV17\(/.test(P) && (P.match(/await cfgV111\(\)/g) || []).length === 2 && P.includes("fetch('/prediction-v3-deploy-record.json'") && P.includes("fetch('/sante'"));
  t('configV111: the served game must be v3, the recorded runtime, VAULT_FACTORY = BET_R7, USDC; PREDICT forced to 0', Ck.includes("j.version !== 'v3'") && Ck.includes('record.v3.expectedRuntime') && Ck.includes("rd('VAULT_FACTORY()')") && Ck.includes("rd('USDC()')") && Ck.includes('predict: V110.ZERO')); }
t('page: the purse switch on a v1.11 card', readFileSync('spore-page.js', 'utf8').includes("(!!data.v111Factory && low(sp.factory || '') === low(data.v111Factory))"));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
