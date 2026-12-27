import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { type Response } from 'express';
import { sendSSE } from '../server/sse.js';

function ts(): string {
  return new Date().toISOString().slice(11, 19);
}

function log(message: string, extra?: unknown): void {
  if (extra !== undefined) {
    console.log(`[${ts()}] [api] ${message}`, extra);
  } else {
    console.log(`[${ts()}] [api] ${message}`);
  }
}

function extractToolName(tool: unknown): string {
  if (tool && typeof tool === 'object') {
    if ('name' in tool && typeof tool.name === 'string') return tool.name;
    if ('id' in tool && Array.isArray(tool.id) && tool.id.length > 0) {
      return String(tool.id[tool.id.length - 1]);
    }
  }
  return 'unknown';
}

function extractToolOutput(output: unknown): unknown {
  if (typeof output === 'string') return output;
  if (output && typeof output === 'object' && 'content' in output) {
    return output.content;
  }
  return output;
}

export function createTraceCallbacks(res: Response): BaseCallbackHandler {
  return BaseCallbackHandler.fromMethods({
    handleChatModelStart: (_llm, messages, runId) => {
      const shortId = runId.slice(0, 8);
      log(`LLM request started (runId=${shortId}, messages=${messages.length})`);
      sendSSE(res, 'llm_start', { runId: shortId, messages: messages.length });
    },
    handleLLMEnd: (_output, runId) => {
      const shortId = runId.slice(0, 8);
      log(`LLM response received (runId=${shortId})`);
      sendSSE(res, 'llm_end', { runId: shortId });
    },
    handleLLMError: (err, runId) => {
      const shortId = runId.slice(0, 8);
      const message = err instanceof Error ? err.message : String(err);
      log(`LLM error (runId=${shortId}): ${message}`);
      sendSSE(res, 'llm_error', { runId: shortId, message });
    },
    handleToolStart: (tool, input, runId) => {
      const shortId = runId.slice(0, 8);
      const toolName = extractToolName(tool);
      log(`Tool started (runId=${shortId}, tool=${toolName})`, input);
      sendSSE(res, 'tool_start', { runId: shortId, tool: toolName, input });
    },
    handleToolEnd: (output, runId) => {
      const shortId = runId.slice(0, 8);
      log(`Tool completed (runId=${shortId})`);
      sendSSE(res, 'tool_end', { runId: shortId, output: extractToolOutput(output) });
    },
    handleToolError: (err, runId) => {
      const shortId = runId.slice(0, 8);
      const message = err instanceof Error ? err.message : String(err);
      log(`Tool error (runId=${shortId}): ${message}`);
      sendSSE(res, 'tool_error', { runId: shortId, message });
    },
  });
}
