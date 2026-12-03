# CiteEval RAG — Corrective Hybrid RAG & Automated Eval Platform

**Live Demo:** https://citeeval-rag.vercel.app/ · **Repository:** https://github.com/AhmadFaseeh/citeeval-rag

CiteEval RAG is a full-stack AI retrieval and evaluation platform combining **multi-page PDF/Markdown extraction**, **Query Rewriting & Corrective Hybrid Retrieval (Vector + BM25 RRF + Stage-2 Reranker)**, **post-generation citation verification**, and an **automated Eval Matrix** comparing retrieval strategies.

## Features

- **Multi-Page Document Ingestion (`src/lib/pdf-extractor.ts`, `src/lib/chunker.ts`):**
  - Upload `.pdf`, `.md`, or `.txt` files (or paste text with `=== PAGE N ===` markers).
  - Extracts PDF text page-by-page using `unpdf` while preserving `documentId`, `pageNumber`, `sectionTitle`, and overlapping character offsets.
- **Corrective Hybrid RAG Pipeline (`src/lib/corrective-rag.ts`, `src/lib/retriever.ts`):**
  - **Query Rewriter:** Strips conversational greetings and normalizes typos before retrieval.
  - **Stage 1 Retrieval:** Combines semantic cosine similarity (`gemini-embedding-001`, with deterministic offline fallback) and lexical **BM25** via **Reciprocal Rank Fusion (`RRF_K = 60`)**.
  - **Self-Corrective Fallback & Stage 2 Reranker:** Falls back to Hybrid RRF on zero-hit single-mode queries and reranks by token coverage, section headings, and page-1 profile headers—surfacing every step as a visible **RAG Pipeline Trace**.
- **Strict Citation Groundedness Verifier (`src/lib/generator.ts`):**
  - Prompts `gemini-flash-lite-latest` (with optional Hugging Face Router and extractive fallbacks) to cite exact `[chunkId]` tags, then verifies every cited ID against retrieved chunks and flags ungrounded references.
- **Automated Eval Matrix (`src/lib/evaluator.ts`, `src/app/page.tsx`):**
  - Build custom evaluation cases in the UI or import JSON suites to benchmark **Hybrid vs. Vector vs. BM25** across `Recall@K`, `Citation Groundedness %`, `Keyword Coverage %`, `p50/p95 Latency`, and estimated token cost, with per-question pass/fail drill-down.
- **Production Hardening & Postgres Blueprint:**
  - Sliding-window IP rate limiting (`src/lib/rate-limit.ts`), security headers (`next.config.ts`), `node:sqlite` with serverless `/tmp` fallback (`src/lib/storage.ts`), plus `docker-compose.yml` & `db/schema.sql` (`PostgreSQL pgvector + GIN tsvector + Redis`).

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4
- **PDF & Retrieval:** `unpdf`, Custom BM25 + Cosine RRF, Two-Stage Reranker
- **AI Providers:** Google Gemini (`@google/genai`: `gemini-flash-lite-latest` + `gemini-embedding-001`) + Hugging Face Inference Router
- **Databases:** `node:sqlite` (`DatabaseSync`) locally; production `PostgreSQL (pgvector) + Redis` schema in `db/schema.sql`
- **Testing:** Vitest (`12` unit tests across 5 suites)

## Local Development

```bash
git clone https://github.com/AhmadFaseeh/citeeval-rag.git
cd citeeval-rag
npm install
cp .env.example .env.local
# Add GEMINI_API_KEY in .env.local
npm run dev
```

Open `http://localhost:3001`.

### Optional: Production Postgres (`pgvector`) + Redis via Docker

```bash
docker compose up -d
```

## Verification

```bash
npm run typecheck
npm test
npm run build
```

## Production Deployment (Vercel)

1. Import `AhmadFaseeh/citeeval-rag` into Vercel.
2. In **Project Settings -> General**, set **Node.js Version** to **`24.x`** (required for unflagged `node:sqlite`).
3. Add **Environment Variables**:
   - `AI_PROVIDER=auto`
   - `GEMINI_API_KEY=<your_google_ai_studio_key>`
   - `GEMINI_MODEL=gemini-flash-lite-latest`
   - `GEMINI_EMBED_MODEL=gemini-embedding-001`
4. Deploy. *(On Vercel serverless, indexed chunks use ephemeral `/tmp/citeeval-data/citeeval.db`; for persistent multi-user storage across cold starts, deploy on Railway/Render with a mounted volume at `/app/.data` and set `CITEEVAL_DB_PATH=/app/.data/citeeval.db`, or wire the included `db/schema.sql` to Neon/Supabase Postgres.)*
