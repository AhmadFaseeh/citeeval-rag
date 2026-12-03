import { computeDeterministicEmbedding, cosineSimilarity } from "./embeddings";
import type { DocumentChunk, RetrievalHit, RetrievalStrategy } from "./types";

const STOP_WORDS = new Set([
  "the", "is", "at", "which", "on", "a", "an", "and", "or", "for", "to", "of", "in", "with", "how", "what", "why",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function computeBm25Scores(query: string, chunks: DocumentChunk[]): Map<string, number> {
  const scores = new Map<string, number>();
  if (chunks.length === 0) return scores;

  const queryTerms = tokenize(query);
  if (queryTerms.length === 0) return scores;

  const tokenizedDocs = chunks.map((c) => tokenize(`${c.sectionTitle} ${c.content}`));
  const avgDocLen =
    tokenizedDocs.reduce((sum, doc) => sum + doc.length, 0) / Math.max(1, tokenizedDocs.length);

  const docFreq = new Map<string, number>();
  for (const doc of tokenizedDocs) {
    const unique = new Set(doc);
    for (const term of unique) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }
  }

  const k1 = 1.5;
  const b = 0.75;
  const N = chunks.length;

  chunks.forEach((chunk, i) => {
    const docTokens = tokenizedDocs[i];
    const docLen = docTokens.length;
    const tfMap = new Map<string, number>();
    for (const tok of docTokens) {
      tfMap.set(tok, (tfMap.get(tok) ?? 0) + 1);
    }

    let score = 0;
    for (const term of queryTerms) {
      const df = docFreq.get(term) ?? 0;
      if (df === 0) continue;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const tf = tfMap.get(term) ?? 0;
      if (tf === 0) continue;
      const num = tf * (k1 + 1);
      const den = tf + k1 * (1 - b + (b * docLen) / Math.max(1, avgDocLen));
      score += idf * (num / den);
    }
    scores.set(chunk.id, score);
  });

  return scores;
}

export function retrieveHybridChunks(
  query: string,
  queryEmbedding: number[],
  chunks: DocumentChunk[],
  strategy: RetrievalStrategy = "hybrid",
  topK = 4
): RetrievalHit[] {
  if (chunks.length === 0) return [];

  const bm25Scores = computeBm25Scores(query, chunks);
  const fallbackQueryVec = computeDeterministicEmbedding(query);
  const vectorScores = new Map<string, number>();
  for (const chunk of chunks) {
    const qVec =
      chunk.embedding.length === queryEmbedding.length
        ? queryEmbedding
        : chunk.embedding.length === fallbackQueryVec.length
          ? fallbackQueryVec
          : queryEmbedding;
    vectorScores.set(chunk.id, cosineSimilarity(qVec, chunk.embedding));
  }

  const vectorRanked = [...chunks]
    .sort((a, b) => (vectorScores.get(b.id) ?? 0) - (vectorScores.get(a.id) ?? 0));
  const bm25Ranked = [...chunks]
    .sort((a, b) => (bm25Scores.get(b.id) ?? 0) - (bm25Scores.get(a.id) ?? 0));

  const vectorRankMap = new Map<string, number>();
  vectorRanked.forEach((c, idx) => vectorRankMap.set(c.id, idx + 1));

  const bm25RankMap = new Map<string, number>();
  bm25Ranked.forEach((c, idx) => {
    if ((bm25Scores.get(c.id) ?? 0) > 0) {
      bm25RankMap.set(c.id, idx + 1);
    }
  });

  const RRF_K = 60;
  const hits: RetrievalHit[] = chunks.map((chunk) => {
    const vRank = vectorRankMap.get(chunk.id) ?? null;
    const bRank = bm25RankMap.get(chunk.id) ?? null;
    const vScore = vectorScores.get(chunk.id) ?? 0;
    const bScore = bm25Scores.get(chunk.id) ?? 0;

    let score = 0;
    if (strategy === "vector") {
      score = vScore;
    } else if (strategy === "bm25") {
      score = bScore;
    } else {
      const vPart = vRank !== null ? 1 / (RRF_K + vRank) : 0;
      const bPart = bRank !== null ? 1 / (RRF_K + bRank) : 0;
      score = vPart + bPart;
    }

    return {
      chunk,
      rrfScore: Number(score.toFixed(6)),
      vectorRank: vRank,
      bm25Rank: bRank,
      vectorScore: Number(vScore.toFixed(4)),
      bm25Score: Number(bScore.toFixed(4)),
    };
  });

  const filteredHits = hits.filter((h) => {
    if (strategy === "bm25") return h.bm25Score > 0;
    if (strategy === "vector") return h.vectorScore > 0.08;
    return h.bm25Score > 0 || h.vectorScore > 0.08;
  });

  filteredHits.sort((a, b) => b.rrfScore - a.rrfScore);
  return filteredHits.slice(0, topK);
}
