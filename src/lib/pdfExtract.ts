import type {
  DetectedLanguage,
  ExtractedDocument,
  ExtractionProgress,
  PdfErrorCode,
} from "./types";

export const MAX_FILE_SIZE_MB = 20;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

// Below this many non-whitespace chars, treat a page as scanned/image-only
const MIN_CHARS_PER_PAGE = 25;
// Guard mobile browsers from stalling indefinitely on huge scanned PDFs
const MAX_OCR_PAGES = 25;
const MAX_OCR_CANVAS_WIDTH = 1800;

type OcrWorker = Awaited<
  ReturnType<typeof import("tesseract.js")["createWorker"]>
>;

export class PdfExtractionError extends Error {
  readonly code: PdfErrorCode;

  constructor(code: PdfErrorCode, message: string) {
    super(message);
    this.name = "PdfExtractionError";
    this.code = code;
  }
}

export function validatePdfFile(file: File): void {
  const nameLooksLikePdf = file.name.toLowerCase().endsWith(".pdf");
  const mimeLooksLikePdf =
    file.type === "application/pdf" || file.type === "application/x-pdf";

  if (!nameLooksLikePdf && !mimeLooksLikePdf) {
    throw new PdfExtractionError(
      "INVALID_TYPE",
      "Please upload a PDF file (.pdf). Other file types are not supported."
    );
  }

  if (file.size === 0) {
    throw new PdfExtractionError(
      "EMPTY_FILE",
      "This file is empty (0 bytes). Please choose a valid PDF."
    );
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    throw new PdfExtractionError(
      "FILE_TOO_LARGE",
      `This file is ${sizeMb} MB. Please upload a PDF under ${MAX_FILE_SIZE_MB} MB.`
    );
  }
}

export function detectLanguage(text: string): DetectedLanguage {
  const devanagariMatches = text.match(/[\u0900-\u097F]/g);
  const latinMatches = text.match(/[A-Za-z]/g);

  const devCount = devanagariMatches ? devanagariMatches.length : 0;
  const latinCount = latinMatches ? latinMatches.length : 0;
  const total = devCount + latinCount;

  if (total === 0) return "en";

  const devRatio = devCount / total;
  if (devRatio >= 0.7) return "hi";
  if (devRatio <= 0.15) return "en";
  return "mixed";
}

export function formatLanguageLabel(language: DetectedLanguage): string {
  switch (language) {
    case "hi":
      return "Hindi";
    case "mixed":
      return "English & Hindi";
    case "en":
    default:
      return "English";
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function hasPdfMagicHeader(buffer: ArrayBuffer): boolean {
  const headerLength = Math.min(buffer.byteLength, 1024);
  const bytes = new Uint8Array(buffer, 0, headerLength);
  const ascii = new TextDecoder("latin1").decode(bytes);
  return ascii.includes("%PDF-");
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function detectQualityWarning(
  text: string,
  ocrPagesCount: number,
  ocrSkippedCount: number,
  ocrFailedCount: number
): string | undefined {
  const notes: string[] = [];

  if (ocrSkippedCount > 0) {
    notes.push(
      `OCR was capped at the first ${MAX_OCR_PAGES} scanned pages (${ocrSkippedCount} more skipped to keep your browser responsive).`
    );
  }

  if (ocrFailedCount > 0) {
    notes.push(
      `OCR couldn't read ${ocrFailedCount} scanned ${ocrFailedCount === 1 ? "page" : "pages"} (check your internet connection for first-time OCR language downloads).`
    );
  }

  const nonWs = text.replace(/\s+/g, "");
  if (nonWs.length > 0 && ocrPagesCount === 0) {
    const replacementCount = (nonWs.match(/\uFFFD/g) ?? []).length;
    if (replacementCount / nonWs.length > 0.03) {
      notes.push(
        "Some characters could not be read cleanly (common with older non-Unicode Hindi fonts)."
      );
    }
  }

  return notes.length > 0 ? notes.join(" ") : undefined;
}

function mapPdfJsError(error: unknown): PdfExtractionError {
  if (error instanceof PdfExtractionError) {
    return error;
  }

  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message).toLowerCase()
      : "";

  if (
    name === "PasswordException" ||
    message.includes("password") ||
    message.includes("encrypted")
  ) {
    return new PdfExtractionError(
      "PASSWORD_PROTECTED",
      "This PDF is password-protected. Please remove the password and upload it again."
    );
  }

  if (
    name === "InvalidPDFException" ||
    name === "FormatError" ||
    name === "MissingPDFException" ||
    message.includes("invalid pdf") ||
    message.includes("bad pdf")
  ) {
    return new PdfExtractionError(
      "CORRUPT_PDF",
      "We couldn't open this PDF—it may be corrupted or not a valid PDF file."
    );
  }

  return new PdfExtractionError(
    "UNKNOWN",
    "Something went wrong while reading this PDF. Please try another file."
  );
}

interface PdfPageLike {
  getViewport(params: { scale: number }): { width: number; height: number };
  render(params: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
  }): { promise: Promise<void> };
}

async function runOcrOnPage(
  page: PdfPageLike,
  worker: OcrWorker
): Promise<string> {
  const baseViewport = page.getViewport({ scale: 1 });
  const targetScale = Math.min(
    2.2,
    Math.max(1.2, MAX_OCR_CANVAS_WIDTH / Math.max(baseViewport.width, 1))
  );
  const viewport = page.getViewport({ scale: targetScale });

  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);

  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    await page.render({ canvasContext: ctx, viewport }).promise;
    const { data } = await worker.recognize(canvas);
    return data.text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  } finally {
    // Release large bitmap memory immediately (important on mobile Safari)
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function extractTextFromPdf(
  file: File,
  onProgress?: (progress: ExtractionProgress) => void
): Promise<ExtractedDocument> {
  validatePdfFile(file);

  const buffer = await file.arrayBuffer();
  if (!hasPdfMagicHeader(buffer)) {
    throw new PdfExtractionError(
      "CORRUPT_PDF",
      "This file does not appear to be a valid PDF (even though it ends in .pdf)."
    );
  }

  // Dynamically import pdf.js only in the browser so Next.js SSR stays clean
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
  });

  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
  let ocrWorker: OcrWorker | null = null;
  let ocrInitFailed = false;
  let ocrPagesCount = 0;
  let ocrSkippedCount = 0;
  let ocrFailedCount = 0;

  try {
    pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;

    if (totalPages === 0) {
      throw new PdfExtractionError(
        "SCANNED_OR_EMPTY",
        "This PDF has no pages. Please upload a PDF that contains text or scanned pages."
      );
    }

    const pageTexts: string[] = [];

    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();

      const lines: string[] = [];
      let currentLine = "";

      for (const item of content.items) {
        if (!("str" in item)) continue;
        const piece = item.str;
        if (piece) {
          currentLine +=
            currentLine && !currentLine.endsWith(" ") && !piece.startsWith(" ")
              ? ` ${piece}`
              : piece;
        }
        if (item.hasEOL) {
          const trimmed = currentLine.trim();
          if (trimmed) lines.push(trimmed);
          currentLine = "";
        }
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      let pageText = lines.join("\n").trim();

      // Only trigger OCR lazily when a page actually looks scanned/image-only
      if (pageText.replace(/\s+/g, "").length < MIN_CHARS_PER_PAGE) {
        if (ocrPagesCount >= MAX_OCR_PAGES) {
          ocrSkippedCount += 1;
        } else if (ocrInitFailed) {
          ocrFailedCount += 1;
        } else {
          onProgress?.({
            currentPage: pageNum,
            totalPages,
            percent: Math.round(((pageNum - 0.5) / totalPages) * 100),
            phase: "ocr",
            statusText: ocrWorker
              ? `Running OCR on scanned page ${pageNum} of ${totalPages}…`
              : `Scanned page detected — loading English + Hindi OCR (first time only)…`,
          });

          try {
            if (!ocrWorker) {
              const { createWorker } = await import("tesseract.js");
              ocrWorker = await createWorker("eng+hin");
            }
            const ocrText = await runOcrOnPage(page, ocrWorker);
            if (ocrText.replace(/\s+/g, "").length > pageText.replace(/\s+/g, "").length) {
              pageText = ocrText;
            }
            ocrPagesCount += 1;
          } catch {
            if (!ocrWorker) {
              ocrInitFailed = true;
            }
            ocrFailedCount += 1;
          }
        }
      }

      pageTexts.push(pageText);
      page.cleanup();

      onProgress?.({
        currentPage: pageNum,
        totalPages,
        percent: Math.round((pageNum / totalPages) * 100),
        phase: "extract",
        statusText: `Page ${pageNum} of ${totalPages} (${Math.round((pageNum / totalPages) * 100)}%)`,
      });
    }

    const combinedText = pageTexts
      .filter((page) => page.trim().length > 0)
      .join("\n\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    const nonWhitespaceChars = combinedText.replace(/\s+/g, "").length;
    if (nonWhitespaceChars < 20) {
      const ocrHint = ocrInitFailed
        ? " OCR couldn't load (check your internet connection for first-time language data download)."
        : " Make sure the scan is legible and contains printed English or Hindi text.";
      throw new PdfExtractionError(
        "SCANNED_OR_EMPTY",
        `No readable text could be extracted from this PDF.${ocrHint}`
      );
    }

    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      pageCount: totalPages,
      text: combinedText,
      wordCount: countWords(combinedText),
      charCount: combinedText.length,
      language: detectLanguage(combinedText),
      ocrPagesCount: ocrPagesCount > 0 ? ocrPagesCount : undefined,
      warning: detectQualityWarning(
        combinedText,
        ocrPagesCount,
        ocrSkippedCount,
        ocrFailedCount
      ),
    };
  } catch (error) {
    throw mapPdfJsError(error);
  } finally {
    if (ocrWorker) {
      await ocrWorker.terminate();
    }
    if (pdfDoc) {
      await pdfDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }
}
