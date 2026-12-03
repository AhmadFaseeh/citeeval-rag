import { describe, expect, it } from "vitest";
import { chunkDocumentText } from "../src/lib/chunker";
import { computeDeterministicEmbedding } from "../src/lib/embeddings";
import { retrieveHybridChunks } from "../src/lib/retriever";
import type { DocumentChunk } from "../src/lib/types";
import { TEST_CORPUS_FIXTURE } from "./fixtures/corpus-fixture";

function buildCorpusChunks(): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  for (const doc of TEST_CORPUS_FIXTURE) {
    const drafts = chunkDocumentText(doc.id, doc.title, doc.content);
    for (const d of drafts) {
      chunks.push({ ...d, embedding: computeDeterministicEmbedding(d.content) });
    }
  }
  return chunks;
}

describe("chunker and hybrid retriever", () => {
  it("preserves exact page numbers and section headings", () => {
    const doc = TEST_CORPUS_FIXTURE[0];
    const chunks = chunkDocumentText(doc.id, doc.title, doc.content);

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks.some((c) => c.pageNumber === 1 && c.sectionTitle.includes("Token"))).toBe(true);
    expect(chunks.some((c) => c.pageNumber === 2 && c.sectionTitle.includes("CORS"))).toBe(true);
    expect(chunks.some((c) => c.pageNumber === 3 && c.sectionTitle.includes("Rate Limiting"))).toBe(true);
  });

  it("retrieves exact technical identifier chunks via hybrid RRF", () => {
    const chunks = buildCorpusChunks();
    const query = "Why does pure vector search struggle on error codes like JWT-001 and CVE-2025-1042?";
    const qVec = computeDeterministicEmbedding(query);

    const hits = retrieveHybridChunks(query, qVec, chunks, "hybrid", 3);
    expect(hits).toHaveLength(3);
    expect(hits[0].chunk.documentId).toBe("pg-rag-ops");
    expect(hits[0].chunk.pageNumber).toBe(1);
    expect(hits[0].bm25Rank).toBe(1);
  });

  it("returns zero hits for unrelated queries instead of dumping random chunks", () => {
    const chunks = buildCorpusChunks();
    const query = "hi";
    const qVec = computeDeterministicEmbedding(query);

    expect(retrieveHybridChunks(query, qVec, chunks, "bm25", 4)).toHaveLength(0);
    expect(retrieveHybridChunks(query, qVec, chunks, "hybrid", 4)).toHaveLength(0);
  });
});
