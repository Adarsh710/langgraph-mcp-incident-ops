import fs from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { z } from 'zod';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { db, pool, runbook } from '../db/index.js';
import { createEmbeddingsModel } from '../llm/factory.js';

const FrontmatterSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  service_name: z.string().min(1),
  environment: z.enum(['production', 'staging']),
  severity: z.enum(['P1', 'P2', 'P3', 'P4']),
  tags: z.array(z.coerce.string()).default([]),
});

type RunbookMetadata = z.infer<typeof FrontmatterSchema>;

interface Section {
  sectionTitle: string;
  text: string;
}

interface ChunkDraft {
  runbookId: string;
  title: string;
  serviceName: string;
  environment: string;
  severity: string;
  tags: string[];
  sectionTitle: string;
  chunkIndex: number;
  content: string;
}

async function loadRunbook(filePath: string) {
  const raw = await fs.readFile(filePath, 'utf-8');
  const { data, content } = matter(raw);
  const metadata = FrontmatterSchema.parse(data);
  return { metadata, body: content.trim() };
}

function extractSections(markdown: string): Section[] {
  const sections: Section[] = [];
  let currentTitle = 'Overview';
  let buffer: string[] = [];

  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('# ') && !line.startsWith('## ')) {
      // Skip H1 document title since title is stored in frontmatter
      continue;
    }

    if (line.startsWith('## ')) {
      const text = buffer.join('\n').trim();
      if (text.length > 0) {
        sections.push({ sectionTitle: currentTitle, text });
      }
      currentTitle = line.slice(3).trim();
      buffer = [];
    } else {
      buffer.push(line);
    }
  }

  const remaining = buffer.join('\n').trim();
  if (remaining.length > 0) {
    sections.push({ sectionTitle: currentTitle, text: remaining });
  }

  return sections;
}

async function buildChunkDrafts(
  metadata: RunbookMetadata,
  body: string,
  splitter: RecursiveCharacterTextSplitter,
): Promise<ChunkDraft[]> {
  const sections = extractSections(body);
  const drafts: ChunkDraft[] = [];
  let chunkIndex = 0;

  for (const section of sections) {
    const subChunks = await splitter.splitText(section.text);

    for (const chunkText of subChunks) {
      const enrichedContent = [
        `[${metadata.title} | Service: ${metadata.service_name} | Env: ${metadata.environment} | Section: ${section.sectionTitle}]`,
        chunkText.trim(),
      ].join('\n');

      drafts.push({
        runbookId: metadata.id,
        title: metadata.title,
        serviceName: metadata.service_name,
        environment: metadata.environment,
        severity: metadata.severity,
        tags: metadata.tags,
        sectionTitle: section.sectionTitle,
        chunkIndex,
        content: enrichedContent,
      });
      chunkIndex += 1;
    }
  }

  return drafts;
}

async function ingest() {
  const runbooksDir = path.resolve(import.meta.dirname, '../../../../docs/runbooks');
  const entries = await fs.readdir(runbooksDir);
  const mdFiles = entries.filter((name) => name.endsWith('.md')).sort();

  if (mdFiles.length === 0) {
    throw new Error(`No markdown runbooks found in ${runbooksDir}`);
  }

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 800,
    chunkOverlap: 100,
  });

  const allDrafts: ChunkDraft[] = [];

  for (const fileName of mdFiles) {
    const filePath = path.join(runbooksDir, fileName);
    const { metadata, body } = await loadRunbook(filePath);
    const fileDrafts = await buildChunkDrafts(metadata, body, splitter);
    allDrafts.push(...fileDrafts);
  }

  console.log(`📄 Parsed ${mdFiles.length} runbooks into ${allDrafts.length} chunks.`);
  console.log('🧠 Generating embeddings...');

  const embeddingsModel = createEmbeddingsModel();
  const BATCH_SIZE = 50;
  const rowsToInsert: Array<ChunkDraft & { embedding: number[] }> = [];

  for (let i = 0; i < allDrafts.length; i += BATCH_SIZE) {
    const batch = allDrafts.slice(i, i + BATCH_SIZE);
    const vectors = await embeddingsModel.embedDocuments(batch.map((c) => c.content));

    for (let j = 0; j < batch.length; j += 1) {
      const draft = batch[j];
      const vector = vectors[j];
      if (!draft || !vector) {
        throw new Error(`Missing embedding at batch index ${i + j}`);
      }
      rowsToInsert.push({ ...draft, embedding: vector });
    }
  }

  console.log('💾 Indexing chunks into pgvector...');
  await db.transaction(async (tx) => {
    await tx.delete(runbook);
    await tx.insert(runbook).values(rowsToInsert);
  });

  console.log(`✅ Indexed ${rowsToInsert.length} chunks from ${mdFiles.length} runbooks.`);
}

ingest()
  .catch((err) => {
    console.error('❌ Runbook ingestion failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
