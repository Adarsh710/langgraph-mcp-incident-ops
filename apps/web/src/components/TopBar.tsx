import { type AgentStatus, type Incident } from '@incident-ops/shared-schemas';
import { INCIDENT_PRESETS, type IncidentPreset } from '../data/presets.js';

interface TopBarProps {
  activeIncident: Incident | null;
  status: AgentStatus | null;
  isBusy: boolean;
  onSimulate: (preset: IncidentPreset) => void;
}

function getStatusBadgeClass(status: AgentStatus | null): string {
  switch (status) {
    case 'COMPLETED':
      return 'badge badge-success';
    case 'AWAITING_APPROVAL':
      return 'badge badge-warning';
    case 'FAILED':
    case 'ABORTED_CIRCUIT_BREAKER':
      return 'badge badge-danger';
    case 'TRIAGING':
    case 'INVESTIGATING':
    case 'EXECUTING':
      return 'badge badge-active';
    default:
      return 'badge badge-neutral';
  }
}

export function TopBar({ activeIncident, status, isBusy, onSimulate }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-brand">
        <div className="brand-mark" aria-hidden="true">
          IO
        </div>
        <div>
          <h1 className="brand-title">Incident Ops Workbench</h1>
          <p className="brand-subtitle">Autonomous Triage &amp; Human-in-the-Loop Remediation</p>
        </div>
      </div>

      <div className="topbar-actions">
        <span className="simulator-label">Simulate:</span>
        {INCIDENT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="preset-btn"
            disabled={isBusy}
            onClick={() => onSimulate(preset)}
          >
            <span className={`severity-dot severity-${preset.alert.severity.toLowerCase()}`} />
            {preset.label}
          </button>
        ))}
      </div>

      {activeIncident && (
        <div className="incident-bar">
          <div className="incident-meta">
            <span className={`severity-pill severity-${activeIncident.severity.toLowerCase()}`}>
              {activeIncident.severity}
            </span>
            <strong className="incident-title">{activeIncident.title}</strong>
            <span className="mono muted">{activeIncident.serviceName}</span>
            <span className="mono muted id-chip">{activeIncident.id.slice(0, 8)}</span>
          </div>
          <span className={getStatusBadgeClass(status)}>
            {(status === 'TRIAGING' || status === 'INVESTIGATING' || status === 'EXECUTING') && (
              <span className="pulse-dot" />
            )}
            {status ?? activeIncident.status}
          </span>
        </div>
      )}
    </header>
  );
}
