import { z } from 'zod';

// 1. Severity Enums
export const SeveritySchema = z.enum(['P1', 'P2', 'P3', 'P4']);
export type Severity = z.infer<typeof SeveritySchema>;

// 2. Incident Status Enums
export const IncidentStatusSchema = z.enum(['TRIGGERED', 'INVESTIGATING', 'MITIGATED', 'RESOLVED']);
export type IncidentStatus = z.infer<typeof IncidentStatusSchema>;

// 3. Inbound Alert Webhook Payload Contract
// Validates incoming alerts from monitoring systems (e.g. Datadog, Prometheus)
export const AlertPayloadSchema = z.object({
  serviceName: z
    .string()
    .min(1, 'serviceName is required')
    .describe('The name of the affected service (e.g., checkout-service)'),
  title: z.string().min(1, 'title is required').describe('Short summary of the alert or anomaly'),
  severity: SeveritySchema.describe('Incident priority level'),
  description: z
    .string()
    .min(1, 'description is required')
    .describe('Detailed context or error message from the monitoring system'),
  metricDetails: z
    .record(z.string(), z.unknown())
    .optional()
    .describe('Arbitrary metric key-values (e.g., error_rate: 0.42)'),
  timestamp: z.coerce.date().optional().describe('ISO 8601 timestamp of when the alert was fired'),
});
export type AlertPayload = z.infer<typeof AlertPayloadSchema>;

// 4. Stored Incident Contract (Full entity from DB)
export const IncidentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  serviceName: z.string(),
  severity: SeveritySchema,
  status: IncidentStatusSchema,
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type Incident = z.infer<typeof IncidentSchema>;
