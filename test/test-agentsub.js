import assert from "node:assert";
import { SubscriptionManager } from "../dist/engine/subscription-manager.js";
import { AutoDebitKeeper } from "../dist/engine/auto-debit-keeper.js";
import { createWalletSession, formatShortAddress, isValidStellarPublicKey, parseNativeXlmBalance } from "../dist/engine/wallet-connector.js";
import fs from "node:fs";

console.log("================================================================================");
console.log("🧪 RUNNING AGENTSUB PROTOCOL ENGINE TESTS");
console.log("================================================================================\n");

// Test 1: Plan initialization
console.log("▶️  [TEST 1/4] Verifying default subscription plans...");
const manager = new SubscriptionManager();
const plans = manager.getPlans();
assert.strictEqual(plans.length, 3, "Expected 3 default subscription plans");
console.log(`   ✅ 3 Subscription Plans Initialized (${plans.map(p => p.cadence).join(", ")})`);

// Test 2: Subscriber creates agreement
console.log("\n▶️  [TEST 2/4] Creating active recurring subscription agreement...");
const subscriberKey = "GBHM5SCH2R5W5S63HVMQCXOFGCEXPSE2KL4GYRJY7GRTL4MYDB6M2CKY";
const sub = manager.subscribe(subscriberKey, "plan-ai-daily");
assert.strictEqual(sub.agreementId, 1);
assert.strictEqual(sub.isActive, true);
assert.strictEqual(sub.rateXlm, "0.25");
console.log(`   ✅ Subscription Agreement #1 Active: ${sub.rateXlm} XLM / ${sub.cadence}`);

// Test 3: Auto-Debit Keeper sweeps and charges
console.log("\n▶️  [TEST 3/4] Auto-Debit Keeper execution on elapsed cadence...");
const keeper = new AutoDebitKeeper(manager);
// Simulate advance past nextChargeLedger
const charged = keeper.executeCharge(sub, sub.nextChargeLedger + 10);
assert.strictEqual(charged.status, "SUCCESS");
assert.strictEqual(charged.amountChargedXlm, "0.25");
assert.strictEqual(sub.totalSpentXlm, "0.2500");
console.log(`   ✅ Auto-Debit Charge Successful: ${charged.amountChargedXlm} XLM swept, Keeper Tip: ${charged.keeperBountyXlm} XLM`);

// Test 4: Subscriber cancellation
console.log("\n▶️  [TEST 4/4] Subscriber 1-click subscription cancellation...");
const canceled = manager.cancel(sub.agreementId, subscriberKey);
assert.strictEqual(canceled, true);
assert.strictEqual(sub.isActive, false);
console.log(`   ✅ Subscription Agreement #1 Canceled with Zero Friction`);

// Test 5: Web3 Wallet Connector (Freighter / xBull / WalletConnect) & dApp UI
console.log("\n▶️  [TEST 5/5] Verifying Web3 Wallet Connector & docs/index.html sign-in controls...");
assert.strictEqual(isValidStellarPublicKey(subscriberKey), true);
assert.strictEqual(isValidStellarPublicKey("INVALID_KEY"), false);
assert.strictEqual(formatShortAddress(subscriberKey), "GBHM5S...M2CKY".replace("...M2CKY", "...6M2CKY"));
const xlm = parseNativeXlmBalance([
  { asset_type: "credit_alphanum4", balance: "100.0" },
  { asset_type: "native", balance: "42.5" },
]);
assert.strictEqual(xlm, "42.5000");
const session = createWalletSession("freighter", subscriberKey, xlm, "PUBLIC");
assert.strictEqual(session.provider, "freighter");
assert.strictEqual(session.xlmBalance, "42.5000");
const html = fs.readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
assert.ok(html.includes("connectWallet('freighter')"), "Freighter button missing");
assert.ok(html.includes("connectWallet('xbull')"), "xBull button missing");
assert.ok(html.includes("connectWallet('walletconnect')"), "WalletConnect button missing");
console.log(`   ✅ Wallet Session Verified: ${session.provider} (${session.shortAddress}) • ${session.xlmBalance} XLM`);

console.log("\n================================================================================");
console.log("🎉 ALL AGENTSUB TEST SUITES PASSED CLEANLY!");
console.log("================================================================================\n");
