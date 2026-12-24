import { useEffect, useState } from "react";
import { X } from "lucide-react";

interface SystemPromptPopoverProps {
  open: boolean;
  value: string;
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

export function SystemPromptPopover({ open, value, onClose, onSave }: SystemPromptPopoverProps) {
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-prompt-title"
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[#2a2a32] bg-[#121216] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 id="system-prompt-title" className="font-display text-base font-semibold text-zinc-100">
              Shared instructions
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Applied to all four models on every message in this chat.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-[#1e1e25] hover:text-zinc-100 cursor-pointer"
            aria-label="Close instructions dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={5}
          placeholder="Example: Answer clearly with short bullet points and clean TypeScript examples..."
          className="w-full resize-none rounded-lg border border-[#26262e] bg-[#0b0b0e] p-3 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/80 focus:outline-none"
        />

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-zinc-500">Presets:</span>
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setDraft(preset.text)}
              className="rounded-md border border-[#26262e] bg-[#18181f] px-2.5 py-1 text-xs font-medium text-zinc-300 transition-colors hover:border-[#373742] hover:text-zinc-100 cursor-pointer whitespace-nowrap"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#202027] pt-4">
          <button
            type="button"
            onClick={() => setDraft("")}
            className="text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-200 cursor-pointer"
          >
            Clear
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#26262e] px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-[#1c1c23] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft.trim());
                onClose();
              }}
              className="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-400 cursor-pointer"
            >
              Save instructions
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
