/**
 * AgentSub - Subscription Manager Engine
 * 
 * Manages recurring subscription lifecycle, authorization scopes,
 * spend caps, and cancellation on Stellar Soroban Protocol 30.
 */

import {
  BillingCadence,
  SubscriptionPlan,
  SubscriptionRecord,
} from "../types/index.js";

export class SubscriptionManager {
  private merchantVault: string;
  private plans: Map<string, SubscriptionPlan> = new Map();
  private agreements: Map<number, SubscriptionRecord> = new Map();
  private agreementCounter: number = 0;

  constructor(
    merchantVault: string = "GBHRSZLBJNR32ERCZT6PE3HJVVQGXT5KWQXGL5SVEPJXUQUDXSDBCWVE"
  ) {
    this.merchantVault = merchantVault;
    this.initializeDefaultPlans();
  }

  private initializeDefaultPlans(): void {
    const plans: SubscriptionPlan[] = [
      {
        id: "plan-micro-hourly",
        name: "Autonomous Agent Micro-Feed (Hourly)",
        merchantPublicKey: this.merchantVault,
        cadence: "HOURLY",
        rateXlm: "0.01",
        rateStroops: 100_000,
        intervalLedgers: 720, // ~1 hour on Stellar (5s ledgers)
        spendCapXlm: "0.24",
        spendCapStroops: 2_400_000,
        features: ["Real-time Reflector Oracle stream", "A2A Pheromone ping", "Instant 402 clearance"],
      },
      {
        id: "plan-ai-daily",
        name: "Fleet Swarm Pro Tier (Daily)",
        merchantPublicKey: this.merchantVault,
        cadence: "DAILY",
        rateXlm: "0.25",
        rateStroops: 2_500_000,
        intervalLedgers: 17_280, // ~24 hours
        spendCapXlm: "2.50",
        spendCapStroops: 25_000_000,
        features: ["Unlimited x402 data queries", "24-Agent Hustle fleet access", "DEX Arbitrage signal feed"],
      },
      {
        id: "plan-enterprise-monthly",
        name: "Sovereign Enterprise Hub (Monthly)",
        merchantPublicKey: this.merchantVault,
        cadence: "MONTHLY",
        rateXlm: "5.00",
        rateStroops: 50_000_000,
        intervalLedgers: 518_400, // ~30 days
        spendCapXlm: "50.00",
        spendCapStroops: 500_000_000,
        features: ["Dedicated Soroban Beacon slot", "SEP-50 Sovereign Passport", "Zero-downtime Cloudflare tunnel"],
      },
    ];

    for (const plan of plans) {
      this.plans.set(plan.id, plan);
    }
  }

  public getPlans(): SubscriptionPlan[] {
    return Array.from(this.plans.values());
  }

  public getPlan(planId: string): SubscriptionPlan | undefined {
    return this.plans.get(planId);
  }

  public subscribe(
    subscriberPublicKey: string,
    planId: string,
    customSpendCapXlm?: string
  ): SubscriptionRecord {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error(`Plan not found: ${planId}`);

    this.agreementCounter += 1;
    const agreementId = this.agreementCounter;
    const now = Date.now();
    const intervalMs =
      plan.cadence === "HOURLY"
        ? 3600 * 1000
        : plan.cadence === "DAILY"
        ? 86400 * 1000
        : 30 * 86400 * 1000;

    const record: SubscriptionRecord = {
      agreementId,
      planId,
      subscriberPublicKey,
      merchantPublicKey: plan.merchantPublicKey,
      rateXlm: plan.rateXlm,
      cadence: plan.cadence,
      nextChargeTimestamp: now + intervalMs,
      nextChargeLedger: 65729300 + plan.intervalLedgers,
      totalSpentXlm: "0.00",
      spendCapXlm: customSpendCapXlm || plan.spendCapXlm,
      isActive: true,
      creationTimestamp: now,
    };

    this.agreements.set(agreementId, record);
    return record;
  }

  public getAgreement(agreementId: number): SubscriptionRecord | undefined {
    return this.agreements.get(agreementId);
  }

  public cancel(agreementId: number, caller: string): boolean {
    const agreement = this.agreements.get(agreementId);
    if (!agreement) throw new Error("Agreement not found");
    if (agreement.subscriberPublicKey !== caller && caller !== this.merchantVault) {
      throw new Error("Unauthorized: Only subscriber or merchant can cancel");
    }

    agreement.isActive = false;
    return true;
  }

  public getActiveAgreements(): SubscriptionRecord[] {
    return Array.from(this.agreements.values()).filter((a) => a.isActive);
  }
}
