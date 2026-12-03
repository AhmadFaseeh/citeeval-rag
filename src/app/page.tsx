"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FlaskConical,
  GitBranch,
  MessageSquare,
  Palette,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import type {
  CitationItem,
  DocumentRecord,
  EvalCase,
  EvalRunReport,
  QueryAnswer,
  RetrievalStrategy,
} from "@/lib/types";

interface ChatTurn {
  id: string;
  question: string;
  answer: QueryAnswer;
}

type ThemeId = "violet" | "emerald" | "cobalt";

const THEMES: Array<{ id: ThemeId; label: string; dot: string }> = [
  { id: "violet", label: "Arc Violet", dot: "#8b5cf6" },
  { id: "emerald", label: "Cyber Emerald", dot: "#10b981" },
  { id: "cobalt", label: "Cobalt Studio", dot: "#3b82f6" },
];

export default function HomePage() {
  const [theme, setTheme] = useState<ThemeId>("violet");
  const [activeTab, setActiveTab] = useState<"chat" | "evals">("chat");
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [evalRuns, setEvalRuns] = useState<EvalRunReport[]>([]);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [strategy, setStrategy] = useState<RetrievalStrategy>("hybrid");
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([]);
  const [selectedCitation, setSelectedCitation] = useState<CitationItem | null>(null);
  const [activeHitsTurnId, setActiveHitsTurnId] = useState<string | null>(null);

  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");

  const [evalCases, setEvalCases] = useState<EvalCase[]>([]);
  const [caseQuestion, setCaseQuestion] = useState("");
  const [caseDocId, setCaseDocId] = useState("");
  const [casePage, setCasePage] = useState(1);
  const [caseKeywords, setCaseKeywords] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  async function refreshState() {
    const [docsRes, evalsRes] = await Promise.all([fetch("/api/ingest"), fetch("/api/evals")]);
    if (docsRes.ok) {
      const data = (await docsRes.json()) as { documents: DocumentRecord[] };
      setDocuments(data.documents);
      if (data.documents.length > 0 && !caseDocId) {
        setCaseDocId(data.documents[0].id);
      }
    }
    if (evalsRes.ok) {
      const data = (await evalsRes.json()) as { runs: EvalRunReport[] };
      setEvalRuns(data.runs);
      if (data.runs.length > 0 && !expandedRunId) {
        setExpandedRunId(data.runs[0].runId);
      }
    }
  }

  useEffect(() => {
    void refreshState();
  }, []);

  async function ingestTextDocument(title: string, content: string) {
    if (!title.trim() || content.trim().length < 20) {
      setError("Provide a title and at least 20 characters of document text.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), content }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Document ingestion failed");
        return;
      }
      setDocTitle("");
      setDocContent("");
      await refreshState();
    } finally {
      setBusy(false);
    }
  }

  async function handleFileUpload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/ingest", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "File upload failed");
        return;
      }
      await refreshState();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDocument(docId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/ingest?id=${encodeURIComponent(docId)}`, { method: "DELETE" });
      if (res.ok) {
        await refreshState();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAsk() {
    if (query.trim().length < 2) {
      setError("Enter a question to query your indexed documents.");
      return;
    }
    setBusy(true);
    setError(null);
    const currentQuery = query.trim();
    try {
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: currentQuery, strategy, topK: 6 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Query failed");
        return;
      }
      const nextAns = data as QueryAnswer;
      const turnId = `turn-${Date.now()}`;
      setChatHistory((prev) => [...prev, { id: turnId, question: currentQuery, answer: nextAns }]);
      setActiveHitsTurnId(turnId);
      setSelectedCitation(nextAns.citations[0] ?? null);
      setQuery("");
    } finally {
      setBusy(false);
    }
  }

  function addEvalCase() {
    if (!caseQuestion.trim() || !caseDocId.trim()) {
      setError("Select an expected document and enter an evaluation question.");
      return;
    }
    setError(null);
    const keywords = caseKeywords
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    setEvalCases((prev) => [
      ...prev,
      {
        id: `case-${prev.length + 1}`,
        question: caseQuestion.trim(),
        expectedDocId: caseDocId.trim(),
        expectedPage: Math.max(1, Number(casePage) || 1),
        expectedKeywords: keywords,
      },
    ]);
    setCaseQuestion("");
    setCaseKeywords("");
  }

  async function handleEvalJsonImport(file: File) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as EvalCase[];
      if (!Array.isArray(parsed) || parsed.length === 0) {
        setError("Eval JSON must be a non-empty array of evaluation cases.");
        return;
      }
      setEvalCases(parsed);
      setError(null);
    } catch {
      setError("Invalid JSON file for evaluation cases.");
    }
  }

  async function handleRunEval(evalStrategy: RetrievalStrategy) {
    if (evalCases.length === 0) {
      setError("Add or import at least one evaluation test case before running an eval.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/evals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ strategy: evalStrategy, topK: 4, cases: evalCases }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Evaluation run failed");
        return;
      }
      const created = data as EvalRunReport;
      setExpandedRunId(created.runId);
      await refreshState();
    } finally {
      setBusy(false);
    }
  }

  const activeTurn = chatHistory.find((t) => t.id === activeHitsTurnId) ?? chatHistory.at(-1) ?? null;

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      <header
        className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b"
        style={{ borderColor: "var(--border)" }}
      >
        <div>
          <div
            className="inline-flex items-center gap-2 text-xs font-medium px-2.5 py-1 rounded-[4px] border"
            style={{
              color: "var(--accent)",
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
            }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Corrective Hybrid RAG (Vector + BM25 + Rerank) · PDF Citations · Evals
          </div>
          <h1 className="text-2xl font-bold tracking-tight mt-1.5" style={{ color: "var(--fg)" }}>
            CiteEval RAG
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-1 p-1 rounded-[4px] border text-xs"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            <Palette className="w-3.5 h-3.5 mx-1.5" style={{ color: "var(--muted)" }} />
            {THEMES.map((t) => (
              <button
                key={t.id}
                onClick={() => setTheme(t.id)}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[4px] font-medium transition"
                style={{
                  backgroundColor: theme === t.id ? "var(--surface-elevated)" : "transparent",
                  color: theme === t.id ? "var(--fg)" : "var(--muted)",
                  border: theme === t.id ? "1px solid var(--border)" : "1px solid transparent",
                }}
              >
                <span className="w-2 h-2 rounded-[4px]" style={{ backgroundColor: t.dot }} />
                {t.label}
              </button>
            ))}
          </div>

          <label
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[4px] text-xs sm:text-sm font-semibold cursor-pointer transition"
            style={{ backgroundColor: "var(--primary)", color: "var(--primary-fg)" }}
          >
            <Upload className="w-4 h-4" />
            Upload .pdf / .md / .txt
            <input
              type="file"
              accept=".pdf,.txt,.md,.markdown"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f);
              }}
            />
          </label>

          <div
            className="flex rounded-[4px] border p-1 text-xs"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            <button
              onClick={() => setActiveTab("chat")}
              className="px-3 py-1.5 rounded-[4px] font-medium transition"
              style={{
                backgroundColor: activeTab === "chat" ? "var(--surface-elevated)" : "transparent",
                color: activeTab === "chat" ? "var(--fg)" : "var(--muted)",
              }}
            >
              Cited Chat ({chatHistory.length})
            </button>
            <button
              onClick={() => setActiveTab("evals")}
              className="px-3 py-1.5 rounded-[4px] font-medium transition"
              style={{
                backgroundColor: activeTab === "evals" ? "var(--surface-elevated)" : "transparent",
                color: activeTab === "evals" ? "var(--fg)" : "var(--muted)",
              }}
            >
              Eval Matrix ({evalRuns.length})
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div
          className="p-3 rounded-[4px] border text-xs sm:text-sm"
          style={{
            backgroundColor: "rgba(251, 113, 133, 0.12)",
            borderColor: "rgba(251, 113, 133, 0.45)",
            color: "var(--danger)",
          }}
        >
          {error}
        </div>
      )}

      {/* Corpus Bar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          className="lg:col-span-4 border rounded-[4px] p-4 space-y-2.5"
          style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
        >
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <BookOpen className="w-4 h-4" style={{ color: "var(--primary)" }} />
            Knowledge Base ({documents.length} docs)
          </h2>
          {documents.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Upload a .pdf/.md/.txt file or paste multi-page text to begin.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {documents.map((d) => (
                <div
                  key={d.id}
                  className="p-2 rounded-[4px] border text-xs flex items-center justify-between gap-2"
                  style={{ backgroundColor: "var(--bg-base)", borderColor: "var(--border)" }}
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{d.title}</div>
                    <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                      {d.id} · {d.pageCount}p · {d.chunkCount} chunks
                    </div>
                  </div>
                  <button
                    onClick={() => void handleDeleteDocument(d.id)}
                    className="shrink-0 opacity-70 hover:opacity-100"
                    style={{ color: "var(--danger)" }}
                    title="Delete document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div
          className="lg:col-span-8 border rounded-[4px] p-4 space-y-2"
          style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <FilePlus2 className="w-4 h-4" style={{ color: "var(--accent)" }} />
              Paste Multi-Page Text / Markdown
            </h2>
            <button
              onClick={() => void ingestTextDocument(docTitle, docContent)}
              disabled={busy}
              className="text-xs px-3 py-1.5 rounded-[4px] font-semibold disabled:opacity-50"
              style={{ backgroundColor: "var(--accent)", color: "#041019" }}
            >
              Chunk &amp; Index
            </button>
          </div>
          <input
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder="Document title..."
            className="w-full border rounded-[4px] px-3 py-1.5 text-xs focus:outline-none"
            style={{
              backgroundColor: "var(--bg-base)",
              borderColor: "var(--border)",
              color: "var(--fg)",
            }}
          />
          <textarea
            value={docContent}
            onChange={(e) => setDocContent(e.target.value)}
            rows={2}
            placeholder="Optional page markers: === PAGE 1 === ..."
            className="w-full border rounded-[4px] px-3 py-1.5 text-xs font-mono focus:outline-none"
            style={{
              backgroundColor: "var(--bg-base)",
              borderColor: "var(--border)",
              color: "var(--fg)",
            }}
          />
        </div>
      </section>

      {activeTab === "chat" ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div
            className="lg:col-span-7 border rounded-[4px] p-4 flex flex-col justify-between space-y-4 min-h-[460px]"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div className="space-y-3">
              <div
                className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b"
                style={{ borderColor: "var(--border)" }}
              >
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <MessageSquare className="w-4 h-4" style={{ color: "var(--success)" }} />
                  Cited Conversation
                </h2>
                <div className="flex items-center gap-1.5 text-xs">
                  {(["hybrid", "vector", "bm25"] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setStrategy(s)}
                      className="px-2.5 py-1 rounded-[4px] uppercase border font-medium transition"
                      style={{
                        backgroundColor: strategy === s ? "var(--primary)" : "var(--bg-base)",
                        borderColor: strategy === s ? "var(--primary)" : "var(--border)",
                        color: strategy === s ? "var(--primary-fg)" : "var(--muted)",
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4 max-h-[340px] overflow-y-auto pr-1">
                {chatHistory.length === 0 ? (
                  <p className="text-xs py-8 text-center" style={{ color: "var(--muted)" }}>
                    Index a PDF or Markdown file, then ask a question below to see Corrective RAG &amp; page citations.
                  </p>
                ) : (
                  chatHistory.map((turn) => (
                    <div
                      key={turn.id}
                      onClick={() => setActiveHitsTurnId(turn.id)}
                      className="space-y-2 p-3 rounded-[4px] border cursor-pointer"
                      style={{ backgroundColor: "var(--bg-base)", borderColor: "var(--border)" }}
                    >
                      <div className="text-xs font-semibold" style={{ color: "var(--accent)" }}>
                        Q: {turn.question}
                      </div>

                      {turn.answer.ragTrace && turn.answer.ragTrace.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {turn.answer.ragTrace.map((step, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-[4px] border"
                              style={{
                                backgroundColor: "var(--surface)",
                                borderColor: "var(--border)",
                                color: "var(--muted)",
                              }}
                            >
                              <GitBranch className="w-2.5 h-2.5" style={{ color: "var(--primary)" }} />
                              {step.stage}: {step.detail}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="text-sm leading-relaxed">{turn.answer.answer}</div>

                      {turn.answer.warning && (
                        <div
                          className="text-[11px] px-2.5 py-1.5 rounded-[4px] border"
                          style={{
                            backgroundColor: "rgba(251, 191, 36, 0.12)",
                            borderColor: "rgba(251, 191, 36, 0.4)",
                            color: "var(--warning)",
                          }}
                        >
                          {turn.answer.warning}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: "var(--muted)" }}>
                        <span>{turn.answer.mode} ({turn.answer.model})</span>
                        <span>·</span>
                        <span style={{ color: "var(--success)" }}>{turn.answer.groundednessScore}% grounded</span>
                        <span>·</span>
                        <span>{turn.answer.latencyMs}ms</span>
                        <span>·</span>
                        <span>${turn.answer.estimatedCostUsd}</span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {turn.answer.citations.map((cit) => (
                          <button
                            key={cit.chunkId}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveHitsTurnId(turn.id);
                              setSelectedCitation(cit);
                            }}
                            className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-[4px] border transition"
                            style={{
                              backgroundColor:
                                selectedCitation?.chunkId === cit.chunkId
                                  ? "var(--surface-elevated)"
                                  : "var(--surface)",
                              borderColor:
                                selectedCitation?.chunkId === cit.chunkId
                                  ? "var(--primary)"
                                  : "var(--border)",
                              color: "var(--fg)",
                            }}
                          >
                            <CheckCircle2 className="w-3 h-3" style={{ color: "var(--success)" }} />
                            {cit.documentTitle} · p.{cit.pageNumber}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !busy) void handleAsk();
                }}
                className="flex-1 border rounded-[4px] px-3 py-2 text-sm focus:outline-none"
                style={{
                  backgroundColor: "var(--bg-base)",
                  borderColor: "var(--border)",
                  color: "var(--fg)",
                }}
                placeholder="Ask a question across your indexed documents..."
              />
              <button
                onClick={() => void handleAsk()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-semibold disabled:opacity-50"
                style={{ backgroundColor: "var(--success)", color: "#03150e" }}
              >
                <Send className="w-4 h-4" />
                Ask
              </button>
            </div>
          </div>

          {/* Source Reader + RRF Rank Inspector */}
          <div
            className="lg:col-span-5 border rounded-[4px] p-4 space-y-3"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            <h2 className="text-sm font-semibold">Source Passage Reader</h2>
            {selectedCitation ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold" style={{ color: "var(--accent)" }}>
                    {selectedCitation.documentTitle} — Page {selectedCitation.pageNumber}
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: "var(--muted)" }}>
                    {selectedCitation.chunkId}
                  </span>
                </div>
                <div style={{ color: "var(--muted)" }}>Section: {selectedCitation.sectionTitle}</div>
                <div
                  className="p-3 rounded-[4px] border leading-relaxed"
                  style={{ backgroundColor: "var(--bg-base)", borderColor: "var(--primary)" }}
                >
                  {selectedCitation.excerpt}
                </div>
              </div>
            ) : (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Click any inline citation pill to inspect the verified page excerpt here.
              </p>
            )}

            {activeTurn && (
              <div className="pt-3 border-t space-y-2" style={{ borderColor: "var(--border)" }}>
                <div className="text-xs font-semibold">Retrieval Ranking (RRF + Reranker)</div>
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {activeTurn.answer.hits.map((h) => (
                    <div
                      key={h.chunk.id}
                      className="p-2 rounded-[4px] border text-[11px] flex justify-between gap-2"
                      style={{ backgroundColor: "var(--bg-base)", borderColor: "var(--border)" }}
                    >
                      <span className="font-mono truncate" style={{ color: "var(--accent)" }}>
                        {h.chunk.id} (p.{h.chunk.pageNumber})
                      </span>
                      <span className="tabular-nums shrink-0" style={{ color: "var(--muted)" }}>
                        score={h.rrfScore} · v={h.vectorRank ?? "-"} · b={h.bm25Rank ?? "-"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section
          className="border rounded-[4px] p-4 space-y-4"
          style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <FlaskConical className="w-4 h-4" style={{ color: "var(--warning)" }} />
                Automated RAG Evaluation Matrix ({evalCases.length} cases)
              </h2>
              <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                Build or import a JSON evaluation suite and benchmark Hybrid vs. Vector vs. BM25 retrieval.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <label
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border cursor-pointer"
                style={{ backgroundColor: "var(--bg-base)", borderColor: "var(--border)" }}
              >
                <Upload className="w-3.5 h-3.5" />
                Import Cases JSON
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleEvalJsonImport(f);
                  }}
                />
              </label>
              {(["hybrid", "vector", "bm25"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => void handleRunEval(s)}
                  disabled={busy}
                  className="px-3 py-1.5 rounded-[4px] font-semibold uppercase disabled:opacity-50"
                  style={{ backgroundColor: "var(--warning)", color: "#1a1002" }}
                >
                  Run {s}
                </button>
              ))}
            </div>
          </div>

          {/* Eval Case Builder */}
          <div
            className="p-3 rounded-[4px] border space-y-2.5 text-xs"
            style={{ backgroundColor: "var(--bg-base)", borderColor: "var(--border)" }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                value={caseQuestion}
                onChange={(e) => setCaseQuestion(e.target.value)}
                placeholder="Evaluation question..."
                className="sm:col-span-5 border rounded-[4px] px-2.5 py-1.5 focus:outline-none"
                style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", color: "var(--fg)" }}
              />
              <select
                value={caseDocId}
                onChange={(e) => setCaseDocId(e.target.value)}
                className="sm:col-span-3 border rounded-[4px] px-2.5 py-1.5"
                style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", color: "var(--fg)" }}
              >
                <option value="">Expected doc...</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={casePage}
                onChange={(e) => setCasePage(Number(e.target.value))}
                placeholder="Page"
                className="sm:col-span-1 border rounded-[4px] px-2.5 py-1.5"
                style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", color: "var(--fg)" }}
              />
              <input
                value={caseKeywords}
                onChange={(e) => setCaseKeywords(e.target.value)}
                placeholder="Keywords (comma-sep)"
                className="sm:col-span-2 border rounded-[4px] px-2.5 py-1.5"
                style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", color: "var(--fg)" }}
              />
              <button
                onClick={addEvalCase}
                className="sm:col-span-1 inline-flex items-center justify-center gap-1 rounded-[4px] px-2 py-1.5 font-semibold"
                style={{ backgroundColor: "var(--accent)", color: "#041019" }}
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>

            {evalCases.length > 0 && (
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {evalCases.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-[4px] border"
                    style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
                  >
                    <span className="truncate">
                      <strong>{c.id}:</strong> {c.question}{" "}
                      <span style={{ color: "var(--muted)" }}>({c.expectedDocId} p.{c.expectedPage})</span>
                    </span>
                    <button
                      onClick={() => setEvalCases((prev) => prev.filter((x) => x.id !== c.id))}
                      style={{ color: "var(--danger)" }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {evalRuns.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {evalRuns.slice(0, 3).map((run) => (
                <div
                  key={run.runId}
                  className="p-3 rounded-[4px] border space-y-2 text-xs"
                  style={{ backgroundColor: "var(--bg-base)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="uppercase flex items-center gap-1.5" style={{ color: "var(--primary)" }}>
                      <BarChart3 className="w-3.5 h-3.5" />
                      {run.strategy}
                    </span>
                    <span className="tabular-nums" style={{ color: "var(--muted)" }}>
                      p95: {run.p95LatencyMs}ms
                    </span>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span>Recall@{run.topK}</span>
                      <span>{run.recallAtK}%</span>
                    </div>
                    <div className="h-2 rounded-[4px] overflow-hidden" style={{ backgroundColor: "var(--surface)" }}>
                      <div className="h-full" style={{ width: `${run.recallAtK}%`, backgroundColor: "var(--accent)" }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span>Groundedness</span>
                      <span>{run.avgGroundedness}%</span>
                    </div>
                    <div className="h-2 rounded-[4px] overflow-hidden" style={{ backgroundColor: "var(--surface)" }}>
                      <div className="h-full" style={{ width: `${run.avgGroundedness}%`, backgroundColor: "var(--success)" }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {evalRuns.length > 0 && (
            <div className="space-y-2">
              {evalRuns.map((run) => {
                const isOpen = expandedRunId === run.runId;
                return (
                  <div
                    key={run.runId}
                    className="rounded-[4px] border overflow-hidden text-xs"
                    style={{ backgroundColor: "var(--bg-base)", borderColor: "var(--border)" }}
                  >
                    <button
                      onClick={() => setExpandedRunId(isOpen ? null : run.runId)}
                      className="w-full px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left"
                    >
                      <span className="font-semibold uppercase flex items-center gap-1.5" style={{ color: "var(--primary)" }}>
                        {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        <Activity className="w-3.5 h-3.5" />
                        {run.strategy} ({run.totalCases} cases)
                      </span>
                      <span className="tabular-nums" style={{ color: "var(--muted)" }}>
                        Recall: {run.recallAtK}% · Grounded: {run.avgGroundedness}% · Keywords: {run.avgKeywordCoverage}% · p50/p95: {run.p50LatencyMs}/{run.p95LatencyMs}ms · ${run.totalEstimatedCostUsd}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="border-t p-3 space-y-1.5" style={{ borderColor: "var(--border)" }}>
                        {run.results.map((r) => (
                          <div
                            key={r.caseId}
                            className="p-2 rounded-[4px] border flex flex-wrap items-center justify-between gap-2"
                            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {r.recallHit ? (
                                <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: "var(--success)" }} />
                              ) : (
                                <XCircle className="w-4 h-4 shrink-0" style={{ color: "var(--danger)" }} />
                              )}
                              <span className="truncate">{r.question}</span>
                            </div>
                            <span className="text-[11px] tabular-nums shrink-0" style={{ color: "var(--muted)" }}>
                              pages=[{r.retrievedPages.join(", ")}] · grounded={r.groundednessScore}% · kw={r.keywordCoverage}% · {r.latencyMs}ms
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
