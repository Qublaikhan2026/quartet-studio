import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Monitor,
  Play,
  RotateCcw,
  Smartphone,
  X,
} from "lucide-react";
import { buildSrcDocFromSingleBlock, type LivePreviewPayload } from "../lib/codePreview";

interface LiveCodePreviewModalProps {
  payload: LivePreviewPayload | null;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

export function LiveCodePreviewModal({
  payload,
  onClose,
  onToast,
}: LiveCodePreviewModalProps) {
  const [code, setCode] = useState("");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [mobilePane, setMobilePane] = useState<"preview" | "code">("preview");
  const [splitPct, setSplitPct] = useState(44);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!payload) return;
    setCode(payload.code);
    setDevice("desktop");
    setMobilePane("preview");
    setReloadNonce((n) => n + 1);
  }, [payload]);

  useEffect(() => {
    if (!payload) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [payload, onClose]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.max(24, Math.min(72, pct)));
    };
    const onUp = () => {
      draggingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  const liveSrcDoc = useMemo(() => {
    if (!payload) return "";
    if (code === payload.code) return payload.srcDoc;
    return buildSrcDocFromSingleBlock(payload.language, code);
  }, [code, payload]);

  if (!payload) return null;

  const isModified = code !== payload.code;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = code;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    onToast?.("Code copied");
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-5 backdrop-blur-[2px] dark:bg-black/80"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Live code preview"
    >
      <div
        className="animate-modal-pop flex h-[90dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl dark:border-[#2A354B] dark:bg-[#121826]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#ECF0F6] bg-[#F8FAFC] px-3.5 py-2.5 dark:border-[#1F283A] dark:bg-[#0F141F]">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-[#0369A1] dark:border-[#00C8FF]/30 dark:bg-[#00C8FF]/12 dark:text-[#4AD9FF]">
              <Play className="h-3.5 w-3.5 fill-current" />
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                {payload.title}
              </div>
              <div className="truncate font-mono text-[10.5px] text-[#64748B] dark:text-[#8492A8]">
                Sandboxed live preview · {payload.language.toUpperCase()}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Mobile Pane Switch */}
            <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] p-0.5 md:hidden dark:border-[#1F283A] dark:bg-[#0B0E14]">
              <button
                type="button"
                onClick={() => setMobilePane("preview")}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-all duration-200 ease-out cursor-pointer ${
                  mobilePane === "preview"
                    ? "bg-white text-[#0F172A] shadow-xs dark:bg-[#1C2538] dark:text-[#F8FAFC]"
                    : "text-[#64748B] dark:text-[#94A3B8]"
                }`}
              >
                <Monitor className="h-3 w-3" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setMobilePane("code")}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-all duration-200 ease-out cursor-pointer ${
                  mobilePane === "code"
                    ? "bg-white text-[#0F172A] shadow-xs dark:bg-[#1C2538] dark:text-[#F8FAFC]"
                    : "text-[#64748B] dark:text-[#94A3B8]"
                }`}
              >
                <Code2 className="h-3 w-3" />
                <span>Code</span>
              </button>
            </div>

            {/* Desktop / Mobile preview viewport width toggle */}
            <div
              className="hidden items-center rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] p-0.5 sm:flex dark:border-[#1F283A] dark:bg-[#0B0E14]"
              role="group"
              aria-label="Preview viewport width"
            >
              <button
                type="button"
                onClick={() => setDevice("desktop")}
                aria-pressed={device === "desktop"}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium transition-all duration-200 ease-out active:scale-95 cursor-pointer whitespace-nowrap ${
                  device === "desktop"
                    ? "bg-white text-[#0F172A] shadow-xs dark:bg-[#1C2538] dark:text-[#F8FAFC]"
                    : "text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setDevice("mobile")}
                aria-pressed={device === "mobile"}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium transition-all duration-200 ease-out active:scale-95 cursor-pointer whitespace-nowrap ${
                  device === "mobile"
                    ? "bg-white text-[#0F172A] shadow-xs dark:bg-[#1C2538] dark:text-[#F8FAFC]"
                    : "text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Mobile</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              title="Re-run preview"
              aria-label="Re-run preview"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#334155] transition-all duration-200 ease-out hover:bg-[#F1F5F9] active:scale-95 dark:border-[#2A354B] dark:bg-[#161D2E] dark:text-[#CBD5E1] dark:hover:bg-[#1E273A] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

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
                  <span className="hidden sm:inline">Copy code</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition-all duration-200 ease-out hover:bg-[#E2E8F0]/70 hover:text-[#0F172A] active:scale-95 dark:text-[#94A3B8] dark:hover:bg-[#1A2233] dark:hover:text-[#F8FAFC] cursor-pointer"
              aria-label="Close live preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Resizable split body */}
        <div
          ref={containerRef}
          className="relative flex min-h-0 flex-1 flex-col md:flex-row"
        >
          {/* Code editor pane */}
          <div
            style={{ width: undefined }}
            className={`min-h-0 min-w-0 flex-col border-b border-[#E2E8F0] bg-[#0D111A] md:flex md:border-r md:border-b-0 dark:border-[#1F283A] ${
              mobilePane === "code" ? "flex flex-1" : "hidden md:flex"
            }`}
            data-split-pane="code"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[#1F283A] bg-[#141B29] px-3 py-1.5">
              <span className="font-mono text-[11px] font-medium text-[#94A3B8]">
                Editable source ({payload.language})
              </span>
              {isModified && (
                <button
                  type="button"
                  onClick={() => setCode(payload.code)}
                  className="text-[11px] font-medium text-[#4AD9FF] transition-opacity hover:opacity-80 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              aria-label="Editable preview code"
              className="smooth-scroll min-h-0 flex-1 resize-none bg-[#0D111A] p-3.5 font-mono text-[12.5px] leading-[1.6] text-[#E2E8F0] focus:outline-none"
            />
          </div>

          {/* Drag handle (desktop only) */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize code and preview panes"
            onPointerDown={(e) => {
              e.preventDefault();
              draggingRef.current = true;
              document.body.style.cursor = "col-resize";
              document.body.style.userSelect = "none";
            }}
            className="group relative hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-[#E2E8F0]/70 transition-colors hover:bg-[#0284C7]/60 md:flex dark:bg-[#1F283A] dark:hover:bg-[#00C8FF]/60"
          >
            <span className="h-8 w-0.5 rounded-full bg-[#94A3B8] transition-colors group-hover:bg-white dark:bg-[#4F5D75]" />
          </div>

          {/* Sandboxed live iframe preview pane */}
          <div
            className={`min-h-0 min-w-0 flex-1 items-center justify-center overflow-auto bg-[#E9EEF5] p-3 dark:bg-[#0B0E14] ${
              mobilePane === "preview" ? "flex" : "hidden md:flex"
            }`}
          >
            <div
              className={`h-full overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-lg transition-all duration-200 ease-out dark:border-[#2A354B] ${
                device === "mobile"
                  ? "w-full max-w-[390px] ring-4 ring-[#0F172A]/10 dark:ring-white/10"
                  : "w-full"
              }`}
            >
              <iframe
                key={reloadNonce}
                title="Live HTML preview"
                srcDoc={liveSrcDoc}
                sandbox="allow-scripts"
                className="h-full w-full border-0 bg-white"
              />
            </div>
          </div>

          {/* Apply dynamic split width on desktop using inline style via effect wrapper */}
          <style>{`
            @media (min-width: 768px) {
              [data-split-pane="code"] {
                width: ${splitPct}%;
                flex: 0 0 ${splitPct}%;
              }
            }
          `}</style>
        </div>
      </div>
    </div>
  );
}
