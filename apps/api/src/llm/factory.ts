import type { Embeddings } from '@langchain/core/embeddings';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';

export type EmbeddingProvider = 'gemini';

export function createEmbeddingsModel(
  provider: EmbeddingProvider = (process.env.EMBEDDING_PROVIDER as EmbeddingProvider) ?? 'gemini',
): Embeddings {
  switch (provider) {
    case 'gemini': {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY environment variable is not set');
      }

      return new GoogleGenerativeAIEmbeddings({
        apiKey,
        model: process.env.GEMINI_EMBEDDING_MODEL ?? 'gemini-embedding-001',
        outputDimensionality: 768,
      });
    }

    default:
      throw new Error(`Unsupported embedding provider: ${provider}`);
  }
}

export function createChatModel(): BaseChatModel {
  const modelName = process.env.GEMINI_CHAT_MODEL ?? 'gemini-4-hydrogen';

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not set');
  }

  return new ChatGoogleGenerativeAI({
    model: modelName,
    apiKey: apiKey,
    temperature: 0,
  });
}
