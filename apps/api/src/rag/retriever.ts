import { Embeddings } from '@langchain/core/embeddings';
import { and, asc, cosineDistance, eq, gte, SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createEmbeddingsModel } from '../llm/factory.js';
import { db, runbook } from '../db/index.js';

export const RetrieveRunbooksInputSchema = z.object({
  query: z.string().min(1),
  serviceName: z.string().min(1).optional(),
  environment: z.enum(['production', 'staging']).optional(),
  severity: z.enum(['P1', 'P2', 'P3', 'P4']).optional(),
  topK: z.number().int().min(1).max(20).default(4),
  minSimilarity: z.number().min(0).max(1).default(0.35),
});

export interface RetrievedChunk {
  id: string;
  runbookId: string;
  title: string;
  serviceName: string;
  environment: string;
  severity: string;
  sectionTitle: string;
  content: string;
  similarity: number;
}

export async function retrieveRunbooks(
  input: z.input<typeof RetrieveRunbooksInputSchema>,
  embeddingsModel: Embeddings = createEmbeddingsModel(),
): Promise<RetrievedChunk[]> {
  const { query, serviceName, environment, severity, topK, minSimilarity } =
    RetrieveRunbooksInputSchema.parse(input);
  const queryVector = await embeddingsModel.embedQuery(query);
  const similarityExpr =
    sql<number>`1 - (${cosineDistance(runbook.embedding, queryVector)})`.mapWith(Number);

  const conditions: SQL[] = [];
  if (serviceName) {
    conditions.push(eq(runbook.serviceName, serviceName));
  }
  if (environment) {
    conditions.push(eq(runbook.environment, environment));
  }
  if (severity) {
    conditions.push(eq(runbook.severity, severity));
  }

  conditions.push(gte(similarityExpr, minSimilarity));

  return await db
    .select({
      id: runbook.id,
      runbookId: runbook.runbookId,
      title: runbook.title,
      serviceName: runbook.serviceName,
      environment: runbook.environment,
      severity: runbook.severity,
      sectionTitle: runbook.sectionTitle,
      content: runbook.content,
      similarity: similarityExpr,
    })
    .from(runbook)
    .where(and(...conditions))
    .orderBy(asc(cosineDistance(runbook.embedding, queryVector)))
    .limit(topK);
}
