import assert from "node:assert/strict";
import test from "node:test";
import { chunkPdf } from "../src/ingestion/chunker.js";
import type {
  ExtractedPage,
  PdfExtractionResult,
} from "../src/ingestion/pdf-extractor.js";

function normalizeForTest(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(/\s+/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function createPage(
  pageNumber: number,
  lines: string[],
  tableRows: string[][] = [],
  tableGroupIndexes: number[] = [],
): ExtractedPage {
  return {
    pageNumber,
    width: 612,
    height: 792,
    text: lines.join("\n"),
    lines: lines.map((text, index) => ({
      text,
      x: 50,
      y: 750 - index * 20,
    })),
    tableRows: tableRows.map((cells, rowIndex) => {
      const sourceLineIndex = lines.findIndex(
        (line) =>
          normalizeForTest(line) ===
          normalizeForTest(cells.join(" ")),
      );

      if (sourceLineIndex < 0) {
        throw new Error("TEST_TABLE_SOURCE_LINE_NOT_FOUND");
      }

      return {
        pageNumber,
        tableGroupIndex: tableGroupIndexes[rowIndex] ?? 0,
        cells,
        sourceLineIndexes: [sourceLineIndex],
      };
    }),
    characterCount: lines.join("\n").length,
    quality: "good",
    containsImages: false,
    likelyScanned: false,
  };
}

function createExtraction(pages: ExtractedPage[]): PdfExtractionResult {
  const totalCharacters = pages.reduce(
    (total, page) => total + page.characterCount,
    0,
  );

  return {
    pageCount: pages.length,
    pages,
    totalCharacters,
    emptyPageCount: 0,
    lowQualityPageCount: 0,
    likelyScannedPageCount: 0,
  };
}

test("preserves source page metadata without crossing page boundaries", () => {
  const result = createExtraction([
    createPage(1, ["Employee Policy", "Annual leave is provided."]),
    createPage(2, ["Leave Procedure", "Submit requests to your manager."]),
  ]);

  const chunks = chunkPdf(result);

  assert.equal(chunks.length, 2);
  assert.equal(chunks[0]?.pageStart, 1);
  assert.equal(chunks[0]?.pageEnd, 1);
  assert.equal(chunks[1]?.pageStart, 2);
  assert.equal(chunks[1]?.pageEnd, 2);
  assert.match(chunks[0]?.content ?? "", /Employee Policy/);
  assert.match(chunks[1]?.content ?? "", /Leave Procedure/);
});

test("splits long text within the configured limit and preserves overlap", () => {
  const first = "A".repeat(70);
  const second = "B".repeat(70);
  const text = `${first} ${second}`;

  const chunks = chunkPdf(
    createExtraction([createPage(1, [text])]),
    { maxCharacters: 100, overlapCharacters: 20 },
  );

  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((chunk) => chunk.content.length <= 100));
  assert.ok(chunks[0]?.content.endsWith("A".repeat(20)));
  assert.ok(chunks[1]?.content.startsWith("A".repeat(20)));
  assert.ok(chunks.every((chunk) => chunk.pageStart === 1));
});

test("preserves table columns using explicit separators", () => {
  const result = createExtraction([
    createPage(
      1,
      ["Policy ID Description Limit", "POL-001 Annual leave 30 days"],
      [
        ["Policy ID", "Description", "Limit"],
        ["POL-001", "Annual leave", "30 days"],
      ],
    ),
  ]);

  const chunks = chunkPdf(result);

  assert.match(chunks[0]?.content ?? "", /Policy ID \| Description \| Limit/);
  assert.match(chunks[0]?.content ?? "", /POL-001 \| Annual leave \| 30 days/);
});

test("repeats table headers when rows span multiple chunks", () => {
  const header = ["Policy ID", "Description"];
  const firstRow = ["POL-001", "A".repeat(45)];
  const secondRow = ["POL-002", "B".repeat(45)];
  const thirdRow = ["POL-003", "C".repeat(45)];

  const lines = [header, firstRow, secondRow, thirdRow].map(
    (cells) => cells.join(" "),
  );

  const result = createExtraction([
    createPage(1, lines, [header, firstRow, secondRow, thirdRow]),
  ]);

  const chunks = chunkPdf(result, {
    maxCharacters: 100,
    overlapCharacters: 10,
  });

  assert.ok(chunks.length >= 2);

  for (const chunk of chunks) {
    assert.ok(
      chunk.content.includes("Policy ID | Description"),
      `Missing table header in chunk: ${chunk.content}`,
    );
  }

  assert.ok(chunks.some((chunk) => chunk.content.includes("POL-001")));
  assert.ok(chunks.some((chunk) => chunk.content.includes("POL-002")));
  assert.ok(chunks.some((chunk) => chunk.content.includes("POL-003")));
});

test("preserves overlap when consecutive blocks exceed the chunk limit", () => {
  const first = "A".repeat(90);
  const second = "B".repeat(90);

  const chunks = chunkPdf(
    createExtraction([createPage(1, [first, second])]),
    { maxCharacters: 100, overlapCharacters: 20 },
  );

  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((chunk) => chunk.content.length <= 100));
  assert.ok(chunks[1]?.content.startsWith("A".repeat(20)));
  const preservedBCharacters = chunks.reduce(
    (total, chunk) =>
      total + (chunk.content.match(/B/g)?.length ?? 0),
    0,
  );
  assert.ok(preservedBCharacters >= 90);
});

test("rejects invalid chunk size and overlap settings", () => {
  const result = createExtraction([
    createPage(1, ["A short paragraph."]),
  ]);

  assert.throws(
    () => chunkPdf(result, { maxCharacters: 50 }),
    /CHUNK_MAX_CHARACTERS_INVALID/,
  );

  assert.throws(
    () => chunkPdf(result, {
      maxCharacters: 100,
      overlapCharacters: 100,
    }),
    /CHUNK_OVERLAP_INVALID/,
  );
});

test("preserves overlap between consecutive text blocks", () => {
  const first = "A".repeat(70);
  const second = "B".repeat(70);

  const chunks = chunkPdf(
    createExtraction([createPage(1, [first, second])]),
    { maxCharacters: 100, overlapCharacters: 20 },
  );

  assert.ok(chunks.length >= 2);
  assert.ok(chunks[0]?.content.endsWith("A".repeat(20)));
  assert.ok(chunks[1]?.content.startsWith("A".repeat(20)));
  assert.ok(chunks[1]?.content.includes("B".repeat(70)));
});

test("splits oversized table rows without losing their header or cell content", () => {
  const header = ["Policy ID", "Description"];
  const row = ["POL-004", "D".repeat(220)];
  const lines = [header, row].map((cells) => cells.join(" "));

  const chunks = chunkPdf(
    createExtraction([createPage(1, lines, [header, row])]),
    { maxCharacters: 100, overlapCharacters: 10 },
  );

  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((chunk) => chunk.content.length <= 100));
  assert.ok(chunks.every((chunk) =>
    chunk.content.includes("Policy ID | Description"),
  ));
  assert.ok(chunks.some((chunk) => chunk.content.includes("POL-004")));
  assert.ok(chunks.some((chunk) => chunk.content.includes("D".repeat(30))));
});


test("keeps separate adjacent tables with their own headers", () => {
  const firstHeader = ["BENEFIT", "ANNUAL LIMIT"];
  const firstRow = ["Annual leave", "30 days"];
  const secondHeader = ["TRAVEL", "ANNUAL LIMIT"];
  const secondRow = ["Travel allowance", "INR 40000"];

  const rows = [
    firstHeader,
    firstRow,
    secondHeader,
    secondRow,
  ];

  const lines = rows.map((cells) => cells.join(" "));

  const chunks = chunkPdf(
    createExtraction([
      createPage(
        1,
        lines,
        rows,
        [0, 0, 1, 1],
      ),
    ]),
  );

  assert.equal(chunks.length, 2);

  assert.match(chunks[0]?.content ?? "", /BENEFIT \| ANNUAL LIMIT/);
  assert.match(chunks[0]?.content ?? "", /Annual leave \| 30 days/);
  assert.doesNotMatch(chunks[0]?.content ?? "", /TRAVEL/);

  assert.match(chunks[1]?.content ?? "", /TRAVEL \| ANNUAL LIMIT/);
  assert.match(chunks[1]?.content ?? "", /Travel allowance \| INR 40000/);
  assert.doesNotMatch(chunks[1]?.content ?? "", /BENEFIT/);
});
