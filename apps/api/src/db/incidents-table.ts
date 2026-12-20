import { pgTable, uuid, varchar, timestamp } from 'drizzle-orm/pg-core';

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

export type Incident = typeof incidents.$inferSelect;
export type NewIncident = typeof incidents.$inferInsert;
