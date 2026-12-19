import { BaseCheckpointSaver, END, START, StateGraph } from '@langchain/langgraph';
import { AgentState, IncidentAgentState } from './state.js';
import { AgentDependencies, createAgentNodes } from './nodes.js';
import { AIMessage } from '@langchain/core/messages';
import { AgentLimits, DEFAULT_AGENT_LIMITS } from './guardrails.js';

export function routeAfterInvestigate(state: AgentState): 'executeTools' | 'diagnose' | typeof END {
  if (state.status === 'ABORTED_CIRCUIT_BREAKER') return END;

  const lastMessage = state.messages[state.messages.length - 1];
  const toolCalls =
    lastMessage && AIMessage.isInstance(lastMessage) && Array.isArray(lastMessage.tool_calls)
      ? lastMessage.tool_calls
      : [];
  return toolCalls.length > 0 ? 'executeTools' : 'diagnose';
}

export function routeAfterDiagnose(
  state: AgentState,
  limits: AgentLimits = DEFAULT_AGENT_LIMITS,
): 'approvalGate' | 'selfCorrect' | typeof END {
  if (state.status === 'ABORTED_CIRCUIT_BREAKER' || state.status === 'FAILED') return END;
  if (state.validationError) {
    return state.retryCount < limits.maxRetries ? 'selfCorrect' : END;
  }
  if (state.diagnosis?.proposedAction) return 'approvalGate';
  return END;
}

export function routeAfterApprovalGate(state: AgentState): 'remediate' | typeof END {
  if (state.humanDecision?.action === 'reject' || !state.diagnosis?.proposedAction) return END;
  return 'remediate';
}

export function buildIncidentGraph(deps: AgentDependencies, checkpointer?: BaseCheckpointSaver) {
  const nodes = createAgentNodes(deps);
  const limits = deps.limits ?? DEFAULT_AGENT_LIMITS;

  return new StateGraph(IncidentAgentState)
    .addNode('triage', nodes.triageNode)
    .addNode('investigate', nodes.investigateNode)
    .addNode('executeTools', nodes.executeToolsNode)
    .addNode('diagnose', nodes.diagnoseNode)
    .addNode('approvalGate', nodes.approvalGateNode)
    .addNode('remediate', nodes.remediateNode)
    .addNode('selfCorrect', nodes.selfCorrectNode)
    .addEdge(START, 'triage')
    .addEdge('triage', 'investigate')
    .addConditionalEdges('investigate', routeAfterInvestigate, {
      executeTools: 'executeTools',
      diagnose: 'diagnose',
      [END]: END,
    })
    .addEdge('executeTools', 'investigate')
    .addConditionalEdges('diagnose', (state) => routeAfterDiagnose(state, limits), {
      selfCorrect: 'selfCorrect',
      approvalGate: 'approvalGate',
      [END]: END,
    })
    .addConditionalEdges(
      'selfCorrect',
      (state) =>
        state.status === 'ABORTED_CIRCUIT_BREAKER' || state.status === 'FAILED' ? END : 'diagnose',
      { diagnose: 'diagnose', [END]: END },
    )
    .addConditionalEdges('approvalGate', routeAfterApprovalGate, {
      remediate: 'remediate',
      [END]: END,
    })
    .addEdge('remediate', END)
    .compile(checkpointer ? { checkpointer } : undefined);
}
