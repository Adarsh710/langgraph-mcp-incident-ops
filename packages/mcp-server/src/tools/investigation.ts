import {
  CheckServiceHealthInputSchema,
  CheckServiceHealthOutputSchema,
  GetRecentDeploysInputSchema,
  GetRecentDeploysOutputSchema,
  QueryLogsInputSchema,
  QueryLogsOutputSchema,
} from '@incident-ops/shared-schemas';
import { db } from '../db/index.js';
import { serviceLogs, deployments, incidents } from '../db/schema.js';
import { eq, and, gte, desc, count, inArray, sql } from 'drizzle-orm';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerInvestigationTools(server: McpServer) {
  queryLogsTool(server);
  getRecentDeploysTool(server);
  checkServiceHealthTool(server);
}

function queryLogsTool(server: McpServer) {
  server.registerTool(
    'query_logs',
    {
      description: 'Query logs for a specific service',
      inputSchema: QueryLogsInputSchema,
      outputSchema: QueryLogsOutputSchema,
    },
    async ({ serviceName, level, sinceMinutes, limit }) => {
      // Calculate cutoff Date object
      const cutoffTime = new Date(Date.now() - sinceMinutes * 60 * 1000);

      const conditions = [
        eq(serviceLogs.serviceName, serviceName),
        gte(serviceLogs.timestamp, cutoffTime),
      ];

      // Only filter by level if provided
      if (level) {
        conditions.push(eq(serviceLogs.level, level));
      }

      try {
        const logs = await db
          .select()
          .from(serviceLogs)
          .where(and(...conditions))
          .orderBy(desc(serviceLogs.timestamp))
          .limit(limit);

        const structuredLogs = logs.map((log) => ({
          ...log,
          timestamp: log.timestamp.toISOString(),
        }));
        return {
          structuredContent: {
            logs: structuredLogs,
            count: logs.length,
          },
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                logs: structuredLogs,
                count: logs.length,
              }),
            },
          ],
        };
      } catch (error) {
        console.error('Error executing query_logs:', error);
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: error instanceof Error ? error.message : 'Failed to query logs',
              }),
            },
          ],
        };
      }
    },
  );
}

function getRecentDeploysTool(server: McpServer) {
  server.registerTool(
    'get_recent_deploys',
    {
      description: 'Get recent deployments for a specific service',
      inputSchema: GetRecentDeploysInputSchema,
      outputSchema: GetRecentDeploysOutputSchema,
    },
    async ({ serviceName, limit }) => {
      try {
        const deploymentLogs = await db
          .select()
          .from(deployments)
          .where(eq(deployments.serviceName, serviceName))
          .orderBy(desc(deployments.deployedAt))
          .limit(limit);

        const structuredDeployments = deploymentLogs.map((deploy) => ({
          ...deploy,
          deployedAt: deploy.deployedAt.toISOString(),
        }));
        return {
          structuredContent: {
            deployments: structuredDeployments,
            count: deploymentLogs.length,
          },
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                deployments: structuredDeployments,
                count: deploymentLogs.length,
              }),
            },
          ],
        };
      } catch (error) {
        console.error('Error executing get_recent_deploys:', error);
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: error instanceof Error ? error.message : 'Failed to get recent deploys',
              }),
            },
          ],
        };
      }
    },
  );
}

function checkServiceHealthTool(server: McpServer) {
  server.registerTool(
    'check_service_health',
    {
      description: 'Check the health of a specific service based on logs and deployments',
      inputSchema: CheckServiceHealthInputSchema,
      outputSchema: CheckServiceHealthOutputSchema,
    },
    async ({ serviceName }) => {
      try {
        const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);

        // 1. Optimized SQL Aggregation: compute total and error counts in 1 query with 0 row transfer!
        const [logStats] = await db
          .select({
            totalLogs: count(),
            errorLogs: sql<number>`count(*) filter (where ${serviceLogs.level} in ('ERROR',
              'FATAL'))`.mapWith(Number),
          })
          .from(serviceLogs)
          .where(
            and(
              eq(serviceLogs.serviceName, serviceName),
              gte(serviceLogs.timestamp, fifteenMinsAgo),
            ),
          );

        const total = logStats?.totalLogs ?? 0;
        const errors = logStats?.errorLogs ?? 0;
        const errorRate = total > 0 ? Number((errors / total).toFixed(4)) : 0;

        // 2. Query real active incidents for this service
        const [activeIncidents] = await db
          .select({ activeCount: count() })
          .from(incidents)
          .where(
            and(
              eq(incidents.serviceName, serviceName),
              inArray(incidents.status, ['TRIGGERED', 'INVESTIGATING']),
            ),
          );

        const activeIncidentCount = activeIncidents?.activeCount ?? 0;

        // 3. Determine Health Status
        let status: 'HEALTHY' | 'DEGRADED' | 'CRITICAL';
        if (activeIncidentCount > 0 || errorRate >= 0.1) {
          status = 'CRITICAL';
        } else if (errorRate >= 0.01) {
          status = 'DEGRADED';
        } else {
          status = 'HEALTHY';
        }

        return {
          structuredContent: {
            serviceName,
            status,
            errorRate,
            activeIncidentCount,
          },
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                serviceName,
                status,
                errorRate,
                activeIncidentCount,
              }),
            },
          ],
        };
      } catch (error) {
        console.error('Error executing check_service_health:', error);
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: error instanceof Error ? error.message : 'Failed to check service health',
              }),
            },
          ],
        };
      }
    },
  );
}
