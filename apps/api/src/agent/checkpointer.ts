import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import type pg from 'pg';
import { pool } from '../db/index.js';

export const CHECKPOINT_SCHEMA = 'langgraph';

export async function initCheckpointer(pgPool: pg.Pool = pool): Promise<PostgresSaver> {
  await pgPool.query(`CREATE SCHEMA IF NOT EXISTS "${CHECKPOINT_SCHEMA}"`);

  const checkpointer = new PostgresSaver(pgPool, undefined, {
    schema: CHECKPOINT_SCHEMA,
  });

  await checkpointer.setup();
  return checkpointer;
}
