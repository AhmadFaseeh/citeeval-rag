import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { DocumentChunk, DocumentRecord, EvalRunReport } from "./types";

interface SqliteStatement {
  run: (...args: unknown[]) => void;
  get: (...args: unknown[]) => Record<string, unknown> | undefined;
  all: (...args: unknown[]) => Array<Record<string, unknown>>;
}

interface SqliteDb {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}

function getDbPath(): string {
  if (process.env.CITEEVAL_DB_PATH?.trim()) {
    return process.env.CITEEVAL_DB_PATH.trim();
  }
  const preferredDir = process.env.VERCEL
    ? path.join(os.tmpdir(), "citeeval-data")
    : path.join(process.cwd(), ".data");
  try {
    mkdirSync(preferredDir, { recursive: true });
    return path.join(preferredDir, "citeeval.db");
  } catch {
    const fallbackDir = path.join(os.tmpdir(), "citeeval-data");
    mkdirSync(fallbackDir, { recursive: true });
    return path.join(fallbackDir, "citeeval.db");
  }
}

function withDatabase<T>(fn: (db: SqliteDb) => T): T {
  const req = createRequire(import.meta.url);
  const sqlite = req("node:sqlite") as { DatabaseSync: new (p: string) => SqliteDb };
  const db = new sqlite.DatabaseSync(getDbPath());
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        page_count INTEGER NOT NULL,
        chunk_count INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS chunks (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        document_title TEXT NOT NULL,
        page_number INTEGER NOT NULL,
        section_title TEXT NOT NULL,
        content TEXT NOT NULL,
        char_start INTEGER NOT NULL,
        char_end INTEGER NOT NULL,
        embedding_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS eval_runs (
        run_id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        strategy TEXT NOT NULL,
        recall_at_k REAL NOT NULL,
        avg_groundedness REAL NOT NULL,
        p95_latency_ms INTEGER NOT NULL,
        report_json TEXT NOT NULL
      );
    `);
    return fn(db);
  } finally {
    db.close();
  }
}

export function saveDocumentAndChunks(doc: DocumentRecord, chunks: DocumentChunk[]): void {
  withDatabase((db) => {
    db.prepare(`DELETE FROM chunks WHERE document_id = ?`).run(doc.id);
    db.prepare(
      `INSERT OR REPLACE INTO documents (id, title, created_at, page_count, chunk_count)
       VALUES (?, ?, ?, ?, ?)`
    ).run(doc.id, doc.title, doc.createdAt, doc.pageCount, doc.chunkCount);

    const insertChunk = db.prepare(
      `INSERT INTO chunks
        (id, document_id, document_title, page_number, section_title, content, char_start, char_end, embedding_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const c of chunks) {
      insertChunk.run(
        c.id,
        c.documentId,
        c.documentTitle,
        c.pageNumber,
        c.sectionTitle,
        c.content,
        c.charStart,
        c.charEnd,
        JSON.stringify(c.embedding)
      );
    }
  });
}

export function deleteDocument(documentId: string): void {
  withDatabase((db) => {
    db.prepare(`DELETE FROM chunks WHERE document_id = ?`).run(documentId);
    db.prepare(`DELETE FROM documents WHERE id = ?`).run(documentId);
  });
}

export function listDocuments(): DocumentRecord[] {
  return withDatabase((db) => {
    const rows = db
      .prepare(`SELECT id, title, created_at, page_count, chunk_count FROM documents ORDER BY created_at DESC`)
      .all();

    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      createdAt: String(r.created_at),
      pageCount: Number(r.page_count),
      chunkCount: Number(r.chunk_count),
    }));
  });
}

export function loadAllChunks(): DocumentChunk[] {
  return withDatabase((db) => {
    const rows = db
      .prepare(
        `SELECT id, document_id, document_title, page_number, section_title, content, char_start, char_end, embedding_json
         FROM chunks`
      )
      .all();

    return rows.map((r) => ({
      id: String(r.id),
      documentId: String(r.document_id),
      documentTitle: String(r.document_title),
      pageNumber: Number(r.page_number),
      sectionTitle: String(r.section_title),
      content: String(r.content),
      charStart: Number(r.char_start),
      charEnd: Number(r.char_end),
      embedding: JSON.parse(String(r.embedding_json)) as number[],
    }));
  });
}

export function saveEvalRun(report: EvalRunReport): void {
  withDatabase((db) => {
    db.prepare(
      `INSERT OR REPLACE INTO eval_runs
        (run_id, created_at, strategy, recall_at_k, avg_groundedness, p95_latency_ms, report_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      report.runId,
      report.createdAt,
      report.strategy,
      report.recallAtK,
      report.avgGroundedness,
      report.p95LatencyMs,
      JSON.stringify(report)
    );
  });
}

export function listEvalRuns(): EvalRunReport[] {
  return withDatabase((db) => {
    const rows = db
      .prepare(`SELECT report_json FROM eval_runs ORDER BY created_at DESC LIMIT 20`)
      .all();
    return rows.map((r) => JSON.parse(String(r.report_json)) as EvalRunReport);
  });
}
