import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { chunkDocumentText } from "../src/lib/chunker";
import { computeDeterministicEmbedding } from "../src/lib/embeddings";
import { runEvalSuite } from "../src/lib/evaluator";
import { generateCitedAnswer, verifyAnswerCitations } from "../src/lib/generator";
import { retrieveHybridChunks } from "../src/lib/retriever";
import { listDocuments, listEvalRuns, saveDocumentAndChunks, saveEvalRun } from "../src/lib/storage";
import type { DocumentChunk } from "../src/lib/types";
import { TEST_CORPUS_FIXTURE, TEST_EVAL_CASES } from "./fixtures/corpus-fixture";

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

describe("citations, eval runner, and sqlite storage", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    delete process.env.CITEEVAL_DB_PATH;
    delete process.env.GEMINI_API_KEY;
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("flags unverified/hallucinated citations and verifies grounded ones", () => {
    const chunks = buildCorpusChunks();
    const hits = retrieveHybridChunks(
      "CORS allowlist",
      computeDeterministicEmbedding("CORS allowlist"),
      chunks,
      "hybrid",
      2
    );

    const validId = hits[0].chunk.id;
    const verification = verifyAnswerCitations(
      `Use explicit CORS allowlists [${validId}] and avoid magic [fake-doc-p99-c1].`,
      hits
    );

    expect(verification.citations).toHaveLength(1);
    expect(verification.unverifiedCitations).toEqual(["fake-doc-p99-c1"]);
    expect(verification.groundednessScore).toBe(50);
  });

  it("runs the golden eval suite and persists documents + eval runs in node:sqlite", async () => {
    delete process.env.GEMINI_API_KEY;
    const dir = mkdtempSync(path.join(tmpdir(), "citeeval-test-"));
    tempDirs.push(dir);
    process.env.CITEEVAL_DB_PATH = path.join(dir, "citeeval.db");

    const chunks = buildCorpusChunks();
    saveDocumentAndChunks(
      {
        id: "sec-arch-2026",
        title: TEST_CORPUS_FIXTURE[0].title,
        createdAt: new Date().toISOString(),
        pageCount: 3,
        chunkCount: chunks.filter((c) => c.documentId === "sec-arch-2026").length,
      },
      chunks.filter((c) => c.documentId === "sec-arch-2026")
    );

    const report = await runEvalSuite(TEST_EVAL_CASES, chunks, "hybrid", 4);
    saveEvalRun(report);

    expect(report.totalCases).toBe(6);
    expect(report.recallAtK).toBeGreaterThanOrEqual(80);
    expect(report.avgGroundedness).toBe(100);
    expect(listDocuments()).toHaveLength(1);
    expect(listEvalRuns()).toHaveLength(1);
  });

  it("uses Hugging Face Inference Router when HF_TOKEN and AI_PROVIDER=huggingface are configured", async () => {
    const prevToken = process.env.HF_TOKEN;
    const prevProvider = process.env.AI_PROVIDER;
    const prevFetch = globalThis.fetch;

    const chunks = buildCorpusChunks();
    const hits = retrieveHybridChunks(
      "CORS allowlist",
      computeDeterministicEmbedding("CORS allowlist"),
      chunks,
      "hybrid",
      2
    );

    process.env.HF_TOKEN = "hf_test_token";
    process.env.AI_PROVIDER = "huggingface";
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: `Use an explicit origin allowlist [${hits[0].chunk.id}].`,
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    try {
      const ans = await generateCitedAnswer("How should CORS be configured?", hits, "hybrid", performance.now());
      expect(ans.mode).toBe("huggingface");
      expect(ans.groundednessScore).toBe(100);
      expect(ans.citations).toHaveLength(1);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevToken === undefined) delete process.env.HF_TOKEN;
      else process.env.HF_TOKEN = prevToken;
      if (prevProvider === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = prevProvider;
    }
  });
});
