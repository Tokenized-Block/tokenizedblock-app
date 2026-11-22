/* agent-vault-deploiement.js -- the record of the AgentVault factory (the 24/7 agent: the user's funds and caps in their own vault, a keeper
 *   calls trade() at the pace each owner sets, from once an hour down to once a minute: round 7). SPEC: D:\tmp\forge-agentvault\SPEC.md.
 * NOT DEPLOYED. While AGENT_VAULT_FACTORY is null NOTHING changes in the app: the page shows no vault mode, the server's read route
 *   answers "not deployed", and the keeper does not start (keeper-agentvault.js returns OFF).
 * BEFORE this address is set (owner's act, never Claude's):
 *   1. `node scripts/check-deploy.mjs <factory> --keeper <expected keeper>` in D:\tmp\forge-agentvault must exit 0 (SPEC 11.3 P4, REVIEW4 R4-1);
 *   2. the deploy transaction itself is checked (REVIEW5 R5-1): receipt status 1, contractAddress == factory, tx.to == null, tx.from has no
 *      code, tx.input == the reviewed bytecode ++ the admitted constructor arguments;
 *   3. AGENT_VAULT_FACTORY_BLOCK = the block of that receipt (the keeper reads VaultCreated from there, never from 0).
 *   AGENT_VAULT_KEEPER = the factory's KEEPER(), copied from the check above (the page offers only that keeper or none). */
/* 2026-11-22: deployed by the owner (tx 0x14eec57cc60e2a3bfbf57fa8c71fae2d6aa061446a729bf19e3256e072746a39, status 1). The three values are
 *   copied from its receipt and from `check-deploy.mjs <factory> --keeper <keeper> --deploy-tx <tx>`, which printed "All checks equal" (exit 0). */
export const AGENT_VAULT_FACTORY = '0xb54f07396ab9b54f3a527a5ead83ce3d4b4224ca';
export const AGENT_VAULT_FACTORY_BLOCK = 60866021;
export const AGENT_VAULT_KEEPER = '0x1f0eb43b99272e78de0077ff0e38787d6c2bd23c';

/* The ADMITTED stocks (the factory's fixed allowlist): copied from D:\tmp\forge-agentvault\deploy\admitted.json ("stocks", measurement block
 *   60610437); their pools and tick spacings are read from pools-actions-aerodrome.js (lines 23,24,25,26,28,32,33,34), never retyped here.
 *   test-agent-vault-20261122.mjs checks both files agree. Only these 8 are offered for vault mode; every other stock keeps the browser mode. */
export const AGENT_VAULT_STOCKS = Object.freeze([
  '0xb200000000000000000000c2e324d24d7eecd1fb', /* AAPLc */
  '0xb200000000000000000000d9192b6b456483c2e8', /* AMZNc */
  '0xb2000000000000000000002d0ba3164cc74f58b7', /* GOOGLc */
  '0xb2000000000000000000008bc8786b856e61707c', /* METAc */
  '0xb2000000000000000000004884b426556b92883d', /* MSTRc */
  '0xb200000000000000000000397293cb8cda9a10c5', /* SNDKc */
  '0xb2000000000000000000007b9fcbd005511acbd5', /* SPCXc */
  '0xb2000000000000000000001e800a7f5189430cd0', /* TSLAc */
]);
