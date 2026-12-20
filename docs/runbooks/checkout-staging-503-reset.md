---
id: rb-checkout-staging-503-reset
title: Checkout Service Staging 503 During Automated DB Reset
service_name: checkout-service
environment: staging
severity: P3
tags:
  - 503
  - staging
  - connection-pool
  - seed-reset
---

# Checkout Service Staging 503 During Automated DB Reset

## Symptoms & Alert Triggers

- Staging synthetic probes report transient HTTP `503` responses on `POST /api/v2/checkout`.
- Staging logs show `ERR_DB_POOL_EXHAUSTED` and `terminating connection due to administrator command`.
- Triggered only in `staging` environment during nightly QA data refresh windows.

## Diagnostic Checks

1. Confirm the alert `environment` metadata is `staging`—do **not** apply production feature flag rollbacks for staging seed resets.
2. Run `query_logs` for `checkout-service` to check if `nightly-db-refresh` job ran within the last 15 minutes.
3. Run `get_recent_deploys` to verify whether a schema migration is actively holding an `ACCESS EXCLUSIVE` lock.

## Common Root Causes

- Ephemeral staging database connection drops caused by nightly `TRUNCATE ... CASCADE` and seed script execution.
- Parallel Playwright E2E test suites saturating the smaller staging Postgres pool (`max_connections: 5`).

## Remediation Procedure

1. **Do Not Roll Back Production Flags:** Wait 3 minutes for the staging seed job to release locks and recycle idle connections.
2. **Track Persistent Failures:** If 503s persist longer than 10 minutes after the seed window, call `create_github_issue` with severity `P3` to inspect hung QA test runners.

## Post-Mitigation Verification

- Confirm staging health endpoint returns `200 OK` and connection counts normalize.
