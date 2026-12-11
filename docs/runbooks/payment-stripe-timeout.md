---
id: rb-payment-stripe-timeout
title: Payment Gateway Upstream Stripe PSP Timeout & Circuit Breaker Trip
service_name: payment-gateway
environment: production
severity: P2
tags:
  - 504
  - psp
  - circuit-breaker
  - timeout
---

# Payment Gateway Upstream Stripe PSP Timeout & Circuit Breaker Trip

## Symptoms & Alert Triggers

- HTTP `504 Gateway Timeout` spikes on authorization calls routed through primary PSP.
- Logs emit `ERR_PSP_CIRCUIT_OPEN` and `Upstream provider timeout after 8000ms`.
- Latency p95 increases to `> 8000ms` while local Postgres CPU remains nominal.

## Diagnostic Checks

1. Run `check_service_health` for `payment-gateway` to confirm `DEGRADED` or `CRITICAL` status.
2. Run `query_logs` with `level: ERROR` to confirm errors mention `ERR_PSP_CIRCUIT_OPEN` rather than local DB timeouts.
3. Run `get_recent_deploys` to rule out newly introduced HTTP client timeout regressions.

## Common Root Causes

- External Stripe API regional degradation causing socket hangs and tripping the `payment-gateway` Hystrix/Resilience4j circuit breaker.
- DNS resolution stall on egress NAT gateway.

## Remediation Procedure

1. **Verify Failover Routing:** Confirm secondary PSP fallback routing engages once `ERR_PSP_CIRCUIT_OPEN` trips.
2. **Escalation:** Call `create_github_issue` with severity `P2` attaching `trace_id` samples and affected PSP region headers for vendor escalation.

## Post-Mitigation Verification

- Monitor `query_logs` until `ERR_PSP_CIRCUIT_OPEN` transitions to `CIRCUIT_HALF_OPEN` and `200 OK` responses recover.
