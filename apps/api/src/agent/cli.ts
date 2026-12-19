import { randomUUID } from 'node:crypto';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { type AlertPayload, type HumanDecision } from '@incident-ops/shared-schemas';
import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { Command } from '@langchain/langgraph';
import { type Client } from '@modelcontextprotocol/sdk/client';
import { pool } from '../db/index.js';
import { createChatModel } from '../llm/factory.js';
import { createMcpClient } from '../mcp/client.js';
import { retrieveRunbooks } from '../rag/retriever.js';
import { initCheckpointer } from './checkpointer.js';
import { buildIncidentGraph } from './graph.js';
import { createInvestigationTools, createRemediationExecutor } from './tools.js';

type IncidentGraph = ReturnType<typeof buildIncidentGraph>;

const STEP_TIMEOUT_MS = 45_000;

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

const traceCallbacks = BaseCallbackHandler.fromMethods({
  handleChatModelStart: (_llm, messages, runId) => {
    log(`LLM request started (runId=${runId.slice(0, 8)}, messages=${messages.length})`);
  },
  handleLLMEnd: (_output, runId) => {
    log(`LLM response received (runId=${runId.slice(0, 8)})`);
  },
  handleLLMError: (err, runId) => {
    const msg = err instanceof Error ? err.message : String(err);
    log(`LLM error (runId=${runId.slice(0, 8)}): ${msg}`);
  },
  handleToolStart: (_tool, input, runId) => {
    log(`Tool started (runId=${runId.slice(0, 8)})`, input);
  },
  handleToolEnd: (_output, runId) => {
    log(`Tool completed (runId=${runId.slice(0, 8)})`);
  },
  handleToolError: (err, runId) => {
    const msg = err instanceof Error ? err.message : String(err);
    log(`Tool error (runId=${runId.slice(0, 8)}): ${msg}`);
  },
});

async function runWithLogs(
  graph: IncidentGraph,
  input: Parameters<IncidentGraph['stream']>[0],
  config: { configurable: { thread_id: string } },
) {
  const stream = await graph.stream(input, {
    ...config,
    streamMode: ['updates', 'debug'],
    callbacks: [traceCallbacks],
    signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
  });

  for await (const [mode, payload] of stream) {
    if (mode === 'debug' && payload && typeof payload === 'object') {
      const eventType = 'type' in payload ? String(payload.type) : 'unknown';
      const inner =
        'payload' in payload && payload.payload && typeof payload.payload === 'object'
          ? (payload.payload as Record<string, unknown>)
          : undefined;
      const name = inner && typeof inner['name'] === 'string' ? inner['name'] : undefined;

      if (eventType === 'task' && name) {
        log(`Node started: ${name}`);
      } else if (eventType === 'checkpoint') {
        log('Checkpoint saved to Postgres.');
      }
      continue;
    }

    if (mode === 'updates' && payload && typeof payload === 'object') {
      for (const [nodeName, update] of Object.entries(payload)) {
        if (nodeName === '__interrupt__') {
          log('Graph paused for human approval (__interrupt__).');
          continue;
        }

        const details: string[] = [];
        if (update && typeof update === 'object') {
          if ('status' in update && update.status) details.push(`status=${String(update.status)}`);
          if ('stepCount' in update && update.stepCount !== undefined) {
            details.push(`+steps=${String(update.stepCount)}`);
          }
          if ('tokensUsed' in update && update.tokensUsed !== undefined) {
            details.push(`+tokens=${String(update.tokensUsed)}`);
          }
          if ('retrievedRunbooks' in update && Array.isArray(update.retrievedRunbooks)) {
            details.push(`runbooks=${update.retrievedRunbooks.length}`);
          }
          if ('validationError' in update && update.validationError) {
            details.push(`validationError=${String(update.validationError)}`);
          }
        }

        const suffix = details.length > 0 ? ` (${details.join(', ')})` : '';
        log(`Node completed: ${nodeName}${suffix}`);
      }
    }
  }

  return graph.getState(config);
}

const rl = createInterface({ input: stdin, output: stdout });
let mcpClient: Client | undefined;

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

  const incidentId = randomUUID();
  const config = { configurable: { thread_id: incidentId } };

  const alert: AlertPayload = {
    serviceName: 'checkout-service',
    severity: 'P1',
    title: 'Checkout API 503 spike',
    description: 'High rate of HTTP 503 ERR_DB_POOL_EXHAUSTED on POST /api/v2/checkout',
  };

  log(`Starting incident ${incidentId}...`);
  let snapshot = await runWithLogs(graph, { incidentId, alert, environment: 'production' }, config);

  log('Run summary:', {
    status: snapshot.values.status,
    stepCount: snapshot.values.stepCount,
    tokensUsed: snapshot.values.tokensUsed,
    runbooks: snapshot.values.retrievedRunbooks.length,
    error: snapshot.values.error,
  });
  log('Diagnosis:', JSON.stringify(snapshot.values.diagnosis, null, 2));

  const pendingInterrupt = snapshot.tasks.flatMap((task) => task.interrupts)[0];
  if (pendingInterrupt) {
    log('Proposed action:', JSON.stringify(pendingInterrupt.value, null, 2));
    const answer = await rl.question('Approve remediation? (a = approve, r = reject): ');
    const decision: HumanDecision =
      answer.trim().toLowerCase() === 'a'
        ? { action: 'approve' }
        : { action: 'reject', reason: 'Rejected in cli' };

    log(`Resuming with decision: ${decision.action}...`);
    snapshot = await runWithLogs(graph, new Command({ resume: decision }), config);
    log('Final result:', {
      status: snapshot.values.status,
      remediationResult: snapshot.values.remediationResult,
      error: snapshot.values.error,
    });
  }
} finally {
  rl.close();
  await Promise.allSettled([pool.end(), mcpClient ? mcpClient.close() : Promise.resolve()]);
  log('Shutdown complete.');
}
