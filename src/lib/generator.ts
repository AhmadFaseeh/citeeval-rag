import { GoogleGenAI } from "@google/genai";
import { tokenize } from "./retriever";
import type { CitationItem, QueryAnswer, RetrievalHit, RetrievalStrategy } from "./types";

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
const MODEL_CANDIDATES = [
  ...new Set([DEFAULT_MODEL, "gemini-flash-lite-latest", "gemini-3.5-flash", "gemini-flash-latest"]),
];
const DEFAULT_HF_MODEL = process.env.HF_MODEL || "meta-llama/Llama-3.1-8B-Instruct";
const CITATION_REF_REGEX = /\[([a-zA-Z0-9_-]+-p\d+-c\d+)\]/g;

export function verifyAnswerCitations(
  answerText: string,
  hits: RetrievalHit[]
): {
  citations: CitationItem[];
  groundednessScore: number;
  unverifiedCitations: string[];
} {
  const hitById = new Map(hits.map((h) => [h.chunk.id, h.chunk]));
  const matches = [...answerText.matchAll(CITATION_REF_REGEX)];
  const citedIds = [...new Set(matches.map((m) => m[1]))];

  if (citedIds.length === 0) {
    return {
      citations: [],
      groundednessScore: 0,
      unverifiedCitations: [],
    };
  }

  const citations: CitationItem[] = [];
  const unverifiedCitations: string[] = [];

  for (const id of citedIds) {
    const chunk = hitById.get(id);
    if (chunk) {
      citations.push({
        chunkId: chunk.id,
        documentId: chunk.documentId,
        documentTitle: chunk.documentTitle,
        pageNumber: chunk.pageNumber,
        sectionTitle: chunk.sectionTitle,
        excerpt: chunk.content.slice(0, 220) + (chunk.content.length > 220 ? "..." : ""),
        verified: true,
      });
    } else {
      unverifiedCitations.push(id);
    }
  }

  const groundednessScore = Math.round((citations.length / citedIds.length) * 100);
  return { citations, groundednessScore, unverifiedCitations };
}

const TRIVIAL_GREETING_REGEX =
  /^(hi|hello|hey|salam|assalam\s*o\s*alaikum|aoa|yo|sup|thanks|thank you|ok|okay)[!.?\s]*$/i;

function buildExtractiveAnswer(query: string, hits: RetrievalHit[]): string {
  if (TRIVIAL_GREETING_REGEX.test(query.trim())) {
    return "Hello! Ask a specific question about your uploaded documents (for example, a security control, architecture pattern, or API requirement) and I will answer with page-level citations.";
  }

  if (hits.length === 0) {
    return "No relevant passages matched your query in the indexed documents. Try using keywords or topics from your uploaded files.";
  }

  const queryTerms = new Set(tokenize(query));
  const selectedSentences: string[] = [];

  for (const hit of hits.slice(0, 3)) {
    const sentences = hit.chunk.content
      .replace(/^#{1,3}\s+.+$/gm, "")
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 20);

    const best =
      sentences
        .map((s) => {
          const toks = tokenize(s);
          const overlap = toks.filter((t) => queryTerms.has(t)).length;
          return { s, overlap };
        })
        .sort((a, b) => b.overlap - a.overlap)[0]?.s ??
      hit.chunk.content.slice(0, 180).trim();

    selectedSentences.push(`${best} [${hit.chunk.id}]`);
  }

  return selectedSentences.join(" ");
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

async function tryHuggingFaceAnswer(prompt: string): Promise<{
  text: string;
  model: string;
} | { error: string } | null> {
  const hfToken = process.env.HF_TOKEN?.trim();
  if (!hfToken) return null;

  try {
    const res = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hfToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: DEFAULT_HF_MODEL,
        messages: [{ role: "user", content: prompt }],
        max_tokens: 600,
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      const errBody = await res.text();
      return { error: `HF ${res.status}: ${errBody.slice(0, 120)}` };
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return { error: "Hugging Face returned an empty response." };
    return { text, model: DEFAULT_HF_MODEL };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Hugging Face request failed" };
  }
}

export async function generateCitedAnswer(
  query: string,
  hits: RetrievalHit[],
  strategy: RetrievalStrategy,
  startedAtMs: number
): Promise<QueryAnswer> {
  const contextBlock = hits
    .map(
      (h) =>
        `[${h.chunk.id}] (${h.chunk.documentTitle}, Page ${h.chunk.pageNumber}, Section: ${h.chunk.sectionTitle}):\n${h.chunk.content}`
    )
    .join("\n\n");

  const prompt = [
    "Answer the user question ONLY using the numbered source chunks below.",
    "Every factual claim MUST include an inline citation matching the exact chunk tag, e.g. [doc-p1-c1].",
    "If the chunks do not contain the answer, say you do not have enough grounded evidence.",
    "",
    "SOURCES:",
    contextBlock,
    "",
    `QUESTION: ${query}`,
  ].join("\n");

  let answerText = "";
  let mode: QueryAnswer["mode"] = "extractive";
  let model = "extractive-grounded";
  const warnings: string[] = [];

  const isGreeting = TRIVIAL_GREETING_REGEX.test(query.trim());
  const preferHf = process.env.AI_PROVIDER?.toLowerCase() === "huggingface";

  if (hits.length > 0 && !isGreeting) {
    if (preferHf) {
      const hfRes = await tryHuggingFaceAnswer(prompt);
      if (hfRes && "text" in hfRes) {
        answerText = hfRes.text;
        mode = "huggingface";
        model = hfRes.model;
      } else if (hfRes && "error" in hfRes) {
        warnings.push(hfRes.error);
      }
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!answerText && apiKey) {
      let lastError: unknown;
      for (const candidateModel of MODEL_CANDIDATES) {
        try {
          const ai = new GoogleGenAI({ apiKey });
          const response = await ai.models.generateContent({
            model: candidateModel,
            contents: prompt,
          });
          const candidate = response.text?.trim();
          if (candidate) {
            answerText = candidate;
            mode = "gemini";
            model = candidateModel;
            break;
          }
        } catch (err) {
          lastError = err;
        }
      }
      if (!answerText && lastError) {
        const msg = lastError instanceof Error ? lastError.message : "Gemini request failed";
        warnings.push(`Gemini unavailable (${msg.slice(0, 100)})`);
      }
    }

    if (!answerText && !preferHf) {
      const hfRes = await tryHuggingFaceAnswer(prompt);
      if (hfRes && "text" in hfRes) {
        answerText = hfRes.text;
        mode = "huggingface";
        model = hfRes.model;
      } else if (hfRes && "error" in hfRes) {
        warnings.push(hfRes.error);
      }
    }
  }

  if (!answerText) {
    answerText = buildExtractiveAnswer(query, hits);
  }

  const effectiveHits = isGreeting ? [] : hits;
  const verification = verifyAnswerCitations(answerText, effectiveHits);
  const latencyMs = Math.max(1, Math.round(performance.now() - startedAtMs));
  const inputTokens = estimateTokens(query + contextBlock);
  const outputTokens = estimateTokens(answerText);
  const estimatedCostUsd =
    mode === "gemini"
      ? Number(((inputTokens * 0.0000001) + (outputTokens * 0.0000004)).toFixed(6))
      : 0;

  return {
    query,
    strategy,
    mode,
    model,
    warning: mode === "extractive" && warnings.length > 0 ? warnings.join(" | ") : undefined,
    answer: answerText,
    citations: verification.citations,
    groundednessScore: verification.groundednessScore,
    unverifiedCitations: verification.unverifiedCitations,
    hits: effectiveHits,
    latencyMs,
    estimatedInputTokens: inputTokens,
    estimatedOutputTokens: outputTokens,
    estimatedCostUsd,
  };
}
