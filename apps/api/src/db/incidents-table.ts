import { pgTable, uuid, varchar, timestamp, jsonb, text } from 'drizzle-orm/pg-core';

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

export type Incident = typeof incidents.$inferSelect;
export type NewIncident = typeof incidents.$inferInsert;
