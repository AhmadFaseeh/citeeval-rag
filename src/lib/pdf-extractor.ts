import { extractText, getDocumentProxy } from "unpdf";

export function formatPagesWithMarkers(pages: string[]): string {
  return pages
    .map((pageText, idx) => `=== PAGE ${idx + 1} ===\n${pageText.trim()}`)
    .filter((block) => block.trim().length > 15)
    .join("\n\n");
}

export async function extractPdfPagesText(bytes: Uint8Array): Promise<{
  pageCount: number;
  markedText: string;
}> {
  const pdf = await getDocumentProxy(bytes);
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pages = Array.isArray(text) ? text : [String(text ?? "")];
  const markedText = formatPagesWithMarkers(pages);
  if (!markedText.trim()) {
    throw new Error("No extractable text found in PDF (scanned image-only PDFs require OCR).");
  }
  return {
    pageCount: totalPages || pages.length,
    markedText,
  };
}
