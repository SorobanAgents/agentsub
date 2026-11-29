export type BillingCadence = "HOURLY" | "DAILY" | "WEEKLY" | "MONTHLY";

export interface SubscriptionPlan {
  id: string;
  name: string;
  merchantPublicKey: string;
  cadence: BillingCadence;
  rateXlm: string;
  rateStroops: number;
  intervalLedgers: number; // e.g. ~720 (hourly), ~17280 (daily), ~518400 (monthly)
  spendCapXlm: string;
  spendCapStroops: number;
  features: string[];
}

export interface SubscriptionRecord {
  agreementId: number;
  planId: string;
  subscriberPublicKey: string;
  merchantPublicKey: string;
  rateXlm: string;
  cadence: BillingCadence;
  nextChargeTimestamp: number;
  nextChargeLedger: number;
  totalSpentXlm: string;
  spendCapXlm: string;
  isActive: boolean;
  creationTimestamp: number;
}

export interface AutoDebitChargeResult {
  agreementId: number;
  subscriber: string;
  merchant: string;
  amountChargedXlm: string;
  keeperBountyXlm: string;
  newNextChargeLedger: number;
  transactionHash: string;
  status: "SUCCESS" | "FAILED_CAP_EXCEEDED" | "NOT_DUE";
}
