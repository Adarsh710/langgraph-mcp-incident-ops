---
id: rb-auth-jwt-jwks-mismatch
title: Auth Service JWT Signing Key & JWKS Mismatch
service_name: auth-service
environment: production
severity: P1
tags:
  - 401
  - jwt
  - jwks
  - key-rotation
---

# Auth Service JWT Signing Key & JWKS Mismatch

## Symptoms & Alert Triggers

- Widespread HTTP `401 Unauthorized` across authenticated microservices (`checkout-service`, `api-gateway`).
- Logs emit `ERR_JWT_KID_NOT_FOUND` and `JWKS cache does not contain key id`.
- Error spikes immediately following a scheduled signing key rotation or auth deploy.

## Diagnostic Checks

1. Run `check_service_health` for `auth-service` to assess current `errorRate`.
2. Run `query_logs` with `level: ERROR` for `ERR_JWT_KID_NOT_FOUND` and check which `kid` header is failing validation.
3. Run `get_recent_deploys` on `auth-service` to correlate with key rotation rollouts.

## Common Root Causes

- New primary JWT signing key activated before downstream services' 15-minute JWKS cache refreshed.
- Old public key pruned from `/.well-known/jwks.json` prematurely while active tokens still carried the previous `kid`.

## Remediation Procedure

1. **Immediate Mitigation:** Call `create_github_issue` with severity `P1` to re-publish the previous public key into `/.well-known/jwks.json` alongside the new key and flush gateway JWKS caches.
2. **Rollback:** If a recent `auth-service` deployment altered key rotation timing, coordinate rollback of that release.

## Post-Mitigation Verification

- Verify `/.well-known/jwks.json` serves both active and prior `kid` entries.
- Confirm `ERR_JWT_KID_NOT_FOUND` drops to zero in `query_logs`.
