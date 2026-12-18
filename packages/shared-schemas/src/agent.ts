import z from 'zod';

export const AgentStatusSchema = z.enum([
  'TRIAGING',
  'INVESTIGATING',
  'AWAITING_APPROVAL',
  'EXECUTING',
  'COMPLETED',
  'FAILED',
  'ABORTED_CIRCUIT_BREAKER',
]);
export type AgentStatus = z.infer<typeof AgentStatusSchema>;

export const RunbookCitationSchema = z.object({
  runbookId: z.string(),
  title: z.string(),
  sectionTitle: z.string(),
  similarity: z.number().min(0).max(1),
});
export type RunbookCitation = z.infer<typeof RunbookCitationSchema>;

export const ProposedActionSchema = z.object({
  toolName: z.enum(['rollback_feature_flag', 'create_github_issue']),
  args: z.record(z.string(), z.unknown()),
  rationale: z.string().min(5),
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']),
});
export type ProposedAction = z.infer<typeof ProposedActionSchema>;

export const DiagnosisOutputSchema = z.object({
  rootCause: z.string().min(10),
  summary: z.string().min(10),
  confidence: z.number().min(0).max(1),
  evidence: z.array(z.string()).min(1),
  citations: z.array(RunbookCitationSchema),
  proposedAction: ProposedActionSchema.nullable(),
});
export type DiagnosisOutput = z.infer<typeof DiagnosisOutputSchema>;

export const HumanDecisionSchema = z.object({
  action: z.enum(['approve', 'edit', 'reject']),
  editedArgs: z.record(z.string(), z.unknown()).optional(),
  reason: z.string().optional(),
});
export type HumanDecision = z.infer<typeof HumanDecisionSchema>;
