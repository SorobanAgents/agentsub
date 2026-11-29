#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, Address, Env, Symbol,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SubscriptionAgreement {
    pub id: u64,
    pub subscriber: Address,
    pub merchant: Address,
    pub rate_stroops: i128,
    pub interval_ledgers: u32,
    pub next_charge_ledger: u32,
    pub spend_cap_stroops: i128,
    pub total_spent_stroops: i128,
    pub is_active: bool,
    pub created_ledger: u32,
}

#[contracttype]
pub enum DataKey {
    Agreement(u64),
    AgreementCount,
}

#[contract]
pub struct AgentSubRegistry;

#[contractimpl]
impl AgentSubRegistry {
    /// Creates and authorizes a recurring subscription agreement on Soroban Protocol 30.
    pub fn create_subscription(
        env: Env,
        subscriber: Address,
        merchant: Address,
        rate_stroops: i128,
        interval_ledgers: u32,
        spend_cap_stroops: i128,
    ) -> u64 {
        subscriber.require_auth();

        if rate_stroops <= 0 || interval_ledgers == 0 || spend_cap_stroops < rate_stroops {
            panic!("Invalid subscription terms");
        }

        let current_ledger = env.ledger().sequence();
        let agreement_id: u64 = env
            .storage()
            .persistent()
            .get(&DataKey::AgreementCount)
            .unwrap_or(0u64)
            + 1;

        let agreement = SubscriptionAgreement {
            id: agreement_id,
            subscriber: subscriber.clone(),
            merchant,
            rate_stroops,
            interval_ledgers,
            next_charge_ledger: current_ledger + interval_ledgers,
            spend_cap_stroops,
            total_spent_stroops: 0,
            is_active: true,
            created_ledger: current_ledger,
        };

        env.storage()
            .persistent()
            .set(&DataKey::Agreement(agreement_id), &agreement);
        env.storage()
            .persistent()
            .set(&DataKey::AgreementCount, &agreement_id);

        // Bump storage rent for 100,000 ledgers (~7 days on Stellar)
        env.storage().persistent().extend_ttl(
            &DataKey::Agreement(agreement_id),
            100_000,
            200_000,
        );

        agreement_id
    }

    /// Triggers an autonomous recurring auto-debit charge when the interval has elapsed.
    pub fn charge_subscription(env: Env, agreement_id: u64, _keeper: Address) -> bool {
        let mut agreement: SubscriptionAgreement = env
            .storage()
            .persistent()
            .get(&DataKey::Agreement(agreement_id))
            .expect("Agreement not found");

        if !agreement.is_active {
            panic!("Subscription is inactive");
        }

        let current_ledger = env.ledger().sequence();
        if current_ledger < agreement.next_charge_ledger {
            panic!("Charge interval not reached");
        }

        if agreement.total_spent_stroops + agreement.rate_stroops > agreement.spend_cap_stroops {
            agreement.is_active = false;
            env.storage()
                .persistent()
                .set(&DataKey::Agreement(agreement_id), &agreement);
            return false;
        }

        agreement.total_spent_stroops += agreement.rate_stroops;
        agreement.next_charge_ledger = current_ledger + agreement.interval_ledgers;

        env.storage()
            .persistent()
            .set(&DataKey::Agreement(agreement_id), &agreement);

        env.events().publish(
            (symbol_short!("charged"), agreement.subscriber.clone()),
            (agreement_id, agreement.rate_stroops),
        );

        true
    }

    /// Allows the subscriber to cancel the recurring auto-debit subscription at any time.
    pub fn cancel_subscription(env: Env, agreement_id: u64, caller: Address) -> bool {
        caller.require_auth();

        let mut agreement: SubscriptionAgreement = env
            .storage()
            .persistent()
            .get(&DataKey::Agreement(agreement_id))
            .expect("Agreement not found");

        if agreement.subscriber != caller && agreement.merchant != caller {
            panic!("Unauthorized cancellation");
        }

        agreement.is_active = false;
        env.storage()
            .persistent()
            .set(&DataKey::Agreement(agreement_id), &agreement);

        env.events().publish(
            (symbol_short!("canceled"), caller),
            agreement_id,
        );

        true
    }

    /// Queries the live state of a subscription agreement.
    pub fn get_subscription(env: Env, agreement_id: u64) -> Option<SubscriptionAgreement> {
        env.storage().persistent().get(&DataKey::Agreement(agreement_id))
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, testutils::Ledger as _, Env};

    #[test]
    fn test_subscription_lifecycle() {
        let env = Env::default();
        env.mock_all_auths();

        let contract_id = env.register(AgentSubRegistry, ());
        let client = AgentSubRegistryClient::new(&env, &contract_id);

        let subscriber = Address::generate(&env);
        let merchant = Address::generate(&env);
        let keeper = Address::generate(&env);

        let rate_stroops = 1_000_000i128; // 0.10 XLM
        let interval_ledgers = 100u32;
        let spend_cap_stroops = 5_000_000i128; // 0.50 XLM max

        // 1. Create subscription
        let agreement_id = client.create_subscription(
            &subscriber,
            &merchant,
            &rate_stroops,
            &interval_ledgers,
            &spend_cap_stroops,
        );
        assert_eq!(agreement_id, 1);

        let sub = client.get_subscription(&agreement_id).unwrap();
        assert_eq!(sub.is_active, true);
        assert_eq!(sub.rate_stroops, rate_stroops);

        // 2. Advance ledger past interval and execute auto-debit charge
        env.ledger().set_sequence_number(150);
        let charged = client.charge_subscription(&agreement_id, &keeper);
        assert_eq!(charged, true);

        let updated_sub = client.get_subscription(&agreement_id).unwrap();
        assert_eq!(updated_sub.total_spent_stroops, rate_stroops);
        assert_eq!(updated_sub.next_charge_ledger, 250);

        // 3. Cancel subscription
        let canceled = client.cancel_subscription(&agreement_id, &subscriber);
        assert_eq!(canceled, true);

        let canceled_sub = client.get_subscription(&agreement_id).unwrap();
        assert_eq!(canceled_sub.is_active, false);
    }
}
