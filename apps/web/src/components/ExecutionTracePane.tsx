import { useEffect, useRef } from 'react';
import { type TraceEvent } from '../types/workbench.js';

interface ExecutionTracePaneProps {
  events: TraceEvent[];
  stepCount: number;
  tokensUsed: number;
  runbookCount: number;
  isStreaming: boolean;
}

function getKindClass(kind: TraceEvent['kind']): string {
  switch (kind) {
    case 'node_started':
      return 'trace-item trace-node-start';
    case 'node_completed':
      return 'trace-item trace-node-done';
    case 'tool_start':
    case 'tool_end':
      return 'trace-item trace-tool';
    case 'llm_start':
    case 'llm_end':
      return 'trace-item trace-llm';
    case 'interrupted':
      return 'trace-item trace-interrupt';
    case 'run_complete':
      return 'trace-item trace-complete';
    case 'error':
    case 'llm_error':
    case 'tool_error':
      return 'trace-item trace-error';
    case 'checkpoint_saved':
      return 'trace-item trace-checkpoint';
  }
}

function formatPayloadPreview(payload: unknown): string | null {
  if (payload === undefined || payload === null) return null;
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
  if (!raw || raw === '{}') return null;
  return raw.length > 600 ? `${raw.slice(0, 600)}\n… (truncated)` : raw;
}

export function ExecutionTracePane({
  events,
  stepCount,
  tokensUsed,
  runbookCount,
  isStreaming,
}: ExecutionTracePaneProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [events.length]);

  return (
    <section className="pane trace-pane">
      <div className="pane-header">
        <div>
          <h2 className="pane-title">Live Execution Trace</h2>
          <p className="pane-subtitle">
            {isStreaming ? 'Streaming LangGraph & MCP events…' : 'Real-time agent step timeline'}
          </p>
        </div>
        <div className="metrics-strip">
          <div className="metric-pill">
            <span className="metric-label">Steps</span>
            <span className="metric-value mono">{stepCount}</span>
          </div>
          <div className="metric-pill">
            <span className="metric-label">Tokens</span>
            <span className="metric-value mono">{tokensUsed.toLocaleString()}</span>
          </div>
          <div className="metric-pill">
            <span className="metric-label">Runbooks</span>
            <span className="metric-value mono">{runbookCount}</span>
          </div>
        </div>
      </div>

      <div className="pane-body trace-list">
        {events.length === 0 ? (
          <div className="empty-state">
            <p className="empty-title">No active trace yet</p>
            <p className="empty-copy">
              Pick one of the incident presets above to trigger <code>POST /api/incidents</code> and
              stream live LangGraph execution events here.
            </p>
          </div>
        ) : (
          events.map((event) => {
            const preview = formatPayloadPreview(event.payload);
            return (
              <article key={event.id} className={getKindClass(event.kind)}>
                <div className="trace-item-head">
                  <span className="trace-kind mono">{event.kind}</span>
                  <span className="trace-time mono muted">{event.timestamp}</span>
                </div>
                <div className="trace-item-title">{event.title}</div>
                {event.subtitle && <div className="trace-item-subtitle">{event.subtitle}</div>}
                {preview && (
                  <details className="trace-details">
                    <summary>Payload</summary>
                    <pre className="code-block">{preview}</pre>
                  </details>
                )}
              </article>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </section>
  );
}
