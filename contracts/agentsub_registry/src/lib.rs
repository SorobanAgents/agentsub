#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum SubError {
    InvalidTerms = 1,
    AgreementNotFound = 2,
    SubscriptionInactive = 3,
    IntervalNotReached = 4,
    Unauthorized = 5,
    InsufficientPrepaidEscrow = 6,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SubscriptionAgreement {
    pub id: u64,
    pub subscriber: Address,
    pub merchant: Address,
    pub token: Address,
    pub rate_stroops: i128,
    pub keeper_tip_stroops: i128,
    pub interval_ledgers: u32,
    pub next_charge_ledger: u32,
    pub escrow_balance_stroops: i128,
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

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SubscriptionChargedEvent {
    pub agreement_id: u64,
    pub merchant_payout: i128,
    pub keeper_tip: i128,
}

#[contract]
pub struct AgentSubRegistry;

#[contractimpl]
impl AgentSubRegistry {
    /// Creates a prefunded SAC recurring subscription with spend cap & permissionless keeper incentives.
    pub fn create_subscription(
        env: Env,
        subscriber: Address,
        merchant: Address,
        token: Address,
        rate_stroops: i128,
        keeper_tip_stroops: i128,
        interval_ledgers: u32,
        spend_cap_stroops: i128,
        initial_escrow_stroops: i128,
    ) -> Result<u64, SubError> {
        subscriber.require_auth();

        if rate_stroops <= 0
            || keeper_tip_stroops < 0
            || interval_ledgers == 0
            || spend_cap_stroops < rate_stroops + keeper_tip_stroops
            || initial_escrow_stroops <= 0
        {
            return Err(SubError::InvalidTerms);
        }

        token::Client::new(&env, &token).transfer(
            &subscriber,
            &env.current_contract_address(),
            &initial_escrow_stroops,
        );

        let current_ledger = env.ledger().sequence();
        let agreement_id: u64 = env
            .storage()
            .persistent()
            .get(&DataKey::AgreementCount)
            .unwrap_or(0u64)
            + 1;

        let agreement = SubscriptionAgreement {
            id: agreement_id,
            subscriber,
            merchant,
            token,
            rate_stroops,
            keeper_tip_stroops,
            interval_ledgers,
            next_charge_ledger: current_ledger + interval_ledgers,
            escrow_balance_stroops: initial_escrow_stroops,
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
        env.storage()
            .persistent()
            .extend_ttl(&DataKey::Agreement(agreement_id), 100_000, 200_000);

        Ok(agreement_id)
    }

    /// Permissionless keeper trigger: settles SAC merchant fee + keeper tip when interval elapses.
    pub fn charge_subscription(
        env: Env,
        agreement_id: u64,
        keeper: Address,
    ) -> Result<bool, SubError> {
        keeper.require_auth();
        let mut agreement: SubscriptionAgreement = env
            .storage()
            .persistent()
            .get(&DataKey::Agreement(agreement_id))
            .ok_or(SubError::AgreementNotFound)?;

        if !agreement.is_active {
            return Err(SubError::SubscriptionInactive);
        }

        let current_ledger = env.ledger().sequence();
        if current_ledger < agreement.next_charge_ledger {
            return Err(SubError::IntervalNotReached);
        }

        let total_charge = agreement.rate_stroops + agreement.keeper_tip_stroops;
        if agreement.total_spent_stroops + total_charge > agreement.spend_cap_stroops {
            agreement.is_active = false;
            env.storage()
                .persistent()
                .set(&DataKey::Agreement(agreement_id), &agreement);
            return Ok(false);
        }
        if agreement.escrow_balance_stroops < total_charge {
            return Err(SubError::InsufficientPrepaidEscrow);
        }

        agreement.escrow_balance_stroops -= total_charge;
        agreement.total_spent_stroops += total_charge;
        agreement.next_charge_ledger = current_ledger + agreement.interval_ledgers;
        env.storage()
            .persistent()
            .set(&DataKey::Agreement(agreement_id), &agreement);

        let token_client = token::Client::new(&env, &agreement.token);
        token_client.transfer(
            &env.current_contract_address(),
            &agreement.merchant,
            &agreement.rate_stroops,
        );
        if agreement.keeper_tip_stroops > 0 {
            token_client.transfer(
                &env.current_contract_address(),
                &keeper,
                &agreement.keeper_tip_stroops,
            );
        }

        SubscriptionChargedEvent {
            agreement_id,
            merchant_payout: agreement.rate_stroops,
            keeper_tip: agreement.keeper_tip_stroops,
        }
        .publish(&env);

        Ok(true)
    }

    /// Cancels subscription and refunds any unspent prepaid SAC escrow to subscriber.
    pub fn cancel_subscription(
        env: Env,
        agreement_id: u64,
        caller: Address,
    ) -> Result<i128, SubError> {
        caller.require_auth();
        let mut agreement: SubscriptionAgreement = env
            .storage()
            .persistent()
            .get(&DataKey::Agreement(agreement_id))
            .ok_or(SubError::AgreementNotFound)?;

        if agreement.subscriber != caller && agreement.merchant != caller {
            return Err(SubError::Unauthorized);
        }

        let refund = agreement.escrow_balance_stroops;
        agreement.is_active = false;
        agreement.escrow_balance_stroops = 0;
        env.storage()
            .persistent()
            .set(&DataKey::Agreement(agreement_id), &agreement);

        if refund > 0 {
            token::Client::new(&env, &agreement.token).transfer(
                &env.current_contract_address(),
                &agreement.subscriber,
                &refund,
            );
        }

        Ok(refund)
    }

    pub fn get_subscription(env: Env, agreement_id: u64) -> Option<SubscriptionAgreement> {
        env.storage()
            .persistent()
            .get(&DataKey::Agreement(agreement_id))
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{
        testutils::{Address as _, Ledger as _},
        token::StellarAssetClient,
        Env,
    };

    #[test]
    fn test_sac_subscription_keeper_payout_and_cancel_refund() {
        let env = Env::default();
        env.mock_all_auths();

        let subscriber = Address::generate(&env);
        let merchant = Address::generate(&env);
        let keeper = Address::generate(&env);

        let sac = env.register_stellar_asset_contract_v2(subscriber.clone());
        let sac_admin = StellarAssetClient::new(&env, &sac.address());
        let token_client = token::Client::new(&env, &sac.address());
        sac_admin.mint(&subscriber, &10_000_000);

        let contract_id = env.register(AgentSubRegistry, ());
        let client = AgentSubRegistryClient::new(&env, &contract_id);

        let agreement_id = client.create_subscription(
            &subscriber,
            &merchant,
            &sac.address(),
            &1_000_000,
            &50_000,
            &100u32,
            &5_000_000,
            &3_000_000,
        );
        assert_eq!(token_client.balance(&contract_id), 3_000_000);

        env.ledger().set_sequence_number(150);
        assert!(client.charge_subscription(&agreement_id, &keeper));
        assert_eq!(token_client.balance(&merchant), 1_000_000);
        assert_eq!(token_client.balance(&keeper), 50_000);

        let refund = client.cancel_subscription(&agreement_id, &subscriber);
        assert_eq!(refund, 1_950_000);
        assert_eq!(token_client.balance(&subscriber), 8_950_000);
        assert!(!client.get_subscription(&agreement_id).unwrap().is_active);
    }

    #[test]
    fn test_unauthorized_third_party_cancel_rejected() {
        let env = Env::default();
        env.mock_all_auths();

        let subscriber = Address::generate(&env);
        let merchant = Address::generate(&env);
        let intruder = Address::generate(&env);

        let sac = env.register_stellar_asset_contract_v2(subscriber.clone());
        StellarAssetClient::new(&env, &sac.address()).mint(&subscriber, &5_000_000);

        let contract_id = env.register(AgentSubRegistry, ());
        let client = AgentSubRegistryClient::new(&env, &contract_id);

        let id = client.create_subscription(
            &subscriber,
            &merchant,
            &sac.address(),
            &1_000_000,
            &50_000,
            &100u32,
            &5_000_000,
            &3_000_000,
        );

        assert_eq!(
            client.try_cancel_subscription(&id, &intruder),
            Err(Ok(SubError::Unauthorized))
        );
        let sub = client.get_subscription(&id).unwrap();
        assert!(sub.is_active);
        assert_eq!(sub.escrow_balance_stroops, 3_000_000);
    }

    #[test]
    fn test_premature_charge_before_next_charge_ledger_rejected() {
        let env = Env::default();
        env.mock_all_auths();

        let subscriber = Address::generate(&env);
        let merchant = Address::generate(&env);
        let keeper = Address::generate(&env);

        let sac = env.register_stellar_asset_contract_v2(subscriber.clone());
        StellarAssetClient::new(&env, &sac.address()).mint(&subscriber, &5_000_000);

        let contract_id = env.register(AgentSubRegistry, ());
        let client = AgentSubRegistryClient::new(&env, &contract_id);

        env.ledger().set_sequence_number(10);
        let id = client.create_subscription(
            &subscriber,
            &merchant,
            &sac.address(),
            &1_000_000,
            &50_000,
            &100u32,
            &5_000_000,
            &3_000_000,
        );

        // Ledger 109 < next_charge_ledger (110) must fail with IntervalNotReached (#4)
        env.ledger().set_sequence_number(109);
        assert_eq!(
            client.try_charge_subscription(&id, &keeper),
            Err(Ok(SubError::IntervalNotReached))
        );
    }

    #[test]
    fn test_over_cap_boundary_deactivates_subscription() {
        let env = Env::default();
        env.mock_all_auths();

        let subscriber = Address::generate(&env);
        let merchant = Address::generate(&env);
        let keeper = Address::generate(&env);

        let sac = env.register_stellar_asset_contract_v2(subscriber.clone());
        StellarAssetClient::new(&env, &sac.address()).mint(&subscriber, &10_000_000);

        let contract_id = env.register(AgentSubRegistry, ());
        let client = AgentSubRegistryClient::new(&env, &contract_id);

        // Each charge is 1_050_000; spend_cap = 1_500_000 allows 1 charge, 2nd exceeds cap
        let id = client.create_subscription(
            &subscriber,
            &merchant,
            &sac.address(),
            &1_000_000,
            &50_000,
            &50u32,
            &1_500_000,
            &5_000_000,
        );

        env.ledger().set_sequence_number(60);
        assert!(client.charge_subscription(&id, &keeper));

        // Second charge exceeds spend_cap -> returns Ok(false) and deactivates subscription
        env.ledger().set_sequence_number(120);
        assert!(!client.charge_subscription(&id, &keeper));
        assert!(!client.get_subscription(&id).unwrap().is_active);

        // Subsequent charge fails with SubscriptionInactive (#3)
        env.ledger().set_sequence_number(200);
        assert_eq!(
            client.try_charge_subscription(&id, &keeper),
            Err(Ok(SubError::SubscriptionInactive))
        );
    }

    #[test]
    fn test_insufficient_escrow_and_invalid_terms_rejected() {
        let env = Env::default();
        env.mock_all_auths();

        let subscriber = Address::generate(&env);
        let merchant = Address::generate(&env);
        let keeper = Address::generate(&env);

        let sac = env.register_stellar_asset_contract_v2(subscriber.clone());
        StellarAssetClient::new(&env, &sac.address()).mint(&subscriber, &5_000_000);

        let contract_id = env.register(AgentSubRegistry, ());
        let client = AgentSubRegistryClient::new(&env, &contract_id);

        // Invalid terms: zero rate, zero escrow, spend_cap < rate + tip
        assert_eq!(
            client.try_create_subscription(&subscriber, &merchant, &sac.address(), &0, &0, &10, &100, &100),
            Err(Ok(SubError::InvalidTerms))
        );
        assert_eq!(
            client.try_create_subscription(&subscriber, &merchant, &sac.address(), &100, &0, &10, &100, &0),
            Err(Ok(SubError::InvalidTerms))
        );
        assert_eq!(
            client.try_create_subscription(&subscriber, &merchant, &sac.address(), &100, &50, &10, &120, &500),
            Err(Ok(SubError::InvalidTerms))
        );

        // Valid subscription with escrow smaller than one charge -> InsufficientPrepaidEscrow (#6)
        let id = client.create_subscription(
            &subscriber,
            &merchant,
            &sac.address(),
            &1_000_000,
            &50_000,
            &10u32,
            &5_000_000,
            &500_000,
        );
        env.ledger().set_sequence_number(20);
        assert_eq!(
            client.try_charge_subscription(&id, &keeper),
            Err(Ok(SubError::InsufficientPrepaidEscrow))
        );
    }

    #[test]
    #[should_panic]
    fn test_create_subscription_panics_without_subscriber_auth() {
        let env = Env::default();
        let subscriber = Address::generate(&env);
        let merchant = Address::generate(&env);
        let token_addr = Address::generate(&env);

        let contract_id = env.register(AgentSubRegistry, ());
        let client = AgentSubRegistryClient::new(&env, &contract_id);
        client.create_subscription(&subscriber, &merchant, &token_addr, &100, &0, &10, &500, &200);
    }
}
