import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type AgentStatus,
  type DiagnosisOutput,
  type HumanDecision,
  type Incident,
  type ProposedAction,
} from '@incident-ops/shared-schemas';
import { createIncident, submitDecision, subscribeIncidentStream } from './api/incidents.js';
import { DiagnosisPane } from './components/DiagnosisPane.js';
import { ExecutionTracePane } from './components/ExecutionTracePane.js';
import { TopBar } from './components/TopBar.js';
import { type IncidentPreset } from './data/presets.js';
import {
  type RetrievedRunbookChunk,
  type TraceEvent,
  type TraceEventKind,
} from './types/workbench.js';

function nowTime(): string {
  return new Date().toISOString().slice(11, 19);
}

function buildTraceEvent(eventName: string, data: Record<string, unknown>): TraceEvent {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const kind = eventName as TraceEventKind;
  const timestamp = nowTime();

  switch (eventName) {
    case 'node_started':
      return { id, kind, timestamp, title: `Started node: ${String(data['node'] ?? 'unknown')}` };
    case 'node_completed': {
      const node = String(data['node'] ?? 'unknown');
      const parts: string[] = [];
      if (data['status']) parts.push(`status: ${String(data['status'])}`);
      if (typeof data['runbooks'] === 'number') parts.push(`runbooks: ${data['runbooks']}`);
      if (typeof data['tokensUsed'] === 'number') parts.push(`+${data['tokensUsed']} tokens`);
      if (data['validationError']) parts.push(`validation retry triggered`);
      const subtitle = parts.join(' · ');
      return {
        id,
        kind,
        timestamp,
        title: `Completed node: ${node}`,
        ...(subtitle ? { subtitle } : {}),
        ...(data['validationError'] !== undefined && data['validationError'] !== null
          ? { payload: data['validationError'] }
          : {}),
      };
    }
    case 'checkpoint_saved':
      return { id, kind, timestamp, title: 'Checkpoint saved to Postgres (langgraph)' };
    case 'llm_start':
      return {
        id,
        kind,
        timestamp,
        title: 'LLM request started',
        subtitle: `runId: ${String(data['runId'] ?? '')}`,
      };
    case 'llm_end':
      return {
        id,
        kind,
        timestamp,
        title: 'LLM response received',
        subtitle: `runId: ${String(data['runId'] ?? '')}`,
      };
    case 'llm_error':
      return {
        id,
        kind,
        timestamp,
        title: 'LLM error',
        subtitle: String(data['message'] ?? 'Unknown error'),
      };
    case 'tool_start':
      return {
        id,
        kind,
        timestamp,
        title: `Calling tool: ${String(data['tool'] ?? 'unknown')}`,
        payload: data['input'],
      };
    case 'tool_end':
      return {
        id,
        kind,
        timestamp,
        title: 'Tool completed',
        subtitle: `runId: ${String(data['runId'] ?? '')}`,
        payload: data['output'],
      };
    case 'tool_error':
      return {
        id,
        kind,
        timestamp,
        title: 'Tool error',
        subtitle: String(data['message'] ?? 'Unknown tool error'),
      };
    case 'interrupted':
      return {
        id,
        kind,
        timestamp,
        title: 'Paused for human approval',
        subtitle: 'Waiting for Approve / Edit / Reject decision',
        payload: data['value'],
      };
    case 'run_complete':
      return {
        id,
        kind,
        timestamp,
        title: `Stream finished (${String(data['status'] ?? 'DONE')})`,
      };
    default:
      return {
        id,
        kind: 'error',
        timestamp,
        title: eventName,
        subtitle: String(data['message'] ?? ''),
      };
  }
}

export default function App() {
  const [activeIncident, setActiveIncident] = useState<Incident | null>(null);
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [stepCount, setStepCount] = useState(0);
  const [tokensUsed, setTokensUsed] = useState(0);
  const [runbookCount, setRunbookCount] = useState(0);
  const [retrievedRunbooks, setRetrievedRunbooks] = useState<RetrievedRunbookChunk[]>([]);
  const [diagnosis, setDiagnosis] = useState<DiagnosisOutput | null>(null);
  const [pendingInterrupt, setPendingInterrupt] = useState<ProposedAction | null>(null);
  const [humanDecision, setHumanDecision] = useState<HumanDecision | null>(null);
  const [remediationResult, setRemediationResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);

  const unsubscribeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
    };
  }, []);

  const resetRunState = useCallback(() => {
    setEvents([]);
    setStepCount(0);
    setTokensUsed(0);
    setRunbookCount(0);
    setRetrievedRunbooks([]);
    setDiagnosis(null);
    setPendingInterrupt(null);
    setHumanDecision(null);
    setRemediationResult(null);
    setError(null);
  }, []);

  const handleSimulate = useCallback(
    async (preset: IncidentPreset) => {
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      resetRunState();
      setIsStarting(true);
      setStatus('TRIAGING');

      try {
        const incident = await createIncident(preset.alert);
        setActiveIncident(incident);
        setIsStarting(false);
        setIsStreaming(true);

        unsubscribeRef.current = subscribeIncidentStream(incident.id, {
          onEvent: (eventName, data) => {
            setEvents((prev) => [...prev, buildTraceEvent(eventName, data)]);

            if (eventName === 'node_completed') {
              if (typeof data['status'] === 'string') setStatus(data['status'] as AgentStatus);
              if (typeof data['stepCount'] === 'number') {
                setStepCount((prev) => prev + (data['stepCount'] as number));
              }
              if (typeof data['tokensUsed'] === 'number') {
                setTokensUsed((prev) => prev + (data['tokensUsed'] as number));
              }
              if (typeof data['runbooks'] === 'number') {
                setRunbookCount(data['runbooks']);
              }
              if (data['diagnosis'] && typeof data['diagnosis'] === 'object') {
                setDiagnosis(data['diagnosis'] as DiagnosisOutput);
              }
            }

            if (eventName === 'interrupted' && data['value'] && typeof data['value'] === 'object') {
              setPendingInterrupt(data['value'] as ProposedAction);
              setStatus('AWAITING_APPROVAL');
            }
          },
          onRunComplete: (payload) => {
            setIsStreaming(false);
            setStatus(payload.status);
            setStepCount(payload.stepCount);
            setTokensUsed(payload.tokensUsed);
            setRetrievedRunbooks(payload.retrievedRunbooks);
            setRunbookCount(payload.retrievedRunbooks.length);
            setDiagnosis(payload.diagnosis);
            setRemediationResult(payload.remediationResult);
            setPendingInterrupt(payload.pendingInterrupt);
            if (payload.error) setError(payload.error);
            unsubscribeRef.current = null;
          },
          onStreamError: (message) => {
            setIsStreaming(false);
            setError(message);
            unsubscribeRef.current = null;
          },
        });
      } catch (err) {
        setIsStarting(false);
        setIsStreaming(false);
        setStatus('FAILED');
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [resetRunState],
  );

  const handleDecision = useCallback(
    async (decision: HumanDecision) => {
      if (!activeIncident) return;
      setIsSubmittingDecision(true);
      setError(null);

      try {
        const res = await submitDecision(activeIncident.id, decision);
        setPendingInterrupt(null);
        setStatus(res.status);
        setHumanDecision(res.humanDecision ?? decision);
        setRemediationResult(res.remediationResult);
        if (res.error) setError(res.error);
        setEvents((prev) => [
          ...prev,
          {
            id: `${Date.now()}-decision`,
            kind: 'run_complete',
            timestamp: nowTime(),
            title: `Human decision applied: ${decision.action}`,
            subtitle: `Final status: ${res.status}`,
            ...(res.remediationResult !== null ? { payload: res.remediationResult } : {}),
          },
        ]);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsSubmittingDecision(false);
      }
    },
    [activeIncident],
  );

  return (
    <div className="app-shell">
      <TopBar
        activeIncident={activeIncident}
        status={status}
        isBusy={isStarting || isStreaming || isSubmittingDecision}
        onSimulate={(preset) => void handleSimulate(preset)}
      />

      <main className="split-grid">
        <ExecutionTracePane
          events={events}
          stepCount={stepCount}
          tokensUsed={tokensUsed}
          runbookCount={runbookCount}
          isStreaming={isStreaming}
        />
        <DiagnosisPane
          status={status}
          diagnosis={diagnosis}
          retrievedRunbooks={retrievedRunbooks}
          pendingInterrupt={pendingInterrupt}
          humanDecision={humanDecision}
          remediationResult={remediationResult}
          error={error}
          isSubmittingDecision={isSubmittingDecision}
          onDecision={(decision) => void handleDecision(decision)}
        />
      </main>
    </div>
  );
}
