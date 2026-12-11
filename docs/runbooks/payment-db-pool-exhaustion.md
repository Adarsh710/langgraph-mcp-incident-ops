---
id: rb-payment-db-pool-exhaustion
title: Payment Gateway Ledger Lock & DB Connection Pool Exhaustion
service_name: payment-gateway
environment: production
severity: P1
tags:
  - 503
  - postgres
  - connection-pool
  - ledger-lock
---

# Payment Gateway Ledger Lock & DB Connection Pool Exhaustion

## Symptoms & Alert Triggers

- `payment-gateway` returns HTTP `503 Service Unavailable` on `/v1/charges` and `/v1/refunds`.
- Logs report `ERR_DB_POOL_EXHAUSTED` and `canceling statement due to lock timeout on table ledger_entries`.
- Downstream `checkout-service` may emit upstream timeout warnings as a secondary symptom.

## Diagnostic Checks

1. Run `check_service_health` for `payment-gateway` to verify if `errorRate` exceeds `10%`.
2. Run `query_logs` for `payment-gateway` with `level: ERROR` to look for `ledger_entries` lock contention or batch reconciliation job IDs.
3. Run `get_recent_deploys` on `payment-gateway` to check for unindexed reconciliation queries.

## Common Root Causes

- Long-running end-of-day settlement batch locking `ledger_entries` rows and starving synchronous charge transactions of DB connections.
- Missing `statement_timeout` on async reconciliation workers.

## Remediation Procedure

1. **Do Not Touch Checkout Flags:** This outage originates in `payment-gateway` ledger locks, not `checkout-service` UI flags.
2. **Escalate & Terminate Blocker:** Call `create_github_issue` with severity `P1` for the Payments Core team to terminate the blocking `ledger_reconcile` PID and pause batch settlement.

## Post-Mitigation Verification

- Confirm `ledger_entries` lock queue clears and `payment-gateway` `errorRate` drops below `1%`.
