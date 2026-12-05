/* test-spore-v110-20261203.mjs -- game832: Spore v1.10 = the v1.9 contracts with the gas desk in the tools list at creation. Static checks of the
 *   kit, the deploy page, the checks and the server wiring. The chain behaviour is proven by rehearsal-spore-v110-fork-20261203.mjs (33/33).
 *   DOES NOT PROVE: a wallet prompt, the live deploy, how fast a Spore's cash comes back from its vaults. */
import { readFileSync } from 'node:fs';
import { SPORE_V110_KIT as K } from './spore-v110-kit.js';
import { SPORE_V19_KIT as K19 } from './spore-v19-kit.js';
import { GASDESK_KIT } from './gasdesk-kit.js';
let ok = 0, ko = 0; const t = (m, c, d = '') => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + d); } };
const low = (x) => String(x).toLowerCase();
t('kit: every contract has the v1.9 code, byte for byte', ['vaultFactory', 'registry', 'factory', 'maker', 'chunk1', 'chunk2'].every((k) => K[k].sha256 === K19[k].sha256) && K.body.keccak === K19.body.keccak);
t('kit: the v1.9 tools, then the gas desk', K.tools.length === K19.tools.length + 1 && K19.tools.every((x, i) => JSON.stringify(x) === JSON.stringify(K.tools[i])));
const d = K.tools[K.tools.length - 1];
t('kit: the desk is the live one, at most 0.10 USDC a call (copied from gasdesk-kit.js)', d.payTo === low(GASDESK_KIT.desk) && d.maxPerCall === '100000' && d.payTo === '0xb4498f7f0240e7731ab2aca8ee4b028cf1ebfc62');
const P = readFileSync('deployer-spore-v110.js', 'utf8'), H = readFileSync('deployer-spore-v110.html', 'utf8');
t('page: the v1.10 kit and checks, its own browser keys (never resumes a v1.9 deploy: same registry sha)', P.includes("from './spore-v110-kit.js'") && P.includes("from './spore-v110-checks.js'") && P.includes("'spore110-sent-'") && P.includes("'spore110-'") && !P.includes("'spore19-") && !P.includes("from './spore-v19-kit.js'") && H.includes('src="deployer-spore-v110.js"'));
const Ck = readFileSync('spore-v110-checks.js', 'utf8');
t('checks: the old factory must be a v1.9 (answers movedTo) and carry this kit\'s factory code', Ck.includes("=== null) throw new Error('the factory does not answer movedTo(address) (not v1.9)')") && Ck.includes("verifierRuntime(eth, o, K.factory,"));
const S = readFileSync('serveur-web.js', 'utf8'), Kp = readFileSync('spore-keeper.js', 'utf8');
t('server: v1.10 only behind SPORE_FACTORY_V110 and after v1.9', S.includes('const SPORE_V110_ADR = sporeFactoryFromEnv(process.env.SPORE_FACTORY_V110);') && S.includes('const keeperSpore110 = SPORE_V110_ADR && SPORE_V19_ADR && SPORE_V110_ADR !== SPORE_V19_ADR && keeperSpore19 &&'));
/* 05/12: v1.11 (same tools list, desk included) bills before the purse too: the flag stays on the v1.10 keeper and the ones after it only */
t('server: billing before the purse only on the v1.10 keeper (and v1.11 after it)', S.split('deskAtBirth: true').length === 3 && S.indexOf('deskAtBirth: true') > S.indexOf('const keeperSpore110') && S.lastIndexOf('deskAtBirth: true') > S.indexOf('const keeperSpore111'));
t('server: new hatches and Upgrade go to v1.10 once it runs (v1.11 first when it runs); v1.9 keeps betting (moving is optional)', S.includes('keeperSpore110 ? SPORE_V110_ADR :') && S.includes('keeperSpore110 ? SPORE_V19_ADR :') && !S.includes('return !!keeperSpore110;'));
t('server: its Spores are listed, have an account and a story', S.includes('...tag(keeperSpore110, SPORE_V110_ADR)') && S.includes('(SPORE_V110_ADR && c.factory === SPORE_V110_ADR)') && S.includes('v110Factory: keeperSpore110 ? SPORE_V110_ADR : null'));
t('server: the deploy page is served', ['deployer-spore-v110.html', 'deployer-spore-v110.js', 'spore-v110-kit.js', 'spore-v110-checks.js'].every((f) => S.includes("'" + f + "'")));
t('keeper: off by default; billed before its purse only when the tools list says the desk is usable NOW (read on chain)', Kp.includes('deskAtBirth = false') && Kp.includes("if (BUREAU && deskAtBirth && st.deskNaissance === true && purse && !purse.address) accepte.add(low(b));") && Kp.includes("st.deskNaissance = u === 1n;"));
t('page: the purse switch on a v1.10 card', readFileSync('spore-page.js', 'utf8').includes("(!!data.v110Factory && low(sp.factory || '') === low(data.v110Factory))"));
{ const { lignesEnv } = await import('./spore-v110-checks.js'); const l = lignesEnv({ factory: '0x' + '1'.repeat(40), block: 5, registry: '0x' + '2'.repeat(40), vaultFactory: '0x' + '3'.repeat(40), maker: '0x' + '4'.repeat(40) }).join(' ');
  t('page: the server lines name V110, never V19 (live 03/12: they named V19)', /^SPORE_FACTORY_V110=0x1{40} SPORE_FACTORY_V110_BLOCK=5 /.test(l) && !/_V19/.test(l), l); }
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
