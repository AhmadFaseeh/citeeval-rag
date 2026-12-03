import { describe, expect, it } from "vitest";
import { chunkDocumentText } from "../src/lib/chunker";
import { formatPagesWithMarkers } from "../src/lib/pdf-extractor";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach } from "vitest";
import { deleteDocument, listDocuments, saveDocumentAndChunks } from "../src/lib/storage";
import { computeDeterministicEmbedding } from "../src/lib/embeddings";

describe("PDF page formatting and document lifecycle", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    delete process.env.CITEEVAL_DB_PATH;
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("formats extracted PDF pages with explicit page markers preserved by chunker", () => {
    const marked = formatPagesWithMarkers([
      "# Chapter 1\nAuthentication uses short-lived JWTs.",
      "# Chapter 2\nPostgreSQL pgvector uses HNSW indexes.",
    ]);

    const chunks = chunkDocumentText("pdf-1", "Security PDF", marked);
    expect(chunks.some((c) => c.pageNumber === 1 && c.sectionTitle === "Chapter 1")).toBe(true);
    expect(chunks.some((c) => c.pageNumber === 2 && c.sectionTitle === "Chapter 2")).toBe(true);
  });

  it("deletes indexed documents and their chunks cleanly", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "citeeval-del-"));
    tempDirs.push(dir);
    process.env.CITEEVAL_DB_PATH = path.join(dir, "citeeval.db");

    saveDocumentAndChunks(
      {
        id: "doc-del",
        title: "Temp Doc",
        createdAt: new Date().toISOString(),
        pageCount: 1,
        chunkCount: 1,
      },
      [
        {
          id: "doc-del-p1-c1",
          documentId: "doc-del",
          documentTitle: "Temp Doc",
          pageNumber: 1,
          sectionTitle: "Page 1",
          content: "Temporary document content for deletion test.",
          charStart: 0,
          charEnd: 44,
          embedding: computeDeterministicEmbedding("Temporary document content"),
        },
      ]
    );

    expect(listDocuments()).toHaveLength(1);
    deleteDocument("doc-del");
    expect(listDocuments()).toHaveLength(0);
  });
});
