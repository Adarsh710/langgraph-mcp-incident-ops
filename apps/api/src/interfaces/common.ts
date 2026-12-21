import { AlertPayload } from '@incident-ops/shared-schemas';
import { initAgentRuntime } from '../agent/runtime.js';

export interface AppDependencies {
  runtime: Awaited<ReturnType<typeof initAgentRuntime>>;
  alertStore: Map<string, AlertPayload>;
}
