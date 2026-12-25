import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import {
  AlertCircle,
  ArrowUp,
  FileCode,
  FileText,
  Link2,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Square,
  Undo2,
  UploadCloud,
  X,
} from "lucide-react";
import type { PendingAttachment } from "../types";
import { FILE_ACCEPT_ATTR, formatBytes } from "../lib/fileParser";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachments: PendingAttachment[];
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveAttachment: (id: string) => void;
  onEnhancePrompt: () => void;
  onUndoEnhance: () => void;
  isEnhancing: boolean;
  canUndoEnhance: boolean;
  onSubmit: () => void;
  onStopAll: () => void;
  isStreaming: boolean;
  enabledCount: number;
  syncScroll: boolean;
  onToggleSyncScroll: () => void;
  onVoiceNotice?: (message: string) => void;
  replyTarget?: {
    label: string;
    accentDotClass: string;
    accentSoftClass: string;
    accentTextClass: string;
  } | null;
  onClearReplyTarget?: () => void;
}

export function Composer({
  value,
  onChange,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  onEnhancePrompt,
  onUndoEnhance,
  isEnhancing,
  canUndoEnhance,
  onSubmit,
  onStopAll,
  isStreaming,
  enabledCount,
  syncScroll,
  onToggleSyncScroll,
  onVoiceNotice,
  replyTarget,
  onClearReplyTarget,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const baseDraftRef = useRef("");
  const finalTranscriptRef = useRef("");
  const [isDragging, setIsDragging] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const stopListening = () => {
    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      try {
        rec.stop();
      } catch {
        // ignore stop errors
      }
    }
    setIsListening(false);
  };

  useEffect(() => {
    return () => {
      const rec = recognitionRef.current;
      if (rec) {
        recognitionRef.current = null;
        try {
          rec.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const toggleVoiceInput = () => {
    if (isListening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onVoiceNotice?.("Voice input isn't supported in this browser. Try Chrome or Edge.");
      return;
    }

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = navigator.language || "en-US";

      baseDraftRef.current = value;
      finalTranscriptRef.current = "";

      rec.onstart = () => {
        setIsListening(true);
      };

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result?.[0]?.transcript ?? "";
          if (result.isFinal) {
            finalTranscriptRef.current += text;
          } else {
            interim += text;
          }
        }
        const spoken = `${finalTranscriptRef.current}${interim}`.trim();
        const base = baseDraftRef.current;
        const spacer = base && !base.endsWith(" ") && spoken ? " " : "";
        onChange(`${base}${spacer}${spoken}`);
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          onVoiceNotice?.("Microphone access was denied. Allow mic permissions to dictate.");
        } else if (event.error === "no-speech") {
          onVoiceNotice?.("No speech detected. Try speaking again.");
        } else if (event.error !== "aborted") {
          onVoiceNotice?.(`Voice input error: ${event.error}`);
        }
        recognitionRef.current = null;
        setIsListening(false);
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      onVoiceNotice?.("Could not start microphone dictation.");
    }
  };

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [value]);

  const hasParsing = attachments.some((a) => a.status === "parsing");
  const readyCount = attachments.filter((a) => a.status === "ready").length;
  const canEnhance = value.trim().length > 0 && !isStreaming && !isEnhancing;
  const canSend =
    (value.trim().length > 0 || readyCount > 0) &&
    enabledCount > 0 &&
    !isStreaming &&
    !hasParsing &&
    !isEnhancing;

  const hasFilePayload = (dt: DataTransfer | null) => {
    if (!dt) return false;
    return Array.from(dt.types || []).includes("Files");
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFilePayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFilePayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFilePayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (isStreaming) return;
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      onAddFiles(files);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (isStreaming) return;
    const dt = e.clipboardData;
    if (!dt) return;

    const pastedFiles: File[] = [];
    if (dt.files && dt.files.length > 0) {
      pastedFiles.push(...Array.from(dt.files));
    } else if (dt.items && dt.items.length > 0) {
      for (const item of Array.from(dt.items)) {
        if (item.kind === "file") {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
    }

    if (pastedFiles.length > 0) {
      if (!dt.getData("text/plain")) {
        e.preventDefault();
      }
      onAddFiles(pastedFiles);
    }
  };

  return (
    <div
      className="shrink-0 bg-gradient-to-t from-[#F6F8FC] via-[#F6F8FC]/95 to-transparent px-2.5 pt-1 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-4 dark:from-[#0B0E14] dark:via-[#0B0E14]/95"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="mx-auto max-w-3xl">
        {/* Replying-to single model lock pill + Removable attachment chips */}
        {(replyTarget || attachments.length > 0) && (
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 px-1" aria-label="Prompt context">
            {replyTarget && onClearReplyTarget && (
              <div
                className={`animate-panel-in inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-all duration-200 ease-out ${replyTarget.accentSoftClass} ${replyTarget.accentTextClass}`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${replyTarget.accentDotClass}`} />
                <span className="whitespace-nowrap">Replying to: {replyTarget.label}</span>
                <button
                  type="button"
                  onClick={onClearReplyTarget}
                  title="Reply to all active models"
                  aria-label={`Stop replying only to ${replyTarget.label}`}
                  className="ml-0.5 rounded-full p-0.5 transition-all duration-200 ease-out hover:bg-black/10 active:scale-95 dark:hover:bg-white/15 cursor-pointer shrink-0"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            )}
            {attachments.map((file) => {
              const isError = file.status === "error";
              const isParsing = file.status === "parsing";
              const Icon = file.kind === "code" ? FileCode : FileText;

              return (
                <div
                  key={file.id}
                  title={isError ? file.error : `${file.name} (${formatBytes(file.sizeBytes)})`}
                  className={`inline-flex max-w-[240px] items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                    isError
                      ? "border-red-200 bg-red-50 text-red-700 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-200"
                      : "border-[#E2E8F0] bg-white text-[#1E293B] dark:border-[#243045] dark:bg-[#121826] dark:text-[#E2E8F0]"
                  }`}
                >
                  {isParsing ? (
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#0284C7] dark:text-[#00C8FF]" />
                  ) : isError ? (
                    <AlertCircle className="h-3 w-3 shrink-0 text-red-600 dark:text-red-400" />
                  ) : (
                    <Icon className="h-3 w-3 shrink-0 text-[#0284C7] dark:text-[#00C8FF]" />
                  )}

                  <span className="truncate font-medium">{file.name}</span>

                  <span className="shrink-0 text-[10px] text-[#64748B] dark:text-[#64748B] tabular-nums">
                    {isParsing
                      ? "Reading…"
                      : isError
                        ? "Error"
                        : file.truncated
                          ? "Truncated"
                          : formatBytes(file.sizeBytes)}
                  </span>

                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(file.id)}
                    aria-label={`Remove ${file.name}`}
                    className="ml-0.5 rounded-full p-0.5 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:hover:bg-[#1E273A] dark:hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Slim floating pill composer */}
        <div
          className={`relative flex items-end gap-1 rounded-[26px] border px-1.5 py-1.5 transition-all duration-200 ease-out ${
            isDragging
              ? "border-dashed border-[#0284C7] bg-[#0284C7]/[0.05] scale-[1.01] dark:border-[#00C8FF] dark:bg-[#00C8FF]/[0.07]"
              : "border-[#E2E8F0] bg-white shadow-[0_2px_10px_rgba(11,14,20,0.05)] focus-within:border-[#0284C7]/60 focus-within:shadow-[0_4px_16px_rgba(2,132,199,0.09)] dark:border-[#243045] dark:bg-[#121826] dark:shadow-[0_4px_18px_rgba(0,0,0,0.35)] dark:focus-within:border-[#00C8FF]/55"
          }`}
        >
          {isDragging && (
            <div className="animate-backdrop-in pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-[26px] bg-white/92 text-xs font-semibold text-[#0284C7] backdrop-blur-[1px] dark:bg-[#0F141F]/92 dark:text-[#4AD9FF]">
              <UploadCloud className="h-4 w-4" />
              <span>Drop files to attach</span>
            </div>
          )}

          {/* Left icon actions: + (Attach) and Mic */}
          <div className="flex shrink-0 items-center gap-0.5 pb-0.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isStreaming}
              title="Attach, drop, or paste code, PDF, or Word document"
              aria-label="Attach files"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F1F5F9] text-[#334155] transition-all duration-200 ease-out hover:bg-[#E2E8F0] hover:text-[#0F172A] active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#1B2437] dark:text-[#CBD5E1] dark:hover:bg-[#25314B] dark:hover:text-white cursor-pointer shrink-0"
            >
              <Plus className="h-4 w-4 stroke-[2.2]" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={FILE_ACCEPT_ATTR}
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddFiles(e.target.files);
                }
                e.target.value = "";
              }}
            />

            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={isStreaming}
              title={isListening ? "Stop voice dictation" : "Voice input (speech to text)"}
              aria-label={isListening ? "Stop voice dictation" : "Start voice dictation"}
              aria-pressed={isListening}
              className={`relative inline-flex h-8 w-8 items-center justify-center rounded-full transition-all duration-200 ease-out active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer shrink-0 ${
                isListening
                  ? "bg-red-50 text-red-600 ring-2 ring-red-400/40 hover:bg-red-100 dark:bg-red-500/15 dark:text-red-400 dark:ring-red-500/35"
                  : "text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#1E273A] dark:hover:text-white"
              }`}
            >
              {isListening ? (
                <>
                  <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-red-500 animate-ping" />
                  <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-red-500" />
                  <MicOff className="h-4 w-4" />
                </>
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Center auto-expanding single-line prompt field */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (canSend) {
                  if (isListening) stopListening();
                  onSubmit();
                }
              }
            }}
            placeholder={
              isListening
                ? "Listening…"
                : replyTarget
                  ? `Follow up with ${replyTarget.label}…`
                  : enabledCount === 0
                    ? "Enable a model to send a prompt…"
                    : readyCount > 0
                      ? "Ask about attached file(s)…"
                      : "Ask SochAI…"
            }
            aria-label="Prompt input"
            className="block max-h-[132px] min-h-[36px] flex-1 resize-none bg-transparent px-1.5 py-[7px] text-[14px] leading-snug text-[#0F172A] placeholder:text-[#64748B] focus:outline-none dark:text-[#F8FAFC] dark:placeholder:text-[#64748B]"
          />

          {/* Right inline action cluster: Undo, Sparkle (Enhance), Send / Stop */}
          <div className="flex shrink-0 items-center gap-1 pb-0.5">
            {canUndoEnhance && !isStreaming && !isEnhancing && (
              <button
                type="button"
                onClick={onUndoEnhance}
                title="Restore original draft"
                aria-label="Undo prompt enhancement"
                className="animate-panel-in inline-flex h-8 w-8 items-center justify-center rounded-full text-[#475569] transition-all duration-200 ease-out hover:bg-[#F1F5F9] hover:text-[#0F172A] active:scale-95 dark:text-[#94A3B8] dark:hover:bg-[#1E273A] dark:hover:text-white cursor-pointer shrink-0"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
            )}

            {!isStreaming && (
              <button
                type="button"
                onClick={onEnhancePrompt}
                disabled={!canEnhance}
                title="Enhance prompt into clear, structured English"
                aria-label="Enhance prompt"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#0284C7] transition-all duration-200 ease-out hover:bg-[#0284C7]/[0.1] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#00C8FF] dark:hover:bg-[#00C8FF]/15 cursor-pointer shrink-0"
              >
                {isEnhancing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
              </button>
            )}

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopAll}
                title="Stop all models"
                aria-label="Stop all models"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] transition-all duration-200 ease-out hover:border-red-300 hover:bg-red-50 hover:text-red-700 active:scale-95 dark:border-[#2A354B] dark:bg-[#1A2233] dark:text-[#F8FAFC] dark:hover:border-red-500/45 dark:hover:bg-red-500/12 dark:hover:text-red-300 cursor-pointer shrink-0"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (isListening) stopListening();
                  onSubmit();
                }}
                disabled={!canSend}
                title={hasParsing ? "Reading attached files…" : "Send prompt"}
                aria-label="Send prompt"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#0B0E14] text-white transition-all duration-200 ease-out hover:bg-[#1E293B] active:scale-95 disabled:cursor-not-allowed disabled:bg-[#E2E8F0] disabled:text-[#94A3B8] dark:bg-[#F8FAFC] dark:text-[#0B0E14] dark:hover:bg-[#E2E8F0] dark:disabled:bg-[#1E273A] dark:disabled:text-[#4F5D75] cursor-pointer shrink-0"
              >
                {hasParsing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4 stroke-[2.2]" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Minimal subtle status/sync strip beneath the pill (desktop only or while listening) */}
        <div
          className={`mt-1 items-center justify-center gap-2 text-[10.5px] text-[#64748B] dark:text-[#64748B] ${
            isListening ? "flex" : "hidden sm:flex"
          }`}
        >
          {isListening ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-red-600 dark:text-red-400">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
              Listening… tap mic to stop
            </span>
          ) : (
            <>
              <span className="tabular-nums">
                {replyTarget
                  ? `Locked to ${replyTarget.label} (saving tokens)`
                  : enabledCount === 0
                    ? "No models selected"
                    : `${enabledCount} ${enabledCount === 1 ? "model" : "models"} active`}
              </span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onToggleSyncScroll}
                className={`inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors cursor-pointer ${
                  syncScroll
                    ? "font-medium text-[#0284C7] dark:text-[#4AD9FF]"
                    : "hover:text-[#0F172A] dark:hover:text-[#CBD5E1]"
                }`}
                aria-pressed={syncScroll}
              >
                <Link2 className="h-2.5 w-2.5" />
                <span>Sync scroll</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
