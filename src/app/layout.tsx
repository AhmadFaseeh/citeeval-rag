import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CiteEval RAG — Hybrid Search, Grounded Citations & Eval Dashboard",
  description:
    "Hybrid Vector + BM25 RAG system with page-level citation verification and automated Recall@K / Groundedness / p95 latency evaluations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
