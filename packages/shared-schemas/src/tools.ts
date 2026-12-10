import { z } from 'zod';
import { DeploymentSchema, LogLevelSchema, ServiceLogSchema } from './telemetry.js';
import { SeveritySchema } from './incidents.js';

// Tool Input Schemas
export const QueryLogsInputSchema = z.object({
  serviceName: z.string().min(1),
  level: LogLevelSchema.optional(),
  sinceMinutes: z.number().int().min(1).max(1440).default(30),
  limit: z.number().int().min(1).max(100).default(50),
});
export type QueryLogsInput = z.infer<typeof QueryLogsInputSchema>;

export const GetRecentDeploysInputSchema = z.object({
  serviceName: z.string().min(1),
  limit: z.number().int().min(1).max(20).default(5),
});
export type GetRecentDeploysInput = z.infer<typeof GetRecentDeploysInputSchema>;

export const CheckServiceHealthInputSchema = z.object({
  serviceName: z.string().min(1),
});
export type CheckServiceHealthInput = z.infer<typeof CheckServiceHealthInputSchema>;

export const RollbackFeatureFlagInputSchema = z.object({
  flagName: z.string().min(1),
  serviceName: z.string().min(1),
  idempotencyKey: z.string().min(8),
  reason: z.string().min(5),
});
export type RollbackFeatureFlagInput = z.infer<typeof RollbackFeatureFlagInputSchema>;

export const CreateGithubIssueInputSchema = z.object({
  title: z.string().min(5),
  serviceName: z.string().min(1),
  body: z.string().min(10),
  severity: SeveritySchema,
  idempotencyKey: z.string().min(8),
});
export type CreateGithubIssueInput = z.infer<typeof CreateGithubIssueInputSchema>;

// Tool Output Schemas
export const QueryLogsOutputSchema = z.object({
  logs: z.array(ServiceLogSchema),
  count: z.number(),
});
export type QueryLogsOutput = z.infer<typeof QueryLogsOutputSchema>;

export const GetRecentDeploysOutputSchema = z.object({
  deployments: z.array(DeploymentSchema),
  count: z.number(),
});
export type GetRecentDeploysOutput = z.infer<typeof GetRecentDeploysOutputSchema>;

export const CheckServiceHealthOutputSchema = z.object({
  serviceName: z.string(),
  status: z.enum(['HEALTHY', 'DEGRADED', 'CRITICAL']),
  errorRate: z.number(),
  activeIncidentCount: z.number(),
});
export type CheckServiceHealthOutput = z.infer<typeof CheckServiceHealthOutputSchema>;

export const RollbackFeatureFlagOutputSchema = z.object({
  success: z.boolean(),
  flagName: z.string(),
  previousState: z.boolean(),
  newState: z.boolean(),
  auditLogId: z.uuid(),
});
export type RollbackFeatureFlagOutput = z.infer<typeof RollbackFeatureFlagOutputSchema>;

export const CreateGithubIssueOutputSchema = z.object({
  issueId: z.string(),
  issueUrl: z.string(),
  status: z.string(),
});
export type CreateGithubIssueOutput = z.infer<typeof CreateGithubIssueOutputSchema>;
