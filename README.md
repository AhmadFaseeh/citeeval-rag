# CiteEval RAG — Hybrid-Search Cited RAG & Evaluation Platform

CiteEval RAG is an AI engineering platform demonstrating **page-aware chunking**, **Hybrid Vector + BM25 retrieval (Reciprocal Rank Fusion)**, **strict inline citation verification**, and an **automated Evaluation Dashboard** (Recall@K, Groundedness %, Keyword Match %, p50/p95 Latency, and Token Cost).

## Architecture

1. **Page-Aware Chunker (`src/lib/chunker.ts`)**: Splits multi-page documents while preserving `documentId`, `pageNumber`, `sectionTitle`, and overlapping character offsets.
2. **Embeddings & Hybrid Retrieval (`src/lib/embeddings.ts`, `src/lib/retriever.ts`)**:
   - Live Gemini embeddings (`text-embedding-004`) via `@google/genai` when `GEMINI_API_KEY` is set, with deterministic offline unit-vector fallback.
   - Real BM25 scoring + Cosine similarity merged via Reciprocal Rank Fusion (`RRF_K = 60`).
3. **Citation Groundedness Verifier (`src/lib/generator.ts`)**: Verifies every `[chunkId]` citation against the actually retrieved top-K chunks and flags ungrounded citations.
4. **Evaluation Runner (`src/lib/evaluator.ts`)**: Benchmarks `hybrid` vs `vector` vs `bm25` across a 6-case golden technical Q&A dataset.
5. **Production Postgres + pgvector + Redis Blueprint (`docker-compose.yml`, `db/schema.sql`)**: Includes full GIN `tsvector` + `pgvector` schema alongside zero-setup local `node:sqlite` persistence.

## Quick Start

```bash
npm install
cp .env.example .env.local
# Optional: set GEMINI_API_KEY in .env.local
npm run dev
```

## Verification

```bash
npm run typecheck
npm test
npm run build
```
