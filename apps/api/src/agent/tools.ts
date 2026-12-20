import {
  CheckServiceHealthInputSchema,
  CreateGithubIssueInputSchema,
  GetRecentDeploysInputSchema,
  QueryLogsInputSchema,
  RollbackFeatureFlagInputSchema,
  type ProposedAction,
} from '@incident-ops/shared-schemas';
import { tool, type StructuredToolInterface } from '@langchain/core/tools';
import { Client } from '@modelcontextprotocol/sdk/client';
import { callMcpTool } from '../mcp/client.js';

async function invokeMcpTool(
  mcpClient: Client,
  toolName: string,
  input: Record<string, unknown>,
): Promise<string> {
  const result = await callMcpTool(mcpClient, toolName, input);
  return JSON.stringify(result);
}

/**
 * Wraps the read-only MCP investigation tools as LangChain StructuredTools.
 */
export function createInvestigationTools(mcpClient: Client): StructuredToolInterface[] {
  return [
    tool((input) => invokeMcpTool(mcpClient, 'query_logs', input), {
      name: 'query_logs',
      description:
        'Query recent operational logs for a service. Use this to inspect ERROR/WARN messages, stack traces, and error patterns.',
      schema: QueryLogsInputSchema,
    }),
    tool((input) => invokeMcpTool(mcpClient, 'get_recent_deploys', input), {
      name: 'get_recent_deploys',
      description:
        'List recent deployments for a service. Use this to check if a recent release, config change, or commit correlates with the incident.',
      schema: GetRecentDeploysInputSchema,
    }),
    tool((input) => invokeMcpTool(mcpClient, 'check_service_health', input), {
      name: 'check_service_health',
      description:
        'Check current health status, error rate, and active incident count for a service.',
      schema: CheckServiceHealthInputSchema,
    }),
  ];
}

export function createRemediationExecutor(mcpClient: Client) {
  return async function executeRemediation(
    toolName: ProposedAction['toolName'],
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    let validatedArgs: Record<string, unknown>;

    switch (toolName) {
      case 'rollback_feature_flag':
        validatedArgs = RollbackFeatureFlagInputSchema.parse(args);
        break;
      case 'create_github_issue':
        validatedArgs = CreateGithubIssueInputSchema.parse(args);
        break;
      default: {
        const exhaustiveCheck: never = toolName;
        throw new Error(`Unsupported remediation tool: ${exhaustiveCheck}`);
      }
    }

    const result = await callMcpTool(mcpClient, toolName, validatedArgs);
    return result as Record<string, unknown>;
  };
}
