import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Maximize2,
  Minimize2,
  Power,
  RotateCcw,
  Square,
} from "lucide-react";
import type { ModelResponse, ModelVariant, SlotDefinition, SlotId, Turn } from "../types";
import { formatDuration, getShortModelLabel } from "../lib/models";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface ModelColumnProps {
  slot: SlotDefinition;
  selectedModel: string;
  variantOverrides?: ModelVariant[];
  enabled: boolean;
  providerReady: boolean | null;
  turns: Turn[];
  expanded: boolean;
  isAnyStreaming: boolean;
  onToggleEnabled: () => void;
  onSelectModel: (modelId: string) => void;
  onToggleExpand: () => void;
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
  providerReady,
  turns,
  expanded,
  onToggleEnabled,
  onSelectModel,
  onToggleExpand,
  onRetryTurn,
  onStopSlot,
  registerScrollRef,
  onScroll,
  onCopyToast,
}: ModelColumnProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [editingCustom, setEditingCustom] = useState(false);
  const [customDraft, setCustomDraft] = useState(selectedModel);

  const activeVariants =
    variantOverrides && variantOverrides.length > 0 ? variantOverrides : slot.variants;
  const isPreset = activeVariants.some((v) => v.id === selectedModel);
  const slotStreaming = turns.some((t) => t.responses[slot.id]?.status === "streaming");
  const lastTurn = turns[turns.length - 1];
  const lastContentLen = lastTurn?.responses[slot.id]?.content.length ?? 0;

  useEffect(() => {
    registerScrollRef(slot.id, scrollRef.current);
    return () => registerScrollRef(slot.id, null);
  }, [registerScrollRef, slot.id]);

  // Auto-follow streaming output only when user is already near the bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickToBottomRef.current) return;
    if (slotStreaming || lastContentLen > 0) {
      el.scrollTop = el.scrollHeight;
    }
  }, [turns.length, lastContentLen, slotStreaming]);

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

  const handleCustomSave = () => {
    const cleaned = customDraft.trim();
    if (cleaned) onSelectModel(cleaned);
    setEditingCustom(false);
  };

  return (
    <section
      className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-[#121216] transition-colors duration-150 ${
        slotStreaming
          ? "border-indigo-500/45"
          : enabled
            ? "border-[#242429]"
            : "border-[#1d1d22] opacity-65"
      }`}
      aria-label={`${slot.title} panel`}
    >
      {/* Column Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#202026] bg-[#101014] px-3 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-display text-[11px] font-semibold ${slot.accentSoftClass} ${slot.accentTextClass}`}
            aria-hidden="true"
          >
            {slot.monogram}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-display text-[13px] font-semibold text-zinc-100">
                {slot.title}
              </span>
              <span className="hidden text-[11px] text-zinc-500 sm:inline">·</span>
              <span className="hidden truncate text-[11px] text-zinc-500 sm:inline">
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
                  className="min-w-0 flex-1 rounded border border-indigo-500/60 bg-[#09090b] px-1.5 py-0.5 font-mono text-[10.5px] text-zinc-100 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300 hover:bg-indigo-500/30 cursor-pointer"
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
                className="mt-0.5 block w-full max-w-[190px] cursor-pointer truncate bg-transparent font-mono text-[11px] text-zinc-400 transition-colors hover:text-zinc-200 focus:outline-none"
              >
                {activeVariants.map((v) => (
                  <option key={v.id} value={v.id} className="bg-[#141418] text-zinc-100">
                    {v.shortLabel}
                  </option>
                ))}
                {!isPreset && (
                  <option value={CUSTOM_OPTION} className="bg-[#141418] text-zinc-100">
                    {getShortModelLabel(slot.id, selectedModel)}
                  </option>
                )}
                {slot.allowCustomModel && isPreset && (
                  <option value={CUSTOM_OPTION} className="bg-[#141418] text-zinc-400">
                    Custom model ID…
                  </option>
                )}
              </select>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {slotStreaming && (
            <button
              type="button"
              onClick={() => onStopSlot(slot.id)}
              title="Stop this model"
              aria-label={`Stop ${slot.title}`}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700/70 bg-[#1a1a22] text-zinc-200 transition-colors hover:border-red-500/50 hover:text-red-300 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleEnabled}
            title={enabled ? "Include in next prompt (click to mute)" : "Muted (click to enable)"}
            aria-label={enabled ? `Mute ${slot.title}` : `Enable ${slot.title}`}
            className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
              enabled
                ? "text-zinc-300 hover:bg-[#1b1b23] hover:text-white"
                : "text-zinc-600 hover:bg-[#1b1b23] hover:text-zinc-300"
            }`}
          >
            <Power className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            title={expanded ? "Restore 4-column view (Esc)" : "Expand panel"}
            aria-label={expanded ? `Restore ${slot.title}` : `Expand ${slot.title}`}
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-[#1b1b23] hover:text-zinc-100 cursor-pointer"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Column Body */}
      <div
        ref={scrollRef}
        onScroll={handleLocalScroll}
        className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3.5"
      >
        {turns.length === 0 ? (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center px-3 text-center">
            {providerReady === false ? (
              <div className="max-w-[260px] rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-3 text-left">
                <div className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Secret not configured</span>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-zinc-400">
                  Add <span className="font-mono text-zinc-200">{slot.envHint}</span> in{" "}
                  <span className="font-medium text-zinc-300">Settings &gt; Secrets</span> to
                  activate this column.
                </p>
              </div>
            ) : (
              <>
                <p className="text-xs font-medium text-zinc-400">
                  {getShortModelLabel(slot.id, selectedModel)}
                </p>
                <p className="mt-1 max-w-[220px] text-[11.5px] leading-relaxed text-zinc-600">
                  {enabled
                    ? "Ready to stream alongside the other models."
                    : "Muted for the next message."}
                </p>
              </>
            )}
          </div>
        ) : (
          <div className={`space-y-5 ${expanded ? "mx-auto max-w-3xl" : ""}`}>
            {turns.map((turn) => {
              const resp: ModelResponse | undefined = turn.responses[slot.id];
              if (!resp || resp.status === "idle") {
                return (
                  <div key={turn.id} className="space-y-2">
                    <div className="rounded-lg border border-[#222229] bg-[#18181e] px-3 py-2 text-[13px] leading-relaxed text-zinc-300">
                      {turn.userText}
                    </div>
                    <p className="text-xs text-zinc-500">Skipped (model was muted for this turn).</p>
                  </div>
                );
              }

              const showFooter =
                resp.status === "done" || resp.status === "aborted" || resp.status === "error";
              const isStreaming = resp.status === "streaming";

              return (
                <article key={turn.id} className="space-y-2.5 border-b border-[#1d1d23] pb-4 last:border-b-0 last:pb-0">
                  {/* User prompt anchor */}
                  <div className="rounded-lg border border-[#23232b] bg-[#18181f] px-3 py-2 text-[13px] leading-relaxed text-zinc-200 whitespace-pre-wrap break-words">
                    {turn.userText}
                  </div>

                  {/* Response body */}
                  {resp.status === "streaming" && !resp.content ? (
                    <div className="space-y-2 py-1" aria-label="Generating response">
                      <div className="h-3 w-4/5 animate-pulse rounded bg-[#1d1d25]" />
                      <div className="h-3 w-3/5 animate-pulse rounded bg-[#1d1d25]" />
                      <div className="flex items-center gap-1.5 pt-1 text-[11px] text-zinc-500">
                        <span>Waiting for first token…</span>
                      </div>
                    </div>
                  ) : resp.content ? (
                    <MarkdownRenderer
                      content={resp.content}
                      isStreaming={isStreaming}
                      expanded={expanded}
                    />
                  ) : null}

                  {/* Error notice */}
                  {resp.status === "error" && (
                    <div className="rounded-lg border border-red-500/25 bg-red-500/[0.06] px-3 py-2.5">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-red-300">
                            {resp.errorCode === "MISSING_KEY" ? "API key missing" : "Request failed"}
                          </p>
                          <p className="mt-1 text-[12px] leading-relaxed text-zinc-300/90 break-words">
                            {resp.error || "Unable to generate a response."}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Turn action & timing row */}
                  {showFooter && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        {resp.content && (
                          <button
                            type="button"
                            onClick={() => handleCopyResponse(turn.id, resp.content)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-zinc-500 transition-colors hover:bg-[#1c1c23] hover:text-zinc-200 cursor-pointer whitespace-nowrap"
                          >
                            {copiedTurnId === turn.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" />
                                <span className="text-emerald-400">Copied</span>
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
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-zinc-500 transition-colors hover:bg-[#1c1c23] hover:text-zinc-200 cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Retry</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-zinc-500 tabular-nums whitespace-nowrap">
                        {resp.status === "aborted" && <span>Stopped</span>}
                        {resp.ttftMs !== undefined && (
                          <>
                            <span>{formatDuration(resp.ttftMs)} first</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {resp.durationMs !== undefined && <span>{formatDuration(resp.durationMs)} total</span>}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
