---
id: rb-checkout-redis-cache-miss
title: Checkout Service Redis Cache Stampede & High Latency
service_name: checkout-service
environment: production
severity: P2
tags:
  - latency
  - redis
  - cache-stampede
  - feature-flag
---

# Checkout Service Redis Cache Stampede & High Latency

## Symptoms & Alert Triggers

- P99 latency on `GET /api/v1/cart` and `POST /api/v1/checkout` jumps above `1800ms`.
- Redis cache miss ratio exceeds `75%` alongside elevated Postgres read CPU.
- Warning logs report `ERR_CART_CACHE_MISS_STORM` and `Redis read timeout after 800ms`.

## Diagnostic Checks

1. Run `check_service_health` for `checkout-service` to evaluate whether error rate is `DEGRADED` or `CRITICAL`.
2. Run `query_logs` with `sinceMinutes: 30` and look for `cart_redis_cache` evaluations or Redis socket timeouts.
3. Run `get_recent_deploys` to confirm whether a serialization format change invalidated existing cart keys.

## Common Root Causes

- `cart_redis_cache` rollout flooding cold Redis shards or triggering stampedes on hot cart keys without jittered TTLs.
- Recent schema bump causing silent deserialization failures and fallback storms to primary Postgres.

## Remediation Procedure

1. **Immediate Mitigation:** Call `rollback_feature_flag` for `cart_redis_cache` on `checkout-service` so cart reads fall back cleanly to the bounded read-replica path.
2. **Follow-up:** Call `create_github_issue` with severity `P2` to add request coalescing (`singleflight`) and staggered TTL jitter before re-enabling the flag.

## Post-Mitigation Verification

- Confirm `cart_redis_cache` is disabled (`enabled: false`, `rolloutPercentage: 0`).
- Verify P99 latency returns below `250ms` in `query_logs` within 10 minutes.
