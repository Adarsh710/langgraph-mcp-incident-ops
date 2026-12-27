import { initAgentRuntime } from '../agent/runtime.js';

export interface AppDependencies {
  runtime: Awaited<ReturnType<typeof initAgentRuntime>>;
}
