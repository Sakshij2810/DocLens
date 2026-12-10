import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY_MISSING");

const ai = new GoogleGenAI({ apiKey });

export async function embedQuery(text: string): Promise<number[]> {
  const response = await ai.models.embedContent({
    model: process.env.GEMINI_EMBEDDING_MODEL ?? "gemini-embedding-2",
    contents: [text],
    config: {
      outputDimensionality: 768,
      taskType: "RETRIEVAL_QUERY",
    },
  });

  const vector = response.embeddings?.[0]?.values;
  if (!vector || vector.length !== 768 || !vector.every(Number.isFinite)) {
    throw new Error("EMBEDDING_VECTOR_INVALID");
  }
  return vector;
}
