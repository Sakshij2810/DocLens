// backend/worker/tests/pdf-extractor.test.ts ->	Tests PDF extraction functionality.

import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import PDFDocument from "pdfkit";
import { extractPdf } from "../src/ingestion/pdf-extractor.js";

async function createPdf(
  build: (document: PDFKit.PDFDocument) => void,
): Promise<Buffer> {
  const document = new PDFDocument({ autoFirstPage: true });
  const chunks: Buffer[] = [];

  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  build(document);
  document.end();
  await once(document, "end");

  return Buffer.concat(chunks);
}

test("extracts text while preserving page boundaries", async () => {
  const pdf = await createPdf((document) => {
    document.fontSize(16).text("Employee Policy", 50, 50);
    document.fontSize(11).text("Employees receive annual leave.", 50, 90);

    document.addPage();
    document.fontSize(16).text("Leave Procedure", 50, 50);
    document.fontSize(11).text("Submit requests to your manager.", 50, 90);
  });

  const result = await extractPdf(pdf);

  assert.equal(result.pageCount, 2);
  assert.equal(result.pages[0]?.pageNumber, 1);
  assert.equal(result.pages[1]?.pageNumber, 2);
  assert.match(result.pages[0]?.text ?? "", /Employee Policy/);
  assert.match(result.pages[1]?.text ?? "", /Leave Procedure/);
  assert.ok(result.totalCharacters > 0);
});

test("extracts table-like rows with separate columns", async () => {
  const pdf = await createPdf((document) => {
    document.fontSize(11);
    document.text("Policy ID", 50, 100);
    document.text("Description", 200, 100);
    document.text("Limit", 400, 100);

    document.text("POL-001", 50, 125);
    document.text("Annual leave", 200, 125);
    document.text("30 days", 400, 125);
  });

  const result = await extractPdf(pdf);
  const rows = result.pages[0]?.tableRows ?? [];

  assert.ok(rows.length >= 2);
  assert.ok(rows.some((row) => row.cells.includes("Policy ID")));
  assert.ok(rows.some((row) => row.cells.includes("POL-001")));
});

test("flags pages without extractable text as empty", async () => {
  const pdf = await createPdf(() => {
    // Intentionally leave the page blank.
  });

  const result = await extractPdf(pdf);

  assert.equal(result.pageCount, 1);
  assert.equal(result.pages[0]?.quality, "empty");
  assert.equal(result.emptyPageCount, 1);
  assert.equal(result.totalCharacters, 0);
});

test("does not silently accept an empty PDF buffer", async () => {
  await assert.rejects(() => extractPdf(Buffer.alloc(0)), /PDF_EMPTY_FILE/);
});

test("identifies image-only pages as likely scanned when detectable", async () => {
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=",
    "base64",
  );

  const pdf = await createPdf((document) => {
    document.image(image, 50, 50, { width: 100, height: 100 });
  });

  const result = await extractPdf(pdf);
  const page = result.pages[0];

  assert.ok(page);
  assert.equal(page.characterCount, 0);
  assert.equal(page.likelyScanned, true);
  assert.equal(result.likelyScannedPageCount, 1);
});

test("reconstructs wrapped table cells and preserves source line indexes", async () => {
  const pdf = await createPdf((document) => {
    document.fontSize(10);

    document.text("Policy ID", 50, 100);
    document.text("Description", 200, 100);
    document.text("Limit", 400, 100);

    document.text("POL-001", 50, 125);
    document.text("Annual leave entitlement", 200, 125);
    document.text("30 days", 400, 125);

    document.text("for all full-time employees", 200, 138);

    document.text("POL-002", 50, 165);
    document.text("Sick leave", 200, 165);
    document.text("12 days", 400, 165);
  });

  const result = await extractPdf(pdf);
  const rows = result.pages[0]?.tableRows ?? [];

  const wrappedRow = rows.find((row) => row.cells[0] === "POL-001");

  assert.ok(wrappedRow, "Expected POL-001 row");
  assert.match(
    wrappedRow.cells[1] ?? "",
    /Annual leave entitlement for all full-time employees/,
  );
  assert.ok(
    wrappedRow.sourceLineIndexes.length >= 2,
    "Wrapped row must retain all source line indexes",
  );

  assert.ok(
    rows.some((row) => row.cells[0] === "POL-002"),
    "Following table row must remain separate",
  );
});

test("keeps separate tables on the same PDF page", async () => {
  const pdf = await createPdf((document) => {
    document.fontSize(10);

    document.text("BENEFIT", 50, 100);
    document.text("ANNUAL LIMIT", 300, 100);

    document.text("Annual leave", 50, 125);
    document.text("30 days", 300, 125);

    document.text("TRAVEL", 50, 300);
    document.text("ANNUAL LIMIT", 300, 300);

    document.text("Travel allowance", 50, 325);
    document.text("INR 40000", 300, 325);
  });

  const result = await extractPdf(pdf);
  const rows = result.pages[0]?.tableRows ?? [];

  assert.equal(rows.length, 4);

  assert.equal(rows[0]?.tableGroupIndex, rows[1]?.tableGroupIndex);
  assert.equal(rows[2]?.tableGroupIndex, rows[3]?.tableGroupIndex);
  assert.notEqual(
    rows[0]?.tableGroupIndex,
    rows[2]?.tableGroupIndex,
    "Separate tables must receive different group indexes",
  );

  assert.ok(rows.some((row) => row.cells.includes("BENEFIT")));

  assert.ok(rows.some((row) => row.cells.includes("TRAVEL")));

  assert.ok(rows.some((row) => row.cells.includes("INR 40000")));
});

test("does not absorb following paragraphs into the last table row", async () => {
  const pdf = await createPdf((document) => {
    document.fontSize(10);

    document.text("ID", 50, 100);
    document.text("Description", 250, 100);

    document.text("001", 50, 125);
    document.text("Annual leave", 250, 125);

    document.text(
      "Employees should contact Human Resources for further information.",
      50,
      200,
    );
  });

  const result = await extractPdf(pdf);
  const page = result.pages[0];

  assert.ok(page);

  const lastRow = page.tableRows.find((row) => row.cells[0] === "001");

  assert.ok(lastRow);
  assert.equal(lastRow.sourceLineIndexes.length, 1);
  assert.doesNotMatch(lastRow.cells.join(" "), /Human Resources/);

  assert.match(page.text, /Human Resources/);
});
