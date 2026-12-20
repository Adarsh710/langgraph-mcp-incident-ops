---
id: rb-inventory-deadlock-retry
title: Inventory Service Postgres Deadlock During Concurrent Stock Reservation
service_name: inventory-service
environment: production
severity: P2
tags:
  - postgres
  - deadlock
  - 40P01
  - concurrency
---

# Inventory Service Postgres Deadlock During Concurrent Stock Reservation

## Symptoms & Alert Triggers

- Multi-item cart reservations fail with HTTP `500` or `409 Conflict`.
- Logs report PostgreSQL error `40P01: deadlock detected` on `inventory_stock` row updates.
- Occurs during flash sales or promotional traffic bursts on overlapping SKUs.

## Diagnostic Checks

1. Run `check_service_health` for `inventory-service` to check whether `40P01` error rate crossed `DEGRADED` or `CRITICAL`.
2. Run `query_logs` with `level: ERROR` to confirm `40P01: deadlock detected` and check whether transaction retries were exhausted.
3. Run `get_recent_deploys` to check for changes in bulk reservation SQL ordering.

## Common Root Causes

- Concurrent transactions acquiring row-level `FOR UPDATE` locks on `inventory_stock` SKUs in unsorted cart order (Transaction A locks SKU-1 then SKU-2; Transaction B locks SKU-2 then SKU-1).

## Remediation Procedure

1. **Escalation & Hotfix:** Call `create_github_issue` with severity `P2` instructing Inventory Engineering to sort `sku_id` arrays lexicographically before `SELECT ... FOR UPDATE` and enable bounded exponential backoff retries on SQLSTATE `40P01`.

## Post-Mitigation Verification

- Confirm `40P01` unhandled error rate drops to zero under concurrent load and reservation success rate recovers above `99.5%`.
