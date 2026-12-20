---
id: rb-order-kafka-consumer-lag
title: Order Processor Kafka Consumer Group Lag Spike
service_name: order-processor
environment: production
severity: P2
tags:
  - kafka
  - consumer-lag
  - throughput
---

# Order Processor Kafka Consumer Group Lag Spike

## Symptoms & Alert Triggers

- Consumer group `orders-fulfillment-cg` lag exceeds `50,000` messages on topic `orders.confirmed`.
- Order confirmation emails and warehouse dispatch events are delayed by more than 10 minutes.
- Logs emit `WARN` messages: `Kafka poll interval exceeded` and `Consumer group rebalance triggered`.

## Diagnostic Checks

1. Run `check_service_health` for `order-processor` to inspect error rates and active incidents.
2. Run `query_logs` for `order-processor` to distinguish between rebalance storms (`Consumer group rebalance triggered`) and downstream DB slowdowns.
3. Run `get_recent_deploys` to check if batch concurrency or `max.poll.records` changed recently.

## Common Root Causes

- Slow synchronous PDF invoice generation inside the Kafka consumer loop exceeding `max.poll.interval.ms` and causing constant rebalances.
- Poison-pill message retrying infinitely without dead-letter routing.

## Remediation Procedure

1. **Mitigate & Scale:** Call `create_github_issue` with severity `P2` to scale `order-processor` replicas up to partition count and tune `max.poll.records` down to avoid rebalance loops.
2. **Dead-Letter Isolation:** Route poison-pill offsets causing repeated panics to `orders.confirmed.dlq`.

## Post-Mitigation Verification

- Confirm consumer group stabilizes without rebalances and lag trends downward consistently.
