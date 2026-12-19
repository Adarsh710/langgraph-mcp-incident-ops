import {
  DiagnosisOutputSchema,
  HumanDecisionSchema,
  ProposedAction,
} from '@incident-ops/shared-schemas';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
  type ToolCall,
} from '@langchain/core/messages';
import { OutputParserException } from '@langchain/core/output_parsers';
import { StructuredToolInterface } from '@langchain/core/tools';
import { z } from 'zod';
import { retrieveRunbooks, type RetrievedChunk } from '../rag/retriever.js';
import {
  type AgentLimits,
  checkCircuitBreaker,
  DEFAULT_AGENT_LIMITS,
  extractTokenUsage,
} from './guardrails.js';
import { type AgentState, type AgentStateUpdate } from './state.js';
import { interrupt } from '@langchain/langgraph';

export interface AgentDependencies {
  chatModel: BaseChatModel;
  tools: StructuredToolInterface[];
  retrieveRunbooks: typeof retrieveRunbooks;
  limits?: AgentLimits;
  executeRemediation: (
    toolName: ProposedAction['toolName'],
    args: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>;
}

const TRIAGE_SYSTEM_PROMPT = [
  'You are a Principal SRE Incident Investigator.',
  'Investigate the incoming production or staging alert using the available read-only investigation tools before reaching a diagnosis.',
  'Ground every claim in observed telemetry (logs, recent deployments, service health) and the retrieved runbooks.',
  'When referencing runbook guidance, cite the exact runbookId, title, sectionTitle, and similarity score.',
  'Never fabricate logs, deployments, metrics, or runbook passages.',
].join(' ');

const DIAGNOSE_PROMPT = [
  'Based on the alert, retrieved runbooks, and tool outputs collected above, produce the final structured incident diagnosis.',
  'Cite only exact runbookId, title, sectionTitle, and similarity values from the retrieved runbook passages (or return an empty citations array if none applied).',
  'If remediation is needed, set proposedAction to either "rollback_feature_flag" (args: flagName, serviceName, idempotencyKey, reason) or "create_github_issue" (args: title, serviceName, body, severity, idempotencyKey); otherwise set proposedAction to null.',
].join(' ');

function formatRunbooks(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) {
    return 'No matching runbooks found.';
  }

  return chunks
    .map(
      (chunk) =>
        `[${chunk.runbookId}] ${chunk.title} — ${chunk.sectionTitle} (similarity: ${chunk.similarity.toFixed(2)})\n${chunk.content}`,
    )
    .join('\n\n---\n\n');
}

function buildTriageUserPrompt(state: AgentState, chunks: RetrievedChunk[]): string {
  const { alert, environment, incidentId } = state;
  const lines = [
    `Incident ID: ${incidentId}`,
    `Service: ${alert.serviceName}`,
    `Environment: ${environment}`,
    `Severity: ${alert.severity}`,
    `Title: ${alert.title}`,
    `Description: ${alert.description}`,
  ];

  if (alert.timestamp) {
    lines.push(`Alert Timestamp: ${alert.timestamp.toISOString()}`);
  }
  if (alert.metricDetails) {
    lines.push(`Metric Details: ${JSON.stringify(alert.metricDetails)}`);
  }

  lines.push('', 'Retrieved Runbook Passages:', formatRunbooks(chunks));
  return lines.join('\n');
}

async function executeToolCall(
  toolMap: Map<string, StructuredToolInterface>,
  toolCall: ToolCall,
): Promise<ToolMessage> {
  const toolCallId = toolCall.id ?? '';
  const targetTool = toolMap.get(toolCall.name);

  if (!targetTool) {
    return new ToolMessage({
      content: `Unknown tool "${toolCall.name}". Use only the declared investigation tools.`,
      tool_call_id: toolCallId,
      name: toolCall.name,
      status: 'error',
    });
  }

  try {
    const output = await targetTool.invoke(toolCall.args);
    const content = typeof output === 'string' ? output : JSON.stringify(output);
    return new ToolMessage({
      content,
      tool_call_id: toolCallId,
      name: toolCall.name,
      status: 'success',
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    return new ToolMessage({
      content: `Tool "${toolCall.name}" failed: ${errorMessage}`,
      tool_call_id: toolCallId,
      name: toolCall.name,
      status: 'error',
    });
  }
}

function stringifyRawOutput(raw: unknown): string {
  if (typeof raw === 'string') {
    return raw;
  }
  if (typeof raw === 'object' && raw !== null && 'content' in raw) {
    const content = raw.content;
    return typeof content === 'string' ? content : JSON.stringify(content);
  }
  return JSON.stringify(raw);
}

function buildMalformedDiagnosisUpdate(
  state: AgentState,
  limits: AgentLimits,
  rawMalformedOutput: string,
  validationError: string,
  tokensUsed: number,
): AgentStateUpdate {
  const exhausted = state.retryCount >= limits.maxRetries;
  return {
    diagnosis: null,
    rawMalformedOutput,
    validationError,
    status: exhausted ? 'FAILED' : 'INVESTIGATING',
    error: exhausted
      ? `Diagnosis validation failed after ${limits.maxRetries} retries: ${validationError}`
      : null,
    stepCount: 1,
    tokensUsed,
  };
}

/**
 * Builds the LangGraph node handlers with injected model, tools, retriever, and guardrail limits.
 */
export function createAgentNodes(deps: AgentDependencies) {
  const limits = deps.limits ?? DEFAULT_AGENT_LIMITS;
  const toolMap = new Map(deps.tools.map((t) => [t.name, t]));

  async function triageNode(state: AgentState): Promise<AgentStateUpdate> {
    const breaker = checkCircuitBreaker(state, limits);
    if (breaker.triggered) {
      return { status: 'ABORTED_CIRCUIT_BREAKER', error: breaker.reason };
    }

    const chunks = await deps.retrieveRunbooks({
      query: `${state.alert.title}\n${state.alert.description}`,
      serviceName: state.alert.serviceName,
      environment: state.environment,
      topK: 4,
    });

    return {
      retrievedRunbooks: chunks,
      messages: [
        new SystemMessage(TRIAGE_SYSTEM_PROMPT),
        new HumanMessage(buildTriageUserPrompt(state, chunks)),
      ],
      status: 'INVESTIGATING',
      stepCount: 1,
    };
  }

  async function investigateNode(state: AgentState): Promise<AgentStateUpdate> {
    const breaker = checkCircuitBreaker(state, limits);
    if (breaker.triggered) {
      return { status: 'ABORTED_CIRCUIT_BREAKER', error: breaker.reason };
    }

    if (typeof deps.chatModel.bindTools !== 'function') {
      throw new Error('Configured chatModel does not support bindTools()');
    }

    const modelWithTools = deps.chatModel.bindTools(deps.tools);
    const response = await modelWithTools.invoke(state.messages);

    return {
      messages: [response],
      status: 'INVESTIGATING',
      stepCount: 1,
      tokensUsed: extractTokenUsage(response),
    };
  }

  async function executeToolsNode(state: AgentState): Promise<AgentStateUpdate> {
    const breaker = checkCircuitBreaker(state, limits);
    if (breaker.triggered) {
      return { status: 'ABORTED_CIRCUIT_BREAKER', error: breaker.reason };
    }

    const lastMessage = state.messages[state.messages.length - 1];
    if (!lastMessage || !AIMessage.isInstance(lastMessage)) {
      return { messages: [] };
    }

    const toolCalls = lastMessage.tool_calls ?? [];
    if (toolCalls.length === 0) {
      return { messages: [] };
    }

    const toolMessages = await Promise.all(
      toolCalls.map((toolCall) => executeToolCall(toolMap, toolCall)),
    );

    return {
      messages: toolMessages,
      stepCount: 1,
    };
  }

  async function diagnoseNode(state: AgentState): Promise<AgentStateUpdate> {
    const breaker = checkCircuitBreaker(state, limits);
    if (breaker.triggered) {
      return { status: 'ABORTED_CIRCUIT_BREAKER', error: breaker.reason };
    }

    const structuredModel = deps.chatModel.withStructuredOutput(DiagnosisOutputSchema, {
      includeRaw: true,
    });
    const promptMessages =
      state.retryCount === 0
        ? [...state.messages, new HumanMessage(DIAGNOSE_PROMPT)]
        : state.messages;

    let result: { raw: unknown; parsed: unknown };
    try {
      result = await structuredModel.invoke(promptMessages);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const isParseError = err instanceof OutputParserException || err instanceof z.ZodError;

      if (!isParseError) {
        return {
          diagnosis: null,
          status: 'FAILED',
          error: errorMessage,
          stepCount: 1,
          tokensUsed: 0,
        };
      }

      const rawMalformedOutput =
        typeof err === 'object' && err !== null && 'llmOutput' in err
          ? stringifyRawOutput(err.llmOutput)
          : errorMessage;
      return buildMalformedDiagnosisUpdate(state, limits, rawMalformedOutput, errorMessage, 0);
    }

    const tokensUsed = extractTokenUsage(result.raw);
    const parsed = DiagnosisOutputSchema.safeParse(result.parsed);

    if (!parsed.success) {
      const validationError = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; ');
      const rawMalformedOutput = stringifyRawOutput(
        result.parsed !== null && result.parsed !== undefined ? result.parsed : result.raw,
      );
      return buildMalformedDiagnosisUpdate(
        state,
        limits,
        rawMalformedOutput,
        validationError,
        tokensUsed,
      );
    }

    return {
      diagnosis: parsed.data,
      rawMalformedOutput: null,
      validationError: null,
      error: null,
      status: parsed.data.proposedAction ? 'AWAITING_APPROVAL' : 'COMPLETED',
      stepCount: 1,
      tokensUsed,
    };
  }

  async function approvalGateNode(state: AgentState): Promise<AgentStateUpdate> {
    if (!state.diagnosis?.proposedAction) {
      return { status: 'COMPLETED' };
    }

    const decision = interrupt(state.diagnosis.proposedAction, {
      responseSchema: HumanDecisionSchema,
    });

    const parsedDecision = HumanDecisionSchema.parse(decision);

    return {
      humanDecision: parsedDecision,
      status: parsedDecision.action === 'reject' ? 'COMPLETED' : 'EXECUTING',
    };
  }

  async function remediateNode(state: AgentState): Promise<AgentStateUpdate> {
    const proposedAction = state.diagnosis?.proposedAction;
    if (!proposedAction || !state.humanDecision || state.humanDecision.action === 'reject') {
      return { status: 'COMPLETED' };
    }

    let finalArgs: Record<string, unknown> = { ...proposedAction.args };
    if (state.humanDecision.action === 'edit') {
      finalArgs = { ...proposedAction.args, ...state.humanDecision.editedArgs };
    }

    if (typeof finalArgs['idempotencyKey'] !== 'string' || finalArgs['idempotencyKey'].length < 8) {
      finalArgs['idempotencyKey'] = `${state.incidentId}:${proposedAction.toolName}`;
    }
    try {
      const remediationResult = await deps.executeRemediation(proposedAction.toolName, finalArgs);
      return {
        remediationResult,
        status: 'COMPLETED',
        stepCount: 1,
      };
    } catch (error) {
      return {
        status: 'FAILED',
        stepCount: 1,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async function selfCorrectNode(state: AgentState): Promise<AgentStateUpdate> {
    const breaker = checkCircuitBreaker(state, limits);
    if (breaker.triggered) {
      return { status: 'ABORTED_CIRCUIT_BREAKER', error: breaker.reason };
    }

    if (state.retryCount >= limits.maxRetries) {
      return {
        status: 'FAILED',
        error: `Diagnosis validation failed after ${state.retryCount} retries: ${state.validationError ?? 'Unknown validation error'}`,
      };
    }

    const nextRetry = state.retryCount + 1;
    const correctionPrompt = [
      `Your previous diagnosis output failed schema validation (retry ${nextRetry} of ${limits.maxRetries}).`,
      `Validation error: ${state.validationError ?? 'Unknown validation error'}`,
      `Previous output: ${state.rawMalformedOutput ?? '(empty)'}`,
      'Return a corrected DiagnosisOutput JSON object that satisfies every schema constraint (rootCause >= 10 chars, summary >= 10 chars, confidence between 0 and 1, evidence non-empty array, exact citations from retrieved runbooks, and proposedAction either "rollback_feature_flag", "create_github_issue", or null).',
    ].join('\n');

    return {
      messages: [new HumanMessage(correctionPrompt)],
      retryCount: nextRetry,
      status: 'INVESTIGATING',
      stepCount: 1,
    };
  }

  return {
    triageNode,
    investigateNode,
    executeToolsNode,
    diagnoseNode,
    selfCorrectNode,
    approvalGateNode,
    remediateNode,
  };
}
