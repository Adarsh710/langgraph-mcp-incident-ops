import { type AlertPayload, type HumanDecision, type Incident } from '@incident-ops/shared-schemas';
import { type DecisionResponse, type RunCompletePayload } from '../types/workbench.js';

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown; message?: unknown };
    if (typeof body.error === 'string') return body.error;
    if (Array.isArray(body.error)) return JSON.stringify(body.error);
    if (typeof body.message === 'string') return body.message;
  } catch {
    // Ignore JSON parse errors on non-JSON error responses
  }
  return `Request failed with status ${res.status}`;
}

export async function createIncident(alert: AlertPayload): Promise<Incident> {
  const res = await fetch('/api/incidents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(alert),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const data = (await res.json()) as { incident: Incident };
  return data.incident;
}

export async function submitDecision(
  incidentId: string,
  decision: HumanDecision,
): Promise<DecisionResponse> {
  const res = await fetch(`/api/incidents/${encodeURIComponent(incidentId)}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(decision),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  return (await res.json()) as DecisionResponse;
}

export interface StreamHandlers {
  onEvent: (eventName: string, data: Record<string, unknown>) => void;
  onRunComplete: (payload: RunCompletePayload) => void;
  onStreamError: (message: string) => void;
}

const STREAM_EVENT_NAMES = [
  'node_started',
  'node_completed',
  'checkpoint_saved',
  'llm_start',
  'llm_end',
  'llm_error',
  'tool_start',
  'tool_end',
  'tool_error',
  'interrupted',
  'error',
] as const;

export function subscribeIncidentStream(incidentId: string, handlers: StreamHandlers): () => void {
  const source = new EventSource(`/api/incidents/${encodeURIComponent(incidentId)}/stream`);
  let completed = false;

  const parseData = (raw: string): Record<string, unknown> => {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return { raw };
    }
  };

  for (const eventName of STREAM_EVENT_NAMES) {
    source.addEventListener(eventName, (event) => {
      const message = event as MessageEvent<string>;
      const data = parseData(message.data);
      handlers.onEvent(eventName, data);
      if (eventName === 'error') {
        completed = true;
        handlers.onStreamError(
          typeof data['message'] === 'string' ? data['message'] : 'Stream failed',
        );
        source.close();
      }
    });
  }

  source.addEventListener('run_complete', (event) => {
    completed = true;
    const message = event as MessageEvent<string>;
    const payload = parseData(message.data) as unknown as RunCompletePayload;
    handlers.onEvent('run_complete', payload as unknown as Record<string, unknown>);
    handlers.onRunComplete(payload);
    source.close();
  });

  source.onerror = () => {
    if (!completed) {
      handlers.onStreamError('Connection to incident event stream was interrupted.');
      source.close();
    }
  };

  return () => {
    completed = true;
    source.close();
  };
}
