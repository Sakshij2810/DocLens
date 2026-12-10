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
  await assert.rejects(
    () => extractPdf(Buffer.alloc(0)),
    /PDF_EMPTY_FILE/,
  );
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
