---
id: rb-payment-staging-tls-rotation
title: Payment Gateway Staging Sandbox TLS Certificate Expiry
service_name: payment-gateway
environment: staging
severity: P3
tags:
  - tls
  - staging
  - certificate
---

# Payment Gateway Staging Sandbox TLS Certificate Expiry

## Symptoms & Alert Triggers

- Staging webhook deliveries fail with `ERR_TLS_CERT_ALTNAME_INVALID` or `certificate has expired`.
- Only `staging` integration tests against the mock PSP sandbox are affected.

## Diagnostic Checks

1. Verify `environment` is `staging` before taking action.
2. Run `query_logs` for `payment-gateway` to confirm failures occur strictly on `sandbox.psp.internal` endpoints.
3. Run `get_recent_deploys` to verify no staging environment variables were overwritten.

## Common Root Causes

- Automated cert-manager renewal in staging failed due to an expired ACME DNS-01 token.

## Remediation Procedure

1. **No Production Mutation:** Do not alter production payment routing or flags.
2. **Track Certificate Renewal:** Call `create_github_issue` with severity `P3` assigned to Platform Infra to renew the staging ingress TLS secret.

## Post-Mitigation Verification

- Confirm TLS handshake succeeds on `sandbox.psp.internal` and staging integration checks pass.
