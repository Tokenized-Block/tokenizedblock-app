/* preparer-deploiement-pack-v4.mjs - FREEZES the deploy data of the holders vault V4 game pack: six contracts that ONE wallet (the
 *   owner's, the V3 pack deployer) deploys in sequence at nonces FROZEN here (pack-v4.js says why the nonce is frozen):
 *     nonce N    K   BlockSkinsTB2             (tblock, likes, feeWallet, dest = @V, mintUsdE18, maxPriceAge, feeBps)
 *     nonce N+1  R   BlockRollsTB              (Config: tblock, likes, feeWallet, dest = @V, priceUsdE18, maxPriceAge, fee, pot, prizes, minScore)
 *     nonce N+2  S   BlockSlotsTB              (Config: tblock, likes, feeWallet, dest = @V, priceUsdE18, maxPriceAge, fee, pot, shareBps[16])
 *     nonce N+3  V   TBlockVaultV4             (Config: V3's live numbers, prevVault = V3, START, two DIRECT reserved slots + code hashes;
 *                                              router games [], direct games [K, R, S])
 *     nonce N+4  Wk  TBlockLockRewardsWeeklyV4 (tblock, wtcoin, lock, vault = @V, guardian, maxPotWtcoin, maxPotTblock) - the live weekly's
 *     nonce N+5  G   TBlockClaimGuaranteeV4    (vault = @V)
 *   and the two reserved slots of V4 (owner decision 2026-11-23): the TBLOCK twins of the Life entry ($2) and the Life revive ($1),
 *   LifeEntryV3 source UNCHANGED, constructor vault = the PREDICTED V4, the live V3 pair's prices and max price age, deployed later
 *   by any wallet through the deterministic CREATE2 deployer (the path V3's reserved slots took).
 * SIGNS NOTHING AND SENDS NOTHING. Reads Base on TWO nodes (eth_call, eth_getCode, eth_getTransactionCount, blocks; every read must
 *   agree) and the repo's records, and writes ONE file: <PACK_OUT_DIR>/economie-v4-pack-deploiement.js (default: the app root).
 * Rules (REVIEW-FINAL.md section 6), each refuses the whole record:
 *   P1 both reserved slots typed DIRECT, anything else refused (the V3 preparer forced router kinds: inverted here);
 *   P2 (pre-checks) PREV = the live V3 (its code = V3's frozen build, its getters = the records), the twins' vault argument = @V only;
 *      the page and the noter check twin.VAULT() == V4 and V4.PREV() == V3 on chain before any fund (pack-v4.js beforeFunding);
 *   P3 START = the decided week (1) = the current hearts week, and at least PACK_MARGIN_H hours (default 6) before it ends;
 *   N2 every init code, code hash and CREATE2 address from the ONE frozen build (D:\tmp\forge-gamepack-v4\freeze\FREEZE.json):
 *      sources and artifact copies checked by sha256, the record carries the freeze's sha256;
 *   N4 V3.minHoldAt(START - 1) != 0 (what V4.minHoldAt(START - 1) answers), or the guarantee twin would revert NoFloor;
 *   P6 the weekly twin's arguments are the live weekly's, checked on chain; P7 every address from a record file, checked on chain.
 * Usage (from contracts/): [PACK_NONCE_EXPECTED=<n>] [PACK_MARGIN_H=6] [PACK_OUT_DIR=<dir>] [PACK_V4_FREEZE=<FREEZE.json>]
 *   [PACK_READ_RPCS=<url1>,<url2>] node preparer-deploiement-pack-v4.mjs */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '..');
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { selecteur, keccak256Hex } = await imp('keccak.js');
const P4 = await imp('pack-v4.js');
const { codeMasque } = await imp('pack-economie-v2.js');
const { PACK_V3 } = await imp('economie-v3-pack-deploiement.js');
const { PACK_V3_DEPLOYE, ADRESSES_PACK_V3 } = await imp('economie-v3-pack-deploye.js');
const { ROLLS_V3_DEPLOIEMENT } = await imp('rolls-v3-deploiement.js');
const { SLOTS_V3_DEPLOIEMENT } = await imp('slots-v3-deploiement.js');
const { SKINS_TBLOCK_DEPLOIEMENT } = await imp('skins-tblock-deploiement.js');

const env = (k) => String(process.env[k] || '').trim();
const A = (x, what) => { const v = String(x || '').toLowerCase(); if (!/^0x[0-9a-f]{40}$/.test(v)) throw new Error(what + ': not an address: ' + x); return v; };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const refuse = (why) => { throw new Error('REFUSED: ' + why); };
const NODES = env('PACK_READ_RPCS') ? env('PACK_READ_RPCS').split(',').map((s) => s.trim()) : ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'];
if (NODES.length < 2 || NODES[0] === NODES[1]) refuse('two different read nodes are needed');

let id = 0;
async function rpc1(url, method, params) {
  for (let k = 0; ; k++) {
    try {
      const j = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }).then((r) => r.json());
      if (j.error) throw new Error(method + ': ' + JSON.stringify(j.error));
      return j.result;
    } catch (x) { if (k >= 3) throw x; await new Promise((o) => setTimeout(o, 1500 * (k + 1))); }
  }
}
/** one read on every node; they must answer the same, or nothing is prepared */
async function both(method, params) {
  const r = [];
  for (const u of NODES) r.push(await rpc1(u, method, params));
  const s0 = JSON.stringify(r[0]).toLowerCase();
  for (let i = 1; i < r.length; i++) if (JSON.stringify(r[i]).toLowerCase() !== s0) refuse('the nodes disagree on ' + method + ' ' + JSON.stringify(params).slice(0, 160) + ': ' + s0.slice(0, 80) + ' vs ' + JSON.stringify(r[i]).slice(0, 80));
  return r[0];
}
const call = async (to, sig, arg = '') => both('eth_call', [{ to, data: selecteur(sig) + arg }, 'latest']);
const readN = async (to, sig, arg) => BigInt(await call(to, sig, arg));
const readA = async (to, sig, arg) => '0x' + String(await call(to, sig, arg)).slice(26).toLowerCase();
const wU = (x) => BigInt(x).toString(16).padStart(64, '0');

/* ---------- N2: the ONE frozen build ---------- */
const FREEZE_FILE = path.resolve(env('PACK_V4_FREEZE') || 'D:/tmp/forge-gamepack-v4/freeze/FREEZE.json');
const freezeText = fs.readFileSync(FREEZE_FILE);
const FZ = JSON.parse(freezeText.toString('utf8'));
const FREEZE_SHA = sha(freezeText);
const PROJECT = path.dirname(path.dirname(FREEZE_FILE));
const disk = {};
for (const c of Object.values(FZ.contracts)) for (const rel of Object.keys(c.sources)) {
  const b = fs.readFileSync(path.join(PROJECT, rel));
  if (b.includes(13)) refuse('N2: ' + rel + ' has CR bytes');
  disk[rel] = sha(b);
}
const n2 = P4.ruleN2(FZ, disk, FREEZE_SHA, FREEZE_SHA);
if (n2.length) refuse('N2: ' + n2.join(' · '));
const art = (name) => {
  const c = FZ.contracts[name];
  if (!c) refuse('N2: ' + name + ' is not in the freeze');
  const txt = fs.readFileSync(path.join(PROJECT, c.artifact));
  if (sha(txt) !== c.artifactSha256) refuse('N2: the frozen artifact of ' + name + ' changed');
  const a = JSON.parse(txt.toString('utf8'));
  const init = String(a.bytecode.object).toLowerCase(), runtime = String(a.deployedBytecode.object).toLowerCase();
  const u8 = (h) => Uint8Array.from(h.slice(2).match(/../g).map((x) => parseInt(x, 16)));
  if (keccak256Hex(u8(init)) !== c.creationKeccak || keccak256Hex(u8(runtime)) !== c.runtimeKeccak) refuse('N2: ' + name + ' bytes are not the frozen keccak');
  return { c, init, runtime };
};

/* ---------- existing addresses and numbers, from the records (P7: checked on chain below) ---------- */
if (PACK_V3_DEPLOYE.sha256Pack !== PACK_V3.sha256Pack) refuse('the V3 deployed record does not name the V3 pack record');
const X3 = PACK_V3.existants, Q3 = PACK_V3.parametres;
const TBLOCK = A(X3.tblock, 'TBLOCK'), LIKES = A(X3.likes, 'hearts'), LOCK = A(X3.lock, 'lock'), CONTEST = A(X3.contest, 'contest'), WTCOIN = A(X3.wtcoin, 'wtCOIN');
const V3 = A(ADRESSES_PACK_V3.V, 'vault V3'), WK3 = A(ADRESSES_PACK_V3.Wk, 'weekly V3'), G3 = A(ADRESSES_PACK_V3.G, 'guarantee V3');
const E3 = A(ADRESSES_PACK_V3.E, 'Life entry V3'), RV3 = A(ADRESSES_PACK_V3.Rv, 'Life revive V3');
const DEV = A(Q3.dev, 'DEV'), DEV2 = A(Q3.dev2, 'DEV2'), GUARDIAN = A(Q3.guardian, 'guardian');
const DEPLOYER = A(PACK_V3.deployeur, 'pack deployer');
const ENTRY = BigInt(Q3.entryUsdE18), REVIVE = BigInt(Q3.reviveUsdE18), LIFE_AGE = BigInt(Q3.maxPriceAge);
const SK = Object.fromEntries(SKINS_TBLOCK_DEPLOIEMENT.parametres.map((p) => [p.nom, p.valeur]));
if (A(SK.tblock, 'skins tblock') !== TBLOCK || A(SK.likes, 'skins likes') !== LIKES) refuse('the skins record names another TBLOCK or hearts');
const SKINS_FEE = A(SK.feeWallet, 'skins fee wallet'), ROLLS_FEE = A(ROLLS_V3_DEPLOIEMENT.devWallet, 'rolls fee wallet'), SLOTS_FEE = A(SLOTS_V3_DEPLOIEMENT.devWallet, 'slots fee wallet');
const GAME_AGE = BigInt(SK.maxPriceAge);
if (GAME_AGE !== LIFE_AGE) refuse('the games and the Life pair use different max price ages in the records');
/* the USDC games priced a roll / spin in raw USDC (6 decimals): the same dollars, in USD x 1e18 */
if (A(ROLLS_V3_DEPLOIEMENT.usdc, 'rolls usdc') !== A(X3.usdc, 'usdc') || A(SLOTS_V3_DEPLOIEMENT.usdc, 'slots usdc') !== A(X3.usdc, 'usdc')) refuse('the USDC games name another USDC');
const ROLL_USD = BigInt(ROLLS_V3_DEPLOIEMENT.rollPrice) * 10n ** 12n, SPIN_USD = BigInt(SLOTS_V3_DEPLOIEMENT.spinPrice) * 10n ** 12n;
if (ROLLS_V3_DEPLOIEMENT.devBps !== SLOTS_V3_DEPLOIEMENT.devBps || ROLLS_V3_DEPLOIEMENT.potShareBps !== SLOTS_V3_DEPLOIEMENT.potShareBps) refuse('rolls and slots records split differently');
const PARAMS = {
  dev: DEV, dev2: DEV2, guardian: GUARDIAN, maxPotWtcoin: String(Q3.maxPotWtcoin), maxPotTblock: String(Q3.maxPotTblock),
  skinsFeeWallet: SKINS_FEE, rollsFeeWallet: ROLLS_FEE, slotsFeeWallet: SLOTS_FEE, gameMaxPriceAge: GAME_AGE.toString(),
  skinsMintUsdE18: String(SK.mintUsdE18), skinsFeeBps: String(SK.feeBps), rollsPriceUsdE18: ROLL_USD.toString(), slotsPriceUsdE18: SPIN_USD.toString(),
  gameFeeBps: String(ROLLS_V3_DEPLOIEMENT.devBps), potShareBps: String(ROLLS_V3_DEPLOIEMENT.potShareBps),
  prize5Bps: String(ROLLS_V3_DEPLOIEMENT.prize5Bps), prize4Bps: String(ROLLS_V3_DEPLOIEMENT.prize4Bps), prize3Bps: String(ROLLS_V3_DEPLOIEMENT.prize3Bps),
  prize2Bps: String(ROLLS_V3_DEPLOIEMENT.prize2Bps), minScore: String(ROLLS_V3_DEPLOIEMENT.minScore), shareBps: SLOTS_V3_DEPLOIEMENT.shareBps.map(Number),
  entryUsdE18: ENTRY.toString(), reviveUsdE18: REVIVE.toString(), lifeMaxPriceAge: LIFE_AGE.toString(),
};

/* ---------- reads on Base, on both nodes ---------- */
if (BigInt(await both('eth_chainId', [])) !== 8453n) refuse('not Base');
const heads = [];
for (const u of NODES) heads.push(await rpc1(u, 'eth_getBlockByNumber', ['latest', false]));
const block = parseInt(heads[0].number, 16);
const now = BigInt(parseInt(heads[0].timestamp, 16));
if (Math.abs(parseInt(heads[1].timestamp, 16) - Number(now)) > 120) refuse('the two nodes are more than 2 minutes apart');
const latest = BigInt(await both('eth_getTransactionCount', [DEPLOYER, 'latest']));
const pending = BigInt(await both('eth_getTransactionCount', [DEPLOYER, 'pending']));
if (latest !== pending) refuse('the deployer has a pending transaction: prepare again once it is mined');
if ((await both('eth_getCode', [DEPLOYER, 'latest'])) !== '0x') refuse('the deployer has code: a plain EOA is needed to follow the CREATE nonce chain');
const N = latest;
if (env('PACK_NONCE_EXPECTED') && BigInt(env('PACK_NONCE_EXPECTED')) !== N) refuse('the live nonce is ' + N + ', not the announced ' + env('PACK_NONCE_EXPECTED'));
const genesis = await readN(LIKES, 'GENESIS()'), epoch = await readN(LIKES, 'EPOCH()'), cur = await readN(LIKES, 'currentEpoch()');
if (genesis.toString() !== String(X3.likesGenesis) || epoch.toString() !== String(X3.likesEpoch)) refuse('hearts GENESIS / EPOCH on chain differ from the V3 record');
const START = P4.START_EPOCH_DECIDED;
const end = await readN(LIKES, 'epochEnd(uint256)', wU(START));
if (end !== genesis + (START + 1n) * epoch) refuse('epochEnd(START) does not follow GENESIS and EPOCH');
/* P3 */
const marginS = BigInt(env('PACK_MARGIN_H') || '6') * 3600n;
if (marginS < P4.PREPARE_MARGIN_S) refuse('P3: the margin may not go under 6 h');
const p3 = P4.weekGuard({ now, currentEpoch: cur, start: START, end, marginS });
if (p3) refuse('P3: ' + p3);
/* P7 / P2 pre-checks: the live V3, its code and getters */
const v3code = String(await both('eth_getCode', [V3, 'latest'])).replace(/^0x/, '');
const v3step = PACK_V3.etapes.find((e) => e.lettre === 'V');
if (!v3code || sha(codeMasque(v3code, v3step.immutables)) !== v3step.runtimeSha256Masque) refuse('P2: the code at the V3 address is not the V3 frozen build');
for (const [sig, want] of [['TBLOCK()', TBLOCK], ['LIKES()', LIKES], ['LOCK()', LOCK], ['CONTEST()', CONTEST], ['DEV()', DEV], ['DEV2()', DEV2], ['PREV()', A(X3.prevVault, 'V2')]]) {
  if ((await readA(V3, sig)) !== want) refuse('V3.' + sig + ' on chain is not the record one');
}
const V3NUM = {};
for (const [k, sig] of [['rewardBps', 'REWARD_BPS()'], ['topBps', 'TOP_BPS()'], ['rebateBps', 'REBATE_BPS()'], ['maxEpochBudget', 'MAX_EPOCH_BUDGET()'], ['claimWindow', 'CLAIM_WINDOW()'],
  ['maxFeedPerCall', 'MAX_FEED_PER_CALL()'], ['feedCooldown', 'FEED_COOLDOWN()']]) {
  const v = await readN(V3, sig);
  if (v.toString() !== String(v3step.config[k])) refuse('V3.' + sig + ' on chain differs from the V3 record');
  V3NUM[k] = v.toString();
}
Object.assign(PARAMS, V3NUM, { v3: { ...V3NUM }, startEpoch: START.toString() });
/* N4: V4.minHoldAt(START - 1) is V3's answer for a week before V4's START */
const minHoldPrev = await readN(V3, 'minHoldAt(uint256)', wU(START - 1n));
const n4 = P4.ruleN4(minHoldPrev);
if (n4) refuse('N4: ' + n4);
/* the hearts and the lock read the same TBLOCK and lock (the vault constructor checks it too) */
if ((await readA(LIKES, 'LOCK()')) !== LOCK || (await readA(LIKES, 'TBLOCK()')) !== TBLOCK || (await readA(LOCK, 'TBLOCK()')) !== TBLOCK) refuse('the hearts or the lock name another TBLOCK or lock');
/* P6: the live weekly's arguments */
if ((await readA(WK3, 'VAULT()')) !== V3 || (await readA(WK3, 'WTCOIN()')) !== WTCOIN || (await readA(WK3, 'TBLOCK()')) !== TBLOCK || (await readA(WK3, 'LOCK()')) !== LOCK) refuse('P6: the live weekly names another vault, wtCOIN, TBLOCK or lock');
if ((await readA(WK3, 'guardian()')) !== GUARDIAN || (await readN(WK3, 'MAX_POT_WTCOIN()')).toString() !== PARAMS.maxPotWtcoin || (await readN(WK3, 'MAX_POT_TBLOCK()')).toString() !== PARAMS.maxPotTblock) refuse('P6: the live weekly guardian or caps differ from the record');
if ((await readA(G3, 'VAULT()')) !== V3) refuse('the live guarantee does not read V3');
/* the live Life pair: the twins copy its prices and max price age */
for (const [a, usd] of [[E3, ENTRY], [RV3, REVIVE]]) {
  if ((await readN(a, 'ENTRY_USD_E18()')) !== usd || (await readN(a, 'MAX_PRICE_AGE()')) !== LIFE_AGE) refuse('the live Life pair price or max price age differs from the V3 record');
  if ((await readA(a, 'VAULT()')) !== V3 || (await readA(a, 'TBLOCK()')) !== TBLOCK || (await readA(a, 'LIKES()')) !== LIKES) refuse('a live Life contract reads another vault, TBLOCK or hearts');
}
if (ENTRY !== 2n * 10n ** 18n || REVIVE !== 10n ** 18n) refuse('the live entry is not $2 or the live revive not $1');
if (String(await both('eth_getCode', [P4.CREATE2_PROXY, 'latest'])).toLowerCase() !== P4.CREATE2_PROXY_CODE) refuse('the CREATE2 deployer code on Base is not the known one');

/* ---------- the pack addresses and the two reserved Life slots (from the frozen build) ---------- */
const pred = P4.predict(DEPLOYER, N);
for (const [l, a] of Object.entries(pred)) if ((await both('eth_getCode', [a, 'latest'])) !== '0x') refuse(l + ' predicted address ' + a + ' already has code');
const balAtV = BigInt(await call(TBLOCK, 'balanceOf(address)', pred.V.slice(2).padStart(64, '0')));
const life = art(P4.LIFE_NAME);
if (life.c.sha256Source !== PACK_V3.etapes.find((e) => e.lettre === 'E').sha256Source) refuse('the Life twin source is not the live V3 Life source byte for byte');
if (life.c.constructor !== 'tblock:address|vault:address|likes:address|entryUsdE18:uint256|maxPriceAge:uint256') refuse('Life constructor shape differs: ' + life.c.constructor);
const LIFE = { name: P4.LIFE_NAME, source: life.c.source, sha256Source: life.c.sha256Source, creation: life.init, creationKeccak: life.c.creationKeccak,
  runtime: life.runtime, runtimeKeccak: life.c.runtimeKeccak, immutableIds: life.c.immutableIds, immutables: life.c.immutables, runtimeBytes: life.c.runtimeBytes };
const slots = [0, 1].map((k) => {
  const args = { tblock: TBLOCK, vault: pred.V, likes: LIKES, entryUsdE18: (k === 0 ? ENTRY : REVIVE).toString(), maxPriceAge: LIFE_AGE.toString() };
  const argsHex = P4.lifeArgs(args);
  const initcode = life.init + argsHex;
  const initcodeHash = '0x' + P4.keccakHex(initcode.slice(2));
  const salt = P4.slotSalt(k);
  const at = P4.create2Address(P4.CREATE2_PROXY, salt, initcodeHash);
  const codehash = P4.lifeCodeHash(LIFE, args);
  const s = { index: k, name: P4.LIFE_NAME, product: P4.SLOT_PRODUCT[k], direct: true, mode: 'create2', deployer: P4.CREATE2_PROXY, salt, initcode, argsHex, initcodeHash,
    address: at, calldataSha256: '', codehash, args };
  s.calldataSha256 = sha(P4.slotData(s));
  return s;
});
const p1 = P4.ruleP1(slots);
if (p1.length) refuse('P1: ' + p1.join(' · '));
for (const s of slots) if ((await both('eth_getCode', [s.address, 'latest'])) !== '0x') refuse(s.product + ' reserved address already has code');
if (Object.values(pred).includes(slots[0].address) || Object.values(pred).includes(slots[1].address)) refuse('a reserved address is a pack address');

/* ---------- ABI words ---------- */
const w = (x) => { const v = BigInt(x); if (v < 0n || v >= 1n << 256n) throw new Error('word out of range'); return v.toString(16).padStart(64, '0'); };
const wa = (a) => A(a, 'word').slice(2).padStart(64, '0');
const V4_CFG = { tblock: TBLOCK, likes: LIKES, contest: CONTEST, lock: LOCK, ...V3NUM, dev: DEV, dev2: DEV2, prevVault: V3, startEpoch: START.toString(),
  reserved: slots.map((s) => ({ address: s.address, direct: true, codehash: s.codehash })), routerGames: [], directGames: ['@K', '@R', '@S'] };
const V4_ARGS = [wa(TBLOCK), wa(LIKES), wa(CONTEST), wa(LOCK), w(V3NUM.rewardBps), w(V3NUM.topBps), w(V3NUM.rebateBps), w(V3NUM.maxEpochBudget),
  w(V3NUM.claimWindow), w(V3NUM.maxFeedPerCall), w(V3NUM.feedCooldown), wa(DEV), wa(DEV2), wa(V3), w(START),
  wa(slots[0].address), w(1), wa(slots[1].address), w(1), slots[0].codehash.slice(2), slots[1].codehash.slice(2),
  w(23 * 32), w(24 * 32), w(0), w(3), '@K', '@R', '@S'];
const gameHead = (fee) => [wa(TBLOCK), wa(LIKES), wa(fee), '@V'];
const STEPS = [
  { letter: 'K', name: 'BlockSkinsTB2', ctor: 'tblock:address|likes:address|feeWallet:address|dest:address|mintUsdE18:uint256|maxPriceAge:uint256|feeBps:uint256',
    args: [...gameHead(SKINS_FEE), w(SK.mintUsdE18), w(GAME_AGE), w(SK.feeBps)],
    config: { tblock: TBLOCK, likes: LIKES, feeWallet: SKINS_FEE, dest: '@V', mintUsdE18: String(SK.mintUsdE18), maxPriceAge: GAME_AGE.toString(), feeBps: String(SK.feeBps) } },
  { letter: 'R', name: 'BlockRollsTB', ctor: 'c:tuple(tblock:address,likes:address,feeWallet:address,dest:address,priceUsdE18:uint256,maxPriceAge:uint256,feeBps:uint16,potShareBps:uint16,prize5Bps:uint16,prize4Bps:uint16,prize3Bps:uint16,prize2Bps:uint16,minScore:uint8)',
    args: [...gameHead(ROLLS_FEE), w(ROLL_USD), w(GAME_AGE), w(PARAMS.gameFeeBps), w(PARAMS.potShareBps), w(PARAMS.prize5Bps), w(PARAMS.prize4Bps), w(PARAMS.prize3Bps), w(PARAMS.prize2Bps), w(PARAMS.minScore)],
    config: { tblock: TBLOCK, likes: LIKES, feeWallet: ROLLS_FEE, dest: '@V', priceUsdE18: ROLL_USD.toString(), maxPriceAge: GAME_AGE.toString(), feeBps: PARAMS.gameFeeBps, potShareBps: PARAMS.potShareBps,
      prize5Bps: PARAMS.prize5Bps, prize4Bps: PARAMS.prize4Bps, prize3Bps: PARAMS.prize3Bps, prize2Bps: PARAMS.prize2Bps, minScore: PARAMS.minScore } },
  { letter: 'S', name: 'BlockSlotsTB', ctor: 'c:tuple(tblock:address,likes:address,feeWallet:address,dest:address,priceUsdE18:uint256,maxPriceAge:uint256,feeBps:uint16,potShareBps:uint16,shareBps:uint16[16])',
    args: [...gameHead(SLOTS_FEE), w(SPIN_USD), w(GAME_AGE), w(PARAMS.gameFeeBps), w(PARAMS.potShareBps), ...PARAMS.shareBps.map(w)],
    config: { tblock: TBLOCK, likes: LIKES, feeWallet: SLOTS_FEE, dest: '@V', priceUsdE18: SPIN_USD.toString(), maxPriceAge: GAME_AGE.toString(), feeBps: PARAMS.gameFeeBps, potShareBps: PARAMS.potShareBps, shareBps: PARAMS.shareBps } },
  { letter: 'V', name: 'TBlockVaultV4', ctor: 'c:tuple(tblock:address,likes:address,contest:address,lock:address,rewardBps:uint256,topBps:uint256,rebateBps:uint256,maxEpochBudget:uint256,claimWindow:uint256,maxFeedPerCall:uint256,feedCooldown:uint256,dev:address,dev2:address,prevVault:address,startEpoch:uint256,reserved0:address,reserved0Direct:bool,reserved1:address,reserved1Direct:bool,reserved0CodeHash:bytes32,reserved1CodeHash:bytes32)|routerGames_:address[]|directGames_:address[]',
    args: V4_ARGS, config: V4_CFG },
  { letter: 'Wk', name: 'TBlockLockRewardsWeeklyV4', ctor: 'tblock:address|wtcoin:address|lock:address|vault:address|guardian_:address|maxPotWtcoin:uint256|maxPotTblock:uint256',
    args: [wa(TBLOCK), wa(WTCOIN), wa(LOCK), '@V', wa(GUARDIAN), w(PARAMS.maxPotWtcoin), w(PARAMS.maxPotTblock)],
    config: { tblock: TBLOCK, wtcoin: WTCOIN, lock: LOCK, vault: '@V', guardian: GUARDIAN, maxPotWtcoin: PARAMS.maxPotWtcoin, maxPotTblock: PARAMS.maxPotTblock } },
  { letter: 'G', name: 'TBlockClaimGuaranteeV4', ctor: 'vault:address', args: ['@V'], config: { vault: '@V' } },
];
const steps = STEPS.map((e, i) => {
  const { c, init, runtime } = art(e.name);
  if (c.constructor !== e.ctor) refuse(e.name + ' constructor shape differs: ' + c.constructor);
  return { letter: e.letter, nonce: 'N+' + i, name: e.name, source: c.source, sha256Source: c.sha256Source, config: e.config, init, args: e.args,
    sha256Template: sha(init + '|' + e.args.join(',')), sha256Creation: '', creationBytes: (init.length - 2) / 2 + e.args.length * 32, creationKeccak: c.creationKeccak,
    runtimeBytes: c.runtimeBytes, runtimeKeccak: c.runtimeKeccak, runtimeSha256Masked: sha(runtime.slice(2)), immutables: c.immutables };
});
const OUT_DIR = path.resolve(env('PACK_OUT_DIR') || APP);
const REC = {
  chain: 8453, fixture: false, compiler: FZ.compiler, settings: FZ.settings, generatedAt: new Date().toISOString(),
  deployer: DEPLOYER, nonceN: N.toString(),
  read: { nodes: NODES, block, timestamp: Number(now), nonceLatest: latest.toString(), noncePending: pending.toString(), v3MinHoldAtBeforeStart: minHoldPrev.toString(), tblockAtPredictedVault: balAtV.toString() },
  freeze: { file: FREEZE_FILE.replace(/\\/g, '/'), sha256: FREEZE_SHA, project: PROJECT.replace(/\\/g, '/') },
  existing: { tblock: TBLOCK, usdc: A(X3.usdc, 'usdc'), wtcoin: WTCOIN, likes: LIKES, lock: LOCK, contest: CONTEST, prevVault: V3, v3Weekly: WK3, v3Guarantee: G3,
    v3LifeEntry: E3, v3LifeRevive: RV3, likesGenesis: genesis.toString(), likesEpoch: epoch.toString() },
  params: PARAMS,
  week: { start: START.toString(), startUtc: Number(genesis + START * epoch), endUtc: Number(end), prepareMarginS: Number(marginS), signMarginS: Number(P4.SIGN_MARGIN_S) },
  life: LIFE, slots, steps,
};
const adr = P4.packAddresses(REC);
REC.steps.forEach((e, k) => { e.sha256Creation = sha(P4.stepCreation(REC, k, adr)); });
REC.packSha256 = sha(P4.packFingerprint(REC));
const bad = await P4.integrity(REC);
if (bad.length) refuse('the record built here fails its own checks: ' + bad.join(', '));
fs.mkdirSync(OUT_DIR, { recursive: true });
const out = path.join(OUT_DIR, 'economie-v4-pack-deploiement.js');
const deepFreeze = 'const freezeDeep = (o) => { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.values(o).forEach(freezeDeep); Object.freeze(o); } return o; };';
fs.writeFileSync(out, `/* economie-v4-pack-deploiement.js - GENERATED by contracts/preparer-deploiement-pack-v4.mjs. DO NOT EDIT BY HAND.
 * The UNSIGNED deploy data of the holders vault V4 game pack (six contracts, ONE wallet, nonces nonceN..nonceN+5, FROZEN), and the
 * two reserved Life slots (CREATE2 through the deterministic deployer, any wallet, after the pack). "@K".."@V" are the pack's own
 * addresses, all PREDICTED from (deployer, nonceN) (pack-v4.js packAddresses); sha256Creation = the exact bytes each step sends.
 * Every byte comes from the one frozen build named in freeze. Nothing here signs or sends. */
${deepFreeze}
export const PACK_V4 = freezeDeep(${JSON.stringify(REC, null, 1)});
`);
console.log('written ' + out);
console.log('  pack sha256 ' + REC.packSha256 + ' · deployer ' + DEPLOYER + ' · N ' + N + ' (read at block ' + block + ' on ' + NODES.length + ' nodes) · START week ' + START + ' ends ' + new Date(Number(end) * 1000).toISOString() + ' (' + ((Number(end) - Number(now)) / 3600).toFixed(2) + ' h left)');
for (const [k, e] of REC.steps.entries()) console.log('  ' + e.nonce.padEnd(4) + ' ' + e.letter.padEnd(2) + ' ' + e.name.padEnd(26) + ' at ' + adr[e.letter] + ' · ' + e.creationBytes + ' bytes · creation ' + e.sha256Creation.slice(0, 16) + '…' + (k === 3 ? ' (pins ' + slots.map((s) => s.codehash.slice(0, 10)).join(', ') + ')' : ''));
for (const s of slots) console.log('  slot ' + (s.index + 1) + ' ' + s.product.padEnd(12) + ' at ' + s.address + ' (CREATE2, salt ' + s.salt.slice(0, 10) + '…) code hash ' + s.codehash);
console.log('  V3 minHoldAt(' + (START - 1n) + ') ' + minHoldPrev + ' (N4) · TBLOCK already at the predicted vault ' + balAtV + ' (never play, rule B)');
