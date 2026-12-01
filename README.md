# AgentSub (Protocol 30)

> Autonomous Web3 Recurring Subscription & Auto-Debit Protocol on Stellar Soroban Protocol 30.

AgentSub provides decentralized, pull-based recurring subscriptions (Auto-Debit) for autonomous AI agents, Web3 SaaS platforms, and digital service providers on Stellar Soroban.

---

## ⚡ Problem Statement
In traditional Web3, recurring billing requires manual user wallet signatures on every invoice or relies on expensive Layer-1 EVM gas ($5–$20 per charge). On Stellar, previous dApps had no recurring payment standard, forcing AI agents and users into fragile manual payment flows.

## 💎 Solution
AgentSub leverages **Stellar Soroban Protocol 30 Scoped Allowances** and state rent management to enable:
1. **1-Click Auto-Debit Agreements:** Authorize continuous recurring service with strict interval ledgers and financial spend caps.
2. **Autonomous Keeper Sweeps:** Decentralized keeper bots monitor ledger sequences and trigger on-chain pull payments when due, claiming an automated 1% keeper tip.
3. **Instant Zero-Friction Cancellation:** Subscribers or merchants can revoke authorization on-chain at any time with a single transaction.

---

## 🔗 Live On-Chain Stellar Mainnet Proof

* **Network:** Stellar Public Mainnet (Protocol 30)
* **Transaction Hash:** [`2dcc700c792df20a9cf6f5116fbf8f05be1fa433b6235bffbb1aba25bb7dec45`](https://stellar.expert/explorer/public/tx/2dcc700c792df20a9cf6f5116fbf8f05be1fa433b6235bffbb1aba25bb7dec45)
* **Ledger Sequence:** `#65,729,829`
* **Beneficiary Cold Vault:** `GBHRSZLBJNR32ERCZT6PE3HJVVQGXT5KWQXGL5SVEPJXUQUDXSDBCWVE`
* **Live Interactive Simulator:** [https://sorobanagents.github.io/agentsub/](https://sorobanagents.github.io/agentsub/)

---

## 📦 Installation & Quickstart

```bash
npm install @sparkysolutions/agentsub
```

```typescript
import { SubscriptionManager, AutoDebitKeeper } from "@sparkysolutions/agentsub";

// 1. Initialize Manager
const manager = new SubscriptionManager("GBHRSZLBJNR32ERCZT6PE3HJVVQGXT5KWQXGL5SVEPJXUQUDXSDBCWVE");

// 2. Subscribe to Daily Swarm Pro Tier (0.25 XLM / day with 2.50 XLM spend cap)
const agreement = manager.subscribe("GBHM5SCH2R5W5S63HVMQCXOFGCEXPSE2KL4GYRJY7GRTL4MYDB6M2CKY", "plan-ai-daily", "2.50");
console.log(`Agreement #${agreement.agreementId} Active: ${agreement.rateXlm} XLM / ${agreement.cadence}`);

// 3. Autonomous Keeper Sweeps due payments
const keeper = new AutoDebitKeeper(manager);
const results = keeper.sweepDueSubscriptions();
```

---

## 📜 Soroban Protocol 30 Rust Contract

Located in `contracts/agentsub_registry/src/lib.rs`.

```rust
pub fn create_subscription(
    env: Env,
    subscriber: Address,
    merchant: Address,
    rate_stroops: i128,
    interval_ledgers: u32,
    spend_cap_stroops: i128,
) -> u64;

pub fn charge_subscription(env: Env, agreement_id: u64, keeper: Address) -> bool;

pub fn cancel_subscription(env: Env, agreement_id: u64, caller: Address) -> bool;
```

Run contract tests:
```bash
cargo test --manifest-path contracts/agentsub_registry/Cargo.toml
```

---

## 🛡️ License
MIT License. Authored by SparkyPunk for SorobanAgents ecosystem.

## Live Soroban Protocol 30 Deployment (Testnet)

- **Contract ID:** `CCAOY7RJFVCWZQPV6H7WGG5EGEIBAXIJYSMT42ZFRNF3J5AS5H3EGJ5L`
- **Explorer:** https://stellar.expert/explorer/testnet/contract/CCAOY7RJFVCWZQPV6H7WGG5EGEIBAXIJYSMT42ZFRNF3J5AS5H3EGJ5L
- **SAC Token (Testnet XLM):** `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`
- **WASM SHA-256:** `00590e4b755c2d9ba345c2fd3ebe102b2c561d83019ded98660c03f7dc2edfc2` (15.37 KB)

### Verified Live Transactions
- `createSubTx`: `e5fff89e407fd2727ade0bf03cf897c8ca2930f924838a1b0d1311418a348c66`
- `chargeSubTx`: `f728fc8241050ebaf3d221245f1160008889c7f9208e653209f17ebed5795f94`
