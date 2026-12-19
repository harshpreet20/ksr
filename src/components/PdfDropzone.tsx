"use client";

import { useRef, useState } from "react";
import {
  extractTextFromPdf,
  MAX_FILE_SIZE_MB,
  PdfExtractionError,
} from "@/lib/pdfExtract";
import type { ExtractedDocument, ExtractionProgress } from "@/lib/types";

interface PdfDropzoneProps {
  onExtracted: (doc: ExtractedDocument) => void;
  onReset?: () => void;
  disabled?: boolean;
}

export function PdfDropzone({
  onExtracted,
  onReset,
  disabled = false,
}: PdfDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ExtractionProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeFileName, setActiveFileName] = useState<string | null>(null);

  const isBusy = disabled || isProcessing;

  async function handleFile(file: File) {
    setErrorMessage(null);
    setActiveFileName(file.name);
    setIsProcessing(true);
    setProgress({ currentPage: 0, totalPages: 0, percent: 0 });
    onReset?.();

    try {
      const extracted = await extractTextFromPdf(file, (nextProgress) => {
        setProgress(nextProgress);
      });
      onExtracted(extracted);
    } catch (error) {
      if (error instanceof PdfExtractionError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage(
          "Could not process this PDF. Please check the file and try again."
        );
      }
      setActiveFileName(null);
    } finally {
      setIsProcessing(false);
      setProgress(null);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  function openFilePicker() {
    if (!isBusy) {
      inputRef.current?.click();
    }
  }

  function handleDragEnter(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!isBusy) setIsDragging(true);
  }

  function handleDragOver(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!isBusy && !isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsDragging(false);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);

    if (isBusy) return;

    const files = event.dataTransfer.files;
    if (!files || files.length === 0) return;

    if (files.length > 1) {
      setErrorMessage("Please drop only one PDF file at a time.");
      return;
    }

    void handleFile(files[0]);
  }

  function handleInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      void handleFile(file);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openFilePicker();
    }
  }

  return (
    <section aria-labelledby="upload-heading" className="w-full">
      <h2 id="upload-heading" className="sr-only">
        Upload PDF Document
      </h2>

      <div
        role="button"
        tabIndex={isBusy ? -1 : 0}
        aria-disabled={isBusy}
        aria-label={`Upload a PDF file, up to ${MAX_FILE_SIZE_MB} megabytes`}
        onClick={openFilePicker}
        onKeyDown={handleKeyDown}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={[
          "relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 sm:py-14 text-center transition-colors",
          isBusy
            ? "cursor-wait border-indigo-300 bg-indigo-50/60"
            : isDragging
              ? "cursor-copy border-indigo-600 bg-indigo-50"
              : "cursor-pointer border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/80",
        ].join(" ")}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleInputChange}
          disabled={isBusy}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />

        <div
          className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700"
          aria-hidden="true"
        >
          <svg
            className="h-6 w-6"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.8}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
            />
          </svg>
        </div>

        {isProcessing ? (
          <div className="w-full max-w-sm" role="status" aria-live="polite">
            <p className="text-sm font-semibold text-slate-900">
              Reading {activeFileName ?? "PDF"}…
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {progress?.statusText
                ? progress.statusText
                : progress && progress.totalPages > 0
                  ? `Page ${progress.currentPage} of ${progress.totalPages} (${progress.percent}%)`
                  : "Opening document in your browser…"}
            </p>

            <div
              className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-indigo-100"
              role="progressbar"
              aria-valuenow={progress?.percent ?? 0}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="PDF text extraction progress"
            >
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-150"
                style={{ width: `${Math.max(progress?.percent ?? 5, 5)}%` }}
              />
            </div>
          </div>
        ) : (
          <>
            <p className="text-base font-semibold text-slate-900">
              {isDragging
                ? "Drop your PDF here"
                : "Drag and drop a PDF, or click to browse"}
            </p>
            <p className="mt-1.5 text-sm text-slate-600">
              Supports English and Hindi text PDFs · Max {MAX_FILE_SIZE_MB} MB ·
              Processed locally in your browser
            </p>
          </>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <svg
            className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.8}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
            />
          </svg>
          <p>{errorMessage}</p>
        </div>
      )}
    </section>
  );
}
