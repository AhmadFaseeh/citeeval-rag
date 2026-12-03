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
  MessageSquare,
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

export default function HomePage() {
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
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-violet-300 bg-violet-500/10 border border-violet-500/30 px-2.5 py-1 rounded-full">
            <Sparkles className="w-3.5 h-3.5" />
            Hybrid Vector + BM25 (RRF) · PDF Page Citations · Eval Matrix
          </div>
          <h1 className="text-2xl font-bold tracking-tight mt-1.5">CiteEval RAG</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-violet-600 hover:bg-violet-500 text-white cursor-pointer">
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
          <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
            <button
              onClick={() => setActiveTab("chat")}
              className={`px-3 py-1.5 rounded-md font-medium ${
                activeTab === "chat" ? "bg-slate-700 text-white" : "text-slate-400"
              }`}
            >
              Cited Chat ({chatHistory.length})
            </button>
            <button
              onClick={() => setActiveTab("evals")}
              className={`px-3 py-1.5 rounded-md font-medium ${
                activeTab === "evals" ? "bg-slate-700 text-white" : "text-slate-400"
              }`}
            >
              Eval Matrix ({evalRuns.length})
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-300 text-xs sm:text-sm">
          {error}
        </div>
      )}

      {/* Corpus Bar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-violet-400" />
            Knowledge Base ({documents.length} docs)
          </h2>
          {documents.length === 0 ? (
            <p className="text-xs text-slate-500">Upload a .pdf/.md/.txt file or paste multi-page text to begin.</p>
          ) : (
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {documents.map((d) => (
                <div
                  key={d.id}
                  className="p-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{d.title}</div>
                    <div className="text-[11px] text-slate-400">
                      {d.id} · {d.pageCount}p · {d.chunkCount} chunks
                    </div>
                  </div>
                  <button
                    onClick={() => void handleDeleteDocument(d.id)}
                    className="text-slate-500 hover:text-red-400 shrink-0"
                    title="Delete document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <FilePlus2 className="w-4 h-4 text-sky-400" />
              Paste Multi-Page Text / Markdown
            </h2>
            <button
              onClick={() => void ingestTextDocument(docTitle, docContent)}
              disabled={busy}
              className="text-xs px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium disabled:opacity-50"
            >
              Chunk &amp; Index
            </button>
          </div>
          <input
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder="Document title..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs"
          />
          <textarea
            value={docContent}
            onChange={(e) => setDocContent(e.target.value)}
            rows={2}
            placeholder="Optional page markers: === PAGE 1 === ..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-mono"
          />
        </div>
      </section>

      {activeTab === "chat" ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Multi-turn Chat Thread */}
          <div className="lg:col-span-7 bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col justify-between space-y-4 min-h-[460px]">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-400" />
                  Cited Conversation
                </h2>
                <div className="flex items-center gap-1.5 text-xs">
                  {(["hybrid", "vector", "bm25"] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setStrategy(s)}
                      className={`px-2.5 py-1 rounded uppercase border ${
                        strategy === s
                          ? "bg-violet-600 border-violet-500 text-white"
                          : "bg-slate-950 border-slate-800 text-slate-400"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4 max-h-[340px] overflow-y-auto pr-1">
                {chatHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    Index a PDF or Markdown file, then ask a question below to see grounded page citations.
                  </p>
                ) : (
                  chatHistory.map((turn) => (
                    <div
                      key={turn.id}
                      onClick={() => setActiveHitsTurnId(turn.id)}
                      className="space-y-2 p-3 rounded-lg bg-slate-950/70 border border-slate-800 cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-sky-300">Q: {turn.question}</div>
                      <div className="text-sm text-slate-200 leading-relaxed">{turn.answer.answer}</div>
                      {turn.answer.warning && (
                        <div className="text-[11px] px-2.5 py-1.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300">
                          {turn.answer.warning}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span>{turn.answer.mode} ({turn.answer.strategy})</span>
                        <span>·</span>
                        <span className="text-emerald-400">{turn.answer.groundednessScore}% grounded</span>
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
                            className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded border ${
                              selectedCitation?.chunkId === cit.chunkId
                                ? "bg-violet-600/25 border-violet-500 text-violet-200"
                                : "bg-slate-900 border-slate-700 text-slate-300"
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            {cit.documentTitle} · p.{cit.pageNumber}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-slate-800">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !busy) void handleAsk();
                }}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                placeholder="Ask a question across your indexed documents..."
              />
              <button
                onClick={() => void handleAsk()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                Ask
              </button>
            </div>
          </div>

          {/* Source Reader + RRF Rank Inspector */}
          <div className="lg:col-span-5 bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold">Source Passage Reader</h2>
            {selectedCitation ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-violet-300">
                    {selectedCitation.documentTitle} — Page {selectedCitation.pageNumber}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">{selectedCitation.chunkId}</span>
                </div>
                <div className="text-slate-400">Section: {selectedCitation.sectionTitle}</div>
                <div className="p-3 rounded-lg bg-slate-950 border border-violet-500/30 text-slate-200 leading-relaxed">
                  {selectedCitation.excerpt}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Click any inline citation pill to inspect the verified page excerpt here.
              </p>
            )}

            {activeTurn && (
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  Retrieval Ranking (Vector + BM25 RRF)
                </div>
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {activeTurn.answer.hits.map((h) => (
                    <div
                      key={h.chunk.id}
                      className="p-2 rounded bg-slate-950 border border-slate-800 text-[11px] flex justify-between gap-2"
                    >
                      <span className="font-mono text-sky-300 truncate">
                        {h.chunk.id} (p.{h.chunk.pageNumber})
                      </span>
                      <span className="text-slate-400 tabular-nums shrink-0">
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
        <section className="space-y-4">
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-amber-400" />
                  Automated RAG Evaluation Matrix ({evalCases.length} cases)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Build or import a JSON evaluation suite and benchmark Hybrid vs. Vector vs. BM25 retrieval.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 cursor-pointer">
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
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-medium uppercase disabled:opacity-50"
                  >
                    Run {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Eval Case Builder */}
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  value={caseQuestion}
                  onChange={(e) => setCaseQuestion(e.target.value)}
                  placeholder="Evaluation question..."
                  className="sm:col-span-5 bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5"
                />
                <select
                  value={caseDocId}
                  onChange={(e) => setCaseDocId(e.target.value)}
                  className="sm:col-span-3 bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5"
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
                  className="sm:col-span-1 bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5"
                />
                <input
                  value={caseKeywords}
                  onChange={(e) => setCaseKeywords(e.target.value)}
                  placeholder="Keywords (comma-sep)"
                  className="sm:col-span-2 bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5"
                />
                <button
                  onClick={addEvalCase}
                  className="sm:col-span-1 inline-flex items-center justify-center gap-1 bg-sky-600 hover:bg-sky-500 text-white rounded px-2 py-1.5 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>

              {evalCases.length > 0 && (
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {evalCases.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 text-slate-300 bg-slate-900/70 px-2.5 py-1 rounded">
                      <span className="truncate">
                        <strong>{c.id}:</strong> {c.question}{" "}
                        <span className="text-slate-500">({c.expectedDocId} p.{c.expectedPage})</span>
                      </span>
                      <button
                        onClick={() => setEvalCases((prev) => prev.filter((x) => x.id !== c.id))}
                        className="text-slate-400 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Visual Strategy Comparison Bars */}
            {evalRuns.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {evalRuns.slice(0, 3).map((run) => (
                  <div key={run.runId} className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="uppercase text-violet-300 flex items-center gap-1.5">
                        <BarChart3 className="w-3.5 h-3.5" />
                        {run.strategy}
                      </span>
                      <span className="text-slate-400 tabular-nums">p95: {run.p95LatencyMs}ms</span>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span>Recall@{run.topK}</span>
                        <span>{run.recallAtK}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div className="h-full bg-sky-500" style={{ width: `${run.recallAtK}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span>Groundedness</span>
                        <span>{run.avgGroundedness}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${run.avgGroundedness}%` }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Run History + Per-Case Drill-Down */}
            {evalRuns.length > 0 && (
              <div className="space-y-2">
                {evalRuns.map((run) => {
                  const isOpen = expandedRunId === run.runId;
                  return (
                    <div key={run.runId} className="rounded-lg border border-slate-800 bg-slate-950/60 overflow-hidden text-xs">
                      <button
                        onClick={() => setExpandedRunId(isOpen ? null : run.runId)}
                        className="w-full px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-900/70"
                      >
                        <span className="font-semibold uppercase text-violet-300 flex items-center gap-1.5">
                          {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                          <Activity className="w-3.5 h-3.5" />
                          {run.strategy} ({run.totalCases} cases)
                        </span>
                        <span className="text-slate-300 tabular-nums">
                          Recall: {run.recallAtK}% · Grounded: {run.avgGroundedness}% · Keywords: {run.avgKeywordCoverage}% · p50/p95: {run.p50LatencyMs}/{run.p95LatencyMs}ms · ${run.totalEstimatedCostUsd}
                        </span>
                      </button>

                      {isOpen && (
                        <div className="border-t border-slate-800 p-3 space-y-1.5">
                          {run.results.map((r) => (
                            <div
                              key={r.caseId}
                              className="p-2 rounded bg-slate-900/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {r.recallHit ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                                )}
                                <span className="truncate">{r.question}</span>
                              </div>
                              <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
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
          </div>
        </section>
      )}
    </main>
  );
}
