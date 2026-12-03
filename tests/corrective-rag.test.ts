import { describe, expect, it } from "vitest";
import { chunkDocumentText } from "../src/lib/chunker";
import {
  normalizeAndRewriteQuery,
  rerankHits,
  retrieveCorrectiveChunks,
} from "../src/lib/corrective-rag";
import { computeDeterministicEmbedding } from "../src/lib/embeddings";
import type { DocumentChunk } from "../src/lib/types";
import { TEST_CORPUS_FIXTURE } from "./fixtures/corpus-fixture";

describe("corrective RAG, query rewriting, and reranking", () => {
  it("strips leading greetings and corrects typos like 'hi wo am i?'", () => {
    const res = normalizeAndRewriteQuery("hi wo am i?");
    expect(res.changed).toBe(true);
    expect(res.rewritten.toLowerCase()).toContain("who am i");
    expect(res.rewritten.toLowerCase()).not.toMatch(/^hi\b/);
  });

  it("includes page-1 profile header and emits trace steps for identity queries", async () => {
    const resumeChunks: DocumentChunk[] = [
      {
        id: "resume-p1-c1",
        documentId: "resume",
        documentTitle: "Resume",
        pageNumber: 1,
        sectionTitle: "Page 1",
        content: "MUHAMMAD AHMAD FASEEH Full Stack Engineer React Next.js TypeScript",
        charStart: 0,
        charEnd: 65,
        embedding: computeDeterministicEmbedding("MUHAMMAD AHMAD FASEEH Full Stack Engineer"),
      },
      ...TEST_CORPUS_FIXTURE.flatMap((doc) =>
        chunkDocumentText(doc.id, doc.title, doc.content).map((d) => ({
          ...d,
          embedding: computeDeterministicEmbedding(d.content),
        }))
      ),
    ];

    const out = await retrieveCorrectiveChunks("hi wo am i?", resumeChunks, "hybrid", 4);
    expect(out.rewrittenQuery).toBeDefined();
    expect(out.hits.some((h) => h.chunk.id === "resume-p1-c1")).toBe(true);
    expect(out.trace.length).toBeGreaterThanOrEqual(2);
  });

  it("reranks exact section matches higher than partial matches", () => {
    const candidates = [
      {
        chunk: {
          id: "doc-p1-c2",
          documentId: "doc",
          documentTitle: "Guide",
          pageNumber: 1,
          sectionTitle: "General Notes",
          content: "Some notes about network latency.",
          charStart: 0,
          charEnd: 30,
          embedding: [],
        },
        rrfScore: 0.02,
        vectorRank: 1,
        bm25Rank: null,
        vectorScore: 0.4,
        bm25Score: 0,
      },
      {
        chunk: {
          id: "doc-p2-c1",
          documentId: "doc",
          documentTitle: "Guide",
          pageNumber: 2,
          sectionTitle: "CORS Allowlists",
          content: "Validate Origin headers with explicit CORS allowlists.",
          charStart: 0,
          charEnd: 50,
          embedding: [],
        },
        rrfScore: 0.02,
        vectorRank: 2,
        bm25Rank: 1,
        vectorScore: 0.35,
        bm25Score: 1.5,
      },
    ];

    const reranked = rerankHits("CORS allowlists", candidates, 2);
    expect(reranked[0].chunk.id).toBe("doc-p2-c1");
  });
});
