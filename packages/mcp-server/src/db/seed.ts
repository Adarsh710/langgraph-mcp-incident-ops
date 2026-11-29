import { db, pool } from './index.js';
import { incidents, serviceLogs, deployments, featureFlags, auditLogs } from './schema.js';

async function seed() {
  console.log('🌱 Starting database seed...');

  const now = Date.now();
  const minutesAgo = (mins: number) => new Date(now - mins * 60 * 1000);

  // 1. Clean existing mock data (in reverse dependency order)
  console.log('🧹 Cleaning existing operational data...');
  await db.delete(auditLogs);
  await db.delete(serviceLogs);
  await db.delete(deployments);
  await db.delete(featureFlags);
  await db.delete(incidents);

  // 2. Insert Active Incident
  console.log('🚨 Seeding active incident...');
  const [incident] = await db
    .insert(incidents)
    .values([
      {
        title: 'Checkout API High 503 Spike & Connection Pool Exhaustion',
        serviceName: 'checkout-service',
        severity: 'P1',
        status: 'TRIGGERED',
        createdAt: minutesAgo(8),
        updatedAt: minutesAgo(8),
      },
    ])
    .returning();

  console.log(`Created incident: ${incident?.id} (${incident?.title})`);

  // 3. Insert Deployments
  console.log('🚀 Seeding deployments...');
  await db.insert(deployments).values([
    {
      serviceName: 'checkout-service',
      version: 'v2.3.9',
      commitSha: 'a1b2c3d4e5f67890123456789abcdef012345678',
      deployedBy: 'ci-pipeline@incident-ops.io',
      status: 'SUCCESS',
      deployedAt: minutesAgo(120), // 2 hours ago
    },
    {
      serviceName: 'checkout-service',
      version: 'v2.4.0',
      commitSha: 'f9e8d7c6b5a43210987654321fedcba098765432',
      deployedBy: 'alice@incident-ops.io',
      status: 'SUCCESS',
      deployedAt: minutesAgo(20), // 20 mins ago
    },
    {
      serviceName: 'payment-gateway',
      version: 'v1.12.0',
      commitSha: '5566778899aabbccddeeff001122334455667788',
      deployedBy: 'bob@incident-ops.io',
      status: 'SUCCESS',
      deployedAt: minutesAgo(60),
    },
  ]);

  // 4. Insert Feature Flags
  console.log('🚩 Seeding feature flags...');
  await db.insert(featureFlags).values([
    {
      name: 'checkout_v2_redesign',
      serviceName: 'checkout-service',
      enabled: true,
      rolloutPercentage: 100,
      updatedAt: minutesAgo(15), // Enabled 15 mins ago (Root cause!)
      updatedBy: 'alice@incident-ops.io',
    },
    {
      name: 'cart_redis_cache',
      serviceName: 'checkout-service',
      enabled: true,
      rolloutPercentage: 100,
      updatedAt: minutesAgo(300),
      updatedBy: 'system',
    },
    {
      name: 'apple_pay_direct',
      serviceName: 'checkout-service',
      enabled: false,
      rolloutPercentage: 0,
      updatedAt: minutesAgo(500),
      updatedBy: 'system',
    },
  ]);

  // 5. Insert Chronological Service Logs
  console.log('📜 Seeding service logs...');
  await db.insert(serviceLogs).values([
    // Baseline healthy traffic (25 mins ago)
    {
      serviceName: 'checkout-service',
      environment: 'production',
      level: 'INFO',
      message: 'HTTP 200 POST /api/v1/checkout - processing payment',
      metadata: { http_status: 200, latency_ms: 45, user_id: 'usr_101' },
      timestamp: minutesAgo(25),
    },
    {
      serviceName: 'checkout-service',
      environment: 'production',
      level: 'INFO',
      message: 'Order confirmation email dispatched',
      metadata: { order_id: 'ord_9081', provider: 'sendgrid' },
      timestamp: minutesAgo(22),
    },

    // Deployment event (20 mins ago)
    {
      serviceName: 'checkout-service',
      environment: 'production',
      level: 'INFO',
      message: 'Container starting with release tag v2.4.0',
      metadata: { node_env: 'production', pod_name: 'checkout-pod-774f' },
      timestamp: minutesAgo(20),
    },

    // Feature flag toggle (15 mins ago)
    {
      serviceName: 'checkout-service',
      environment: 'production',
      level: 'INFO',
      message: 'Feature flag evaluation: checkout_v2_redesign resolved to true',
      metadata: { flag_name: 'checkout_v2_redesign', rollout: 100 },
      timestamp: minutesAgo(15),
    },

    // Warning signs begin (12 mins ago)
    {
      serviceName: 'checkout-service',
      environment: 'production',
      level: 'WARN',
      message: 'Database query pool utilization above threshold: 85% active connections',
      metadata: { active_connections: 17, max_connections: 20 },
      timestamp: minutesAgo(12),
    },

    // Severe errors spike (10 mins to 2 mins ago)
    {
      serviceName: 'checkout-service',
      environment: 'production',
      level: 'ERROR',
      message: 'DB pool connection acquisition timeout after 5000ms',
      metadata: {
        error_code: 'ERR_DB_POOL_EXHAUSTED',
        query: 'SELECT * FROM orders JOIN cart_v2 ...',
        active_connections: 20,
      },
      timestamp: minutesAgo(10),
    },
    {
      serviceName: 'checkout-service',
      environment: 'production',
      level: 'ERROR',
      message: 'HTTP 503 POST /api/v2/checkout - Service Unavailable: failed to acquire DB client',
      metadata: { http_status: 503, latency_ms: 5012, error: 'Database unavailable' },
      timestamp: minutesAgo(8),
    },
    {
      serviceName: 'checkout-service',
      environment: 'production',
      level: 'ERROR',
      message: 'HTTP 503 POST /api/v2/checkout - Service Unavailable: upstream timeout',
      metadata: { http_status: 503, latency_ms: 5004, error: 'Database unavailable' },
      timestamp: minutesAgo(5),
    },
    {
      serviceName: 'checkout-service',
      environment: 'production',
      level: 'ERROR',
      message: 'Critical error rate threshold breached: 42% failure rate over 5m window',
      metadata: { metric: 'http_server_requests_5xx', threshold: 0.05, current_value: 0.42 },
      timestamp: minutesAgo(2),
    },
  ]);

  console.log('✅ Database seeded successfully with realistic incident scenario!');
}

seed()
  .catch((err) => {
    console.error('❌ Error seeding database:', err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
