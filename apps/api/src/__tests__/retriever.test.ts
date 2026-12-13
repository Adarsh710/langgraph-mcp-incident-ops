import { describe, it, expect, afterAll } from 'vitest';
import { Embeddings } from '@langchain/core/embeddings';
import { pool } from '../db/index.js';
import { retrieveRunbooks } from '../rag/retriever.js';

class FakeEmbeddings extends Embeddings {
  constructor() {
    super({});
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return texts.map(() => new Array<number>(768).fill(0));
  }

  async embedQuery(): Promise<number[]> {
    return new Array<number>(768).fill(0);
  }
}

const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY);

describe('Metadata-Filtered Runbook Retriever', () => {
  afterAll(async () => {
    await pool.end();
  });

  it('rejects invalid input parameters via Zod before embedding', async () => {
    const fakeEmbeddings = new FakeEmbeddings();

    await expect(retrieveRunbooks({ query: '' }, fakeEmbeddings)).rejects.toThrow();
    await expect(
      retrieveRunbooks({ query: '503 error', topK: 0 }, fakeEmbeddings),
    ).rejects.toThrow();
    await expect(
      retrieveRunbooks({ query: '503 error', minSimilarity: 1.5 }, fakeEmbeddings),
    ).rejects.toThrow();
  });

  it.skipIf(!hasGeminiKey)(
    'retrieves checkout production runbook and excludes staging/payment distractors',
    async () => {
      const results = await retrieveRunbooks({
        query: 'HTTP 503 ERR_DB_POOL_EXHAUSTED on POST /api/v2/checkout',
        serviceName: 'checkout-service',
        environment: 'production',
        topK: 4,
      });

      expect(results.length).toBeGreaterThan(0);
      expect(results[0]?.runbookId).toBe('rb-checkout-db-pool-exhaustion');

      for (const chunk of results) {
        expect(chunk.serviceName).toBe('checkout-service');
        expect(chunk.environment).toBe('production');
      }

      // Verify results are ordered by descending similarity
      for (let i = 1; i < results.length; i += 1) {
        expect(results[i - 1]!.similarity).toBeGreaterThanOrEqual(results[i]!.similarity);
      }
    },
  );

  it.skipIf(!hasGeminiKey)('isolates staging runbooks when environment is staging', async () => {
    const results = await retrieveRunbooks({
      query: 'HTTP 503 ERR_DB_POOL_EXHAUSTED on POST /api/v2/checkout',
      serviceName: 'checkout-service',
      environment: 'staging',
      topK: 3,
    });

    expect(results.length).toBeGreaterThan(0);
    expect(results[0]?.runbookId).toBe('rb-checkout-staging-503-reset');
    expect(results.every((c) => c.environment === 'staging')).toBe(true);
  });

  it.skipIf(!hasGeminiKey)(
    'isolates payment-gateway DB pool runbook when serviceName is payment-gateway',
    async () => {
      const results = await retrieveRunbooks({
        query: 'HTTP 503 ERR_DB_POOL_EXHAUSTED connection pool timeout',
        serviceName: 'payment-gateway',
        environment: 'production',
        topK: 3,
      });

      expect(results.length).toBeGreaterThan(0);
      expect(results[0]?.runbookId).toBe('rb-payment-db-pool-exhaustion');
      expect(results.every((c) => c.serviceName === 'payment-gateway')).toBe(true);
    },
  );
});
