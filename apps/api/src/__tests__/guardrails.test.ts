import { describe, it, expect } from 'vitest';
import {
  checkCircuitBreaker,
  DEFAULT_AGENT_LIMITS,
  extractTokenUsage,
} from '../agent/guardrails.js';
import { DiagnosisOutputSchema } from '@incident-ops/shared-schemas';
import { AIMessage } from '@langchain/core/messages';
import { AgentState } from '../agent/state.js';

function makeMockState(overrides: Partial<AgentState> = {}): AgentState {
  return {
    messages: [],
    incidentId: '11111111-1111-1111-1111-111111111111',
    alert: {
      serviceName: 'checkout-service',
      title: 'Checkout 503 Spike',
      severity: 'P1',
      description: '503 errors above threshold',
    },
    environment: 'production',
    status: 'INVESTIGATING',
    retrievedRunbooks: [],
    diagnosis: null,
    humanDecision: null,
    remediationResult: null,
    rawMalformedOutput: null,
    validationError: null,
    retryCount: 0,
    stepCount: 0,
    tokensUsed: 0,
    error: null,
    ...overrides,
  };
}

describe('Agent Contracts & Circuit Breakers', () => {
  it('validates a well-formed DiagnosisOutput payload', () => {
    const valid = DiagnosisOutputSchema.safeParse({
      rootCause: 'Feature flag checkout_v2_redesign exhausted the Postgres connection pool.',
      summary: 'Rollback checkout_v2_redesign to restore checkout-service availability.',
      confidence: 0.92,
      evidence: ['ERR_DB_POOL_EXHAUSTED in checkout-service logs after v2.4.0'],
      citations: [
        {
          runbookId: 'rb-checkout-db-pool-exhaustion',
          title: 'Checkout Service DB Connection Pool Exhaustion',
          sectionTitle: 'Remediation Procedure',
          similarity: 0.89,
        },
      ],
      proposedAction: {
        toolName: 'rollback_feature_flag',
        args: {
          flagName: 'checkout_v2_redesign',
          serviceName: 'checkout-service',
          reason: 'Immediate mitigation per runbook.',
        },
        rationale: 'Matches runbook immediate mitigation step.',
        riskLevel: 'MEDIUM',
      },
    });

    expect(valid.success).toBe(true);
  });

  it('rejects DiagnosisOutput with out-of-range confidence or missing evidence', () => {
    const invalid = DiagnosisOutputSchema.safeParse({
      rootCause: 'Short',
      summary: 'Too short',
      confidence: 1.5,
      evidence: [],
      citations: [],
      proposedAction: null,
    });

    expect(invalid.success).toBe(false);
  });

  it('does not trigger circuit breaker when steps and tokens are below limits', () => {
    const state = makeMockState({ stepCount: 3, tokensUsed: 2_500 });
    const result = checkCircuitBreaker(state, DEFAULT_AGENT_LIMITS);

    expect(result.triggered).toBe(false);
    expect(result.reason).toBeNull();
  });

  it('triggers circuit breaker when stepCount reaches maxSteps', () => {
    const state = makeMockState({ stepCount: 5, tokensUsed: 100 });
    const result = checkCircuitBreaker(state, {
      maxSteps: 5,
      maxTokenBudget: 50_000,
      maxRetries: 2,
    });

    expect(result.triggered).toBe(true);
    expect(result.reason).toContain('stepCount=5');
  });

  it('triggers circuit breaker when tokensUsed reaches maxTokenBudget', () => {
    const state = makeMockState({ stepCount: 2, tokensUsed: 1_000 });
    const result = checkCircuitBreaker(state, {
      maxSteps: 10,
      maxTokenBudget: 1_000,
      maxRetries: 2,
    });

    expect(result.triggered).toBe(true);
    expect(result.reason).toContain('tokensUsed=1000');
  });

  it('extracts token usage from LangChain AIMessage usage_metadata', () => {
    const msg = Object.assign(new AIMessage('Investigating logs...'), {
      usage_metadata: {
        input_tokens: 120,
        output_tokens: 45,
        total_tokens: 165,
      },
    });

    expect(extractTokenUsage(msg)).toBe(165);
    expect(extractTokenUsage(null)).toBe(0);
    expect(extractTokenUsage({})).toBe(0);
  });
});
