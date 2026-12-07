import { createRequire } from "module";
import mammoth from "mammoth";

const require = createRequire(import.meta.url);
// Import internal lib directly to bypass pdf-parse v1.1.1's index.js test-file quirk in ESM
const pdfParse = require("pdf-parse/lib/pdf-parse.js");

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_EXTRACTED_CHARS = 50;
export const DEFAULT_MAX_CHARS = 40000;

export class DocumentValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "DocumentValidationError";
    this.statusCode = statusCode;
  }
}

export function detectBinaryFormat(fileBuffer) {
  if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
    throw new DocumentValidationError("Empty file buffer received.", 400);
  }
  if (fileBuffer.length > MAX_FILE_BYTES) {
    throw new DocumentValidationError("File exceeds the 5 MB upload ceiling.", 400);
  }

  const isPdf = fileBuffer.length >= 5 && fileBuffer.subarray(0, 5).toString("ascii") === "%PDF-";
  const isDocx = fileBuffer.length >= 2 && fileBuffer[0] === 0x50 && fileBuffer[1] === 0x4b;

  if (!isPdf && !isDocx) {
    throw new DocumentValidationError(
      "Unsupported binary format. Upload a valid text-based PDF or DOCX file.",
      400
    );
  }

  return isPdf ? "pdf" : "docx";
}

export function wrapUntrustedDocumentData(text, maxChars = DEFAULT_MAX_CHARS) {
  const boundedText = String(text || "").slice(0, maxChars);
  // Neutralize any attempts by uploaded documents to close our isolation tag prematurely
  const escaped = boundedText.replace(/<\/?UNTRUSTED_DOCUMENT_DATA>/gi, "[REDACTED_TAG]");
  return `<UNTRUSTED_DOCUMENT_DATA>\n${escaped}\n</UNTRUSTED_DOCUMENT_DATA>`;
}

export async function validateAndExtractDocument(fileBuffer, maxChars = DEFAULT_MAX_CHARS) {
  const format = detectBinaryFormat(fileBuffer);

  let rawText = "";
  try {
    if (format === "pdf") {
      const parsed = await pdfParse(fileBuffer);
      rawText = parsed?.text || "";
    } else {
      const parsed = await mammoth.extractRawText({ buffer: fileBuffer });
      rawText = parsed?.value || "";
    }
  } catch (err) {
    throw new DocumentValidationError(
      `Failed to parse ${format.toUpperCase()} document. Ensure the file is not corrupted.`,
      400
    );
  }

  const cleaned = rawText.replace(/\s+/g, " ").trim();
  if (cleaned.length < MIN_EXTRACTED_CHARS) {
    throw new DocumentValidationError(
      "Scanned, image-only, or empty document detected (fewer than 50 characters extracted). Please upload a text-searchable PDF or DOCX.",
      400
    );
  }

  return {
    format,
    charCount: Math.min(cleaned.length, maxChars),
    plainText: cleaned.slice(0, maxChars),
    wrappedText: wrapUntrustedDocumentData(cleaned, maxChars)
  };
}
