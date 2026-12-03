import { GoogleGenAI } from "@google/genai";

const DETERMINISTIC_DIMS = 256;
const DEFAULT_EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";

function fnv1aHash(token: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function normalizeVector(vec: number[]): number[] {
  let norm = 0;
  for (const v of vec) norm += v * v;
  const mag = Math.sqrt(norm);
  if (mag === 0) return vec;
  return vec.map((v) => v / mag);
}

/** Deterministic unit-normalized token + trigram embedding for offline demos & repeatable tests. */
export function computeDeterministicEmbedding(text: string): number[] {
  const vec = new Array<number>(DETERMINISTIC_DIMS).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  for (const token of tokens) {
    const idx = fnv1aHash(token) % DETERMINISTIC_DIMS;
    vec[idx] += 1.0;

    if (token.length >= 4) {
      for (let i = 0; i <= token.length - 3; i += 1) {
        const tri = token.slice(i, i + 3);
        const triIdx = fnv1aHash(`3:${tri}`) % DETERMINISTIC_DIMS;
        vec[triIdx] += 0.35;
      }
    }
  }

  return normalizeVector(vec);
}

export async function embedText(text: string): Promise<{
  vector: number[];
  provider: "gemini" | "deterministic";
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { vector: computeDeterministicEmbedding(text), provider: "deterministic" };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const result = await ai.models.embedContent({
      model: DEFAULT_EMBED_MODEL,
      contents: text,
    });
    const values = result.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length > 0) {
      return { vector: normalizeVector(values), provider: "gemini" };
    }
  } catch {
    // Fall back to deterministic embedding if Gemini quota/network fails
  }

  return { vector: computeDeterministicEmbedding(text), provider: "deterministic" };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}
