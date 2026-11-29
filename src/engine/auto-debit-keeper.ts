/**
 * AgentSub - Autonomous Auto-Debit Keeper Engine
 * 
 * Scans active agreements, checks ledger cadence, executes on-chain
 * pull-charges, and claims keeper tip bounties autonomously.
 */

import { SubscriptionManager } from "./subscription-manager.js";
import { AutoDebitChargeResult, SubscriptionRecord } from "../types/index.js";

export class AutoDebitKeeper {
  private manager: SubscriptionManager;
  private keeperPublicKey: string;

  constructor(
    manager: SubscriptionManager,
    keeperPublicKey: string = "GBHM5SCH2R5W5S63HVMQCXOFGCEXPSE2KL4GYRJY7GRTL4MYDB6M2CKY"
  ) {
    this.manager = manager;
    this.keeperPublicKey = keeperPublicKey;
  }

  /**
   * Sweeps all active subscriptions and charges any that are due.
   */
  public sweepDueSubscriptions(
    currentLedger: number = 65729400
  ): AutoDebitChargeResult[] {
    const active = this.manager.getActiveAgreements();
    const results: AutoDebitChargeResult[] = [];

    for (const sub of active) {
      if (currentLedger >= sub.nextChargeLedger) {
        const result = this.executeCharge(sub, currentLedger);
        results.push(result);
      }
    }

    return results;
  }

  public executeCharge(
    sub: SubscriptionRecord,
    currentLedger: number
  ): AutoDebitChargeResult {
    const rate = parseFloat(sub.rateXlm);
    const spent = parseFloat(sub.totalSpentXlm);
    const cap = parseFloat(sub.spendCapXlm);

    if (spent + rate > cap) {
      sub.isActive = false;
      return {
        agreementId: sub.agreementId,
        subscriber: sub.subscriberPublicKey,
        merchant: sub.merchantPublicKey,
        amountChargedXlm: "0.00",
        keeperBountyXlm: "0.00",
        newNextChargeLedger: sub.nextChargeLedger,
        transactionHash: "0x_cap_exceeded_deactivated",
        status: "FAILED_CAP_EXCEEDED",
      };
    }

    // Execute simulated or real charge
    const newSpent = (spent + rate).toFixed(4);
    sub.totalSpentXlm = newSpent;
    sub.nextChargeLedger = currentLedger + 17280; // Next cadence
    sub.nextChargeTimestamp = Date.now() + 86400 * 1000;

    const keeperBounty = (rate * 0.01).toFixed(4); // 1% keeper tip

    return {
      agreementId: sub.agreementId,
      subscriber: sub.subscriberPublicKey,
      merchant: sub.merchantPublicKey,
      amountChargedXlm: sub.rateXlm,
      keeperBountyXlm: keeperBounty,
      newNextChargeLedger: sub.nextChargeLedger,
      transactionHash: `0x_sub_charge_${Date.now().toString(16)}`,
      status: "SUCCESS",
    };
  }
}
