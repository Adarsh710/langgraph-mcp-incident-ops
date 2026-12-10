import {
  CreateGithubIssueInputSchema,
  CreateGithubIssueOutputSchema,
  RollbackFeatureFlagInputSchema,
  RollbackFeatureFlagOutputSchema,
} from '@incident-ops/shared-schemas';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { auditLogs, featureFlags } from '../db/schema.js';

export function registerRemediationTools(server: McpServer) {
  rollbackFeatureFlagTool(server);
  createGithubIssueTool(server);
}

function rollbackFeatureFlagTool(server: McpServer) {
  server.registerTool(
    'rollback_feature_flag',
    {
      description: 'Rollback a feature flag to its previous state',
      inputSchema: RollbackFeatureFlagInputSchema,
      outputSchema: RollbackFeatureFlagOutputSchema,
    },
    async ({ flagName, serviceName, idempotencyKey, reason }) => {
      try {
        const [existingLog] = await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.idempotencyKey, idempotencyKey))
          .limit(1);
        if (existingLog) {
          const details = existingLog.details as {
            previousState?: boolean;
            newState?: boolean;
          } | null;
          return {
            structuredContent: {
              success: true,
              flagName,
              previousState: details?.previousState ?? true,
              newState: details?.newState ?? false,
              auditLogId: existingLog.id,
            },
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: true,
                  flagName,
                  previousState: details?.previousState ?? true,
                  newState: details?.newState ?? false,
                  auditLogId: existingLog.id,
                }),
              },
            ],
          };
        }

        const [featureFlag] = await db
          .select()
          .from(featureFlags)
          .where(and(eq(featureFlags.name, flagName), eq(featureFlags.serviceName, serviceName)))
          .limit(1);

        if (!featureFlag) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  message: 'Feature flag not found.',
                }),
              },
            ],
          };
        }

        const auditRecord = await db.transaction(async (tx) => {
          await tx
            .update(featureFlags)
            .set({
              enabled: false,
              updatedBy: 'agent:langgraph-remediation',
              rolloutPercentage: 0,
              updatedAt: new Date(),
            })
            .where(and(eq(featureFlags.name, flagName), eq(featureFlags.serviceName, serviceName)));

          const [createdAuditLog] = await tx
            .insert(auditLogs)
            .values({
              action: 'ROLLBACK_FEATURE_FLAG',
              target: flagName,
              idempotencyKey,
              executedBy: 'agent:langgraph-remediation',
              details: {
                serviceName,
                reason,
                previousState: featureFlag.enabled,
                newState: false,
              },
            })
            .returning();

          if (!createdAuditLog) {
            throw new Error('Failed to create audit log for rollback action.');
          }

          return createdAuditLog;
        });

        if (!auditRecord) {
          throw new Error('Failed to create audit record for rollback action.');
        }

        return {
          structuredContent: {
            success: true,
            flagName,
            previousState: featureFlag.enabled,
            newState: false,
            auditLogId: auditRecord.id,
          },
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                success: true,
                flagName,
                previousState: featureFlag.enabled,
                newState: false,
                auditLogId: auditRecord.id,
              }),
            },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error:
                  error instanceof Error
                    ? error.message
                    : 'An error occurred while processing the request.',
              }),
            },
          ],
        };
      }
    },
  );
}

function createGithubIssueTool(server: McpServer) {
  server.registerTool(
    'create_github_issue',
    {
      description: 'Create a GitHub issue for a specific service',
      inputSchema: CreateGithubIssueInputSchema,
      outputSchema: CreateGithubIssueOutputSchema,
    },
    async ({ title, serviceName, body, severity, idempotencyKey }) => {
      try {
        const [existingLog] = await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.idempotencyKey, idempotencyKey))
          .limit(1);
        if (existingLog) {
          return {
            structuredContent: {
              status: String(existingLog.details?.status ?? 'OPEN'),
              issueUrl: String(existingLog.details?.issueUrl ?? ''),
              issueId: String(existingLog.details?.issueId ?? existingLog.target),
            },
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  status: String(existingLog.details?.status ?? 'OPEN'),
                  issueUrl: String(existingLog.details?.issueUrl ?? ''),
                  issueId: String(existingLog.details?.issueId ?? existingLog.target),
                }),
              },
            ],
          };
        }

        const auditRecord = await db.transaction(async (tx) => {
          const issueNumber = Math.floor(1000 + Math.random() * 9000);
          const issueId = `GH-${issueNumber}`;
          const issueUrl = `https://github.com/incident-ops/${serviceName}/issues/${issueNumber}`;
          const [createdAuditLog] = await tx
            .insert(auditLogs)
            .values({
              action: 'CREATE_GITHUB_ISSUE',
              target: title,
              idempotencyKey,
              executedBy: 'agent:langgraph-remediation',
              details: {
                serviceName,
                title,
                severity,
                issueUrl,
                issueId,
                status: 'OPEN',
                body,
              },
            })
            .returning();

          if (!createdAuditLog) {
            throw new Error('Failed to create audit log for GitHub issue creation.');
          }

          return { issueId, issueUrl, status: 'OPEN' };
        });

        return {
          structuredContent: {
            status: auditRecord.status,
            issueUrl: auditRecord.issueUrl,
            issueId: auditRecord.issueId,
          },
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                status: auditRecord.status,
                issueUrl: auditRecord.issueUrl,
                issueId: auditRecord.issueId,
              }),
            },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error:
                  error instanceof Error
                    ? error.message
                    : 'An error occurred while processing the request.',
              }),
            },
          ],
        };
      }
    },
  );
}
