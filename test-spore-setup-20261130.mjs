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
 *   factory, i < oldCount(); sole owner, principal 0, DNA kept; >= 3 USDC since 566f43d) */
{ const { planUpgrade, upgradeBack, upgradeDefault, oldIndexOf, readUpgradeSales, UPGRADE_MIN, UPGRADE_MAX, SALE_SLIPPAGE_BPS, SEL_MIGRATE, SEL_OLD_FACTORY, SEL_OLD_COUNT, SEL_MIGRATED, SEL_SPORES } = await import('./spore-setup.js');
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
  t('upgrade a braked Spore: no withdrawAll, approve then migrate(0, 1.50 USDC); default 1.50 USDC (nothing comes back)', q.ok && q.calls.length === 2 && q.braked === true && q.back === 0n && q.amount === UPGRADE_MIN && UPGRADE_MIN === 1500000n
    && q.calls[0].to === USDC && q.calls[0].data === SP_SEL.approve + w(F16) + w(UPGRADE_MIN) && q.calls[1].data === SEL_MIGRATE + w(0) + w(UPGRADE_MIN));
  t('upgrade: the amount typed is the amount planned (and approved)', planUpgrade(braked, { v16Factory: F16, index: 1n, amountRaw: 12345678n }).calls[0].data.endsWith(w(12345678n)));
  t('upgrade: little back (1.20): the default is still 1.50 USDC; a lot back: capped at the factory MAX_DEPOSIT; upgradeDefault = the plan default',
    upgradeDefault({ ...living, cash: '0', vaults: [{ usdc: '1200000' }] }) === UPGRADE_MIN && planUpgrade({ ...living, cash: '5000000000', vaults: [] }, { v16Factory: F16, index: 0n }).amount === UPGRADE_MAX && upgradeDefault(living) === p.amount && upgradeDefault(braked) === UPGRADE_MIN);
  t('upgrade refused: under 1.50 USDC, over the max, no index read yet, without a v1.6 factory (or the same address as the Spore), two owners, no DNA yet, an egg',
    !planUpgrade(braked, { v16Factory: F16, index: 0n, amountRaw: 1499999n }).ok && planUpgrade(braked, { v16Factory: F16, index: 0n, amountRaw: 1500000n }).ok && !planUpgrade(braked, { v16Factory: F16, index: 0n, amountRaw: UPGRADE_MAX + 1n }).ok
    && !planUpgrade(braked, { v16Factory: F16 }).ok && !planUpgrade(braked, { v16Factory: F16, index: -1n }).ok
    && !planUpgrade(braked, { index: 0n }).ok && !planUpgrade(braked, { v16Factory: 'nope', index: 0n }).ok && !planUpgrade(braked, { v16Factory: B, index: 0n }).ok
    && !planUpgrade({ ...braked, owners: [O, '0x' + '27'.repeat(20)] }, { v16Factory: F16, index: 0n }).ok && !planUpgrade({ ...braked, dna: '0x' + '0'.repeat(64) }, { v16Factory: F16, index: 0n }).ok
    && !planUpgrade({ ...braked, revealed: false }, { v16Factory: F16, index: 0n }).ok && /at least 1\.50 USDC/.test(planUpgrade(braked, { v16Factory: F16, index: 0n, amountRaw: 1n }).why));
  /* 01/12 (Phil: "Upgrade needs only gas"): a living Spore sells the stocks the brake brings back, inside the same batch */
  const RT = '0x9ee35bf1bd69a03c6f0393582030fce8bb93d418', ST1 = '0x' + 'b2'.repeat(20), ST2 = '0x' + 'b3'.repeat(20);
  const sale = (st, min) => ({ token: st, units: 5n, minOut: min, venue: 'aero-new', calls: [{ to: st, data: SP_SEL.approve + w(RT) + w(5) }, { to: RT, data: '0xa026383e' + w(1) }] });
  const sales = { back: 5440000n, sales: [sale(ST1, 2218972n), sale(ST2, 4107508n)], kind: [] };
  const s1 = planUpgrade(living, { v16Factory: F16, index: 1n, sales });
  t('upgrade + sales: withdrawAll, then per stock approve + swap (in that order), then the USDC approve and migrate: 7 calls', s1.ok && s1.calls.length === 7
    && s1.calls[0].data === SP_SEL.withdrawAll && s1.calls[1].to === ST1 && s1.calls[2].to === RT && s1.calls[3].to === ST2 && s1.calls[4].to === RT
    && s1.calls[5].to === USDC && s1.calls[6].to === F16 && s1.calls.every((c) => c.value === '0x0'), JSON.stringify(s1.calls && s1.calls.map((c) => c.to)));
  t('upgrade + sales: amount = the USDC back READ ON CHAIN (5.44, not the served 12) + the guaranteed minimums (2.218972 + 4.107508) = 11.76648, approved exactly',
    s1.amount === 5440000n + 2218972n + 4107508n && s1.back === 5440000n && s1.guaranteed === 6326480n && s1.calls[5].data === SP_SEL.approve + w(F16) + w(s1.amount) && s1.calls[6].data === SEL_MIGRATE + w(1) + w(s1.amount));
  const s2 = planUpgrade(living, { v16Factory: F16, index: 1n, sales: { back: 1000000n, sales: [sale(ST1, 499999n)], kind: [{ token: ST2, units: 7n, why: 'no sale route in this app' }] } });
  t('upgrade + sales: under 1.50 USDC even with the stocks sold (1 + 0.499999): refused, says how much', !s2.ok && /only 1\.50 USDC/.test(s2.why) && /at least 1\.50 USDC/.test(s2.why), s2.why);
  const s3 = planUpgrade(living, { v16Factory: F16, index: 1n, sales: { back: 1000000n, sales: [sale(ST1, 2000000n)], kind: [{ token: ST2, units: 7n, why: 'no sale route in this app' }] } });
  t('upgrade + sales: exactly 3 USDC passes; the stock without a route is reported in kind (inKind), no call for it', s3.ok && s3.amount === 3000000n && s3.inKind.length === 1 && s3.calls.length === 5 && !s3.calls.some((c) => c.to === ST2));
  t('upgrade + sales: a sale with no minimum or a broken call is refused; a BRAKED Spore ignores sales (nothing comes back to sell)',
    !planUpgrade(living, { v16Factory: F16, index: 1n, sales: { back: 9000000n, sales: [sale(ST1, 0n)], kind: [] } }).ok
    && !planUpgrade(living, { v16Factory: F16, index: 1n, sales: { back: 9000000n, sales: [{ ...sale(ST1, 5n), calls: [{ to: 'x', data: '0x' }] }], kind: [] } }).ok
    && planUpgrade(braked, { v16Factory: F16, index: 1n, sales }).calls.length === 2 && SALE_SLIPPAGE_BPS === 200n);
  /* readUpgradeSales on a scripted chain: body with 1 vault (aero-new pool) + a desk with 1 vault on an unknown factory */
  { const L = await import('./liquidite-actions.js'), A = await import('./calldata-aerodrome.js'), R = await import('./rolls-en-action.js'), { selecteur } = await import('./keccak.js');
    const S = (x) => selecteur(x), V1 = '0x' + 'c1'.repeat(20), D = '0x' + 'dd'.repeat(20), V2 = '0x' + 'c2'.repeat(20), P1 = '0x' + 'e1'.repeat(20), P2 = '0x' + 'e2'.repeat(20);
    const FN = L.FACTORY_AERO_NOUVELLE, FX = '0x' + 'ff'.repeat(20), OWN = '0x' + '26'.repeat(20);
    const quoterCode = '0x' + '60'.repeat(600) + A.FACTORY_AERODROME_CL.slice(2).repeat(3);
    const sqrt = 1n << 96n; /* price 1:1 in raw units */
    const bals = { [USDC + B]: 2450000n, [USDC + V1]: 392750n, [USDC + D]: 1300000n, [USDC + V2]: 0n, [ST1 + V1]: 764691n, [ST1 + B]: 0n, [ST1 + D]: 0n, [ST1 + V2]: 0n,
      [ST2 + V2]: 10n, [ST2 + B]: 0n, [ST2 + V1]: 0n, [ST2 + D]: 0n };
    const log = [];
    const rpc = async (m, p) => { log.push(m + (p[2] ? '+override' : ''));
      if (m === 'eth_getCode') return quoterCode;
      const { to, data } = p[0], sel = data.slice(0, 10), arg = (k) => '0x' + data.slice(10 + 64 * k + 24, 10 + 64 * (k + 1));
      if (sel === S('balanceOf(address)')) return word(bals[to + arg(0)] ?? 0n);
      if (to === B && sel === S('vaultCount()')) return word(1); if (to === B && sel === S('vaults(uint256)')) return word(V1);
      if (to === B && sel === S('soloDesk()')) return word(D); if (to === D && sel === S('vaultCount()')) return word(1); if (to === D && sel === S('vaults(uint256)')) return word(V2);
      if (to === B && sel === S('knownCount()')) return word(2); if (to === B && sel === S('known(uint256)')) return word(BigInt('0x' + data.slice(10)) === 0n ? ST1 : ST2);
      if (sel === S('STOCK()')) return word(to === V1 ? ST1 : ST2); if (sel === S('POOL()')) return word(to === V1 ? P1 : P2); if (sel === S('CL_FACTORY()')) return word(to === V1 ? FN : FX);
      if (to === P1 && sel === S('tickSpacing()')) return word(10); if (to === FN && sel === S('getPool(address,address,int24)')) return word(P1);
      if (to === P1 && sel === S('slot0()')) return word(sqrt) + '0'.repeat(64);
      if (to === R.QUOTEUR_AERODROME_CL && p[2]) return word(764000n);
      throw new Error('not scripted ' + to + ' ' + sel); };
    const word = (v) => '0x' + BigInt(v).toString(16).padStart(64, '0');
    const r = await readUpgradeSales({ rpc, sp: { address: B }, owner: OWN, now: 1000 });
    const q = r.sales[0];
    t('readUpgradeSales: USDC back = body + its vault + the solo desk + its vault, read on chain (4.14275)', r.back === 2450000n + 392750n + 1300000n);
    t('readUpgradeSales: the stock of its vault on the newer Aerodrome factory is sold through ITS router 0x9ee3…, quoted with the patched quoter (override), minOut = quote - 2 %',
      r.sales.length === 1 && q.token === ST1 && q.units === 764691n && q.venue === 'aero-new' && q.router === L.ROUTEUR_AERO_NOUVEAU && q.quoted === 764000n && q.minOut === 748720n
      && log.includes('eth_call+override'), JSON.stringify(r, (k, v) => typeof v === 'bigint' ? String(v) : v));
    t('readUpgradeSales: approve EXACT units to the router, then a bare exactInputSingle (no app fee) paid to the owner, deadline now + 1200 s',
      q.calls[0].to === ST1 && q.calls[0].data === SP_SEL.approve + w(L.ROUTEUR_AERO_NOUVEAU) + w(764691n) && q.calls[1].to === L.ROUTEUR_AERO_NOUVEAU && q.calls[1].data.startsWith('0xa026383e')
      && q.calls[1].data.includes(w(OWN)) && q.calls[1].data.includes(w(2200)) && q.calls[1].data.includes(w(748720n)) && !q.calls[1].data.startsWith(L.SELECTEUR_MULTICALL));
    t('readUpgradeSales: the desk stock on a factory this app has no router for comes back in kind, said', r.kind.length === 1 && r.kind[0].token === ST2 && r.kind[0].units === 10n && /no sale route/.test(r.kind[0].why));
    const down = async () => { throw new Error('fetch failed'); };
    t('readUpgradeSales: the chain cannot be read: it throws (never a guessed number)', await readUpgradeSales({ rpc: down, sp: { address: B }, owner: OWN }).then(() => false, (e) => /could not be read/.test(e.message)));
    const above = async (m, p) => (p[0] && p[0].to === R.QUOTEUR_AERODROME_CL ? word(800000n) : rpc(m, p));
    const r2 = await readUpgradeSales({ rpc: above, sp: { address: B }, owner: OWN, now: 1000 });
    t('readUpgradeSales: a quote ABOVE the pool\'s own price (the override was ignored) is not sold: in kind', r2.sales.length === 0 && r2.kind.some((k) => k.token === ST1 && /above/.test(k.why)));
    /* 01/12 (EOA, step by step): `amounts` sells exactly the units given (the brake's delta in the wallet), the body's balances unread */
    t('readUpgradeSales: tokens = every stock of the Spore (known() + its vaults), USDC excluded', JSON.stringify(r.tokens) === JSON.stringify([ST1, ST2]));
    const n0 = log.length, r3 = await readUpgradeSales({ rpc, sp: { address: B }, owner: OWN, now: 1000, amounts: { [ST1.toUpperCase().replace('0X', '0x')]: 764500n } }), q3 = r3.sales[0];
    t('readUpgradeSales({ amounts }): sells exactly those units (764500, not the 764691 held), same router / quoter, approve exact; no balance read; a stock not given is not sold',
      r3.sales.length === 1 && q3.token === ST1 && q3.units === 764500n && q3.router === L.ROUTEUR_AERO_NOUVEAU && q3.calls[0].data === SP_SEL.approve + w(L.ROUTEUR_AERO_NOUVEAU) + w(764500n)
      && r3.back === 0n && r3.kind.length === 0 && log.slice(n0).includes('eth_call+override') && q3.calls[1].data.includes(w(764500n)), JSON.stringify(r3, (k, v) => typeof v === 'bigint' ? String(v) : v)); }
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

/* 01/12: "Let it buy news": no purse -> fundPurse(0.10) then setPayee(payTo, true) on the purse it made; a purse listing it: nothing */
{ const { allowService, NEWS_SERVICE: N, SEL_PURSE, SEL_FUND_PURSE, SEL_SET_PAYEE, SEL_PAYEE } = await import('./spore-setup.js');
  const PU = '0x' + '9a'.repeat(20), w = (v) => BigInt(v).toString(16).padStart(64, '0');
  const mk = ({ purse = false, listed = false } = {}) => { const st = { purse, listed }, sent = [];
    const eth = async (m, p) => {
      if (m === 'eth_call') { const { to, data } = p[0];
        if (to === B && data === SEL_PURSE) return '0x' + w(st.purse ? PU : 0);
        if (to === PU && data === SEL_PAYEE + N.payTo.slice(2).padStart(64, '0')) return '0x' + w(st.listed ? 1 : 0);
        throw new Error('not scripted'); }
      if (m === 'eth_sendTransaction') { sent.push(p[0]); if (p[0].data.startsWith(SEL_FUND_PURSE)) st.purse = true; if (p[0].data.startsWith(SEL_SET_PAYEE)) st.listed = true; return '0x' + 'ab'.repeat(32); }
      if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
      throw new Error('unexpected ' + m); };
    return { eth, sent }; };
  { const c = mk(); const r = await allowService({ eth: c.eth, owner: O, sp: { address: B }, sleep });
    t('news: no purse yet: fundPurse(0.10) on the BODY, then setPayee(the service payTo, true) on the purse it made: 2 sends, in order',
      c.sent.length === 2 && c.sent[0].to === B && c.sent[0].data === SEL_FUND_PURSE + w(100000) && c.sent[1].to === PU && c.sent[1].data === SEL_SET_PAYEE + N.payTo.slice(2).padStart(64, '0') + w(1) && r.purse === PU); }
  { const c = mk({ purse: true }); await allowService({ eth: c.eth, owner: O, sp: { address: B }, sleep });
    t('news: a purse already: only setPayee', c.sent.length === 1 && c.sent[0].to === PU); }
  { const c = mk({ purse: true, listed: true }); const r = await allowService({ eth: c.eth, owner: O, sp: { address: B }, sleep });
    t('news: already listed: nothing sent', c.sent.length === 0 && r.steps.length === 0); }
  t('news: the payTo is the one the live 402 advertised (scratch fixture), not typed by hand',
    (await (async () => { const { readFileSync } = await import('node:fs'); return () => { try { const j = JSON.parse(readFileSync(new URL('./scratch/x402-news-402.json', import.meta.url), 'utf8')); return JSON.stringify(j).toLowerCase().includes(N.payTo); } catch { return false; } }; })())()); }

/* 01/12 (Phil: "no button, the Spore does it itself"): the owner's one consent for its x402 tools rides in Start */
{ const m = await import('./spore-setup.js'); const P = '0x' + '9a'.repeat(20), playing = { ...grown, betAdmitted: true, solo: { perDay: '3900000' } };
  const p = m.planStart(playing, { soloAvailable: true, purse: P, payeeListed: false });
  t('Start on a playing v1.6 Spore whose purse does not list the news service: ONE call, setPayee(payTo, true) on its purse',
    p.ok && p.calls.length === 1 && p.calls[0].to === P && p.calls[0].data === m.SEL_SET_PAYEE + m.NEWS_SERVICE.payTo.slice(2).padStart(64, '0') + '1'.padStart(64, '0'));
  t('Start: service already listed, or no purse yet (the keeper makes it): nothing added', !m.planStart(playing, { soloAvailable: true, purse: P, payeeListed: true }).ok
    && !m.planStart(playing, { soloAvailable: true, purse: null, payeeListed: false }).ok);
  t('Start on a new Spore: bets, solo AND its x402 tools, one signature', m.planStart(grown, { soloAvailable: true, purse: P, payeeListed: false, purseBudget: 10000000n }).calls.length === 3);
  /* 01/12 (Phil: "1 USDC a day"): a purse at its 0.10 default gets setBudget(1.00) in the same Start; one at 1.00 does not */
  const b = m.planStart(playing, { soloAvailable: true, purse: P, payeeListed: true, purseBudget: 100000n });
  t('Start: purse budget 0.10 -> setBudget(10 USDC) on the purse, selector = setBudget(uint64)', b.ok && b.calls.length === 1 && b.calls[0].to === P && b.calls[0].data === m.SEL_SET_PAYEE.replace(m.SEL_SET_PAYEE, '0xffe295c3') + (10000000).toString(16).padStart(64, '0')
    && (await import('./keccak.js')).selecteur('setBudget(uint64)').slice(0, 10) === '0xffe295c3' && m.X402_DAY === 10000000n);
  t('Start: budget already 10 USDC and service listed: nothing', !m.planStart(playing, { soloAvailable: true, purse: P, payeeListed: true, purseBudget: 10000000n }).ok); }

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
