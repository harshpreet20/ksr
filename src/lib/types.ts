export type DetectedLanguage = "en" | "hi" | "mixed";

export type PdfErrorCode =
  | "INVALID_TYPE"
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "PASSWORD_PROTECTED"
  | "CORRUPT_PDF"
  | "SCANNED_OR_EMPTY"
  | "UNKNOWN";

export interface ExtractionProgress {
  currentPage: number;
  totalPages: number;
  percent: number;
  phase?: "extract" | "ocr";
  statusText?: string;
}

export interface ExtractedDocument {
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  text: string;
  wordCount: number;
  charCount: number;
  language: DetectedLanguage;
  ocrPagesCount?: number;
  warning?: string;
}

export interface SummaryResult {
  tldr: string[];
  detailed: string;
  language: DetectedLanguage;
}
