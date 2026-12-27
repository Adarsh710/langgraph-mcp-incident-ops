import { useEffect, useState } from 'react';
import {
  type AgentStatus,
  type DiagnosisOutput,
  type HumanDecision,
  type ProposedAction,
  type RunbookCitation,
} from '@incident-ops/shared-schemas';
import { type RetrievedRunbookChunk } from '../types/workbench.js';

interface DiagnosisPaneProps {
  status: AgentStatus | null;
  diagnosis: DiagnosisOutput | null;
  retrievedRunbooks: RetrievedRunbookChunk[];
  pendingInterrupt: ProposedAction | null;
  humanDecision: HumanDecision | null;
  remediationResult: Record<string, unknown> | null;
  error: string | null;
  isSubmittingDecision: boolean;
  onDecision: (decision: HumanDecision) => void;
}

export function DiagnosisPane({
  status,
  diagnosis,
  retrievedRunbooks,
  pendingInterrupt,
  humanDecision,
  remediationResult,
  error,
  isSubmittingDecision,
  onDecision,
}: DiagnosisPaneProps) {
  const [editedArgsText, setEditedArgsText] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    if (pendingInterrupt) {
      setEditedArgsText(JSON.stringify(pendingInterrupt.args, null, 2));
      setIsEditing(false);
      setRejectReason('');
      setJsonError(null);
    }
  }, [pendingInterrupt]);

  function handleEditSubmit() {
    setJsonError(null);
    try {
      const parsed: unknown = JSON.parse(editedArgsText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setJsonError('Edited arguments must be a JSON object.');
        return;
      }
      onDecision({
        action: 'edit',
        editedArgs: parsed as Record<string, unknown>,
      });
    } catch {
      setJsonError('Invalid JSON syntax. Please fix the arguments before executing.');
    }
  }

  const confidencePct = diagnosis ? Math.round(diagnosis.confidence * 100) : 0;

  // Outcome card styling: approve = green, reject = red, edit (or no decision yet) = amber.
  // Guard with optional chaining so a remediationResult without a humanDecision never throws.
  const outcomeCardClass =
    humanDecision?.action === 'approve'
      ? 'card-success'
      : humanDecision?.action === 'reject'
        ? 'card-danger-gradient'
        : 'card-warning-gradient';

  return (
    <section className="pane diagnosis-pane">
      <div className="pane-header">
        <div>
          <h2 className="pane-title">Diagnosis &amp; Approval Gate</h2>
          <p className="pane-subtitle">
            Structured root cause, runbook citations &amp; remediation
          </p>
        </div>
      </div>

      <div className="pane-body diagnosis-body">
        {error && (
          <div className="card card-danger">
            <h3 className="card-title">Error</h3>
            <p className="card-text mono">{error}</p>
          </div>
        )}

        {!diagnosis && !error && (
          <div className="empty-state">
            <p className="empty-title">
              {status === 'TRIAGING' || status === 'INVESTIGATING'
                ? 'Investigating incident…'
                : 'Waiting for diagnosis'}
            </p>
            <p className="empty-copy">
              Once the agent completes its bounded ReAct tool loop, the Zod-validated root cause
              diagnosis and proposed remediation will appear here.
            </p>
          </div>
        )}

        {diagnosis && (
          <div className="card">
            <div className="card-header-row">
              <h3 className="card-title">Root Cause Diagnosis</h3>
              <span className="confidence-label mono">{confidencePct}% confidence</span>
            </div>
            <div className="confidence-track" aria-label={`Confidence ${confidencePct}%`}>
              <div className="confidence-fill" style={{ width: `${confidencePct}%` }} />
            </div>

            <div className="section-block">
              <h4 className="section-label">Summary</h4>
              <p className="card-text">{diagnosis.summary}</p>
            </div>

            <div className="section-block">
              <h4 className="section-label">Root Cause</h4>
              <p className="card-text">{diagnosis.rootCause}</p>
            </div>

            <div className="section-block">
              <h4 className="section-label">Evidence</h4>
              <ul className="evidence-list">
                {diagnosis.evidence.map((item: string, idx: number) => (
                  <li key={`${idx}-${item.slice(0, 20)}`}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="section-block">
              <h4 className="section-label">Runbook Citations ({diagnosis.citations.length})</h4>
              {diagnosis.citations.length === 0 ? (
                <p className="muted">No runbook citations attached.</p>
              ) : (
                <div className="citation-grid">
                  {diagnosis.citations.map((citation: RunbookCitation, idx: number) => (
                    <div
                      key={`${citation.runbookId}-${citation.sectionTitle}-${idx}`}
                      className="citation-card"
                    >
                      <div className="citation-top">
                        <span className="mono citation-id">{citation.runbookId}</span>
                        <span className="badge badge-neutral mono">
                          {citation.similarity.toFixed(2)}
                        </span>
                      </div>
                      <div className="citation-title">{citation.title}</div>
                      <div className="muted citation-section">{citation.sectionTitle}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {pendingInterrupt && (
          <div className="card card-warning">
            <div className="card-header-row">
              <h3 className="card-title">Human Approval Required</h3>
              <span className="badge badge-warning mono">{pendingInterrupt.riskLevel} RISK</span>
            </div>

            <div className="section-block">
              <div className="tool-chip-row">
                <span className="section-label">Proposed Tool:</span>
                <code className="tool-chip">{pendingInterrupt.toolName}</code>
              </div>
              <p className="card-text">{pendingInterrupt.rationale}</p>
            </div>

            <div className="section-block">
              <div className="card-header-row">
                <h4 className="section-label">Tool Parameters</h4>
                <button
                  type="button"
                  className="link-btn"
                  disabled={isSubmittingDecision}
                  onClick={() => {
                    setIsEditing((prev) => !prev);
                    setJsonError(null);
                  }}
                >
                  {isEditing ? 'Cancel Edit' : 'Edit JSON'}
                </button>
              </div>
              {isEditing ? (
                <>
                  <textarea
                    className="json-editor mono"
                    rows={8}
                    value={editedArgsText}
                    disabled={isSubmittingDecision}
                    onChange={(e) => setEditedArgsText(e.target.value)}
                  />
                  {jsonError && <p className="inline-error">{jsonError}</p>}
                </>
              ) : (
                <pre className="code-block">{JSON.stringify(pendingInterrupt.args, null, 2)}</pre>
              )}
            </div>

            <div className="section-block">
              <input
                type="text"
                className="reason-input"
                placeholder="Optional rejection reason…"
                value={rejectReason}
                disabled={isSubmittingDecision}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>

            <div className="action-row">
              {isEditing ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isSubmittingDecision}
                  onClick={handleEditSubmit}
                >
                  {isSubmittingDecision ? 'Executing…' : 'Save & Execute'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-success"
                  disabled={isSubmittingDecision}
                  onClick={() => onDecision({ action: 'approve' })}
                >
                  {isSubmittingDecision ? 'Executing…' : 'Approve & Execute'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-danger"
                disabled={isSubmittingDecision}
                onClick={() =>
                  onDecision({
                    action: 'reject',
                    reason: rejectReason.trim() || 'Rejected by on-call engineer',
                  })
                }
              >
                Reject
              </button>
            </div>
          </div>
        )}

        {(humanDecision || remediationResult) && (
          <div className={`card ${outcomeCardClass}`}>
            <div className="card-header-row">
              <h3 className="card-title">Post-Mortem &amp; Remediation Outcome</h3>
              {status && (
                <span
                  className={`badge ${
                    status === 'COMPLETED'
                      ? 'badge-success'
                      : status === 'FAILED' || status === 'ABORTED_CIRCUIT_BREAKER'
                        ? 'badge-danger'
                        : 'badge-warning'
                  }`}
                >
                  {status}
                </span>
              )}
            </div>
            {humanDecision && (
              <div className="section-block">
                <h4 className="section-label">Human Decision</h4>
                <p className="card-text">
                  Action: <strong className="mono">{humanDecision.action}</strong>
                  {humanDecision.reason ? ` — ${humanDecision.reason}` : ''}
                </p>
                {humanDecision.action === 'edit' && humanDecision.editedArgs && (
                  <div className="section-block">
                    <h4 className="section-label">Edited Parameters</h4>
                    <pre className="code-block">
                      {JSON.stringify(humanDecision.editedArgs, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
            {remediationResult && (
              <div className="section-block">
                <h4 className="section-label">MCP Remediation Result</h4>
                <pre className="code-block">{JSON.stringify(remediationResult, null, 2)}</pre>
              </div>
            )}
          </div>
        )}

        {retrievedRunbooks.length > 0 && (
          <details className="card collapsible-card">
            <summary className="collapsible-summary">
              Retrieved Runbook Passages ({retrievedRunbooks.length})
            </summary>
            <div className="runbook-passage-list">
              {retrievedRunbooks.map((chunk) => (
                <div key={chunk.id} className="passage-item">
                  <div className="citation-top">
                    <span className="mono citation-id">
                      {chunk.runbookId} — {chunk.sectionTitle}
                    </span>
                    <span className="badge badge-neutral mono">{chunk.similarity.toFixed(2)}</span>
                  </div>
                  <pre className="code-block">{chunk.content}</pre>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </section>
  );
}
