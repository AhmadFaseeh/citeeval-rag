import { NextResponse } from "next/server";
import { z } from "zod";
import { embedText } from "@/lib/embeddings";
import { generateCitedAnswer } from "@/lib/generator";
import { retrieveHybridChunks } from "@/lib/retriever";
import { loadAllChunks } from "@/lib/storage";

const QuerySchema = z.object({
  query: z.string().min(2).max(1000),
  strategy: z.enum(["hybrid", "vector", "bm25"]).default("hybrid"),
  topK: z.number().int().min(1).max(10).default(4),
});

export async function POST(request: Request) {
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
        { error: "Knowledge base is empty. Load sample docs or ingest a document first." },
        { status: 400 }
      );
    }

    const startedAt = performance.now();
    const { vector } = await embedText(parsed.data.query);
    const hits = retrieveHybridChunks(
      parsed.data.query,
      vector,
      chunks,
      parsed.data.strategy,
      parsed.data.topK
    );
    const result = await generateCitedAnswer(
      parsed.data.query,
      hits,
      parsed.data.strategy,
      startedAt
    );

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "RAG query failed" },
      { status: 500 }
    );
  }
}
