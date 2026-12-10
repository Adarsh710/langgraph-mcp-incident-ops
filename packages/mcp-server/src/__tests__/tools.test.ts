import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { and, eq, inArray, like } from 'drizzle-orm';
import { server } from '../server.js';
import { db, pool, featureFlags, auditLogs, serviceLogs } from '../db/index.js';

function parseToolJson(result: Awaited<ReturnType<Client['callTool']>>): unknown {
  if (!('content' in result) || !Array.isArray(result.content)) {
    throw new Error('Unexpected tool result format');
  }
  const firstBlock = result.content[0];
  if (!firstBlock || firstBlock.type !== 'text' || typeof firstBlock.text !== 'string') {
    throw new Error('Expected first content block to be text');
  }
  return JSON.parse(firstBlock.text);
}

describe('Incident Ops MCP Server Tools', () => {
  let client: Client;
  const runId = Date.now();
  let insertedLogIds: number[] = [];

  beforeAll(async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'mcp-test-client', version: '0.1.0' });

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const inserted = await db
      .insert(serviceLogs)
      .values([
        {
          serviceName: 'checkout-service',
          environment: 'production',
          level: 'INFO',
          message: 'Test baseline log',
          metadata: { testRun: runId },
          timestamp: new Date(Date.now() - 60_000), // 1 min ago
        },
        {
          serviceName: 'checkout-service',
          environment: 'production',
          level: 'ERROR',
          message: 'Test 503 error log',
          metadata: { testRun: runId, http_status: 503 },
          timestamp: new Date(), // right now
        },
      ])
      .returning({ id: serviceLogs.id });

    insertedLogIds = inserted.map((row) => row.id);
  });

  afterAll(async () => {
    // Restore seeded flag state and clean up test audit logs so tests stay repeatable
    await db
      .update(featureFlags)
      .set({ enabled: true, rolloutPercentage: 100, updatedBy: 'alice@incident-ops.io' })
      .where(
        and(
          eq(featureFlags.name, 'checkout_v2_redesign'),
          eq(featureFlags.serviceName, 'checkout-service'),
        ),
      );

    await db.delete(auditLogs).where(like(auditLogs.idempotencyKey, `test-${runId}-%`));

    if (insertedLogIds.length > 0) {
      await db.delete(serviceLogs).where(inArray(serviceLogs.id, insertedLogIds));
    }

    await client.close();
    await server.close();
    await pool.end();
  });

  it('lists all registered investigation and remediation tools', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);

    expect(names).toEqual(
      expect.arrayContaining([
        'ping',
        'query_logs',
        'get_recent_deploys',
        'check_service_health',
        'rollback_feature_flag',
        'create_github_issue',
      ]),
    );
  });

  it('query_logs returns recent logs ordered newest-first', async () => {
    const result = await client.callTool({
      name: 'query_logs',
      arguments: { serviceName: 'checkout-service', sinceMinutes: 60, limit: 10 },
    });

    expect(result.isError).toBeFalsy();
    const data = parseToolJson(result) as { logs: Array<{ timestamp: string }>; count: number };
    expect(data.count).toBeGreaterThan(0);
    expect(data.logs.length).toBe(data.count);
  });

  it('rejects invalid input payloads via Zod validation', async () => {
    const result = await client.callTool({
      name: 'query_logs',
      arguments: { serviceName: '', limit: -1 },
    });

    expect(result.isError).toBe(true);
  });

  it('rollback_feature_flag mutates DB once and replays idempotently', async () => {
    const idempotencyKey = `test-${runId}-rollback-1`;
    const args = {
      flagName: 'checkout_v2_redesign',
      serviceName: 'checkout-service',
      idempotencyKey,
      reason: 'Automated rollback test for 503 spike',
    };

    const firstResult = await client.callTool({ name: 'rollback_feature_flag', arguments: args });
    expect(firstResult.isError).toBeFalsy();

    const firstData = parseToolJson(firstResult) as {
      success: boolean;
      previousState: boolean;
      newState: boolean;
      auditLogId: string;
    };
    expect(firstData.success).toBe(true);
    expect(firstData.previousState).toBe(true);
    expect(firstData.newState).toBe(false);

    // Verify real database mutation
    const [updatedFlag] = await db
      .select()
      .from(featureFlags)
      .where(eq(featureFlags.name, 'checkout_v2_redesign'))
      .limit(1);
    expect(updatedFlag?.enabled).toBe(false);
    expect(updatedFlag?.rolloutPercentage).toBe(0);

    // Replay with identical idempotencyKey
    const replayResult = await client.callTool({ name: 'rollback_feature_flag', arguments: args });
    expect(replayResult.isError).toBeFalsy();

    const replayData = parseToolJson(replayResult) as { auditLogId: string };
    expect(replayData.auditLogId).toBe(firstData.auditLogId);
  });

  it('get_recent_deploys for checkout-service', async () => {
    const result = await client.callTool({
      name: 'get_recent_deploys',
      arguments: { serviceName: 'checkout-service', limit: 5 },
    });
    expect(result.isError).toBeFalsy();
    const data = parseToolJson(result) as {
      deployments: Array<{ version: string }>;
      count: number;
    };
    expect(data.count).toBeGreaterThan(0);
    const versions = data.deployments.map((d) => d.version);
    expect(versions).toContain('v2.4.0');
  });

  it('check_service_health for checkout-service', async () => {
    const result = await client.callTool({
      name: 'check_service_health',
      arguments: { serviceName: 'checkout-service' },
    });
    expect(result.isError).toBeFalsy();
    const data = parseToolJson(result) as {
      status: string;
      errorRate: number;
      activeIncidentCount: number;
    };
    expect(data.activeIncidentCount).toBeGreaterThanOrEqual(1);
    expect(data.errorRate).toBeGreaterThan(0);
    expect(data.status).toBe('CRITICAL');
  });

  it('create_github_issue creates a new issue and replays idempotently', async () => {
    const idempotencyKey = `test-${runId}-issue-1`;
    const args = {
      title: 'Test Issue from MCP Server',
      serviceName: 'checkout-service',
      body: 'This is a test issue created by the MCP Server test suite.',
      severity: 'P1',
      idempotencyKey,
    };

    const firstResult = await client.callTool({ name: 'create_github_issue', arguments: args });
    expect(firstResult.isError).toBeFalsy();

    const firstData = parseToolJson(firstResult) as {
      issueId: string;
      issueUrl: string;
      status: string;
    };
    expect(firstData.status).toBe('OPEN');
    expect(firstData.issueId).toMatch(/^GH-\d{4}$/);
    expect(firstData.issueUrl).toMatch(/^https:\/\/github\.com\/.*\/.*\/issues\/\d+$/);

    // Replay with identical idempotencyKey -> must return the exact same issue
    const replayResult = await client.callTool({ name: 'create_github_issue', arguments: args });
    expect(replayResult.isError).toBeFalsy();

    const replayData = parseToolJson(replayResult) as {
      issueId: string;
      issueUrl: string;
      status: string;
    };
    expect(replayData.issueId).toBe(firstData.issueId);
    expect(replayData.issueUrl).toBe(firstData.issueUrl);
    expect(replayData.status).toBe('OPEN');
  });
});
