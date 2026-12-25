import type { AttachedFile, AttachmentKind } from "../types";

export const FILE_ACCEPT_ATTR =
  ".js,.jsx,.ts,.tsx,.mjs,.cjs,.py,.html,.htm,.css,.scss,.json,.txt,.md,.pdf,.doc,.docx";

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB upload cap
export const MAX_EXTRACTED_CHARS = 40_000; // Per-file cap for free-tier token limits

const CODE_EXTENSIONS: Record<string, string> = {
  js: "javascript",
  jsx: "jsx",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "tsx",
  py: "python",
  html: "html",
  htm: "html",
  css: "css",
  scss: "scss",
  json: "json",
  md: "markdown",
};

const TEXT_EXTENSIONS = new Set(["txt", "md", "markdown"]);

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx === -1) return "";
  return filename.slice(idx + 1).toLowerCase();
}

export function detectAttachmentKind(filename: string): AttachmentKind {
  const ext = getExtension(filename);
  if (ext === "pdf") return "pdf";
  if (ext === "doc" || ext === "docx") return "doc";
  if (ext in CODE_EXTENSIONS && ext !== "md") return "code";
  return "text";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function truncateText(raw: string): { content: string; truncated: boolean } {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\u0000/g, "").trim();
  if (normalized.length <= MAX_EXTRACTED_CHARS) {
    return { content: normalized, truncated: false };
  }
  return {
    content: `${normalized.slice(0, MAX_EXTRACTED_CHARS).trimEnd()}\n\n[... content truncated at ${MAX_EXTRACTED_CHARS.toLocaleString()} characters ...]`,
    truncated: true,
  };
}

async function extractPdfText(file: File): Promise<{ text: string; pageCount: number }> {
  const [{ getDocument, GlobalWorkerOptions }, workerModule] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  GlobalWorkerOptions.workerSrc = workerModule.default;

  const buffer = await file.arrayBuffer();
  const loadingTask = getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const pageTexts: string[] = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = "";
    for (const item of textContent.items) {
      if (!("str" in item)) continue;
      currentLine += item.str;
      if (item.hasEOL) {
        lines.push(currentLine.trimEnd());
        currentLine = "";
      } else {
        currentLine += " ";
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trimEnd());
    const joined = lines.join("\n").replace(/[ \t]{2,}/g, " ").trim();
    if (joined) {
      pageTexts.push(pdf.numPages > 1 ? `--- Page ${i} ---\n${joined}` : joined);
    }
  }

  return { text: pageTexts.join("\n\n"), pageCount: pdf.numPages };
}

async function extractDocxText(file: File): Promise<string> {
  const mammothModule = await import("mammoth");
  const mammoth = mammothModule.default ?? mammothModule;
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value || "";
}

export interface ParsedFileResult {
  name: string;
  sizeBytes: number;
  kind: AttachmentKind;
  content: string;
  truncated: boolean;
  language?: string;
  pageCount?: number;
}

export async function extractTextFromFile(file: File): Promise<ParsedFileResult> {
  const ext = getExtension(file.name);
  const kind = detectAttachmentKind(file.name);

  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`File exceeds the 10 MB limit (${formatBytes(file.size)}).`);
  }

  const isSupported =
    ext in CODE_EXTENSIONS || TEXT_EXTENSIONS.has(ext) || ext === "pdf" || ext === "doc" || ext === "docx";

  if (!isSupported) {
    throw new Error(
      `Unsupported file type (.${ext || "unknown"}). Use code/text (.js, .ts, .py, .html, .css, .json, .txt, .md), .pdf, or .docx.`
    );
  }

  if (ext === "doc") {
    throw new Error(
      "Legacy binary .doc files cannot be read in the browser. Re-save as .docx, .pdf, or .txt and attach again."
    );
  }

  if (ext === "pdf") {
    const { text, pageCount } = await extractPdfText(file);
    if (!text.trim()) {
      throw new Error("No selectable text found in this PDF (it may contain scanned images).");
    }
    const { content, truncated } = truncateText(text);
    return { name: file.name, sizeBytes: file.size, kind, content, truncated, pageCount };
  }

  if (ext === "docx") {
    const text = await extractDocxText(file);
    if (!text.trim()) {
      throw new Error("This Word document appears to be empty.");
    }
    const { content, truncated } = truncateText(text);
    return { name: file.name, sizeBytes: file.size, kind, content, truncated };
  }

  // Code, JSON, Markdown, plain text
  const raw = (await file.text()).replace(/^\uFEFF/, "");
  if (!raw.trim()) {
    throw new Error("This file is empty.");
  }
  const { content, truncated } = truncateText(raw);
  return {
    name: file.name,
    sizeBytes: file.size,
    kind,
    content,
    truncated,
    language: CODE_EXTENSIONS[ext],
  };
}

function safeFence(content: string): string {
  const matches = content.match(/`+/g);
  const longest = matches ? Math.max(...matches.map((m) => m.length)) : 2;
  return "`".repeat(Math.max(3, longest + 1));
}

export function buildPromptWithAttachments(userText: string, attachments?: AttachedFile[]): string {
  const trimmedUser = userText.trim();
  if (!attachments || attachments.length === 0) return trimmedUser;

  const sections = attachments.map((file) => {
    const fence = safeFence(file.content);
    const lang = file.language || "";
    const metaParts: string[] = [];
    if (file.pageCount && file.pageCount > 1) metaParts.push(`${file.pageCount} pages`);
    if (file.truncated) metaParts.push("truncated");
    const metaSuffix = metaParts.length > 0 ? ` (${metaParts.join(", ")})` : "";
    return `Attached file: ${file.name}${metaSuffix}\n${fence}${lang}\n${file.content}\n${fence}`;
  });

  const lead = trimmedUser || "Please analyze the attached file(s).";
  return `${lead}\n\n${sections.join("\n\n")}`;
}
