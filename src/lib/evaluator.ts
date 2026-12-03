import { randomUUID } from "node:crypto";
import { embedText } from "./embeddings";
import { generateCitedAnswer } from "./generator";
import { retrieveHybridChunks } from "./retriever";
import type {
  DocumentChunk,
  EvalCase,
  EvalCaseResult,
  EvalRunReport,
  RetrievalStrategy,
} from "./types";

function percentile(sortedNums: number[], pct: number): number {
  if (sortedNums.length === 0) return 0;
  const idx = Math.min(
    sortedNums.length - 1,
    Math.max(0, Math.ceil((pct / 100) * sortedNums.length) - 1)
  );
  return sortedNums[idx];
}

export async function runEvalSuite(
  cases: EvalCase[],
  chunks: DocumentChunk[],
  strategy: RetrievalStrategy,
  topK = 4
): Promise<EvalRunReport> {
  const results: EvalCaseResult[] = [];

  for (const testCase of cases) {
    const startMs = performance.now();
    const { vector } = await embedText(testCase.question);
    const hits = retrieveHybridChunks(testCase.question, vector, chunks, strategy, topK);
    const answer = await generateCitedAnswer(testCase.question, hits, strategy, startMs);

    const recallHit = hits.some(
      (h) =>
        h.chunk.documentId === testCase.expectedDocId &&
        h.chunk.pageNumber === testCase.expectedPage
    );

    const lowerAnswer = answer.answer.toLowerCase();
    const matchedKeywords = testCase.expectedKeywords.filter((kw) =>
      lowerAnswer.includes(kw.toLowerCase())
    ).length;
    const keywordCoverage =
      testCase.expectedKeywords.length > 0
        ? Math.round((matchedKeywords / testCase.expectedKeywords.length) * 100)
        : 100;

    results.push({
      caseId: testCase.id,
      question: testCase.question,
      recallHit,
      groundednessScore: answer.groundednessScore,
      keywordCoverage,
      latencyMs: answer.latencyMs,
      estimatedCostUsd: answer.estimatedCostUsd,
      retrievedPages: hits.map((h) => `${h.chunk.documentId}:p${h.chunk.pageNumber}`),
    });
  }

  const recallHits = results.filter((r) => r.recallHit).length;
  const recallAtK = results.length > 0 ? Math.round((recallHits / results.length) * 100) : 0;
  const avgGroundedness =
    results.length > 0
      ? Math.round(results.reduce((s, r) => s + r.groundednessScore, 0) / results.length)
      : 0;
  const avgKeywordCoverage =
    results.length > 0
      ? Math.round(results.reduce((s, r) => s + r.keywordCoverage, 0) / results.length)
      : 0;

  const sortedLatencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const totalEstimatedCostUsd = Number(
    results.reduce((s, r) => s + r.estimatedCostUsd, 0).toFixed(6)
  );

  return {
    runId: randomUUID(),
    createdAt: new Date().toISOString(),
    strategy,
    topK,
    totalCases: results.length,
    recallAtK,
    avgGroundedness,
    avgKeywordCoverage,
    p50LatencyMs: percentile(sortedLatencies, 50),
    p95LatencyMs: percentile(sortedLatencies, 95),
    totalEstimatedCostUsd,
    results,
  };
}
