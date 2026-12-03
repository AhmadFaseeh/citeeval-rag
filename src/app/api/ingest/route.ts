import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { chunkDocumentText } from "@/lib/chunker";
import { embedText } from "@/lib/embeddings";
import { extractPdfPagesText } from "@/lib/pdf-extractor";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { deleteDocument, listDocuments, saveDocumentAndChunks } from "@/lib/storage";
import type { DocumentChunk, DocumentRecord } from "@/lib/types";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const IngestSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  title: z.string().min(1).max(160),
  content: z.string().min(20).max(250_000),
});

async function indexDocument(id: string, title: string, content: string): Promise<DocumentRecord> {
  const drafts = chunkDocumentText(id, title, content);
  if (drafts.length === 0) {
    throw new Error("Document produced zero indexable chunks.");
  }

  const chunks: DocumentChunk[] = [];
  let maxPage = 1;

  for (const draft of drafts) {
    maxPage = Math.max(maxPage, draft.pageNumber);
    const { vector } = await embedText(draft.content);
    chunks.push({
      ...draft,
      embedding: vector,
    });
  }

  const record: DocumentRecord = {
    id,
    title,
    createdAt: new Date().toISOString(),
    pageCount: maxPage,
    chunkCount: chunks.length,
  };

  saveDocumentAndChunks(record, chunks);
  return record;
}

export async function GET() {
  return NextResponse.json({ documents: listDocuments() }, { status: 200 });
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const docId = searchParams.get("id");
  if (!docId) {
    return NextResponse.json({ error: "Missing document id" }, { status: 400 });
  }
  deleteDocument(docId);
  return NextResponse.json({ documents: listDocuments() }, { status: 200 });
}

export async function POST(request: Request) {
  const rl = checkRateLimit(`ingest:${getClientIp(request)}`, 20);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }
  try {
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Missing uploaded file." }, { status: 400 });
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json({ error: "File exceeds 10 MB limit." }, { status: 400 });
      }

      const title =
        String(formData.get("title") ?? "").trim() || file.name.replace(/\.[^.]+$/, "");
      const existing = listDocuments().find(
        (d) => d.title.toLowerCase() === title.toLowerCase()
      );
      const docId = existing?.id ?? `doc-${randomUUID().slice(0, 8)}`;

      let textContent = "";
      if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const extracted = await extractPdfPagesText(bytes);
        textContent = extracted.markedText;
      } else {
        textContent = await file.text();
      }

      const record = await indexDocument(docId, title, textContent);
      return NextResponse.json({ indexed: [record], documents: listDocuments() }, { status: 200 });
    }

    const body = await request.json();
    const parsed = IngestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid document payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const existing = listDocuments().find(
      (d) => d.title.toLowerCase() === parsed.data.title.toLowerCase()
    );
    const docId = parsed.data.id ?? existing?.id ?? `doc-${randomUUID().slice(0, 8)}`;
    const record = await indexDocument(docId, parsed.data.title, parsed.data.content);
    return NextResponse.json({ indexed: [record], documents: listDocuments() }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to index document" },
      { status: 500 }
    );
  }
}
