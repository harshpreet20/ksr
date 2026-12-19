"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PdfDropzone } from "@/components/PdfDropzone";
import { ReadAloudPlayer } from "@/components/ReadAloudPlayer";
import { SummaryPanel, type SummaryView } from "@/components/SummaryPanel";
import { formatFileSize, formatLanguageLabel } from "@/lib/pdfExtract";
import type { ExtractedDocument, SummaryResult } from "@/lib/types";

export default function HomePage() {
  const [extractedDoc, setExtractedDoc] = useState<ExtractedDocument | null>(
    null
  );
  const [summary, setSummary] = useState<SummaryResult | null>(null);
  const [summaryView, setSummaryView] = useState<SummaryView>("tldr");
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [showFullText, setShowFullText] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const cancelPendingSummary = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  }, []);

  useEffect(() => {
    return () => cancelPendingSummary();
  }, [cancelPendingSummary]);

  const requestSummary = useCallback(
    async (doc: ExtractedDocument) => {
      cancelPendingSummary();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setSummary(null);
      setSummaryError(null);
      setIsSummarizing(true);

      try {
        const response = await fetch("/api/summarize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: doc.text,
            language: doc.language,
          }),
          signal: controller.signal,
        });

        const contentType = response.headers.get("content-type") ?? "";
        const payload = contentType.includes("application/json")
          ? ((await response.json()) as SummaryResult & { error?: string })
          : null;

        if (!response.ok) {
          throw new Error(
            payload?.error ||
              "Could not summarize this document right now. Please try again."
          );
        }

        if (!payload || !Array.isArray(payload.tldr) || !payload.detailed) {
          throw new Error(
            "Received an unexpected response from the summary service. Please try again."
          );
        }

        setSummary(payload);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setSummaryError(
          error instanceof Error
            ? error.message
            : "Something went wrong while summarizing. Please try again."
        );
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setIsSummarizing(false);
        }
      }
    },
    [cancelPendingSummary]
  );

  function handleExtracted(doc: ExtractedDocument) {
    setExtractedDoc(doc);
    setSummaryView("tldr");
    setShowFullText(false);
    void requestSummary(doc);
  }

  function handleClear() {
    cancelPendingSummary();
    setExtractedDoc(null);
    setSummary(null);
    setSummaryError(null);
    setIsSummarizing(false);
    setSummaryView("tldr");
    setShowFullText(false);
  }

  function handleRetrySummary() {
    if (extractedDoc) {
      void requestSummary(extractedDoc);
    }
  }

  const previewText =
    extractedDoc && !showFullText && extractedDoc.text.length > 1800
      ? `${extractedDoc.text.slice(0, 1800)}…`
      : (extractedDoc?.text ?? "");

  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12"
    >
      <header className="text-center sm:text-left">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
          MVP · Private &amp; In-Memory
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          PDF Summary &amp; Read Aloud
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
          Upload an English or Hindi PDF to extract text right in your browser,
          get an instant AI summary, and listen aloud. Your file is never stored.
        </p>
      </header>

      <PdfDropzone onExtracted={handleExtracted} onReset={handleClear} />

      {extractedDoc && (
        <>
          <section
            aria-labelledby="extracted-heading"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2
                  id="extracted-heading"
                  className="truncate text-base font-semibold text-slate-900"
                  title={extractedDoc.fileName}
                >
                  {extractedDoc.fileName}
                </h2>
                <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 sm:text-sm">
                  <div>
                    <dt className="sr-only">Pages</dt>
                    <dd>
                      <strong className="font-medium text-slate-800">
                        {extractedDoc.pageCount}
                      </strong>{" "}
                      {extractedDoc.pageCount === 1 ? "page" : "pages"}
                    </dd>
                  </div>
                  <div>
                    <dt className="sr-only">Words</dt>
                    <dd>
                      <strong className="font-medium text-slate-800">
                        {extractedDoc.wordCount.toLocaleString()}
                      </strong>{" "}
                      words
                    </dd>
                  </div>
                  <div>
                    <dt className="sr-only">File size</dt>
                    <dd>{formatFileSize(extractedDoc.fileSizeBytes)}</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Detected language</dt>
                    <dd className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                        {formatLanguageLabel(extractedDoc.language)}
                      </span>
                      {extractedDoc.ocrPagesCount ? (
                        <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          OCR ({extractedDoc.ocrPagesCount}{" "}
                          {extractedDoc.ocrPagesCount === 1 ? "page" : "pages"})
                        </span>
                      ) : null}
                    </dd>
                  </div>
                </dl>
              </div>

              <button
                type="button"
                onClick={handleClear}
                className="self-start rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Clear document
              </button>
            </div>

            {extractedDoc.warning && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 sm:text-sm"
              >
                {extractedDoc.warning}
              </div>
            )}
          </section>

          <SummaryPanel
            summary={summary}
            isLoading={isSummarizing}
            error={summaryError}
            view={summaryView}
            onViewChange={setSummaryView}
            onRetry={handleRetrySummary}
          />

          <ReadAloudPlayer
            fullText={extractedDoc.text}
            summary={summary}
            summaryView={summaryView}
            language={extractedDoc.language}
          />

          <section
            aria-labelledby="preview-heading"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="preview-heading"
                className="text-sm font-semibold text-slate-800"
              >
                Extracted text preview
              </h2>
              {extractedDoc.text.length > 1800 && (
                <button
                  type="button"
                  onClick={() => setShowFullText((prev) => !prev)}
                  className="text-xs font-medium text-indigo-700 hover:text-indigo-800"
                >
                  {showFullText ? "Show less" : "Show full text"}
                </button>
              )}
            </div>
            <div className="mt-2 max-h-80 overflow-y-auto rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
              {previewText}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
