---
id: rb-checkout-apple-pay-webhook
title: Checkout Service Apple Pay Token Verification Failures
service_name: checkout-service
environment: production
severity: P2
tags:
  - apple-pay
  - 401
  - 422
  - feature-flag
---

# Checkout Service Apple Pay Token Verification Failures

## Symptoms & Alert Triggers

- Elevated HTTP `401` and `422` responses specifically on Apple Pay Express Checkout sessions.
- Logs emit `ERR_APPLE_PAY_SIGNATURE_INVALID` or `Merchant session validation rejected`.
- Overall checkout conversion drops while standard card payments remain healthy.

## Diagnostic Checks

1. Run `query_logs` for `checkout-service` with `level: ERROR` over the last 30 minutes to isolate `ERR_APPLE_PAY_SIGNATURE_INVALID`.
2. Run `get_recent_deploys` to verify whether merchant certificate paths or `apple_pay_direct` config changed recently.
3. Run `check_service_health` to confirm blast radius on overall `checkout-service` error rate.

## Common Root Causes

- `apple_pay_direct` flag enabled prematurely without production Apple Pay processing certificate rotation.
- Mismatched merchant domain verification payload after CDN header rewrite.

## Remediation Procedure

1. **Immediate Mitigation:** Call `rollback_feature_flag` for `apple_pay_direct` on `checkout-service` to hide the broken express button and route users to standard checkout.
2. **Escalation:** Call `create_github_issue` with severity `P2` assigned to Checkout Payments to rotate the merchant identity certificate.

## Post-Mitigation Verification

- Confirm `apple_pay_direct` is disabled in `feature_flags`.
- Confirm `ERR_APPLE_PAY_SIGNATURE_INVALID` stops appearing in `query_logs`.
