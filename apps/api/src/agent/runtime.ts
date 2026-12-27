import { Client } from '@modelcontextprotocol/sdk/client';
import { pool } from '../db/index.js';
import { createChatModel } from '../llm/factory.js';
import { createMcpClient } from '../mcp/client.js';
import { retrieveRunbooks } from '../rag/retriever.js';
import { initCheckpointer } from './checkpointer.js';
import { buildIncidentGraph } from './graph.js';
import { createInvestigationTools, createRemediationExecutor } from './tools.js';

export async function initAgentRuntime() {
  let mcpClient: Client | undefined;
  function ts(): string {
    return new Date().toISOString().slice(11, 19);
  }

  function log(message: string, extra?: unknown): void {
    if (extra !== undefined) {
      console.log(`[${ts()}] [cli] ${message}`, extra);
    } else {
      console.log(`[${ts()}] [cli] ${message}`);
    }
  }

  try {
    log('Connecting to MCP server...');
    mcpClient = await createMcpClient();
    log('MCP client connected.');

    const tools = createInvestigationTools(mcpClient);
    const executeRemediation = createRemediationExecutor(mcpClient);
    const chatModel = createChatModel();

    log('Initializing Postgres checkpointer...');
    const checkpointer = await initCheckpointer(pool);
    log('Checkpointer ready.');

    const graph = buildIncidentGraph(
      { chatModel, tools, retrieveRunbooks, executeRemediation },
      checkpointer,
    );
    return { graph, close: async () => mcpClient?.close() };
  } catch (err) {
    await mcpClient?.close();
    log('Shutdown complete.', err);
    throw err;
  }
}
