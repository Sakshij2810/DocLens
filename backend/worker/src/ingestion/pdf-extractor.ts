// backend/worker/src/ingestion/pdf-extractor.ts ->	Extracts text and page information from uploaded PDF documents using PDF.js.

import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

export type ExtractionQuality = "good" | "low" | "empty";

export interface ExtractedLine {
  text: string;
  x: number;
  y: number;
}

export interface ExtractedTableRow {
  pageNumber: number;
  tableGroupIndex: number;
  cells: string[];
  sourceLineIndexes: number[];
}

export interface ExtractedPage {
  pageNumber: number;
  width: number;
  height: number;
  text: string;
  lines: ExtractedLine[];
  tableRows: ExtractedTableRow[];
  characterCount: number;
  quality: ExtractionQuality;
  containsImages: boolean;
  likelyScanned: boolean;
}

export interface PdfExtractionResult {
  pageCount: number;
  pages: ExtractedPage[];
  totalCharacters: number;
  emptyPageCount: number;
  lowQualityPageCount: number;
  likelyScannedPageCount: number;
}

interface PdfTextItem {
  str: string;
  dir: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
  hasEOL: boolean;
}

interface PositionedText {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasEOL: boolean;
}

interface TextLine {
  items: PositionedText[];
  y: number;
}

const IMAGE_OPERATORS = new Set<number>([
  OPS.paintImageXObject,
  OPS.paintInlineImageXObject,
  OPS.paintImageMaskXObject,
  OPS.paintImageXObjectRepeat,
  OPS.paintImageMaskXObjectGroup,
]);

function isPdfTextItem(item: unknown): item is PdfTextItem {
  if (!item || typeof item !== "object") return false;

  const candidate = item as Record<string, unknown>;

  return (
    typeof candidate.str === "string" &&
    typeof candidate.width === "number" &&
    typeof candidate.height === "number" &&
    typeof candidate.fontName === "string" &&
    typeof candidate.hasEOL === "boolean" &&
    Array.isArray(candidate.transform) &&
    candidate.transform.length >= 6 &&
    candidate.transform.every(
      (value) => typeof value === "number" && Number.isFinite(value),
    )
  );
}

function positionTextItems(items: unknown[]): PositionedText[] {
  return items
    .filter(isPdfTextItem)
    .map((item) => ({
      text: item.str,
      x: item.transform[4] ?? 0,
      y: item.transform[5] ?? 0,
      width: item.width,
      height: item.height,
      hasEOL: item.hasEOL,
    }))
    .filter((item) => item.text.trim().length > 0)
    .sort((a, b) => {
      if (Math.abs(b.y - a.y) > 2) return b.y - a.y;
      return a.x - b.x;
    });
}

function groupIntoLines(items: PositionedText[]): TextLine[] {
  const lines: TextLine[] = [];

  for (const item of items) {
    const tolerance = Math.max(2, Math.min(5, item.height * 0.3));
    const currentLine = lines.find(
      (line) => Math.abs(line.y - item.y) <= tolerance,
    );

    if (currentLine) {
      currentLine.items.push(item);
      currentLine.y =
        currentLine.items.reduce((sum, entry) => sum + entry.y, 0) /
        currentLine.items.length;
    } else {
      lines.push({ items: [item], y: item.y });
    }
  }

  return lines
    .map((line) => ({
      ...line,
      items: line.items.sort((a, b) => a.x - b.x),
    }))
    .sort((a, b) => b.y - a.y);
}

function joinLineItems(items: PositionedText[]): string {
  let result = "";

  for (const item of items) {
    const previous = result.slice(-1);
    const next = item.text;

    if (
      result &&
      !/\s$/.test(result) &&
      !/^[,.;:!?%)\]}]/.test(next) &&
      !/[(\[{/-]$/.test(previous)
    ) {
      result += " ";
    }

    result += next;
    if (item.hasEOL) result += " ";
  }

  return result.replace(/[ \t]+/g, " ").trim();
}

function detectTableRows(
  lines: TextLine[],
  pageNumber: number,
): ExtractedTableRow[] {
  const rows: ExtractedTableRow[] = [];

  let currentRow: ExtractedTableRow | null = null;
  let columnAnchors: number[] = [];
  let previousTableY: number | null = null;
  let nextTableGroupIndex = 0;
  let activeTableGroupIndex: number | null = null;

  const parseCells = (line: TextLine) => {
    const cells: Array<{ text: string; x: number }> = [];
    let currentText = "";
    let currentX = 0;
    let previousRight: number | null = null;

    for (const item of line.items) {
      const gap = previousRight === null ? 0 : item.x - previousRight;
      const columnGap = Math.max(24, item.height * 1.5);

      if (currentText && gap > columnGap) {
        cells.push({ text: currentText.trim(), x: currentX });
        currentText = "";
      }

      if (!currentText) currentX = item.x;
      else currentText += " ";

      currentText += item.text.trim();
      previousRight = item.x + item.width;
    }

    if (currentText.trim()) {
      cells.push({ text: currentText.trim(), x: currentX });
    }

    return cells;
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const cells = parseCells(line);

    if (cells.length === 0) continue;

    const isNearPreviousRow =
      previousTableY !== null && Math.abs(previousTableY - line.y) <= 24;

    let continuationColumn = -1;

    if (currentRow && isNearPreviousRow && columnAnchors.length >= 2) {
      const nearestColumn = cells[0]!.x;
      const distances = columnAnchors.map((anchor) =>
        Math.abs(anchor - nearestColumn),
      );

      const closestDistance = Math.min(...distances);
      const closestColumn = distances.indexOf(closestDistance);

      if (closestColumn > 0 && closestDistance <= 18) {
        continuationColumn = closestColumn;
      }
    }

    if (currentRow && continuationColumn >= 0) {
      for (const cell of cells) {
        const nearestIndex = columnAnchors.reduce(
          (best, anchor, anchorIndex) =>
            Math.abs(anchor - cell.x) < Math.abs(columnAnchors[best]! - cell.x)
              ? anchorIndex
              : best,
          0,
        );

        const existing = currentRow.cells[nearestIndex];

        if (existing !== undefined) {
          currentRow.cells[nearestIndex] = `${existing} ${cell.text}`.trim();
        }
      }

      currentRow.sourceLineIndexes.push(index);
      previousTableY = line.y;
      continue;
    }

    if (cells.length >= 2) {
      const startsNewTable =
        currentRow === null ||
        previousTableY === null ||
        Math.abs(previousTableY - line.y) > 36;

      if (startsNewTable) {
        activeTableGroupIndex = nextTableGroupIndex++;
      }

      if (activeTableGroupIndex === null) {
        activeTableGroupIndex = nextTableGroupIndex++;
      }

      currentRow = {
        pageNumber,
        tableGroupIndex: activeTableGroupIndex,
        cells: cells.map((cell) => cell.text),
        sourceLineIndexes: [index],
      };

      columnAnchors = cells.map((cell) => cell.x);
      rows.push(currentRow);
      previousTableY = line.y;
    } else {
      currentRow = null;
      columnAnchors = [];
      previousTableY = null;
      activeTableGroupIndex = null;
    }
  }

  return rows;
}

function getQuality(characterCount: number): ExtractionQuality {
  if (characterCount === 0) return "empty";
  if (characterCount < 100) return "low";
  return "good";
}

export async function extractPdf(
  pdfBuffer: Buffer,
): Promise<PdfExtractionResult> {
  if (pdfBuffer.length === 0) {
    throw new Error("PDF_EMPTY_FILE");
  }

  const loadingTask = getDocument({
    data: new Uint8Array(pdfBuffer),
    useSystemFonts: true,
    isEvalSupported: false,
    stopAtErrors: true,
  });

  try {
    const document = await loadingTask.promise;
    const pages: ExtractedPage[] = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const [textContent, operatorList] = await Promise.all([
        page.getTextContent(),
        page.getOperatorList(),
      ]);

      const positionedItems = positionTextItems(textContent.items);
      const groupedLines = groupIntoLines(positionedItems);

      const lines: ExtractedLine[] = groupedLines.map((line) => ({
        text: joinLineItems(line.items),
        x: line.items[0]?.x ?? 0,
        y: line.y,
      }));

      const text = lines
        .map((line) => line.text)
        .filter(Boolean)
        .join("\n")
        .trim();

      const characterCount = text.length;
      const quality = getQuality(characterCount);
      const containsImages = operatorList.fnArray.some((operator) =>
        IMAGE_OPERATORS.has(operator),
      );

      pages.push({
        pageNumber,
        width: (page.view[2] ?? 0) - (page.view[0] ?? 0),
        height: (page.view[3] ?? 0) - (page.view[1] ?? 0),
        text,
        lines,
        tableRows: detectTableRows(groupedLines, pageNumber),
        characterCount,
        quality,
        containsImages,
        likelyScanned: characterCount < 20 && containsImages,
      });
    }

    const totalCharacters = pages.reduce(
      (total, page) => total + page.characterCount,
      0,
    );

    return {
      pageCount: document.numPages,
      pages,
      totalCharacters,
      emptyPageCount: pages.filter((page) => page.quality === "empty").length,
      lowQualityPageCount: pages.filter((page) => page.quality === "low")
        .length,
      likelyScannedPageCount: pages.filter((page) => page.likelyScanned).length,
    };
  } finally {
    await loadingTask.destroy();
  }
}
