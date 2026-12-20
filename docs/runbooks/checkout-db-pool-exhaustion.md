---
id: rb-checkout-db-pool-exhaustion
title: Checkout Service DB Connection Pool Exhaustion
service_name: checkout-service
environment: production
severity: P1
tags:
  - 503
  - postgres
  - connection-pool
  - feature-flag
---

# Checkout Service DB Connection Pool Exhaustion

## Symptoms & Alert Triggers

- Sudden spike in HTTP `503 Service Unavailable` responses on `POST /api/v2/checkout`.
- Error rate exceeds `5%` over a 5-minute window with elevated tail latency (`> 5000ms`).
- Service logs report `ERR_DB_POOL_EXHAUSTED` or `Database query pool utilization above threshold`.

## Diagnostic Checks

1. Run `check_service_health` for `checkout-service` to confirm error rate and active P1 status.
2. Run `query_logs` with `level: ERROR` to look for `ERR_DB_POOL_EXHAUSTED` or queries touching `cart_v2`.
3. Run `get_recent_deploys` and correlate error onset with recent releases (such as `v2.4.0`) or `checkout_v2_redesign` flag evaluations.

## Common Root Causes

- Newly enabled v2 checkout query path (`checkout_v2_redesign`) holding unindexed `JOIN` connections open beyond the 5000ms pool acquisition timeout.
- Connection leak introduced in a recent deployment exceeding `max_connections: 20`.

## Remediation Procedure

1. **Immediate Mitigation:** If logs show `checkout_v2_redesign` enabled prior to the pool spike, call `rollback_feature_flag` for `checkout_v2_redesign` on `checkout-service` to revert traffic to the stable v1 query path.
2. **Escalation:** Call `create_github_issue` with severity `P1` referencing the offending release SHA and `ERR_DB_POOL_EXHAUSTED` stack traces.

## Post-Mitigation Verification

- Confirm `checkout_v2_redesign` reports `enabled: false` and `rolloutPercentage: 0`.
- Monitor `query_logs` for 5 minutes to verify 503 responses drop below `1%`.
