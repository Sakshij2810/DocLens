// backend/worker/src/embeddings/gemini-embeddings.ts ->	Communicates with Gemini to generate vector embeddings from extracted document text.

import { GoogleGenAI } from "@google/genai";

export const EMBEDDING_DIMENSIONS = 768;
const MAX_BATCH_SIZE = 32;

export interface EmbeddingClient {
  embedContent(params: {
    model: string;
    contents: string | Array<{ parts: Array<{ text: string }> }>;
    config: { outputDimensionality: number; taskType: string };
  }): Promise<{ embeddings?: Array<{ values?: number[] }> }>;
}

export interface EmbeddingOptions {
  model?: string;
  dimensions?: number;
  batchSize?: number;
}

function validateVector(values: number[] | undefined): number[] {
  if (
    !values ||
    values.length !== EMBEDDING_DIMENSIONS ||
    !values.every(Number.isFinite)
  ) {
    throw new Error("EMBEDDING_VECTOR_INVALID");
  }

  return values;
}

export class GeminiEmbeddings {
  private readonly model: string;
  private readonly dimensions: number;
  private readonly batchSize: number;

  constructor(
    private readonly client: EmbeddingClient,
    options: EmbeddingOptions = {},
  ) {
    this.model = options.model ?? "gemini-embedding-2";
    this.dimensions = options.dimensions ?? EMBEDDING_DIMENSIONS;
    this.batchSize = options.batchSize ?? MAX_BATCH_SIZE;

    if (this.dimensions !== EMBEDDING_DIMENSIONS) {
      throw new Error("EMBEDDING_DIMENSIONS_MISMATCH");
    }

    if (
      !Number.isInteger(this.batchSize) ||
      this.batchSize < 1 ||
      this.batchSize > MAX_BATCH_SIZE
    ) {
      throw new Error("EMBEDDING_BATCH_SIZE_INVALID");
    }
  }

  async embedQuery(text: string): Promise<number[]> {
    if (!text.trim()) throw new Error("EMBEDDING_INPUT_EMPTY");
    const response = await this.client.embedContent({
      model: this.model,
      contents: text,
      config: {
        outputDimensionality: this.dimensions,
        taskType: "RETRIEVAL_QUERY",
      },
    });
    return validateVector(response.embeddings?.[0]?.values);
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    if (texts.some((text) => !text.trim())) {
      throw new Error("EMBEDDING_INPUT_EMPTY");
    }

    const vectors: number[][] = [];

    for (let offset = 0; offset < texts.length; offset += this.batchSize) {
      const batch = texts.slice(offset, offset + this.batchSize);

      const response = await this.client.embedContent({
        model: this.model,
        // Gemini Embedding 2 treats multiple text parts in one Content
        // as a single document. Use one Content object per chunk so each
        // chunk receives its own embedding.
        contents: batch.map((text) => ({
          parts: [{ text }],
        })),
        config: {
          outputDimensionality: this.dimensions,
          taskType: "RETRIEVAL_DOCUMENT",
        },
      });

      if (!response.embeddings || response.embeddings.length !== batch.length) {
        throw new Error("EMBEDDING_RESPONSE_COUNT_MISMATCH");
      }

      for (const embedding of response.embeddings) {
        vectors.push(validateVector(embedding.values));
      }
    }

    return vectors;
  }
}

export function createGeminiEmbeddings(
  apiKey: string,
  options: EmbeddingOptions = {},
): GeminiEmbeddings {
  if (!apiKey.trim()) {
    throw new Error("GEMINI_API_KEY_MISSING");
  }

  const ai = new GoogleGenAI({ apiKey });

  return new GeminiEmbeddings(
    {
      embedContent: (params) => ai.models.embedContent(params),
    },
    options,
  );
}
