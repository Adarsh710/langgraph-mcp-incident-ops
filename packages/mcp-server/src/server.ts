import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { db } from './db/index.js';
import { incidents } from './db/schema.js';
import { registerInvestigationTools } from './tools/investigation.js';
import { registerRemediationTools } from './tools/remediation.js';

// 1. Initialize the MCP Server with metadata
export const server = new McpServer({
  name: 'incident-ops-mcp-server',
  version: '0.1.0',
});

// 2. Register tools
registerInvestigationTools(server);
registerRemediationTools(server);

// 3. Register a baseline healthcheck tool to verify client-server connectivity
server.registerTool(
  'ping',
  {
    description: 'Healthcheck tool to verify MCP server and database connectivity',
    inputSchema: {
      message: z.string().optional().describe('Optional echo message'),
    },
  },
  async ({ message }) => {
    try {
      // Quick DB sanity check
      const [incidentCount] = await db.select().from(incidents).limit(1);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'ok',
              echo: message ?? 'pong',
              dbConnected: true,
              sampleIncidentId: incidentCount?.id ?? null,
              timestamp: new Date().toISOString(),
            }),
          },
        ],
      };
    } catch (error) {
      console.error('Database connection error during ping:', error);
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'error',
              message: error instanceof Error ? error.message : 'Unknown database error',
            }),
          },
        ],
      };
    }
  },
);
