export interface RawChunkDraft {
  id: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  sectionTitle: string;
  content: string;
  charStart: number;
  charEnd: number;
}

interface PageSegment {
  pageNumber: number;
  text: string;
}

const PAGE_MARKER_REGEX = /(?:^|\n)\s*(?:===\s*PAGE\s+(\d+)\s*===|\[PAGE\s+(\d+)\])\s*(?:\n|$)/gi;

function splitIntoPages(rawText: string): PageSegment[] {
  const matches = [...rawText.matchAll(PAGE_MARKER_REGEX)];
  if (matches.length === 0) {
    // Fallback: group ~1400 chars into logical pages when raw text lacks explicit page markers
    const trimmed = rawText.trim();
    if (!trimmed) return [];
    const pages: PageSegment[] = [];
    const pageSize = 1400;
    for (let i = 0, page = 1; i < trimmed.length; i += pageSize, page += 1) {
      pages.push({ pageNumber: page, text: trimmed.slice(i, i + pageSize).trim() });
    }
    return pages;
  }

  const pages: PageSegment[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const pageNum = Number(m[1] ?? m[2]);
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? rawText.length) : rawText.length;
    const text = rawText.slice(start, end).trim();
    if (text) {
      pages.push({ pageNumber: pageNum, text });
    }
  }
  return pages;
}

function detectSectionTitle(block: string, fallback: string): string {
  const headingMatch = block.match(/^#{1,3}\s+(.+)$/m);
  return headingMatch ? headingMatch[1].trim() : fallback;
}

export function chunkDocumentText(
  documentId: string,
  documentTitle: string,
  rawText: string,
  maxChunkChars = 650,
  overlapChars = 100
): RawChunkDraft[] {
  const pages = splitIntoPages(rawText);
  const chunks: RawChunkDraft[] = [];

  for (const page of pages) {
    const text = page.text;
    let currentSection = `Page ${page.pageNumber}`;
    let cursor = 0;
    let chunkIdx = 1;

    while (cursor < text.length) {
      let end = Math.min(text.length, cursor + maxChunkChars);
      if (end < text.length) {
        const lastBoundary = Math.max(
          text.lastIndexOf("\n\n", end),
          text.lastIndexOf(". ", end)
        );
        if (lastBoundary > cursor + 200) {
          end = lastBoundary + 1;
        }
      }

      const slice = text.slice(cursor, end).trim();
      if (slice.length > 0) {
        currentSection = detectSectionTitle(slice, currentSection);
        chunks.push({
          id: `${documentId}-p${page.pageNumber}-c${chunkIdx}`,
          documentId,
          documentTitle,
          pageNumber: page.pageNumber,
          sectionTitle: currentSection,
          content: slice,
          charStart: cursor,
          charEnd: end,
        });
        chunkIdx += 1;
      }

      if (end >= text.length) break;
      cursor = Math.max(end - overlapChars, cursor + 1);
    }
  }

  return chunks;
}
