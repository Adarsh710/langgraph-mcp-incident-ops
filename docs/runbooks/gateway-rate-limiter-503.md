---
id: rb-gateway-rate-limiter-503
title: API Gateway Misconfigured Rate Limiter Blocking Legitimate Traffic
service_name: api-gateway
environment: production
severity: P1
tags:
  - 503
  - 429
  - rate-limiter
  - gateway
---

# API Gateway Misconfigured Rate Limiter Blocking Legitimate Traffic

## Symptoms & Alert Triggers

- Sudden spike in HTTP `429 Too Many Requests` or `503` responses at the edge `api-gateway` across all routes.
- Logs show `ERR_RATE_LIMIT_GLOBAL_BUCKET_EXHAUSTED` with a shared client key (`0.0.0.0` or load-balancer IP).
- Downstream services show near-zero traffic despite high edge request volume.

## Diagnostic Checks

1. Run `check_service_health` for `api-gateway` to verify edge `errorRate`.
2. Run `query_logs` with `level: ERROR` and verify whether `client_ip` in rate-limit logs collapsed to the internal ingress proxy IP.
3. Run `get_recent_deploys` on `api-gateway` to identify recent Envoy/Nginx `X-Forwarded-For` header parsing changes.

## Common Root Causes

- Edge proxy stopped trusting `X-Forwarded-For`, causing all external users to share a single rate-limit bucket keyed by the internal load balancer IP.
- Overly aggressive burst limit pushed in gateway config deployment.

## Remediation Procedure

1. **Immediate Escalation:** Call `create_github_issue` with severity `P1` to revert the latest `api-gateway` rate-limit config or restore `trusted_proxies` CIDR ranges.
2. **Do Not Modify Downstream Service Flags:** Downstream services are healthy and starved of traffic.

## Post-Mitigation Verification

- Confirm unique `client_ip` bucketing resumes in `query_logs` and edge `429`/`503` rates drop below `0.5%`.
