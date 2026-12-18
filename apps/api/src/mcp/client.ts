import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../../..');

/**
 * Spawns the local MCP server over stdio and returns a connected MCP Client.
 */
export async function createMcpClient(): Promise<Client> {
  const tsxCliPath = path.resolve(REPO_ROOT, 'node_modules/tsx/dist/cli.mjs');
  const serverEntryPath = path.resolve(REPO_ROOT, 'packages/mcp-server/src/index.ts');

  if (!fs.existsSync(tsxCliPath)) {
    throw new Error(`Unable to locate tsx CLI at: ${tsxCliPath}`);
  }
  if (!fs.existsSync(serverEntryPath)) {
    throw new Error(`Unable to locate MCP server entry point at: ${serverEntryPath}`);
  }

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [tsxCliPath, serverEntryPath],
  });

  const client = new Client(
    {
      name: 'incident-ops-api-client',
      version: '1.0.0',
    },
    {
      capabilities: {},
    },
  );

  await client.connect(transport);

  return client;
}

/**
 * Calls an MCP tool by name and throws if the MCP server returns an error result.
 */
export async function callMcpTool(
  client: Client,
  toolName: string,
  input: Record<string, unknown>,
) {
  const result = await client.callTool({ name: toolName, arguments: input });
  if (result.isError) {
    throw new Error(`MCP tool "${toolName}" failed: ${JSON.stringify(result.content)}`);
  }
  return result;
}
