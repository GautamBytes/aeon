#![no_std]
#[cfg(feature = "contract")]
use soroban_sdk::{contract, contractimpl, token};
use soroban_sdk::{
    contractclient, contracterror, contractevent, contracttype, Address, Env, Vec,
};

/// Blend v2.1 compatible request types.
pub const BLEND_REQUEST_SUPPLY: u32 = 0;
pub const BLEND_REQUEST_WITHDRAW: u32 = 1;

#[cfg(feature = "contract")]
const SECONDS_PER_YEAR: i128 = 31_536_000;
#[cfg(feature = "contract")]
const BPS_DENOM: i128 = 10_000;
#[cfg(feature = "contract")]
const INSTANCE_TTL_THRESHOLD: u32 = 17_280;
#[cfg(feature = "contract")]
const INSTANCE_TTL_EXTEND: u32 = 518_400;

/// Exact Blend v2.1 Pool `Request` layout (`request_type`, `address`, `amount`).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BlendRequest {
    pub request_type: u32,
    pub address: Address,
    pub amount: i128,
}

/// Client interface shared by both live Blend v2.1 pools and AeonYieldPool.
#[contractclient(name = "BlendPoolClient")]
pub trait BlendPoolInterface {
    fn submit(
        env: Env,
        from: Address,
        spender: Address,
        to: Address,
        requests: Vec<BlendRequest>,
    );
    fn position_balance(env: Env, account: Address) -> i128;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum YieldKey {
    Config,
    Position(Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct YieldConfig {
    pub admin: Address,
    pub asset: Address,
    pub apy_bps: u32,
    pub yield_reserve: i128,
    pub total_principal: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct YieldPosition {
    pub principal: i128,
    pub accrued: i128,
    pub last_updated: u64,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum YieldError {
    UnsupportedAsset = 1,
    UnsupportedRequestType = 2,
    InvalidAmount = 3,
    InsufficientPosition = 4,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct YieldActionEvent {
    #[topic]
    pub account: Address,
    pub request_type: u32,
    pub amount: i128,
    pub accrued_yield: i128,
}

#[cfg(feature = "contract")]
fn load_cfg(env: &Env) -> YieldConfig {
    env.storage()
        .instance()
        .get(&YieldKey::Config)
        .expect("yield pool not initialized")
}

#[cfg(feature = "contract")]
fn save_cfg(env: &Env, cfg: &YieldConfig) {
    env.storage().instance().set(&YieldKey::Config, cfg);
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
}

#[cfg(feature = "contract")]
fn compute_pending_yield(pos: &YieldPosition, cfg: &YieldConfig, now: u64) -> i128 {
    if pos.principal <= 0 || now <= pos.last_updated || cfg.apy_bps == 0 || cfg.yield_reserve <= 0
    {
        return 0;
    }
    let elapsed = (now - pos.last_updated) as i128;
    let raw = pos
        .principal
        .saturating_mul(cfg.apy_bps as i128)
        .saturating_mul(elapsed)
        / (BPS_DENOM * SECONDS_PER_YEAR);
    raw.min(cfg.yield_reserve)
}

/// Blend v2.1-compatible Yield Pool for deterministic Testnet compounding and live auto-unwind.
/// Exposes the exact `submit(from, spender, to, requests)` ABI so AeonVault can point at either
/// a live Blend v2.1 pool or this self-contained Testnet pool with zero code changes.
#[cfg(feature = "contract")]
#[contract]
pub struct AeonYieldPool;

#[cfg(feature = "contract")]
#[contractimpl]
impl AeonYieldPool {
    pub fn __constructor(env: Env, admin: Address, asset: Address, apy_bps: u32) {
        let cfg = YieldConfig {
            admin,
            asset,
            apy_bps,
            yield_reserve: 0,
            total_principal: 0,
        };
        save_cfg(&env, &cfg);
    }

    pub fn get_config(env: Env) -> YieldConfig {
        load_cfg(&env)
    }

    /// Funds the pool's interest reserve so accrued yield is 100% backed by real tokens.
    pub fn fund_yield_reserve(env: Env, from: Address, amount: i128) -> Result<i128, YieldError> {
        if amount <= 0 {
            return Err(YieldError::InvalidAmount);
        }
        from.require_auth();
        let mut cfg = load_cfg(&env);
        let token_client = token::Client::new(&env, &cfg.asset);
        token_client.transfer(&from, &env.current_contract_address(), &amount);
        cfg.yield_reserve = cfg.yield_reserve.saturating_add(amount);
        save_cfg(&env, &cfg);
        Ok(cfg.yield_reserve)
    }

    /// Returns total withdrawable balance (principal + accrued yield backed by reserve) for `account`.
    pub fn position_balance(env: Env, account: Address) -> i128 {
        let cfg = load_cfg(&env);
        let pos: YieldPosition = env
            .storage()
            .persistent()
            .get(&YieldKey::Position(account))
            .unwrap_or(YieldPosition {
                principal: 0,
                accrued: 0,
                last_updated: env.ledger().timestamp(),
            });
        let pending = compute_pending_yield(&pos, &cfg, env.ledger().timestamp());
        pos.principal
            .saturating_add(pos.accrued)
            .saturating_add(pending)
    }

    /// Blend v2.1-compatible `submit` entrypoint (request_type 0 = Supply, 1 = Withdraw).
    pub fn submit(
        env: Env,
        from: Address,
        spender: Address,
        to: Address,
        requests: Vec<BlendRequest>,
    ) -> Result<(), YieldError> {
        from.require_auth();
        if spender != from {
            spender.require_auth();
        }

        let mut cfg = load_cfg(&env);
        let now = env.ledger().timestamp();
        let pos_key = YieldKey::Position(from.clone());
        let mut pos: YieldPosition = env
            .storage()
            .persistent()
            .get(&pos_key)
            .unwrap_or(YieldPosition {
                principal: 0,
                accrued: 0,
                last_updated: now,
            });

        // Settle any newly accrued yield from the backed reserve before processing requests
        let newly_accrued = compute_pending_yield(&pos, &cfg, now);
        if newly_accrued > 0 {
            pos.accrued = pos.accrued.saturating_add(newly_accrued);
            cfg.yield_reserve = cfg.yield_reserve.saturating_sub(newly_accrued);
        }
        pos.last_updated = now;

        let token_client = token::Client::new(&env, &cfg.asset);
        let self_addr = env.current_contract_address();

        for req in requests.iter() {
            if req.address != cfg.asset {
                return Err(YieldError::UnsupportedAsset);
            }
            if req.amount <= 0 {
                return Err(YieldError::InvalidAmount);
            }

            match req.request_type {
                BLEND_REQUEST_SUPPLY => {
                    token_client.transfer(&spender, &self_addr, &req.amount);
                    pos.principal = pos.principal.saturating_add(req.amount);
                    cfg.total_principal = cfg.total_principal.saturating_add(req.amount);
                    YieldActionEvent {
                        account: from.clone(),
                        request_type: BLEND_REQUEST_SUPPLY,
                        amount: req.amount,
                        accrued_yield: newly_accrued,
                    }
                    .publish(&env);
                }
                BLEND_REQUEST_WITHDRAW => {
                    let total_avail = pos.principal.saturating_add(pos.accrued);
                    if req.amount > total_avail {
                        return Err(YieldError::InsufficientPosition);
                    }
                    // Draw accrued yield first, then principal
                    if req.amount <= pos.accrued {
                        pos.accrued -= req.amount;
                    } else {
                        let rem = req.amount - pos.accrued;
                        pos.accrued = 0;
                        pos.principal -= rem;
                        cfg.total_principal = cfg.total_principal.saturating_sub(rem);
                    }
                    token_client.transfer(&self_addr, &to, &req.amount);
                    YieldActionEvent {
                        account: from.clone(),
                        request_type: BLEND_REQUEST_WITHDRAW,
                        amount: req.amount,
                        accrued_yield: newly_accrued,
                    }
                    .publish(&env);
                }
                _ => return Err(YieldError::UnsupportedRequestType),
            }
        }

        env.storage().persistent().set(&pos_key, &pos);
        env.storage()
            .persistent()
            .extend_ttl(&pos_key, INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
        save_cfg(&env, &cfg);
        Ok(())
    }
}
