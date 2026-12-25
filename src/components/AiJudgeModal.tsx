import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Crown,
  FileDown,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import { exportResponseToPdf } from "../lib/pdfExport";
import { MarkdownRenderer } from "./MarkdownRenderer";
import type { LivePreviewPayload } from "../lib/codePreview";

interface AiJudgeModalProps {
  open: boolean;
  isJudging: boolean;
  content: string;
  error: string | null;
  userPrompt: string;
  chatTitle?: string;
  candidateLabels: string[];
  onClose: () => void;
  onRerun: () => void;
  onLivePreview?: (payload: LivePreviewPayload) => void;
  onToast?: (msg: string) => void;
}

export function AiJudgeModal({
  open,
  isJudging,
  content,
  error,
  userPrompt,
  chatTitle,
  candidateLabels,
  onClose,
  onRerun,
  onLivePreview,
  onToast,
}: AiJudgeModalProps) {
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = content;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    onToast?.("Combined answer copied");
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handlePdf = async () => {
    if (!content || exporting) return;
    setExporting(true);
    try {
      await exportResponseToPdf({
        chatTitle,
        modelLabel: "SochAI Judge — Best Combined Answer",
        providerLabel: "Gemini Synthesis",
        userPrompt,
        markdown: content,
        createdAt: Date.now(),
      });
      onToast?.("Judge verdict exported as PDF");
    } catch {
      onToast?.("Could not export PDF");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6 backdrop-blur-[2px] dark:bg-black/75"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-judge-title"
    >
      <div
        className="animate-modal-pop flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] border-t-[3px] border-t-[#D97706] bg-white shadow-2xl dark:border-[#2A354B] dark:border-t-[#FFB300] dark:bg-[#121826]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#ECF0F6] bg-[#F8FAFC] px-4 py-3 dark:border-[#1F283A] dark:bg-[#0F141F]">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700 dark:border-[#FFB300]/35 dark:bg-[#FFB300]/12 dark:text-[#FFC947]">
              <Crown className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="ai-judge-title"
                className="truncate font-display text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]"
              >
                AI Judge · Best Combined Answer
              </h2>
              <p className="truncate text-[11px] text-[#64748B] dark:text-[#8492A8]">
                {candidateLabels.length > 0
                  ? `Synthesizing ${candidateLabels.join(", ")}`
                  : "Evaluating active replies"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!isJudging && (
              <button
                type="button"
                onClick={onRerun}
                title="Re-run AI Judge"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#334155] transition-all duration-200 ease-out hover:bg-[#F1F5F9] active:scale-95 dark:border-[#2A354B] dark:bg-[#161D2E] dark:text-[#CBD5E1] dark:hover:bg-[#1E273A] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Re-run</span>
              </button>
            )}
            {content && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#334155] transition-all duration-200 ease-out hover:bg-[#F1F5F9] active:scale-95 dark:border-[#2A354B] dark:bg-[#161D2E] dark:text-[#CBD5E1] dark:hover:bg-[#1E273A] cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#0284C7] dark:text-[#00C8FF]" />
                    <span className="text-[#0284C7] dark:text-[#00C8FF]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Copy</span>
                  </>
                )}
              </button>
            )}
            {content && !isJudging && (
              <button
                type="button"
                onClick={handlePdf}
                disabled={exporting}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B0E14] px-2.5 text-xs font-semibold text-white transition-all duration-200 ease-out hover:bg-[#1E293B] active:scale-95 disabled:opacity-50 dark:bg-[#F8FAFC] dark:text-[#0B0E14] dark:hover:bg-[#E2E8F0] cursor-pointer whitespace-nowrap"
              >
                {exporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" />
                )}
                <span>PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition-all duration-200 ease-out hover:bg-[#E2E8F0]/70 hover:text-[#0F172A] active:scale-95 dark:text-[#94A3B8] dark:hover:bg-[#1A2233] dark:hover:text-[#F8FAFC] cursor-pointer"
              aria-label="Close AI Judge modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="smooth-scroll min-h-0 flex-1 overflow-y-auto px-5 py-5 space-y-4">
          {userPrompt && (
            <div className="rounded-2xl rounded-tr-sm bg-[#0B0E14] px-4 py-3 text-[13.5px] leading-relaxed text-white whitespace-pre-wrap break-words dark:border dark:border-[#2D3A52] dark:bg-[#1D2638]">
              {userPrompt}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 dark:border-red-500/30 dark:bg-red-500/[0.08]">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <p className="text-xs leading-relaxed text-red-800 dark:text-red-200">
                  {error}
                </p>
              </div>
            </div>
          )}

          {isJudging && !content ? (
            <div className="space-y-3 py-4">
              <div className="flex items-center gap-2 text-xs font-medium text-amber-700 dark:text-[#FFC947]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Comparing replies and synthesizing the strongest answer…</span>
              </div>
              <div className="h-3.5 w-4/5 animate-pulse rounded bg-[#E2E8F0] dark:bg-[#1C2538]" />
              <div className="h-3.5 w-full animate-pulse rounded bg-[#E2E8F0] dark:bg-[#1C2538]" />
              <div className="h-3.5 w-2/3 animate-pulse rounded bg-[#E2E8F0] dark:bg-[#1C2538]" />
            </div>
          ) : content ? (
            <MarkdownRenderer
              content={content}
              isStreaming={isJudging}
              expanded={true}
              onLivePreview={onLivePreview}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
