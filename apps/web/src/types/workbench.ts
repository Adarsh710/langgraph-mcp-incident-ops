import {
  type AgentStatus,
  type DiagnosisOutput,
  type HumanDecision,
  type ProposedAction,
} from '@incident-ops/shared-schemas';

export interface RetrievedRunbookChunk {
  id: string;
  runbookId: string;
  title: string;
  serviceName: string;
  environment: string;
  severity: string;
  sectionTitle: string;
  content: string;
  similarity: number;
}

export type TraceEventKind =
  | 'node_started'
  | 'node_completed'
  | 'checkpoint_saved'
  | 'llm_start'
  | 'llm_end'
  | 'llm_error'
  | 'tool_start'
  | 'tool_end'
  | 'tool_error'
  | 'interrupted'
  | 'run_complete'
  | 'error';

export interface TraceEvent {
  id: string;
  kind: TraceEventKind;
  timestamp: string;
  title: string;
  subtitle?: string;
  payload?: unknown;
  status?: AgentStatus;
}

export interface RunCompletePayload {
  status: AgentStatus;
  stepCount: number;
  tokensUsed: number;
  retrievedRunbooks: RetrievedRunbookChunk[];
  diagnosis: DiagnosisOutput | null;
  remediationResult: Record<string, unknown> | null;
  error: string | null;
  pendingInterrupt: ProposedAction | null;
}

export interface DecisionResponse {
  incidentId: string;
  status: AgentStatus;
  humanDecision: HumanDecision | null;
  remediationResult: Record<string, unknown> | null;
  error: string | null;
}
