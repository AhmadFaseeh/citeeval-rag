import { NextResponse } from "next/server";
import { z } from "zod";
import { runEvalSuite } from "@/lib/evaluator";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { listEvalRuns, loadAllChunks, saveEvalRun } from "@/lib/storage";

const EvalCaseSchema = z.object({
  id: z.string().min(1).max(60),
  question: z.string().min(3).max(500),
  expectedDocId: z.string().min(1).max(80),
  expectedPage: z.number().int().min(1),
  expectedKeywords: z.array(z.string().min(1)).default([]),
});

const EvalRunSchema = z.object({
  strategy: z.enum(["hybrid", "vector", "bm25"]).default("hybrid"),
  topK: z.number().int().min(1).max(10).default(4),
  cases: z.array(EvalCaseSchema).min(1).max(50),
});

export async function GET() {
  return NextResponse.json({ runs: listEvalRuns() }, { status: 200 });
}

export async function POST(request: Request) {
  const rl = checkRateLimit(`evals:${getClientIp(request)}`, 15);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }
  try {
    const body = await request.json();
    const parsed = EvalRunSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid evaluation payload. Add at least one evaluation test case.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const chunks = loadAllChunks();
    if (chunks.length === 0) {
      return NextResponse.json(
        { error: "Index at least one document before running evaluations." },
        { status: 400 }
      );
    }

    const report = await runEvalSuite(
      parsed.data.cases,
      chunks,
      parsed.data.strategy,
      parsed.data.topK
    );
    saveEvalRun(report);

    return NextResponse.json(report, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Eval run failed" },
      { status: 500 }
    );
  }
}
