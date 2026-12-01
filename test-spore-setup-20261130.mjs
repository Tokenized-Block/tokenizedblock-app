/* spore-setup.js: the one-signature "Start it" plan and its sender, on a scripted wallet. NE PROUVE PAS: a real wallet's batch UI. */
import { planStart, startSpore, START_POT, USDC } from './spore-setup.js';
import { SP_SEL } from './spore.js';
let ok = 0, ko = 0;
const t = (n, c, d = '') => { if (c) { ok++; console.log('  ok  ' + n); } else { ko++; console.log('  KO  ' + n + ' ' + d); } };
const B = '0x' + '23'.repeat(20), O = '0x' + '26'.repeat(20);
const grown = { address: B, revealed: true, picks: [1, 2, 3], grown: 3, betAdmitted: false, solo: { perDay: '0' } };

t('not revealed: nothing to sign', planStart({ ...grown, revealed: false }).ok === false);
const g = planStart({ ...grown, grown: 1 });
t('growing 1 of 3: nothing to sign, says so', g.ok === false && /1 of 3/.test(g.why), g.why);
const free = planStart(grown, { soloAvailable: true });
t('Start it by default (Phil: free): bets + solo caps only, no USDC moved (the Spore fills its own pot)', free.ok && free.calls.length === 2 && free.calls.every((c) => c.to === B) && !free.calls.some((c) => c.data.startsWith(SP_SEL.topUp)));
const p = planStart(grown, { soloAvailable: true, potRaw: START_POT });
t('grown: bets, solo, approve, topUp, in that order (bets on BEFORE the pot, so the pot is never fed to the vaults)', p.ok && p.calls.length === 4
  && p.calls[0].data.startsWith(SP_SEL.setBetting) && p.calls[1].data.startsWith(SP_SEL.setSolo) && p.calls[2].to === USDC && p.calls[3].data.startsWith(SP_SEL.topUp), JSON.stringify(p.steps));
t('the approve is exact (the pot, not unlimited)', p.calls[2].data.endsWith(START_POT.toString(16).padStart(64, '0')));
t('no solo on this factory: 3 calls', planStart(grown, { soloAvailable: false, potRaw: START_POT }).calls.length === 3);
t('already playing and no pot: nothing to sign', planStart({ ...grown, betAdmitted: true, solo: { perDay: '3900000' } }, { potRaw: 0n, soloAvailable: true }).ok === false);
t('bets already on: only what is missing', planStart({ ...grown, betAdmitted: true }, { soloAvailable: true }).calls.length === 1);

function wallet({ batch = true, usdc = 20_000_000n, refuse = null } = {}) {
  const log = [];
  const eth = async (m, prm) => {
    log.push(m);
    if (m === 'eth_call') { const { data, from } = prm[0]; if (refuse && from && data.startsWith(refuse)) throw new Error('execution reverted');
      if (data.startsWith(SP_SEL.balanceOf)) return '0x' + usdc.toString(16).padStart(64, '0');
      if (data === SP_SEL.betAdmitted) return '0x' + '1'.padStart(64, '0'); return '0x'; }
    if (m === 'wallet_sendCalls') { if (!batch) { const e = new Error('Method not supported'); e.code = 4200; throw e; } return { id: '1' }; }
    if (m === 'eth_sendTransaction') return '0x' + 'ab'.repeat(32);
    if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error('unexpected ' + m);
  };
  return { eth, log };
}
const sleep = async () => {};
{ const w = wallet(); const r = await startSpore({ eth: w.eth, owner: O, sp: grown, soloAvailable: true, sleep });
  t('a batching wallet: ONE wallet_sendCalls, no single sends', r.batched && w.log.filter((m) => m === 'wallet_sendCalls').length === 1 && !w.log.includes('eth_sendTransaction'), w.log.join(',')); }
{ const w = wallet({ batch: false }); const r = await startSpore({ eth: w.eth, owner: O, sp: grown, soloAvailable: true, potRaw: START_POT, sleep });
  t('no batch support: the same 4 calls one by one, each with its receipt', !r.batched && w.log.filter((m) => m === 'eth_sendTransaction').length === 4); }
{ const w = wallet({ usdc: 1_000_000n }); let e = null; try { await startSpore({ eth: w.eth, owner: O, sp: grown, potRaw: START_POT, sleep }); } catch (x) { e = x; }
  t('not enough USDC: refused before any signature, says the balance', e && /1\.00 USDC/.test(e.message) && !w.log.includes('wallet_sendCalls') && !w.log.includes('eth_sendTransaction'), e && e.message); }
{ const w = wallet({ refuse: SP_SEL.setSolo }); let e = null; try { await startSpore({ eth: w.eth, owner: O, sp: grown, soloAvailable: true, sleep }); } catch (x) { e = x; }
  t('the chain refuses a setter: nothing is signed', e && !w.log.includes('wallet_sendCalls') && !w.log.includes('eth_sendTransaction')); }

{ const { planPause, planTopUp, sendPlan } = await import('./spore-setup.js');
  const playing = { ...grown, betAdmitted: true, solo: { perDay: '3900000' } };
  const pp = planPause(playing);
  t('pause: setBetting(0,0) and setSolo(0,0) only, to the Spore', pp.ok && pp.calls.length === 2 && pp.calls.every((c) => c.to === B)
    && pp.calls[0].data === SP_SEL.setBetting + '0'.repeat(128) && pp.calls[1].data === SP_SEL.setSolo + '0'.repeat(128));
  t('pause when not betting: nothing to sign', planPause(grown).ok === false);
  const tu = planTopUp(playing);
  t('add to the pot: exact approve to USDC then topUp', tu.ok && tu.calls[0].to === USDC && tu.calls[0].data.endsWith(START_POT.toString(16).padStart(64, '0')) && tu.calls[1].data.startsWith(SP_SEL.topUp));
  const w = wallet({ batch: false }); await sendPlan({ eth: w.eth, owner: O, calls: tu.calls, sleep });
  t('sendPlan without batch support: one send per call', w.log.filter((m) => m === 'eth_sendTransaction').length === 2); }

/* 01/12: Revive a braked v1.5 Spore in one signature (proved on a Base fork: rehearsal-spore-revive-v15-fork-20261201.mjs, 13/13) */
{ const { planRevive, SEL_SET_BREEDING, REVIVE_DEFAULT } = await import('./spore-setup.js');
  const { readFileSync, existsSync } = await import('node:fs');
  const braked = { address: B, revealed: true, principal: '0', vaults: [{}, {}, {}] };
  const p = planRevive(braked);
  t('revive: approve, topUp, wake, feed each of 3 vaults, setBreeding (7 calls, 5 USDC default)', p.ok && p.calls.length === 7 && p.amount === REVIVE_DEFAULT
    && p.calls[0].to === USDC && p.calls[1].data.startsWith(SP_SEL.topUp) && p.calls[2].data === SP_SEL.wake && p.calls.slice(3, 6).every((c) => c.data.startsWith(SP_SEL.feed)) && p.calls[6].data.startsWith(SEL_SET_BREEDING));
  /* base-anvil rehearsal 01/12: under 1 USDC a vault refuses to trade (DustTrade); a child takes at most the cash kept */
  const each = BigInt('0x' + p.calls[3].data.slice(74)), kid = BigInt('0x' + p.calls[6].data.slice(74));
  t('revive: each vault gets >= 1 USDC (70 % / 3 = 1.166666), its child at most the cash kept (1.500002)', each === 1166666n && each >= 1000000n && kid === 5000000n - 3n * each);
  t('revive: refused for a living Spore, an egg, and under 4.29 USDC for 3 vaults', !planRevive({ ...braked, principal: '13500000' }).ok && !planRevive({ ...braked, revealed: false }).ok
    && !planRevive(braked, 4285713n).ok && planRevive(braked, 4285715n).ok && BigInt('0x' + planRevive(braked, 4285715n).calls[3].data.slice(74)) >= 1000000n);
  const art = '../forge-spore/out/Spore.sol/SporeBody.json', ART = existsSync(art) ? art : 'D:/tmp/forge-spore/out/Spore.sol/SporeBody.json';
  if (existsSync(ART)) t('revive: setBreeding selector = the compiled SporeBody', '0x' + JSON.parse(readFileSync(ART, 'utf8')).methodIdentifiers['setBreeding(uint8,uint256)'] === SEL_SET_BREEDING); }

/* 01/12: Upgrade a v1.5 Spore to the v1.6 factory (forge-spore 70d9893 SporeFactory.migrate(i, amount): i = its index in the v1.5
 *   factory, i < oldCount(); sole owner, principal 0, DNA kept, >= 10 USDC) */
{ const { planUpgrade, upgradeBack, upgradeDefault, oldIndexOf, UPGRADE_MIN, UPGRADE_MAX, SEL_MIGRATE, SEL_OLD_FACTORY, SEL_OLD_COUNT, SEL_MIGRATED, SEL_SPORES } = await import('./spore-setup.js');
  const { readFileSync, existsSync } = await import('node:fs');
  const F16 = '0x' + '16'.repeat(20), F15 = '0x' + '15'.repeat(20), DNA = '0x' + '47'.repeat(32), w = (v) => BigInt(v).toString(16).padStart(64, '0');
  const living = { address: B, owners: [O], revealed: true, dna: DNA, principal: '13500000', cash: '6000000', vaults: [{ usdc: '1500000' }, { usdc: '0' }, { usdc: '4500000' }] };
  const braked = { ...living, principal: '0', cash: '0', vaults: [{ usdc: '0' }, { usdc: '0' }, { usdc: '0' }] };
  const p = planUpgrade(living, { v16Factory: F16, index: 4n });
  t('upgrade a living Spore: withdrawAll on it FIRST, then approve to USDC, then migrate on the v1.6 factory (3 calls, in that order)', p.ok && p.calls.length === 3
    && p.calls[0].to === B && p.calls[0].data === SP_SEL.withdrawAll && p.calls[1].to === USDC && p.calls[1].data.startsWith(SP_SEL.approve) && p.calls[2].to === F16 && p.calls[2].data.startsWith(SEL_MIGRATE)
    && p.calls.every((c) => c.value === '0x0'), JSON.stringify(p.calls));
  t('upgrade: the default amount is the USDC it gives back (cash 6 + vault USDC 1.5 + 4.5 = 12), and the approve is EXACT, to the v1.6 factory', p.amount === 12000000n && upgradeBack(living) === 12000000n && p.back === 12000000n && p.braked === false
    && p.calls[1].data === SP_SEL.approve + w(F16) + w(12000000n));
  t('upgrade: migrate(its INDEX in the v1.5 factory, the same amount)', p.calls[2].data === SEL_MIGRATE + w(4) + w(12000000n) && p.index === 4n);
  const q = planUpgrade(braked, { v16Factory: F16, index: 0n });
  t('upgrade a braked Spore: no withdrawAll, approve then migrate(0, 10 USDC); default 10 USDC (nothing comes back)', q.ok && q.calls.length === 2 && q.braked === true && q.back === 0n && q.amount === UPGRADE_MIN && UPGRADE_MIN === 10000000n
    && q.calls[0].to === USDC && q.calls[0].data === SP_SEL.approve + w(F16) + w(UPGRADE_MIN) && q.calls[1].data === SEL_MIGRATE + w(0) + w(UPGRADE_MIN));
  t('upgrade: the amount typed is the amount planned (and approved)', planUpgrade(braked, { v16Factory: F16, index: 1n, amountRaw: 12345678n }).calls[0].data.endsWith(w(12345678n)));
  t('upgrade: little back (7.50): the default is still 10 USDC; a lot back: capped at the factory MAX_DEPOSIT; upgradeDefault = the plan default',
    upgradeDefault({ ...living, cash: '3000000' }) === UPGRADE_MIN && planUpgrade({ ...living, cash: '5000000000', vaults: [] }, { v16Factory: F16, index: 0n }).amount === UPGRADE_MAX && upgradeDefault(living) === p.amount && upgradeDefault(braked) === UPGRADE_MIN);
  t('upgrade refused: under 10 USDC, over the max, no index read yet, without a v1.6 factory (or the same address as the Spore), two owners, no DNA yet, an egg',
    !planUpgrade(braked, { v16Factory: F16, index: 0n, amountRaw: 9999999n }).ok && planUpgrade(braked, { v16Factory: F16, index: 0n, amountRaw: 10000000n }).ok && !planUpgrade(braked, { v16Factory: F16, index: 0n, amountRaw: UPGRADE_MAX + 1n }).ok
    && !planUpgrade(braked, { v16Factory: F16 }).ok && !planUpgrade(braked, { v16Factory: F16, index: -1n }).ok
    && !planUpgrade(braked, { index: 0n }).ok && !planUpgrade(braked, { v16Factory: 'nope', index: 0n }).ok && !planUpgrade(braked, { v16Factory: B, index: 0n }).ok
    && !planUpgrade({ ...braked, owners: [O, '0x' + '27'.repeat(20)] }, { v16Factory: F16, index: 0n }).ok && !planUpgrade({ ...braked, dna: '0x' + '0'.repeat(64) }, { v16Factory: F16, index: 0n }).ok
    && !planUpgrade({ ...braked, revealed: false }, { v16Factory: F16, index: 0n }).ok && /at least 10\.00 USDC/.test(planUpgrade(braked, { v16Factory: F16, index: 0n, amountRaw: 1n }).why));
  /* oldIndexOf: oldCount() of the v1.6 factory, then spores(j) of the v1.5 one, on a scripted chain */
  const list = ['0x' + 'a1'.repeat(20), '0x' + 'a2'.repeat(20), B, '0x' + 'a4'.repeat(20)];
  const chain = ({ count = 3, down = false } = {}) => { const log = []; return { log, eth: async (m, [{ to, data }]) => { log.push(to + ' ' + data.slice(0, 10));
    if (down) throw new Error('rpc down');
    if (to === F16 && data === SEL_OLD_COUNT) return '0x' + w(count);
    if (to === F15 && data.startsWith(SEL_SPORES)) { const j = Number(BigInt('0x' + data.slice(10))); if (j >= list.length) throw new Error('execution reverted'); return '0x' + w(list[j]); }
    throw new Error('not scripted'); } }; };
  { const c = chain(); const r = await oldIndexOf({ eth: c.eth, v16Factory: F16, oldFactory: F15, old: B });
    t('oldIndexOf: reads oldCount() on the v1.6 factory, then spores(0..) on the v1.5 one until the Spore: index 2', r.index === 2n && c.log[0] === F16 + ' ' + SEL_OLD_COUNT && c.log.length === 4 && c.log.slice(1).every((x) => x.startsWith(F15 + ' ' + SEL_SPORES)), JSON.stringify(c.log)); }
  { const c = chain({ count: 2 }); const r = await oldIndexOf({ eth: c.eth, v16Factory: F16, oldFactory: F15, old: B });
    t('oldIndexOf: a Spore past the snapshot (oldCount 2, it is at 2): no index, says why, never reads past oldCount', r.index === null && /after the new factory opened/.test(r.why) && c.log.length === 3); }
  { const r = await oldIndexOf({ eth: chain({ down: true }).eth, v16Factory: F16, oldFactory: F15, old: B });
    t('oldIndexOf: the chain cannot be read: no index (never a guessed 0)', r.index === null && /could not be read/.test(r.why)); }
  const art = '../forge-spore/out/Spore.sol/SporeFactory.json', ART = existsSync(art) ? art : 'D:/tmp/forge-spore/out/Spore.sol/SporeFactory.json';
  const BODY = ART.replace('SporeFactory.json', 'SporeBody.json');
  t('upgrade: the compiled forge-spore artifacts are there (the selector checks below run)', existsSync(ART) && existsSync(BODY));
  if (existsSync(ART)) { const mi = JSON.parse(readFileSync(ART, 'utf8')).methodIdentifiers, bi = JSON.parse(readFileSync(BODY, 'utf8')).methodIdentifiers;
    t('upgrade selectors = the compiled SporeFactory: migrate(uint256,uint256), oldFactory(), oldCount(), migrated(address), spores(uint256); withdrawAll() = the compiled SporeBody',
      '0x' + mi['migrate(uint256,uint256)'] === SEL_MIGRATE && '0x' + mi['oldFactory()'] === SEL_OLD_FACTORY && '0x' + mi['oldCount()'] === SEL_OLD_COUNT && '0x' + mi['migrated(address)'] === SEL_MIGRATED
      && '0x' + mi['spores(uint256)'] === SEL_SPORES && '0x' + bi['withdrawAll()'] === SP_SEL.withdrawAll, JSON.stringify([mi['migrate(uint256,uint256)'], mi['oldCount()']])); }
  /* the kit the deploy page deploys carries the same selectors (PUSH4 in its dispatcher): planUpgrade targets THAT factory */
  const { SPORE_FACTORY_KIT: K } = await import('./spore-factory-kit.js');
  t('upgrade selectors are in the kit factory code (forge-spore ' + K.source.commit.slice(0, 7) + '), the factory the deploy page deploys',
    [SEL_MIGRATE, SEL_OLD_FACTORY, SEL_OLD_COUNT, SEL_MIGRATED].every((x) => K.factory.code.toLowerCase().includes('63' + x.slice(2))));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
