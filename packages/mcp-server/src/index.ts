import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { server } from './server.js';

async function main() {
  console.error('🚀 Starting incident-ops MCP server on stdio transport...');

  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error('✅ MCP server connected and listening for JSON-RPC requests.');
}

main().catch((err) => {
  console.error('❌ Fatal error in MCP server:', err);
  process.exit(1);
});
