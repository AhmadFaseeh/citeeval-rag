import { embedText } from "./embeddings";
import { retrieveHybridChunks, tokenize } from "./retriever";
import type { DocumentChunk, RagTraceStep, RetrievalHit, RetrievalStrategy } from "./types";

const IDENTITY_QUERY_REGEX = /\b(who|name|author|candidate|owner|summary|overview|profile|resume|cv)\b/i;

export function normalizeAndRewriteQuery(rawQuery: string): {
  rewritten: string;
  changed: boolean;
} {
  let q = rawQuery.trim();
  // Strip leading conversational greeting when followed by an actual question
  q = q.replace(/^(?:hi|hello|hey|salam|aoa)[,!.\s]+(?=\S)/i, "");
  // Fix common conversational typos
  q = q
    .replace(/\bwo\b/gi, "who")
    .replace(/\bwht\b/gi, "what")
    .replace(/\bwhr\b/gi, "where")
    .replace(/\bexplian\b/gi, "explain")
    .replace(/\bsummrize\b/gi, "summarize");

  if (/\bwho am i\b/i.test(q) || /\bwhat is my name\b/i.test(q)) {
    q = `${q} candidate name profile header summary`;
  }

  const cleaned = q.trim();
  return {
    rewritten: cleaned || rawQuery.trim(),
    changed: cleaned.toLowerCase() !== rawQuery.trim().toLowerCase(),
  };
}

export function rerankHits(
  query: string,
  candidates: RetrievalHit[],
  topK: number
): RetrievalHit[] {
  const queryTerms = tokenize(query);
  const queryLower = query.toLowerCase();
  const isIdentity = IDENTITY_QUERY_REGEX.test(queryLower);

  const scored = candidates.map((hit) => {
    const contentLower = hit.chunk.content.toLowerCase();
    const sectionLower = hit.chunk.sectionTitle.toLowerCase();
    const chunkTerms = new Set(tokenize(`${hit.chunk.sectionTitle} ${hit.chunk.content}`));

    const overlapCount = queryTerms.filter((t) => chunkTerms.has(t)).length;
    const coverageBonus = queryTerms.length > 0 ? (overlapCount / queryTerms.length) * 0.03 : 0;
    const sectionBonus = queryTerms.some((t) => sectionLower.includes(t)) ? 0.015 : 0;
    const exactPhraseBonus =
      queryLower.length >= 6 && contentLower.includes(queryLower) ? 0.03 : 0;
    const identityHeaderBonus =
      isIdentity && hit.chunk.pageNumber === 1 && hit.chunk.id.endsWith("-c1") ? 0.04 : 0;

    return {
      ...hit,
      rrfScore: Number(
        (hit.rrfScore + coverageBonus + sectionBonus + exactPhraseBonus + identityHeaderBonus).toFixed(6)
      ),
    };
  });

  scored.sort((a, b) => b.rrfScore - a.rrfScore);
  return scored.slice(0, topK);
}

export async function retrieveCorrectiveChunks(
  rawQuery: string,
  chunks: DocumentChunk[],
  strategy: RetrievalStrategy,
  topK: number
): Promise<{
  effectiveQuery: string;
  rewrittenQuery?: string;
  hits: RetrievalHit[];
  trace: RagTraceStep[];
}> {
  const trace: RagTraceStep[] = [];
  const { rewritten, changed } = normalizeAndRewriteQuery(rawQuery);
  const isIdentity = IDENTITY_QUERY_REGEX.test(rewritten);

  if (changed) {
    trace.push({
      stage: "Query Rewrite",
      detail: `"${rawQuery.trim()}" -> "${rewritten}"`,
      hits: 0,
    });
  }

  const candidatePoolSize = Math.max(topK * 2, 8);
  const { vector } = await embedText(rewritten);
  let candidates = retrieveHybridChunks(rewritten, vector, chunks, strategy, candidatePoolSize);

  trace.push({
    stage: `Stage 1 (${strategy.toUpperCase()})`,
    detail: `Retrieved ${candidates.length} candidate chunks`,
    hits: candidates.length,
  });

  // Self-corrective fallback: if primary strategy found nothing or identity query missed page-1 header
  if (candidates.length === 0 && strategy !== "hybrid") {
    candidates = retrieveHybridChunks(rewritten, vector, chunks, "hybrid", candidatePoolSize);
    trace.push({
      stage: "Corrective Fallback",
      detail: `Switched to Hybrid RRF after 0 ${strategy} matches`,
      hits: candidates.length,
    });
  }

  if (isIdentity) {
    const p1Headers = chunks.filter((c) => c.pageNumber === 1 && c.id.endsWith("-c1"));
    for (const headerChunk of p1Headers) {
      if (!candidates.some((h) => h.chunk.id === headerChunk.id)) {
        candidates.push({
          chunk: headerChunk,
          rrfScore: 0.025,
          vectorRank: null,
          bm25Rank: null,
          vectorScore: 0,
          bm25Score: 0,
        });
      }
    }
  }

  const reranked = rerankHits(rewritten, candidates, topK);
  trace.push({
    stage: "Stage 2 Reranker",
    detail: `Selected top ${reranked.length} grounded passages`,
    hits: reranked.length,
  });

  return {
    effectiveQuery: rewritten,
    rewrittenQuery: changed ? rewritten : undefined,
    hits: reranked,
    trace,
  };
}
