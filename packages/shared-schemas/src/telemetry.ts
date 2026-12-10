import { z } from 'zod';

export const LogLevelSchema = z.enum(['INFO', 'WARN', 'ERROR', 'FATAL']);
export type LogLevel = z.infer<typeof LogLevelSchema>;

export const ServiceLogSchema = z.object({
  id: z.number(),
  serviceName: z.string(),
  environment: z.string(),
  level: LogLevelSchema,
  message: z.string(),
  metadata: z.record(z.string(), z.unknown()).optional().nullable(),
  timestamp: z.string().describe('ISO 8601 timestamp'),
});
export type ServiceLog = z.infer<typeof ServiceLogSchema>;

export const DeploymentSchema = z.object({
  id: z.uuid(),
  serviceName: z.string(),
  version: z.string(),
  commitSha: z.string(),
  deployedBy: z.string(),
  status: z.enum(['SUCCESS', 'FAILED', 'ROLLED_BACK']),
  deployedAt: z.string().describe('ISO 8601 timestamp'),
});
export type Deployment = z.infer<typeof DeploymentSchema>;
