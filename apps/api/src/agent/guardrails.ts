import { AgentState } from './state.js';

export interface AgentLimits {
  maxSteps: number;
  maxTokenBudget: number;
  maxRetries: number;
}

export const DEFAULT_AGENT_LIMITS = {
  maxSteps: 15,
  maxTokenBudget: 50_000,
  maxRetries: 2,
} as const;

export function checkCircuitBreaker(state: AgentState, limits: AgentLimits = DEFAULT_AGENT_LIMITS) {
  if (state.stepCount >= limits.maxSteps || state.tokensUsed >= limits.maxTokenBudget) {
    return {
      triggered: true,
      reason: `Circuit breaker triggered: stepCount=${state.stepCount}, tokensUsed=${state.tokensUsed}`,
    };
  }
  return { triggered: false, reason: null };
}

export function extractTokenUsage(message: unknown): number {
  if (typeof message !== 'object' || message === null) {
    return 0;
  }

  if (
    'usage_metadata' in message &&
    typeof message.usage_metadata === 'object' &&
    message.usage_metadata !== null
  ) {
    const meta = message.usage_metadata as Record<string, unknown>;
    if (typeof meta['total_tokens'] === 'number') {
      return meta['total_tokens'];
    }
    const input = typeof meta['input_tokens'] === 'number' ? meta['input_tokens'] : 0;
    const output = typeof meta['output_tokens'] === 'number' ? meta['output_tokens'] : 0;
    return input + output;
  }

  return 0;
}
