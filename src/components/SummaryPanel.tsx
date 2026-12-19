"use client";

import { useEffect, useRef, useState } from "react";
import { formatSummaryText } from "@/lib/textUtils";
import type { SummaryResult } from "@/lib/types";

export type SummaryView = "tldr" | "detailed";

interface SummaryPanelProps {
  summary: SummaryResult | null;
  isLoading: boolean;
  error: string | null;
  view: SummaryView;
  onViewChange: (view: SummaryView) => void;
  onRetry: () => void;
}

async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy copy fallback
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function SummaryPanel({
  summary,
  isLoading,
  error,
  view,
  onViewChange,
  onRetry,
}: SummaryPanelProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const tldrTabRef = useRef<HTMLButtonElement | null>(null);
  const detailedTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    if (!summary) return;
    setCopyError(null);
    const textToCopy = formatSummaryText(summary, view);
    const ok = await copyTextSafely(textToCopy);

    if (ok) {
      setCopied(true);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } else {
      setCopyError("Could not copy automatically. Please select and copy the text.");
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const nextView: SummaryView = view === "tldr" ? "detailed" : "tldr";
      onViewChange(nextView);
      if (nextView === "tldr") {
        tldrTabRef.current?.focus();
      } else {
        detailedTabRef.current?.focus();
      }
    }
  }

  return (
    <section
      aria-labelledby="summary-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2
          id="summary-heading"
          className="text-base font-semibold text-slate-900"
        >
          AI Summary
        </h2>

        {summary && !isLoading && (
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Summary view"
              onKeyDown={handleTabKeyDown}
              className="inline-flex rounded-xl bg-slate-100 p-1"
            >
              <button
                ref={tldrTabRef}
                id="tab-tldr"
                type="button"
                role="tab"
                aria-selected={view === "tldr"}
                aria-controls="panel-summary"
                tabIndex={view === "tldr" ? 0 : -1}
                onClick={() => onViewChange("tldr")}
                className={[
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm",
                  view === "tldr"
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                ].join(" ")}
              >
                5-bullet TL;DR
              </button>
              <button
                ref={detailedTabRef}
                id="tab-detailed"
                type="button"
                role="tab"
                aria-selected={view === "detailed"}
                aria-controls="panel-summary"
                tabIndex={view === "detailed" ? 0 : -1}
                onClick={() => onViewChange("detailed")}
                className={[
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm",
                  view === "detailed"
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                ].join(" ")}
              >
                Detailed
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={
                copied ? "Summary copied to clipboard" : "Copy current summary"
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:text-sm"
            >
              {copied ? (
                <>
                  <svg
                    className="h-4 w-4 text-emerald-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="m5 13 4 4L19 7"
                    />
                  </svg>
                  <span className="text-emerald-700">Copied</span>
                </>
              ) : (
                <>
                  <svg
                    className="h-4 w-4 text-slate-500"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M8 16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2m-6 12h8a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2Z"
                    />
                  </svg>
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {copyError && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {copyError}
        </p>
      )}

      <span className="sr-only" aria-live="polite">
        {copied ? "Copied summary to clipboard." : ""}
      </span>

      <div className="mt-4">
        {isLoading ? (
          <div role="status" aria-live="polite" className="space-y-3">
            <p className="text-sm text-slate-600">
              Summarizing your document… longer PDFs usually take 10–25 seconds.
            </p>
            <div className="animate-pulse space-y-2.5 pt-1" aria-hidden="true">
              <div className="h-3.5 w-11/12 rounded bg-slate-200" />
              <div className="h-3.5 w-5/6 rounded bg-slate-200" />
              <div className="h-3.5 w-10/12 rounded bg-slate-200" />
              <div className="h-3.5 w-3/4 rounded bg-slate-200" />
              <div className="h-3.5 w-4/5 rounded bg-slate-200" />
            </div>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="self-start rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 transition-colors hover:bg-red-100 sm:self-auto"
            >
              Try again
            </button>
          </div>
        ) : summary ? (
          <div
            id="panel-summary"
            role="tabpanel"
            aria-labelledby={view === "tldr" ? "tab-tldr" : "tab-detailed"}
            className="rounded-xl bg-slate-50 p-4 sm:p-5"
          >
            {view === "tldr" ? (
              <ul className="space-y-2.5 text-sm leading-relaxed text-slate-800 sm:text-[15px]">
                {summary.tldr.map((bullet, idx) => (
                  <li key={`${idx}-${bullet.slice(0, 16)}`} className="flex gap-2.5">
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600"
                      aria-hidden="true"
                    />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-3 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap sm:text-[15px]">
                {summary.detailed}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            Upload a PDF above to generate a 5-bullet TL;DR and detailed summary.
          </p>
        )}
      </div>
    </section>
  );
}
