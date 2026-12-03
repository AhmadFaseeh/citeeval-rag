import type { EvalCase } from "../../src/lib/types";

export const TEST_CORPUS_FIXTURE = [
  {
    id: "sec-arch-2026",
    title: "API Auth & Zero-Trust Architecture Playbook",
    content: `=== PAGE 1 ===
# Token Lifecycle & JWT Hardening
Access tokens must expire within 15 minutes (exp claim) and use asymmetric RS256 or EdDSA signatures. Never accept alg=none headers at API gateways. Refresh tokens must be stored in HttpOnly, Secure, SameSite=Lax cookies with rotation and reuse detection.

=== PAGE 2 ===
# CORS Allowlists & Cache Isolation
Avoid combining Access-Control-Allow-Origin: * with Access-Control-Allow-Credentials: true. Production APIs must validate Origin headers against an explicit server-side allowlist and emit Vary: Origin so CDNs never mix cross-origin responses across tenants.

=== PAGE 3 ===
# Rate Limiting & Audit Logging
Apply sliding-window rate limiting in Redis keyed by authenticated tenant ID and IP address. Every privileged role transition or admin invitation must write an immutable audit log entry containing actorId, action, targetId, and timestamp.`,
  },
  {
    id: "pg-rag-ops",
    title: "PostgreSQL pgvector & Hybrid Retrieval Guide",
    content: `=== PAGE 1 ===
# Hybrid Search with Reciprocal Rank Fusion
Vector similarity alone struggles on exact error codes, identifiers, and acronyms such as CVE-2025-1042 or JWT-001. Combining pgvector cosine distance with PostgreSQL tsvector BM25 ranking via Reciprocal Rank Fusion (RRF, k=60) improves top-4 recall on technical queries.

=== PAGE 2 ===
# Index Tuning & Redis Query Caching
Create GIN indexes on tsvector columns and HNSW indexes on vector columns for sub-50ms retrieval at scale. Cache normalized query embeddings and frequent top-k chunk IDs in Redis with a 300-second TTL to reduce embedding API latency and cost.`,
  },
];

export const TEST_EVAL_CASES: EvalCase[] = [
  {
    id: "eval-1",
    question: "How long should access tokens remain valid and which signing algorithms are recommended?",
    expectedDocId: "sec-arch-2026",
    expectedPage: 1,
    expectedKeywords: ["15 minutes", "rs256"],
  },
  {
    id: "eval-2",
    question: "How should refresh tokens be stored in cookies?",
    expectedDocId: "sec-arch-2026",
    expectedPage: 1,
    expectedKeywords: ["httponly", "samesite"],
  },
  {
    id: "eval-3",
    question: "Why should Vary: Origin be emitted with dynamic CORS responses?",
    expectedDocId: "sec-arch-2026",
    expectedPage: 2,
    expectedKeywords: ["cdn", "allowlist"],
  },
  {
    id: "eval-4",
    question: "Where should sliding-window rate limiting state be stored?",
    expectedDocId: "sec-arch-2026",
    expectedPage: 3,
    expectedKeywords: ["redis", "tenant"],
  },
  {
    id: "eval-5",
    question: "Why does pure vector search struggle on exact error codes like JWT-001?",
    expectedDocId: "pg-rag-ops",
    expectedPage: 1,
    expectedKeywords: ["rrf", "bm25"],
  },
  {
    id: "eval-6",
    question: "Which PostgreSQL index types are recommended for tsvector and vector columns?",
    expectedDocId: "pg-rag-ops",
    expectedPage: 2,
    expectedKeywords: ["gin", "hnsw"],
  },
];
