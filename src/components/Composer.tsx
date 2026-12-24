import { useEffect, useRef } from "react";
import { ArrowUp, Link2, Square } from "lucide-react";

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStopAll: () => void;
  isStreaming: boolean;
  enabledCount: number;
  syncScroll: boolean;
  onToggleSyncScroll: () => void;
}

export function Composer({
  value,
  onChange,
  onSubmit,
  onStopAll,
  isStreaming,
  enabledCount,
  syncScroll,
  onToggleSyncScroll,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value]);

  const canSend = value.trim().length > 0 && enabledCount > 0 && !isStreaming;

  return (
    <div className="shrink-0 border-t border-[#202026] bg-[#0b0b0e] px-3 py-2.5 sm:px-4 sm:py-3">
      <div className="mx-auto max-w-4xl">
        <div className="rounded-xl border border-[#282830] bg-[#121217] transition-colors focus-within:border-[#3e3e4d]">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (canSend) onSubmit();
              }
            }}
            placeholder={
              enabledCount === 0
                ? "Enable at least one model column to send a prompt…"
                : "Ask all selected models side by side… (Shift+Enter for new line)"
            }
            aria-label="Prompt input"
            className="block max-h-[168px] w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-[14px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2.5">
            <div className="flex items-center gap-3 text-[11.5px] text-zinc-500">
              <span className="tabular-nums whitespace-nowrap">
                {enabledCount === 0
                  ? "No models selected"
                  : `Sending to ${enabledCount} ${enabledCount === 1 ? "model" : "models"}`}
              </span>
              <span className="hidden text-zinc-700 sm:inline" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={onToggleSyncScroll}
                className={`hidden items-center gap-1.5 rounded-md px-2 py-0.5 text-[11.5px] font-medium transition-colors sm:inline-flex cursor-pointer whitespace-nowrap ${
                  syncScroll
                    ? "bg-indigo-500/15 text-indigo-300"
                    : "text-zinc-500 hover:bg-[#1b1b23] hover:text-zinc-300"
                }`}
                aria-pressed={syncScroll}
              >
                <Link2 className="h-3 w-3" />
                <span>Sync scroll</span>
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopAll}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#1c1c24] px-3 py-1.5 text-xs font-medium text-zinc-100 transition-colors hover:border-red-500/50 hover:text-red-300 cursor-pointer whitespace-nowrap"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop all</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSubmit}
                  disabled={!canSend}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366f1] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#5558e6] disabled:cursor-not-allowed disabled:bg-[#22222a] disabled:text-zinc-500 cursor-pointer whitespace-nowrap"
                >
                  <span>Send</span>
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
