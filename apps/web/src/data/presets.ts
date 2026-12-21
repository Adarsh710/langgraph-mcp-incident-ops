import { type AlertPayload } from '@incident-ops/shared-schemas';

export interface IncidentPreset {
  id: string;
  label: string;
  alert: AlertPayload;
}

export const INCIDENT_PRESETS: IncidentPreset[] = [
  {
    id: 'checkout-503-spike',
    label: 'Checkout API 503 Spike',
    alert: {
      serviceName: 'checkout-service',
      severity: 'P1',
      title: 'Checkout API 503 spike',
      description: 'High rate of HTTP 503 ERR_DB_POOL_EXHAUSTED on POST /api/v2/checkout',
      metricDetails: {
        error_rate: 0.42,
        p99_latency_ms: 5800,
      },
    },
  },
  {
    id: 'payment-db-pool',
    label: 'Payment DB Pool Exhaustion',
    alert: {
      serviceName: 'payment-gateway',
      severity: 'P1',
      title: 'Payment Gateway DB pool exhausted',
      description:
        'HTTP 503 on /v1/charges and /v1/refunds with ERR_DB_POOL_EXHAUSTED and lock timeout on ledger_entries',
      metricDetails: {
        error_rate: 0.18,
        lock_wait_ms: 4900,
      },
    },
  },
  {
    id: 'auth-redis-oom',
    label: 'Auth Redis Session OOM',
    alert: {
      serviceName: 'auth-service',
      severity: 'P2',
      title: 'Auth Redis session OOM evictions',
      description:
        'Login and token refresh returning HTTP 500 with OOM command not allowed when used memory > maxmemory',
      metricDetails: {
        error_rate: 0.11,
        redis_memory_pct: 99.4,
      },
    },
  },
];
