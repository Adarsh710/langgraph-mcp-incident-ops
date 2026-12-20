---
id: rb-auth-redis-session-oom
title: Auth Service Redis Session Store OOM Eviction Loop
service_name: auth-service
environment: production
severity: P2
tags:
  - redis
  - oom
  - sessions
  - 500
---

# Auth Service Redis Session Store OOM Eviction Loop

## Symptoms & Alert Triggers

- Login and token refresh endpoints return HTTP `500 Internal Server Error` or unexpected logouts.
- Logs report `OOM command not allowed when used memory > 'maxmemory'` from the session Redis cluster.
- Active session count or average session payload size spiked abruptly.

## Diagnostic Checks

1. Run `check_service_health` for `auth-service` to determine severity (`DEGRADED` vs `CRITICAL`).
2. Run `query_logs` with `level: ERROR` looking for `OOM command not allowed` or `WRONGTYPE` session writes.
3. Run `get_recent_deploys` to inspect whether extra claims/metadata were added to session blobs.

## Common Root Causes

- Missing TTL on ephemeral OAuth state keys filling Redis `maxmemory` (`noeviction` policy).
- Recent release storing unbounded permission arrays inside Redis session hashes.

## Remediation Procedure

1. **Immediate Escalation:** Call `create_github_issue` with severity `P2` to purge orphaned keys lacking TTLs (`oauth:state:*`) and temporarily raise Redis `maxmemory` ceiling.
2. **Code Fix:** Trim oversized session claims if correlated with a recent deploy.

## Post-Mitigation Verification

- Confirm Redis memory usage falls below `75%` of `maxmemory` and login `500` errors stop in `query_logs`.
