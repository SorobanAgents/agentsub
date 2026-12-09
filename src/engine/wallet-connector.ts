/**
 * AgentSub Web3 Wallet Connector
 * Supports Freighter (@stellar/freighter-api), xBull, and WalletConnect session formatting
 * plus Stellar Horizon native XLM balance parsing for 1-click subscription signing.
 */

export type WalletProvider = "freighter" | "xbull" | "walletconnect";

export interface ConnectedWalletSession {
  provider: WalletProvider;
  publicKey: string;
  shortAddress: string;
  network: "PUBLIC" | "TESTNET";
  xlmBalance: string;
  connectedAt: number;
}

export function isValidStellarPublicKey(address: string): boolean {
  return /^G[A-Z2-7]{55}$/.test(address);
}

export function formatShortAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

export function parseNativeXlmBalance(
  balances: Array<{ asset_type: string; balance: string }>
): string {
  const native = balances.find((b) => b.asset_type === "native");
  if (!native) return "0.0000";
  const parsed = Number.parseFloat(native.balance);
  return Number.isFinite(parsed) ? parsed.toFixed(4) : "0.0000";
}

export function createWalletSession(
  provider: WalletProvider,
  publicKey: string,
  xlmBalance: string,
  network: "PUBLIC" | "TESTNET" = "PUBLIC"
): ConnectedWalletSession {
  if (!isValidStellarPublicKey(publicKey)) {
    throw new Error(`Invalid Stellar public key: ${publicKey}`);
  }
  return {
    provider,
    publicKey,
    shortAddress: formatShortAddress(publicKey),
    network,
    xlmBalance,
    connectedAt: Date.now(),
  };
}
