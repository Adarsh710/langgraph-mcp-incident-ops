import {
  AlertPayload,
  AgentStatus,
  DiagnosisOutput,
  HumanDecision,
} from '@incident-ops/shared-schemas';
import { Annotation, MessagesAnnotation } from '@langchain/langgraph';
import { RetrievedChunk } from '../rag/retriever.js';

export const IncidentAgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  incidentId: Annotation<string>(),
  alert: Annotation<AlertPayload>(),
  environment: Annotation<'production' | 'staging'>({
    reducer: (_current, update) => update,
    default: () => 'production',
  }),
  status: Annotation<AgentStatus>({
    reducer: (_current, update) => update,
    default: () => 'TRIAGING',
  }),
  retrievedRunbooks: Annotation<RetrievedChunk[]>({
    reducer: (_current, update) => update,
    default: () => [],
  }),
  diagnosis: Annotation<DiagnosisOutput | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  humanDecision: Annotation<HumanDecision | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  remediationResult: Annotation<Record<string, unknown> | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  rawMalformedOutput: Annotation<string | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  validationError: Annotation<string | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  retryCount: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),
  stepCount: Annotation<number>({ reducer: (curr, add) => curr + add, default: () => 0 }),
  tokensUsed: Annotation<number>({ reducer: (curr, delta) => curr + delta, default: () => 0 }),
  error: Annotation<string | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
});

export type AgentState = typeof IncidentAgentState.State;
export type AgentStateUpdate = typeof IncidentAgentState.Update;
