import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  bigserial,
  timestamp,
  jsonb,
} from 'drizzle-orm/pg-core';

// 1. Incidents Table
export const incidents = pgTable('incidents', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: varchar('title', { length: 255 }).notNull(),
  serviceName: varchar('service_name', { length: 100 }).notNull(),
  severity: varchar('severity', { length: 10 }).notNull(), // 'P1' | 'P2' | 'P3' | 'P4'
  status: varchar('status', { length: 50 }).notNull().default('TRIGGERED'), // 'TRIGGERED' | 'INVESTIGATING' | 'MITIGATED' | 'RESOLVED'
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. Service Logs Table (High-volume telemetry)
export const serviceLogs = pgTable('service_logs', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  serviceName: varchar('service_name', { length: 100 }).notNull(),
  environment: varchar('environment', { length: 50 }).notNull().default('production'),
  level: varchar('level', { length: 20 }).notNull(), // 'INFO' | 'WARN' | 'ERROR' | 'FATAL'
  message: text('message').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  timestamp: timestamp('timestamp', { withTimezone: true }).defaultNow().notNull(),
});

// 3. Deployments Table (Correlating releases with incident spikes)
export const deployments = pgTable('deployments', {
  id: uuid('id').defaultRandom().primaryKey(),
  serviceName: varchar('service_name', { length: 100 }).notNull(),
  version: varchar('version', { length: 50 }).notNull(),
  commitSha: varchar('commit_sha', { length: 40 }).notNull(),
  deployedBy: varchar('deployed_by', { length: 100 }).notNull(),
  status: varchar('status', { length: 50 }).notNull(), // 'SUCCESS' | 'FAILED' | 'ROLLED_BACK'
  deployedAt: timestamp('deployed_at', { withTimezone: true }).defaultNow().notNull(),
});

// 4. Feature Flags Table (Remediation target)
export const featureFlags = pgTable('feature_flags', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 100 }).unique().notNull(),
  serviceName: varchar('service_name', { length: 100 }).notNull(),
  enabled: boolean('enabled').notNull().default(false),
  rolloutPercentage: integer('rollout_percentage').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  updatedBy: varchar('updated_by', { length: 100 }).notNull(),
});

// 5. Audit Logs Table (Enforcing idempotency & remediation tracking)
export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  action: varchar('action', { length: 100 }).notNull(),
  target: varchar('target', { length: 100 }).notNull(),
  idempotencyKey: varchar('idempotency_key', { length: 255 }).unique().notNull(),
  executedBy: varchar('executed_by', { length: 100 }).notNull(),
  details: jsonb('details').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 6. Alerts Table
export const alerts = pgTable('alerts', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: varchar('title', { length: 255 }).notNull(),
  serviceName: varchar('service_name', { length: 100 }).notNull(),
  severity: varchar('severity', { length: 10 }).notNull(), // 'P1' | 'P2' | 'P3' | 'P4'
  description: text('description').notNull(),
  metricDetails: jsonb('metric_details').$type<Record<string, unknown>>(),
  timestamp: timestamp('timestamp', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  incidentId: uuid('incident_id').references(() => incidents.id, { onDelete: 'cascade' }).notNull(),
});

// TypeScript Types automatically inferred from Drizzle schemas!
export type Incident = typeof incidents.$inferSelect;
export type NewIncident = typeof incidents.$inferInsert;

export type ServiceLog = typeof serviceLogs.$inferSelect;
export type NewServiceLog = typeof serviceLogs.$inferInsert;

export type Deployment = typeof deployments.$inferSelect;
export type NewDeployment = typeof deployments.$inferInsert;

export type FeatureFlag = typeof featureFlags.$inferSelect;
export type NewFeatureFlag = typeof featureFlags.$inferInsert;

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;

export type Alert = typeof alerts.$inferSelect;
export type NewAlert = typeof alerts.$inferInsert;
