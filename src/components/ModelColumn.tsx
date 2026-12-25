import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  CornerDownRight,
  Crosshair,
  Eye,
  FileDown,
  Loader2,
  Maximize2,
  Minimize2,
  Paperclip,
  Play,
  Power,
  RotateCcw,
  Square,
  Star,
  X,
  Zap,
} from "lucide-react";
import type { ModelResponse, ModelVariant, SlotDefinition, SlotId, Turn } from "../types";
import { formatDuration, getShortModelLabel } from "../lib/models";
import { exportResponseToPdf } from "../lib/pdfExport";
import {
  extractLivePreviewFromMarkdown,
  type LivePreviewPayload,
} from "../lib/codePreview";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface ModelColumnProps {
  slot: SlotDefinition;
  selectedModel: string;
  variantOverrides?: ModelVariant[];
  enabled: boolean;
  isSolo: boolean;
  isReplyTarget: boolean;
  pinnedOnly: boolean;
  chatTitle?: string;
  providerReady: boolean | null;
  turns: Turn[];
  expanded: boolean;
  isAnyStreaming: boolean;
  onToggleEnabled: () => void;
  onToggleSolo: () => void;
  onSelectModel: (modelId: string) => void;
  onToggleExpand: () => void;
  onReplyOnly: (slotId: SlotId) => void;
  onTogglePinUser: (turnId: string) => void;
  onTogglePinResponse: (turnId: string, slotId: SlotId) => void;
  onLivePreview: (payload: LivePreviewPayload) => void;
  onShowAllTurns?: () => void;
  onRetryTurn: (turnId: string, slotId: SlotId) => void;
  onStopSlot: (slotId: SlotId) => void;
  registerScrollRef: (slotId: SlotId, el: HTMLDivElement | null) => void;
  onScroll: (slotId: SlotId, el: HTMLDivElement) => void;
  onCopyToast: (label: string) => void;
}

const CUSTOM_OPTION = "__custom__";

export function ModelColumn({
  slot,
  selectedModel,
  variantOverrides,
  enabled,
  isSolo,
  isReplyTarget,
  pinnedOnly,
  chatTitle,
  providerReady,
  turns,
  expanded,
  onToggleEnabled,
  onToggleSolo,
  onSelectModel,
  onToggleExpand,
  onReplyOnly,
  onTogglePinUser,
  onTogglePinResponse,
  onLivePreview,
  onShowAllTurns,
  onRetryTurn,
  onStopSlot,
  registerScrollRef,
  onScroll,
  onCopyToast,
}: ModelColumnProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [exportingPdfTurnId, setExportingPdfTurnId] = useState<string | null>(null);
  const [previewTurnId, setPreviewTurnId] = useState<string | null>(null);
  const [editingCustom, setEditingCustom] = useState(false);
  const [customDraft, setCustomDraft] = useState(selectedModel);

  useEffect(() => {
    if (!previewTurnId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewTurnId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewTurnId]);

  const activeVariants =
    variantOverrides && variantOverrides.length > 0 ? variantOverrides : slot.variants;
  const isPreset = activeVariants.some((v) => v.id === selectedModel);
  const slotStreaming = turns.some((t) => t.responses[slot.id]?.status === "streaming");
  const lastTurn = turns[turns.length - 1];
  const lastContentLen = lastTurn?.responses[slot.id]?.content.length ?? 0;

  const displayedTurns = pinnedOnly
    ? turns.filter((t) => Boolean(t.pinnedUser || t.responses[slot.id]?.pinned))
    : turns;

  useEffect(() => {
    registerScrollRef(slot.id, scrollRef.current);
    return () => registerScrollRef(slot.id, null);
  }, [registerScrollRef, slot.id]);

  useEffect(() => {
    if (pinnedOnly) return;
    const el = scrollRef.current;
    if (!el || !stickToBottomRef.current) return;
    if (slotStreaming || lastContentLen > 0) {
      el.scrollTop = el.scrollHeight;
    }
  }, [turns.length, lastContentLen, slotStreaming, pinnedOnly]);

  const handleLocalScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distFromBottom < 80;
    onScroll(slot.id, el);
  };

  const handleCopyResponse = async (turnId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedTurnId(turnId);
    onCopyToast("Response copied");
    window.setTimeout(() => setCopiedTurnId(null), 1600);
  };

  const handleDownloadPdf = async (turn: Turn, resp: ModelResponse) => {
    if (!resp.content || exportingPdfTurnId) return;
    setExportingPdfTurnId(turn.id);
    try {
      const modelLabel = `${slot.title} (${getShortModelLabel(slot.id, resp.modelId || selectedModel)})`;
      await exportResponseToPdf({
        chatTitle,
        modelLabel,
        providerLabel: slot.providerLabel,
        userPrompt: turn.userText,
        attachedFileNames: turn.attachedFiles?.map((f) => f.name),
        markdown: resp.content,
        createdAt: turn.createdAt,
      });
      onCopyToast("PDF downloaded");
    } catch {
      onCopyToast("Could not export PDF");
    } finally {
      setExportingPdfTurnId(null);
    }
  };

  const handleOpenSmartPreview = (turn: Turn, resp: ModelResponse) => {
    const livePayload = extractLivePreviewFromMarkdown(
      resp.content,
      `${slot.title} · Live preview`
    );
    if (livePayload) {
      onLivePreview(livePayload);
      return;
    }
    setPreviewTurnId(turn.id);
  };

  const handleCustomSave = () => {
    const cleaned = customDraft.trim();
    if (cleaned) onSelectModel(cleaned);
    setEditingCustom(false);
  };

  const lastResp = lastTurn?.responses[slot.id];
  const showPinnedFooter = Boolean(
    !pinnedOnly &&
      lastTurn &&
      lastResp &&
      (lastResp.status === "done" || lastResp.status === "aborted" || lastResp.status === "error")
  );

  const previewTurn = previewTurnId ? turns.find((t) => t.id === previewTurnId) ?? null : null;
  const previewResp = previewTurn?.responses[slot.id] ?? null;
  const previewLivePayload = previewResp
    ? extractLivePreviewFromMarkdown(previewResp.content, `${slot.title} · Live preview`)
    : null;

  const renderActionBar = (turn: Turn, resp: ModelResponse, isPinnedBar: boolean) => {
    const hasLiveCode = Boolean(resp.content && extractLivePreviewFromMarkdown(resp.content));
    const btnBase = isPinnedBar
      ? "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-[#475569] transition-all duration-200 ease-out hover:bg-[#E2E8F0]/70 hover:text-[#0F172A] active:scale-95 dark:text-[#94A3B8] dark:hover:bg-[#1A2233] dark:hover:text-[#F8FAFC] cursor-pointer whitespace-nowrap"
      : "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-[#64748B] transition-all duration-200 ease-out hover:bg-[#F1F5F9] hover:text-[#0F172A] active:scale-95 dark:text-[#8492A8] dark:hover:bg-[#1A2233] dark:hover:text-[#F8FAFC] cursor-pointer whitespace-nowrap";

    return (
      <div className="flex items-center justify-between gap-1 min-w-0 w-full">
        <div className="flex items-center gap-0.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {resp.content && (
            <button
              type="button"
              onClick={() => handleCopyResponse(turn.id, resp.content)}
              title="Copy response"
              className={btnBase}
            >
              {copiedTurnId === turn.id ? (
                <>
                  <Check className="h-3 w-3 text-[#0284C7] dark:text-[#00C8FF]" />
                  <span className="text-[#0284C7] dark:text-[#00C8FF]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onRetryTurn(turn.id, slot.id)}
            title="Retry this response"
            className={btnBase}
          >
            <RotateCcw className="h-3 w-3" />
            <span className={expanded ? "inline" : "hidden sm:inline"}>Retry</span>
          </button>
          <button
            type="button"
            onClick={() => onReplyOnly(slot.id)}
            title={`Ask only ${slot.title} to save tokens`}
            aria-label={`Reply only to ${slot.title}`}
            className={`${btnBase} ${
              isReplyTarget ? `${slot.accentTextClass}` : ""
            }`}
          >
            <CornerDownRight className="h-3 w-3" />
            <span className={expanded ? "inline" : "hidden 2xl:inline"}>Reply</span>
          </button>
          {resp.content && (
            <button
              type="button"
              onClick={() => handleOpenSmartPreview(turn, resp)}
              title={
                hasLiveCode
                  ? "Open live side-by-side HTML/CSS/JS preview"
                  : "Preview formatted response"
              }
              aria-label={hasLiveCode ? "Open live code preview" : "Preview response"}
              className={`${btnBase} ${
                hasLiveCode ? "text-[#0369A1] dark:text-[#4AD9FF]" : ""
              }`}
            >
              {hasLiveCode ? (
                <Play className="h-3 w-3 fill-current" />
              ) : (
                <Eye className="h-3 w-3" />
              )}
              <span className={expanded ? "inline" : "hidden 2xl:inline"}>
                {hasLiveCode ? "Live" : "Preview"}
              </span>
            </button>
          )}
          {resp.content && (
            <button
              type="button"
              onClick={() => onTogglePinResponse(turn.id, slot.id)}
              title={resp.pinned ? "Unstar this reply" : "Star/pin this reply"}
              aria-label={resp.pinned ? "Unstar reply" : "Star reply"}
              aria-pressed={Boolean(resp.pinned)}
              className={`${btnBase} ${
                resp.pinned ? "text-amber-600 dark:text-[#FFC947]" : ""
              }`}
            >
              <Star className={`h-3 w-3 ${resp.pinned ? "fill-current" : ""}`} />
            </button>
          )}
          {resp.content && (
            <button
              type="button"
              onClick={() => handleDownloadPdf(turn, resp)}
              disabled={exportingPdfTurnId === turn.id}
              title="Download this response as a printable PDF"
              aria-label="Download response as PDF"
              className={`${btnBase} disabled:opacity-50`}
            >
              {exportingPdfTurnId === turn.id ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <FileDown className="h-3 w-3" />
              )}
              <span>{exportingPdfTurnId === turn.id ? "…" : "PDF"}</span>
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 font-mono text-[10px] text-[#64748B] dark:text-[#64748B] tabular-nums whitespace-nowrap">
          {resp.status === "aborted" && <span>Stopped</span>}
          {resp.durationMs !== undefined ? (
            <span>{formatDuration(resp.durationMs)}</span>
          ) : resp.ttftMs !== undefined ? (
            <span>{formatDuration(resp.ttftMs)}</span>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <section
      className={`animate-panel-in group/col flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-white transition-all duration-200 ease-out dark:bg-[#121826] ${slot.accentTopBorderClass} ${
        isReplyTarget
          ? "border-[#0284C7]/60 ring-1 ring-[#0284C7]/25 dark:border-[#00C8FF]/60 dark:ring-[#00C8FF]/25"
          : slotStreaming
            ? "border-[#CBD5E1] shadow-[0_4px_18px_rgba(11,14,20,0.08)] dark:border-[#2E3B54] dark:shadow-[0_4px_20px_rgba(0,0,0,0.35)]"
            : enabled
              ? "border-[#E2E8F0] hover:border-[#CBD5E1] hover:shadow-[0_2px_12px_rgba(11,14,20,0.05)] dark:border-[#1F283A] dark:hover:border-[#2D3A52]"
              : "border-[#E2E8F0] opacity-55 dark:border-[#192130]"
      }`}
      aria-label={`${slot.title} panel`}
    >
      {/* Crisp minimal column header */}
      <header className="flex shrink-0 items-center justify-between gap-1.5 border-b border-[#ECF0F6] bg-[#F8FAFC] px-3 py-2 dark:border-[#1F283A] dark:bg-[#0F141F]">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border font-display text-[11px] font-semibold ${slot.accentSoftClass} ${slot.accentTextClass}`}
            aria-hidden="true"
          >
            {slot.monogram}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-display text-[12.5px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                {slot.title}
              </span>
              {isReplyTarget && (
                <span className={`shrink-0 rounded px-1 py-px text-[9.5px] font-semibold ${slot.accentSoftClass} ${slot.accentTextClass}`}>
                  Target
                </span>
              )}
              <span className="hidden text-[10.5px] text-[#CBD5E1] dark:text-[#334155] 2xl:inline">
                ·
              </span>
              <span className="hidden truncate text-[10.5px] text-[#64748B] dark:text-[#64748B] 2xl:inline">
                {slot.providerLabel}
              </span>
            </div>

            {editingCustom ? (
              <form
                className="mt-1 flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCustomSave();
                }}
              >
                <input
                  autoFocus
                  value={customDraft}
                  onChange={(e) => setCustomDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setEditingCustom(false);
                  }}
                  placeholder="Enter model ID"
                  className="min-w-0 flex-1 rounded-md border border-[#0284C7]/60 bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-[#0F172A] focus:outline-none dark:border-[#00C8FF]/60 dark:bg-[#0B0E14] dark:text-[#F8FAFC]"
                />
                <button
                  type="submit"
                  className="rounded-md bg-[#0284C7]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#0369A1] hover:bg-[#0284C7]/20 dark:bg-[#00C8FF]/18 dark:text-[#4AD9FF] cursor-pointer"
                >
                  Use
                </button>
              </form>
            ) : (
              <select
                value={isPreset ? selectedModel : CUSTOM_OPTION}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === CUSTOM_OPTION) {
                    setCustomDraft(selectedModel);
                    setEditingCustom(true);
                  } else {
                    onSelectModel(val);
                  }
                }}
                aria-label={`Select ${slot.title} model`}
                className="mt-0.5 block w-full max-w-[190px] cursor-pointer truncate bg-transparent font-mono text-[11px] text-[#64748B] transition-colors hover:text-[#0F172A] focus:outline-none dark:text-[#8492A8] dark:hover:text-[#F8FAFC]"
              >
                {activeVariants.map((v) => (
                  <option
                    key={v.id}
                    value={v.id}
                    className="bg-white text-[#0F172A] dark:bg-[#121826] dark:text-[#F8FAFC]"
                  >
                    {v.shortLabel}
                  </option>
                ))}
                {!isPreset && (
                  <option
                    value={CUSTOM_OPTION}
                    className="bg-white text-[#0F172A] dark:bg-[#121826] dark:text-[#F8FAFC]"
                  >
                    {getShortModelLabel(slot.id, selectedModel)}
                  </option>
                )}
                {slot.allowCustomModel && isPreset && (
                  <option
                    value={CUSTOM_OPTION}
                    className="bg-white text-[#64748B] dark:bg-[#121826] dark:text-[#94A3B8]"
                  >
                    Custom model ID…
                  </option>
                )}
              </select>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {slotStreaming && (
            <button
              type="button"
              onClick={() => onStopSlot(slot.id)}
              title="Stop this model"
              aria-label={`Stop ${slot.title}`}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] transition-all duration-200 ease-out hover:border-red-300 hover:bg-red-50 hover:text-red-700 active:scale-95 dark:border-[#2A354B] dark:bg-[#182032] dark:text-[#F8FAFC] dark:hover:border-red-500/45 dark:hover:text-red-300 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleEnabled}
            title={
              enabled
                ? "Active — click to skip this model and save tokens"
                : "Skipped — click to turn back on"
            }
            aria-label={enabled ? `Skip ${slot.title}` : `Enable ${slot.title}`}
            aria-pressed={enabled}
            className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-all duration-200 ease-out active:scale-95 cursor-pointer ${
              enabled
                ? `${slot.accentSoftClass} ${slot.accentTextClass} hover:brightness-105`
                : "border-transparent text-[#94A3B8] hover:bg-[#E2E8F0]/70 hover:text-[#334155] dark:text-[#4F5D75] dark:hover:bg-[#1A2233] dark:hover:text-[#CBD5E1]"
            }`}
          >
            <Power className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleSolo}
            title={
              isSolo
                ? "Exit Solo mode and restore all models"
                : "Solo focus mode"
            }
            aria-label={isSolo ? `Exit solo mode for ${slot.title}` : `Solo ${slot.title}`}
            aria-pressed={isSolo}
            className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-all duration-200 ease-out active:scale-95 cursor-pointer ${
              isSolo
                ? `${slot.accentSoftClass} ${slot.accentTextClass}`
                : "border-transparent text-[#64748B] hover:bg-[#E2E8F0]/70 hover:text-[#0F172A] dark:text-[#8492A8] dark:hover:bg-[#1A2233] dark:hover:text-[#F8FAFC]"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            title={expanded ? "Restore layout (Esc)" : "Expand panel"}
            aria-label={expanded ? `Restore ${slot.title}` : `Expand ${slot.title}`}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#64748B] transition-all duration-200 ease-out hover:bg-[#E2E8F0]/70 hover:text-[#0F172A] active:scale-95 dark:text-[#8492A8] dark:hover:bg-[#1A2233] dark:hover:text-[#F8FAFC] cursor-pointer"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Scrollable response stream */}
      <div
        ref={scrollRef}
        onScroll={handleLocalScroll}
        className="smooth-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4"
      >
        {turns.length === 0 ? (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center px-3 text-center">
            {providerReady === false ? (
              <div className="max-w-[260px] rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-left dark:border-[#FFB300]/30 dark:bg-[#FFB300]/[0.07]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-[#FFC947]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Secret not configured</span>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-amber-900/80 dark:text-[#CBD5E1]">
                  Add <span className="font-mono font-medium">{slot.envHint}</span> in{" "}
                  <span className="font-semibold">Settings &gt; Secrets</span> to activate this
                  column.
                </p>
              </div>
            ) : (
              <>
                <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                  {getShortModelLabel(slot.id, selectedModel)}
                </p>
                <p className="mt-1 max-w-[210px] text-[11.5px] leading-relaxed text-[#64748B] dark:text-[#5C6B82]">
                  {enabled
                    ? "Ready to stream responses side by side."
                    : "Muted for the next message."}
                </p>
              </>
            )}
          </div>
        ) : displayedTurns.length === 0 && pinnedOnly ? (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center px-3 text-center">
            <Star className="mb-2 h-5 w-5 text-amber-500/70 dark:text-[#FFC947]/65" />
            <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
              No pinned messages here
            </p>
            <p className="mt-1 max-w-[220px] text-[11.5px] leading-relaxed text-[#64748B] dark:text-[#5C6B82]">
              Click the star icon on any prompt or reply to pin it.
            </p>
            {onShowAllTurns && (
              <button
                type="button"
                onClick={onShowAllTurns}
                className="mt-3 rounded-lg border border-[#E2E8F0] px-3 py-1 text-[11px] font-medium text-[#334155] transition-all duration-200 ease-out hover:bg-[#F1F5F9] active:scale-95 dark:border-[#2A354B] dark:text-[#CBD5E1] dark:hover:bg-[#1A2233] cursor-pointer"
              >
                Show all messages
              </button>
            )}
          </div>
        ) : (
          <div className={`space-y-5 ${expanded ? "mx-auto max-w-3xl" : ""}`}>
            {displayedTurns.map((turn) => {
              const resp: ModelResponse | undefined = turn.responses[slot.id];
              const isLatestTurn = lastTurn?.id === turn.id;

              const userBubble = (
                <div className="group/prompt relative rounded-2xl rounded-tr-sm bg-[#0B0E14] py-2.5 pr-9 pl-3.5 text-[13px] leading-relaxed text-white shadow-xs whitespace-pre-wrap break-words dark:border dark:border-[#2D3A52] dark:bg-[#1D2638]">
                  <button
                    type="button"
                    onClick={() => onTogglePinUser(turn.id)}
                    title={turn.pinnedUser ? "Unstar this prompt" : "Star/pin this prompt"}
                    aria-label={turn.pinnedUser ? "Unstar prompt" : "Star prompt"}
                    aria-pressed={Boolean(turn.pinnedUser)}
                    className={`absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-md transition-all duration-200 ease-out active:scale-90 cursor-pointer ${
                      turn.pinnedUser
                        ? "text-[#FFC947] opacity-100"
                        : "text-slate-400 opacity-55 hover:bg-white/10 hover:text-white hover:opacity-100"
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${turn.pinnedUser ? "fill-current" : ""}`} />
                  </button>
                  {turn.userText}
                  {turn.attachedFiles && turn.attachedFiles.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-white/15 pt-1.5 text-[11px] text-slate-200">
                      {turn.attachedFiles.map((file) => (
                        <span
                          key={file.id}
                          className="inline-flex min-w-0 max-w-full items-center gap-1"
                        >
                          <Paperclip className="h-3 w-3 shrink-0 text-[#00C8FF]" />
                          <span className="truncate font-mono text-[10.5px]">
                            {file.name}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );

              if (!resp || resp.status === "idle") {
                return (
                  <div key={turn.id} className="animate-msg-in space-y-2">
                    {userBubble}
                    <p className="text-xs text-[#64748B] dark:text-[#64748B]">
                      Skipped (model was turned off for this turn).
                    </p>
                  </div>
                );
              }

              const showInlineFooter =
                (pinnedOnly || !isLatestTurn) &&
                (resp.status === "done" || resp.status === "aborted" || resp.status === "error");
              const isStreaming = resp.status === "streaming";

              return (
                <article
                  key={turn.id}
                  className="animate-msg-in space-y-3 border-b border-[#ECF0F6] pb-5 last:border-b-0 last:pb-0 dark:border-[#1B2333]"
                >
                  {userBubble}

                  {/* Auto-fallback indicator badge when rate-limit saver switched models */}
                  {resp.fallbackFrom && resp.fallbackTo && (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-medium text-amber-800 dark:border-[#FFB300]/35 dark:bg-[#FFB300]/10 dark:text-[#FFC947]">
                      <Zap className="h-3 w-3 shrink-0" />
                      <span>
                        Fallback: {resp.fallbackFrom} → {resp.fallbackTo}
                      </span>
                    </div>
                  )}

                  {/* Response body */}
                  {resp.status === "streaming" && !resp.content ? (
                    <div className="space-y-2 py-1" aria-label="Generating response">
                      <div className="h-3 w-4/5 animate-pulse rounded bg-[#E2E8F0] dark:bg-[#1C2538]" />
                      <div className="h-3 w-3/5 animate-pulse rounded bg-[#E2E8F0] dark:bg-[#1C2538]" />
                      <div className="pt-1 text-[11px] text-[#64748B] dark:text-[#64748B]">
                        Waiting for first token…
                      </div>
                    </div>
                  ) : resp.content ? (
                    <MarkdownRenderer
                      content={resp.content}
                      isStreaming={isStreaming}
                      expanded={expanded}
                      onLivePreview={onLivePreview}
                    />
                  ) : null}

                  {/* Error notice */}
                  {resp.status === "error" && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 dark:border-red-500/30 dark:bg-red-500/[0.08]">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-red-800 dark:text-red-300">
                            {resp.errorCode === "MISSING_KEY" ? "API key missing" : "Request failed"}
                          </p>
                          <p className="mt-1 text-[12px] leading-relaxed text-red-900/80 dark:text-[#CBD5E1] break-words">
                            {resp.error || "Unable to generate a response."}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Turn action & timing row for earlier turns (or all turns when filtering pinned) */}
                  {showInlineFooter && <div className="pt-0.5">{renderActionBar(turn, resp, false)}</div>}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Pinned aligned card footer: Copy, Retry, Reply, Live/Preview, Star, PDF + timer */}
      {showPinnedFooter && lastTurn && lastResp && (
        <footer className="flex shrink-0 items-center justify-between gap-1 border-t border-[#ECF0F6] bg-[#F8FAFC] px-2 py-1.5 dark:border-[#1F283A] dark:bg-[#0F141F]">
          {renderActionBar(lastTurn, lastResp, true)}
        </footer>
      )}

      {/* Clean in-app Preview modal (for Markdown text replies without HTML/CSS/JS) */}
      {previewTurn && previewResp && (
        <div
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 backdrop-blur-[2px] dark:bg-black/75"
          onClick={() => setPreviewTurnId(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`${slot.title} response preview`}
        >
          <div
            className="animate-modal-pop flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl dark:border-[#2A354B] dark:bg-[#121826]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex shrink-0 items-center justify-between gap-3 border-b border-[#ECF0F6] bg-[#F8FAFC] px-4 py-3 dark:border-[#1F283A] dark:bg-[#0F141F] ${slot.accentTopBorderClass}`}>
              <div className="flex min-w-0 items-center gap-2.5">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${slot.accentDotClass}`} />
                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    {slot.title}
                  </div>
                  <div className="truncate font-mono text-[10.5px] text-[#64748B] dark:text-[#8492A8]">
                    {getShortModelLabel(slot.id, previewResp.modelId || selectedModel)}
                    {previewResp.durationMs !== undefined ? ` · ${formatDuration(previewResp.durationMs)}` : ""}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {previewLivePayload && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTurnId(null);
                      onLivePreview(previewLivePayload);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-medium text-[#0369A1] transition-all duration-200 ease-out hover:bg-sky-100 active:scale-95 dark:border-[#00C8FF]/30 dark:bg-[#00C8FF]/12 dark:text-[#4AD9FF] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Live preview</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyResponse(previewTurn.id, previewResp.content)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#334155] transition-all duration-200 ease-out hover:bg-[#F1F5F9] active:scale-95 dark:border-[#2A354B] dark:bg-[#161D2E] dark:text-[#CBD5E1] dark:hover:bg-[#1E273A] cursor-pointer"
                >
                  {copiedTurnId === previewTurn.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#0284C7] dark:text-[#00C8FF]" />
                      <span className="text-[#0284C7] dark:text-[#00C8FF]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(previewTurn, previewResp)}
                  disabled={exportingPdfTurnId === previewTurn.id}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B0E14] px-2.5 text-xs font-semibold text-white transition-all duration-200 ease-out hover:bg-[#1E293B] active:scale-95 disabled:opacity-50 dark:bg-[#F8FAFC] dark:text-[#0B0E14] dark:hover:bg-[#E2E8F0] cursor-pointer"
                >
                  {exportingPdfTurnId === previewTurn.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileDown className="h-3.5 w-3.5" />
                  )}
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTurnId(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition-all duration-200 ease-out hover:bg-[#E2E8F0]/70 hover:text-[#0F172A] active:scale-95 dark:text-[#94A3B8] dark:hover:bg-[#1A2233] dark:hover:text-[#F8FAFC] cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="smooth-scroll min-h-0 flex-1 overflow-y-auto px-5 py-5 space-y-4">
              <div className="rounded-2xl rounded-tr-sm bg-[#0B0E14] px-4 py-3 text-[13.5px] leading-relaxed text-white whitespace-pre-wrap break-words dark:border dark:border-[#2D3A52] dark:bg-[#1D2638]">
                {previewTurn.userText}
              </div>
              <MarkdownRenderer
                content={previewResp.content}
                isStreaming={false}
                expanded={true}
                onLivePreview={(payload) => {
                  setPreviewTurnId(null);
                  onLivePreview(payload);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
