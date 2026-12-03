export type RetrievalStrategy = "hybrid" | "vector" | "bm25";

export interface DocumentRecord {
  id: string;
  title: string;
  createdAt: string;
  pageCount: number;
  chunkCount: number;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  sectionTitle: string;
  content: string;
  charStart: number;
  charEnd: number;
  embedding: number[];
}

export interface RetrievalHit {
  chunk: DocumentChunk;
  rrfScore: number;
  vectorRank: number | null;
  bm25Rank: number | null;
  vectorScore: number;
  bm25Score: number;
}

export interface CitationItem {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  sectionTitle: string;
  excerpt: string;
  verified: boolean;
}

export interface RagTraceStep {
  stage: string;
  detail: string;
  hits: number;
}

export interface QueryAnswer {
  query: string;
  rewrittenQuery?: string;
  ragTrace?: RagTraceStep[];
  strategy: RetrievalStrategy;
  mode: "gemini" | "huggingface" | "extractive";
  model: string;
  warning?: string;
  answer: string;
  citations: CitationItem[];
  groundednessScore: number;
  unverifiedCitations: string[];
  hits: RetrievalHit[];
  latencyMs: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: number;
}

export interface EvalCase {
  id: string;
  question: string;
  expectedDocId: string;
  expectedPage: number;
  expectedKeywords: string[];
}

export interface EvalCaseResult {
  caseId: string;
  question: string;
  recallHit: boolean;
  groundednessScore: number;
  keywordCoverage: number;
  latencyMs: number;
  estimatedCostUsd: number;
  retrievedPages: string[];
}

export interface EvalRunReport {
  runId: string;
  createdAt: string;
  strategy: RetrievalStrategy;
  topK: number;
  totalCases: number;
  recallAtK: number;
  avgGroundedness: number;
  avgKeywordCoverage: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  totalEstimatedCostUsd: number;
  results: EvalCaseResult[];
}
