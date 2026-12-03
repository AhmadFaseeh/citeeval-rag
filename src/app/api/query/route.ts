import { NextResponse } from "next/server";
import { z } from "zod";
import { retrieveCorrectiveChunks } from "@/lib/corrective-rag";
import { generateCitedAnswer } from "@/lib/generator";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { loadAllChunks } from "@/lib/storage";

const QuerySchema = z.object({
  query: z.string().min(2).max(1000),
  strategy: z.enum(["hybrid", "vector", "bm25"]).default("hybrid"),
  topK: z.number().int().min(1).max(10).default(6),
});

export async function POST(request: Request) {
  const rl = checkRateLimit(`query:${getClientIp(request)}`, 40);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }
  try {
    const body = await request.json();
    const parsed = QuerySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid query payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const chunks = loadAllChunks();
    if (chunks.length === 0) {
      return NextResponse.json(
        { error: "Knowledge base is empty. Upload a PDF or Markdown file first." },
        { status: 400 }
      );
    }

    const startedAt = performance.now();
    const retrieval = await retrieveCorrectiveChunks(
      parsed.data.query,
      chunks,
      parsed.data.strategy,
      parsed.data.topK
    );

    const result = await generateCitedAnswer(
      retrieval.effectiveQuery,
      retrieval.hits,
      parsed.data.strategy,
      startedAt
    );

    return NextResponse.json(
      {
        ...result,
        query: parsed.data.query,
        rewrittenQuery: retrieval.rewrittenQuery,
        ragTrace: retrieval.trace,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "RAG query failed" },
      { status: 500 }
    );
  }
}
