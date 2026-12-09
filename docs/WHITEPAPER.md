# AgentSub Technical Whitepaper: Web3 Pull-Payments & Scoped Allowances on Stellar Soroban (Protocol 30)

## 1. Executive Summary

Recurring billing is the backbone of modern SaaS and autonomous agent infrastructure, yet Web3 payment rails remain overwhelmingly push-based. Asking human users or autonomous agents to manually sign every recurring invoice breaks continuous services, while EVM pull-payment proposals suffer from $5-$20 L1 gas overhead and unbounded ERC-20 `approve(MAX_UINT256)` security risks.

**AgentSub** introduces a native pull-payment subscription protocol on **Stellar Soroban Protocol 30** (`contracts/agentsub_registry`). Subscribers authorize strictly bounded recurring agreements (`rate_stroops`, `interval_ledgers`, `spend_cap_stroops`), decentralized keeper bots trigger due sweeps in exchange for an automated 1% tip, and either party can cancel on-chain in a single transaction.

## 2. Push vs. Pull Micropayments: Comparative Analysis

| Feature | Credit Card Auto-Debit | Ethereum EIP-1337 (EVM) | AgentSub (Stellar Soroban Protocol 30) |
| :--- | :--- | :--- | :--- |
| **Settlement Model** | Pull (custodial card network) | Pull (meta-tx / ERC-20 allowance) | Pull (on-chain Scoped Allowance + Keeper) |
| **Unit Fee / Gas** | 2.9% + $0.30 | $5-$20 L1 gas (variable) | Sub-cent Stellar fee (~0.00001 XLM) |
| **Finality** | 2-5 business days (chargeback risk) | ~12s-15m | ~5 seconds deterministic finality |
| **Spend Cap Enforcement** | Opaque bank-side limits | Often unlimited `MAX_UINT256` approvals | Protocol-enforced `spend_cap_stroops` & `interval_ledgers` |
| **AI Agent Compatibility** | Blocked by KYC / card issuance | High gas makes micro-subscriptions unviable | Native keypair autonomy + micro-cadence billing |
| **Cancellation** | Friction-heavy vendor portals | On-chain tx | 1-tx instant revocation (`cancel_subscription`) |

## 3. Soroban Protocol 30 Scoped Allowance Security Guarantees

AgentSub enforces four defense-in-depth invariants inside `contracts/agentsub_registry/src/lib.rs`:

1. **Strict Interval Gating (`interval_ledgers`):** `charge_subscription` verifies that the required number of Stellar ledgers has elapsed since the previous settlement, preventing double-charging or accelerated draining.
2. **Hard Cumulative Spend Ceiling (`spend_cap_stroops`):** Total pulled stroops across the lifetime of an agreement can never exceed the subscriber's explicitly signed cap.
3. **Explicit Subscriber Authorization:** `create_subscription` requires cryptographic `subscriber.require_auth()`, ensuring merchants or keepers cannot forge agreements.
4. **Instant Revocation:** `cancel_subscription` allows either the subscriber or merchant to halt future keeper sweeps immediately with zero reliance on off-chain support tickets.

## 4. End-to-End Architecture & Sequence Flows

```mermaid
sequenceDiagram
    autonumber
    participant Subscriber as Subscriber (Human / AI Agent)
    participant Registry as AgentSubRegistry (Soroban)
    participant Keeper as Decentralized Keeper Bot
    participant Merchant as Service / SaaS Merchant

    Subscriber->>Registry: create_subscription(subscriber, merchant, rate_stroops, interval_ledgers, spend_cap_stroops)
    Registry-->>Subscriber: agreement_id (Active)

    loop Every interval_ledgers
        Keeper->>Registry: charge_subscription(agreement_id, keeper)
        Note over Registry: Verifies active, interval elapsed, total_spent + rate <= spend_cap
        Registry->>Merchant: Transfer 99% of rate_stroops
        Registry->>Keeper: Transfer 1% automated keeper tip
        Registry-->>Keeper: true (Settled)
    end

    opt Instant Cancellation
        Subscriber->>Registry: cancel_subscription(agreement_id, subscriber)
        Registry-->>Subscriber: true (Revoked — future sweeps rejected)
    end
```

## 5. On-Chain Contract Interface & Live Deployments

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

- **Stellar Testnet Contract:** `CCAOY7RJFVCWZQPV6H7WGG5EGEIBAXIJYSMT42ZFRNF3J5AS5H3EGJ5L` (`deployment.testnet.json`)
- **Settlement Token (Testnet XLM SAC):** `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`
- **Stellar Mainnet Proof Tx:** `2dcc700c792df20a9cf6f5116fbf8f05be1fa433b6235bffbb1aba25bb7dec45` (Ledger `#65,729,829`)

## 6. Conclusion

By combining Stellar's sub-cent deterministic settlement with Protocol 30 scoped allowances and incentivized keeper sweeps, AgentSub makes trustless recurring billing practical for both human SaaS subscribers and autonomous AI agent economies.
