/* slots-v3-deploiement.js — THE RECORD of the deployed BlockSlotsV3 (contracts/src/BlockSlotsV3.sol), the slots machine paid through
 *   the TBLOCK payment router. null = NOT DEPLOYED: the server serves the live Spin exactly as before and the app never shows the router
 *   slots (spin-actif.js spinV3, slots-v3-pay.js deploiementValide).
 * Once deployed, it is filled from the deploy receipt and the constructor arguments, never typed from memory:
 *   { chaine: 8453, game: '0x…' (the CREATE address, whole), bloc: <receipt block>, tx: '0x…',
 *     spinPrice: '500000', devBps: 1000, potShareBps: 5000, shareBps: [16 shares in bps, index = points],
 *     settleWindow: 8000 (SETTLE_WINDOW()), sweepIdleS: 2592000 (SWEEP_IDLE()) }
 *   The server still serves it ONLY after reading the contract on chain (code present, ROUTER, PRICE_USDC, USDC_SPLIT, POT_SHARE_BPS,
 *   SETTLE_WINDOW, SWEEP_IDLE and shareTable() equal to this record: spin-actif.js sonderV3). Nothing here signs or sends. */
export const SLOTS_V3_DEPLOIEMENT = null;
