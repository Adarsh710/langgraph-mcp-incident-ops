import { index, integer, pgSchema, text, uuid, varchar, vector } from 'drizzle-orm/pg-core';

// Runbook table
export const ragSchema = pgSchema('rag');

export const runbook = ragSchema.table(
  'runbook_chunks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runbookId: varchar('runbook_id', { length: 100 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    serviceName: varchar('service_name', { length: 100 }).notNull(),
    environment: varchar('environment', { length: 50 }).notNull(),
    severity: varchar('severity', { length: 10 }).notNull(),
    tags: text('tags').array().notNull(),
    sectionTitle: varchar('section_title', { length: 255 }).notNull(),
    chunkIndex: integer('chunk_index').notNull(),
    content: text('content').notNull(),
    embedding: vector('embedding', { dimensions: 768 }).notNull(),
  },
  (table) => [
    index('runbook_chunks_service_env_idx').on(table.serviceName, table.environment),
    index('runbook_chunks_embedding_idx').using('hnsw', table.embedding.op('vector_cosine_ops')),
  ],
);
