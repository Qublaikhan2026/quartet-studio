import { useEffect, useState } from "react";
import { Check, Eye, EyeOff, X } from "lucide-react";
import type { SlotId } from "../types";
import { MODEL_SLOTS, SLOT_ORDER } from "../lib/models";

interface SystemPromptPopoverProps {
  open: boolean;
  value: string;
  visibleSlots: Record<SlotId, boolean>;
  onToggleVisibleSlot: (slotId: SlotId) => void;
  onClose: () => void;
  onSave: (nextPrompt: string) => void;
}

const PRESETS = [
  {
    label: "Concise & direct",
    text: "Be concise, structured, and direct. Skip fluff and lead with the answer.",
  },
  {
    label: "Senior engineer",
    text: "Answer like a pragmatic senior software engineer. Favor clean production-ready code, note edge cases briefly, and explain trade-offs.",
  },
  {
    label: "Roman Urdu friendly",
    text: "Respond naturally in the same language as the user (English, Urdu, or Roman Urdu). Keep explanations crisp and easy to read.",
  },
];

export function SystemPromptPopover({
  open,
  value,
  visibleSlots,
  onToggleVisibleSlot,
  onClose,
  onSave,
}: SystemPromptPopoverProps) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const visibleCount = SLOT_ORDER.filter((id) => visibleSlots[id]).length;

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px] dark:bg-black/75"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div
        className="animate-modal-pop max-h-[90dvh] w-full max-w-lg overflow-y-auto smooth-scroll rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-2xl dark:border-[#2A354B] dark:bg-[#121826]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="settings-modal-title"
              className="font-display text-base font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]"
            >
              Settings &amp; instructions
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#8492A8]">
              Choose which models appear on screen and set shared chat instructions.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-all duration-200 ease-out hover:bg-[#F1F5F9] hover:text-[#0F172A] active:scale-95 dark:text-[#94A3B8] dark:hover:bg-[#1A2233] dark:hover:text-[#F8FAFC] cursor-pointer"
            aria-label="Close settings dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Model visibility toggles */}
        <section className="mb-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#1F283A] dark:bg-[#0F141F]">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Visible models
            </h3>
            <span className="text-[11px] text-[#64748B] dark:text-[#64748B] tabular-nums">
              {visibleCount} of 4 shown · Hidden models skip prompts
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SLOT_ORDER.map((id) => {
              const slot = MODEL_SLOTS[id];
              const isVisible = visibleSlots[id];
              const isLastVisible = isVisible && visibleCount <= 1;

              return (
                <button
                  key={id}
                  type="button"
                  role="checkbox"
                  aria-checked={isVisible}
                  disabled={isLastVisible}
                  onClick={() => onToggleVisibleSlot(id)}
                  title={
                    isLastVisible
                      ? "Keep at least one model visible"
                      : isVisible
                        ? `Hide ${slot.title} and stop sending prompts to it`
                        : `Show ${slot.title}`
                  }
                  className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all duration-200 ease-out active:scale-[0.98] ${
                    isVisible
                      ? "border-[#CBD5E1] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(11,14,20,0.03)] hover:border-[#94A3B8] dark:border-[#2A354B] dark:bg-[#161D2E] dark:text-[#F8FAFC] dark:hover:border-[#3A4A68]"
                      : "border-[#E2E8F0] bg-[#F1F5F9]/70 text-[#64748B] hover:border-[#CBD5E1] hover:text-[#334155] dark:border-[#1A2233] dark:bg-[#0B0E14] dark:text-[#64748B] dark:hover:border-[#2A354B] dark:hover:text-[#CBD5E1]"
                  } ${isLastVisible ? "cursor-not-allowed opacity-80" : "cursor-pointer"}`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full transition-opacity duration-200 ${slot.accentDotClass} ${
                        isVisible ? "opacity-100" : "opacity-35"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold leading-tight">
                        {slot.title}
                      </div>
                      <div className="truncate text-[10.5px] text-[#64748B] dark:text-[#64748B]">
                        {slot.providerLabel}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isVisible ? (
                      <Eye className={`h-3.5 w-3.5 ${slot.accentTextClass}`} />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 opacity-60" />
                    )}
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border transition-all duration-200 ${
                        isVisible
                          ? "border-[#0B0E14] bg-[#0B0E14] text-white dark:border-[#F8FAFC] dark:bg-[#F8FAFC] dark:text-[#0B0E14]"
                          : "border-[#CBD5E1] bg-white dark:border-[#2E3A52] dark:bg-[#0F141F]"
                      }`}
                      aria-hidden="true"
                    >
                      {isVisible && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          {visibleCount <= 1 && (
            <p className="mt-2 text-[11px] text-[#64748B] dark:text-[#64748B]">
              At least one model must stay visible.
            </p>
          )}
        </section>

        {/* Shared system prompt section */}
        <div>
          <label
            htmlFor="shared-instructions-textarea"
            className="mb-1.5 block text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]"
          >
            Shared instructions
          </label>
          <textarea
            id="shared-instructions-textarea"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            placeholder="Example: Answer clearly with short bullet points and clean TypeScript examples..."
            className="w-full resize-none rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm leading-relaxed text-[#0F172A] placeholder:text-[#64748B] transition-all duration-200 ease-out focus:border-[#0284C7] focus:bg-white focus:outline-none dark:border-[#1F283A] dark:bg-[#0B0E14] dark:text-[#F8FAFC] dark:placeholder:text-[#64748B] dark:focus:border-[#00C8FF]"
          />

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] text-[#64748B] dark:text-[#8492A8]">Presets:</span>
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setDraft(preset.text)}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11.5px] font-medium text-[#334155] transition-all duration-200 ease-out hover:border-[#CBD5E1] hover:bg-[#F1F5F9] hover:text-[#0F172A] active:scale-95 dark:border-[#243045] dark:bg-[#161D2E] dark:text-[#CBD5E1] dark:hover:border-[#3A4A68] dark:hover:text-white cursor-pointer whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4 dark:border-[#1F283A]">
          <button
            type="button"
            onClick={() => setDraft("")}
            className="text-xs font-medium text-[#64748B] transition-all duration-200 ease-out hover:text-[#0F172A] active:scale-95 dark:text-[#8492A8] dark:hover:text-[#F8FAFC] cursor-pointer"
          >
            Clear instructions
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E2E8F0] px-3.5 py-1.5 text-xs font-medium text-[#334155] transition-all duration-200 ease-out hover:bg-[#F1F5F9] active:scale-95 dark:border-[#2A354B] dark:text-[#CBD5E1] dark:hover:bg-[#1A2233] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft.trim());
                onClose();
              }}
              className="rounded-lg bg-[#0B0E14] px-3.5 py-1.5 text-xs font-semibold text-white transition-all duration-200 ease-out hover:bg-[#1E293B] active:scale-95 dark:bg-[#F8FAFC] dark:text-[#0B0E14] dark:hover:bg-[#E2E8F0] cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
