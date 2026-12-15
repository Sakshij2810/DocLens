// backend/worker/src/ingestion/chunker.ts ->	Splits extracted document content into smaller chunks suitable for embedding and retrieval.

import type {
  ExtractedPage,
  ExtractedTableRow,
  PdfExtractionResult,
} from "./pdf-extractor.js";

export interface DocumentChunk {
  chunkIndex: number;
  content: string;
  pageStart: number;
  pageEnd: number;
  sectionTitle: string | null;
  tokenCount: number;
}

export interface ChunkOptions {
  maxCharacters?: number;
  overlapCharacters?: number;
}

type PageLine =
  | { kind: "text"; text: string }
  | { kind: "table"; cells: string[]; tableGroupIndex: number };

const DEFAULT_MAX_CHARACTERS = 2400;
const DEFAULT_OVERLAP_CHARACTERS = 250;

function getPageLines(page: ExtractedPage): PageLine[] {
  const rowsByLine = new Map<number, ExtractedTableRow>();
  const consumedLines = new Set<number>();

  for (const row of page.tableRows) {
    const [firstLine, ...continuationLines] = row.sourceLineIndexes;

    if (
      firstLine === undefined ||
      !Number.isInteger(firstLine) ||
      firstLine < 0 ||
      firstLine >= page.lines.length ||
      rowsByLine.has(firstLine)
    ) {
      continue;
    }

    rowsByLine.set(firstLine, row);

    for (const lineIndex of continuationLines) {
      if (
        Number.isInteger(lineIndex) &&
        lineIndex >= 0 &&
        lineIndex < page.lines.length
      ) {
        consumedLines.add(lineIndex);
      }
    }
  }

  const result: PageLine[] = [];

  page.lines.forEach((line, index) => {
    if (consumedLines.has(index)) return;

    const row = rowsByLine.get(index);

    if (row) {
      result.push({
        kind: "table",
        cells: row.cells,
        tableGroupIndex: row.tableGroupIndex,
      });
    } else if (line.text.trim()) {
      result.push({
        kind: "text",
        text: line.text.trim(),
      });
    }
  });

  return result;
}

function getSectionTitle(lines: PageLine[]): string | null {
  const firstTextLine = lines.find((line) => line.kind === "text");

  if (
    !firstTextLine ||
    firstTextLine.kind !== "text" ||
    firstTextLine.text.length > 120 ||
    /[.!?]$/.test(firstTextLine.text)
  ) {
    return null;
  }

  return firstTextLine.text;
}

function estimateTokenCount(content: string): number {
  return Math.ceil(content.length / 4);
}

function splitText(
  text: string,
  maxCharacters: number,
  overlapCharacters: number,
): string[] {
  const parts: string[] = [];
  let offset = 0;

  while (offset < text.length) {
    const remaining = text.length - offset;

    if (remaining <= maxCharacters) {
      const part = text.slice(offset).trim();
      if (part) parts.push(part);
      break;
    }

    let end = offset + maxCharacters;
    const preferredBreak = text.lastIndexOf(" ", end);

    if (preferredBreak > offset + maxCharacters * 0.5) {
      end = preferredBreak;
    }

    const part = text.slice(offset, end).trim();
    if (part) parts.push(part);

    offset = Math.max(offset + 1, end - overlapCharacters);
    while (offset < text.length && text[offset] === " ") offset++;
  }

  return parts;
}

export function chunkPdf(
  extraction: PdfExtractionResult,
  options: ChunkOptions = {},
): DocumentChunk[] {
  const maxCharacters = options.maxCharacters ?? DEFAULT_MAX_CHARACTERS;
  const overlapCharacters =
    options.overlapCharacters ?? DEFAULT_OVERLAP_CHARACTERS;

  if (!Number.isInteger(maxCharacters) || maxCharacters < 100) {
    throw new Error("CHUNK_MAX_CHARACTERS_INVALID");
  }

  if (
    !Number.isInteger(overlapCharacters) ||
    overlapCharacters < 0 ||
    overlapCharacters >= maxCharacters
  ) {
    throw new Error("CHUNK_OVERLAP_INVALID");
  }

  const chunks: DocumentChunk[] = [];

  for (const page of extraction.pages) {
    const lines = getPageLines(page);
    const sectionTitle = getSectionTitle(lines);
    let currentContent = "";

    const emit = (content: string) => {
      const value = content.trim();
      if (!value) return;

      chunks.push({
        chunkIndex: chunks.length,
        content: value,
        pageStart: page.pageNumber,
        pageEnd: page.pageNumber,
        sectionTitle,
        tokenCount: estimateTokenCount(value),
      });
    };

    const flush = (preserveOverlap: boolean) => {
      const value = currentContent.trim();
      if (!value) return;

      emit(value);
      currentContent = preserveOverlap
        ? value.slice(-overlapCharacters).trim()
        : "";
    };

    const appendText = (input: string) => {
      const value = input.trim();
      if (!value) return;

      const appendWithinLimit = (text: string) => {
        let remaining = text;

        while (remaining.length > 0) {
          const available =
            maxCharacters - currentContent.length - (currentContent ? 1 : 0);

          if (remaining.length <= available) {
            currentContent = currentContent
              ? `${currentContent}\n${remaining}`
              : remaining;
            return;
          }

          if (available > 0) {
            let end = available;
            const preferredBreak = remaining.lastIndexOf(" ", end);

            if (preferredBreak > available * 0.5) {
              end = preferredBreak;
            }

            const part = remaining.slice(0, end).trim();
            if (part) {
              currentContent = currentContent
                ? `${currentContent}\n${part}`
                : part;
            }
            remaining = remaining.slice(end).trimStart();
          }

          if (currentContent) {
            flush(true);
          } else {
            const parts = splitText(
              remaining,
              maxCharacters,
              overlapCharacters,
            );
            for (let index = 0; index < parts.length - 1; index++) {
              emit(parts[index]!);
            }
            currentContent = parts.at(-1) ?? "";
            return;
          }
        }
      };

      if (value.length > maxCharacters) {
        if (currentContent) flush(true);
        appendWithinLimit(value);
        return;
      }

      const candidate = currentContent ? `${currentContent}\n${value}` : value;

      if (candidate.length <= maxCharacters) {
        currentContent = candidate;
        return;
      }

      flush(true);
      appendWithinLimit(value);
    };

    const tableGroups: Array<
      | { kind: "text"; text: string }
      | { kind: "table"; tableGroupIndex: number; rows: string[] }
    > = [];

    for (const line of lines) {
      const previous = tableGroups.at(-1);

      if (line.kind === "table") {
        if (
          previous?.kind === "table" &&
          previous.tableGroupIndex === line.tableGroupIndex
        ) {
          previous.rows.push(line.cells.join(" | "));
        } else {
          tableGroups.push({
            kind: "table",
            tableGroupIndex: line.tableGroupIndex,
            rows: [line.cells.join(" | ")],
          });
        }
      } else {
        tableGroups.push({ kind: "text", text: line.text });
      }
    }

    for (const block of tableGroups) {
      if (block.kind === "text") {
        appendText(block.text);
        continue;
      }

      const [header, ...dataRows] = block.rows;
      if (!header) continue;

      const headerPrefix = `${header}\n`;
      const availableForRow = maxCharacters - headerPrefix.length;

      if (availableForRow < 20) {
        throw new Error("CHUNK_TABLE_HEADER_TOO_LARGE");
      }

      if (currentContent) flush(false);

      if (dataRows.length === 0) {
        currentContent = header;
        continue;
      }

      for (const row of dataRows) {
        const candidate = `${headerPrefix}${row}`;

        if (candidate.length <= maxCharacters) {
          const combined = currentContent
            ? `${currentContent}\n${row}`
            : candidate;

          if (combined.length <= maxCharacters) {
            currentContent = combined;
          } else {
            flush(false);
            currentContent = candidate;
          }
          continue;
        }

        if (currentContent) flush(false);

        const fragments = splitText(
          row,
          availableForRow,
          Math.min(overlapCharacters, availableForRow - 1),
        );

        for (let index = 0; index < fragments.length; index++) {
          const fragment = fragments[index];
          if (!fragment) continue;

          const content = `${headerPrefix}${fragment}`;
          if (content.length > maxCharacters) {
            throw new Error("CHUNK_TABLE_ROW_SPLIT_FAILED");
          }

          if (index < fragments.length - 1) {
            emit(content);
          } else {
            currentContent = content;
          }
        }
      }
    }

    flush(false);
  }

  return chunks;
}
