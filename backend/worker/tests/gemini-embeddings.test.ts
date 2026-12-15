// backend/worker/tests/gemini-embeddings.test.ts ->	Tests embedding-related functionality.

import assert from "node:assert/strict";
import test from "node:test";
import {
  GeminiEmbeddings,
  type EmbeddingClient,
} from "../src/embeddings/gemini-embeddings.js";

function vector(value: number): number[] {
  return Array.from({ length: 768 }, () => value);
}

function fakeClient(embed: EmbeddingClient["embedContent"]): EmbeddingClient {
  return { embedContent: embed };
}

test("embeds documents in batches and preserves input order", async () => {
  const calls: string[][] = [];

  const service = new GeminiEmbeddings(
    fakeClient(async ({ contents }) => {
      const documents =
        typeof contents === "string"
          ? [contents]
          : contents.map((content) =>
              content.parts.map((part) => part.text).join(""),
            );

      calls.push(documents);

      return {
        embeddings: documents.map((content) => ({
          values: vector(content.length),
        })),
      };
    }),
    { batchSize: 2 },
  );

  const result = await service.embedDocuments(["a", "bb", "ccc"]);

  assert.deepEqual(calls, [["a", "bb"], ["ccc"]]);
  assert.equal(result.length, 3);
  assert.equal(result[0]?.[0], 1);
  assert.equal(result[1]?.[0], 2);
  assert.equal(result[2]?.[0], 3);
});

test("returns an empty array without calling the client", async () => {
  let called = false;
  const service = new GeminiEmbeddings(
    fakeClient(async () => {
      called = true;
      return { embeddings: [] };
    }),
  );

  assert.deepEqual(await service.embedDocuments([]), []);
  assert.equal(called, false);
});

test("rejects blank input", async () => {
  const service = new GeminiEmbeddings(
    fakeClient(async () => ({ embeddings: [] })),
  );

  await assert.rejects(service.embedDocuments(["valid text", "  "]), {
    message: "EMBEDDING_INPUT_EMPTY",
  });
});

test("rejects a response with the wrong number of vectors", async () => {
  const service = new GeminiEmbeddings(
    fakeClient(async () => ({ embeddings: [] })),
  );

  await assert.rejects(service.embedDocuments(["one"]), {
    message: "EMBEDDING_RESPONSE_COUNT_MISMATCH",
  });
});

test("rejects missing or incorrectly sized vectors", async () => {
  const missing = new GeminiEmbeddings(
    fakeClient(async () => ({ embeddings: [{}] })),
  );

  await assert.rejects(missing.embedDocuments(["one"]), {
    message: "EMBEDDING_VECTOR_INVALID",
  });

  const incorrect = new GeminiEmbeddings(
    fakeClient(async () => ({ embeddings: [{ values: [1, 2, 3] }] })),
  );

  await assert.rejects(incorrect.embedDocuments(["one"]), {
    message: "EMBEDDING_VECTOR_INVALID",
  });
});

test("rejects non-finite vector values", async () => {
  const values = vector(0.5);
  values[10] = Number.NaN;

  const service = new GeminiEmbeddings(
    fakeClient(async () => ({ embeddings: [{ values }] })),
  );

  await assert.rejects(service.embedDocuments(["one"]), {
    message: "EMBEDDING_VECTOR_INVALID",
  });
});

test("rejects dimensions that do not match the database schema", () => {
  assert.throws(
    () =>
      new GeminiEmbeddings(
        fakeClient(async () => ({ embeddings: [] })),
        { dimensions: 512 },
      ),
    { message: "EMBEDDING_DIMENSIONS_MISMATCH" },
  );
});

test("rejects batch sizes outside the supported range", () => {
  assert.throws(
    () =>
      new GeminiEmbeddings(
        fakeClient(async () => ({ embeddings: [] })),
        { batchSize: 33 },
      ),
    { message: "EMBEDDING_BATCH_SIZE_INVALID" },
  );
});
