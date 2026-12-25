import type { SlotDefinition, SlotId, StudioSettings } from "../types";

export const SLOT_ORDER: SlotId[] = ["gemini", "groq-gpt", "groq-qwen", "groq-llama"];

export const MODEL_SLOTS: Record<SlotId, SlotDefinition> = {
  gemini: {
    id: "gemini",
    provider: "gemini",
    providerLabel: "Google Gemini",
    title: "Gemini",
    monogram: "G",
    accentHex: "#00c8ff",
    accentTopBorderClass: "border-t-[3px] border-t-[#0284C7] dark:border-t-[#00C8FF]",
    accentSoftClass:
      "bg-sky-50 border-sky-200/80 dark:bg-[#00C8FF]/12 dark:border-[#00C8FF]/30",
    accentTextClass: "text-[#0369A1] dark:text-[#4AD9FF]",
    accentDotClass: "bg-[#0284C7] dark:bg-[#00C8FF]",
    endpoint: "/api/chat/gemini",
    defaultModel: "gemini-3.5-flash-lite",
    envHint: "GEMINI_API_KEY",
    variants: [
      {
        id: "gemini-3.5-flash-lite",
        label: "Gemini 3.5 Flash Lite",
        shortLabel: "3.5 Flash Lite",
        note: "Fast free-tier Gemini",
      },
      {
        id: "gemini-helium",
        label: "Gemini Flash (Helium)",
        shortLabel: "Flash Helium",
        note: "Stronger reasoning flash",
      },
    ],
  },
  "groq-gpt": {
    id: "groq-gpt",
    provider: "groq",
    providerLabel: "Groq",
    title: "GPT-OSS 120B",
    monogram: "O",
    accentHex: "#00d65b",
    accentTopBorderClass: "border-t-[3px] border-t-[#059669] dark:border-t-[#00D65B]",
    accentSoftClass:
      "bg-emerald-50 border-emerald-200/80 dark:bg-[#00D65B]/12 dark:border-[#00D65B]/30",
    accentTextClass: "text-[#047857] dark:text-[#3EE884]",
    accentDotClass: "bg-[#059669] dark:bg-[#00D65B]",
    endpoint: "/api/chat/groq",
    defaultModel: "openai/gpt-oss-120b",
    envHint: "GROQ_API_KEY",
    variants: [
      {
        id: "openai/gpt-oss-120b",
        label: "GPT-OSS 120B",
        shortLabel: "120B MoE",
        note: "Flagship open-weight reasoning",
      },
      {
        id: "openai/gpt-oss-20b",
        label: "GPT-OSS 20B",
        shortLabel: "20B Fast",
        note: "Ultra-fast lighter variant",
      },
    ],
  },
  "groq-qwen": {
    id: "groq-qwen",
    provider: "groq",
    providerLabel: "Groq",
    title: "Qwen",
    monogram: "Q",
    accentHex: "#b94ce0",
    accentTopBorderClass: "border-t-[3px] border-t-[#9B27B0] dark:border-t-[#B94CE0]",
    accentSoftClass:
      "bg-purple-50 border-purple-200/80 dark:bg-[#B94CE0]/12 dark:border-[#B94CE0]/30",
    accentTextClass: "text-[#7E22CE] dark:text-[#D586F2]",
    accentDotClass: "bg-[#9B27B0] dark:bg-[#B94CE0]",
    endpoint: "/api/chat/groq",
    defaultModel: "qwen/qwen3.8-27b",
    envHint: "GROQ_API_KEY",
    allowCustomModel: true,
    variants: [
      {
        id: "qwen/qwen3.8-27b",
        label: "Qwen 3.8 27B",
        shortLabel: "Qwen 3.8 27B",
        note: "Multilingual & coding balance",
      },
      {
        id: "qwen/qwen3-32b",
        label: "Qwen 3 32B",
        shortLabel: "Qwen 3 32B",
        note: "Alternative Groq Qwen model",
      },
    ],
  },
  "groq-llama": {
    id: "groq-llama",
    provider: "groq",
    providerLabel: "Groq",
    title: "GPT-OSS 20B",
    monogram: "F",
    accentHex: "#ffb300",
    accentTopBorderClass: "border-t-[3px] border-t-[#D97706] dark:border-t-[#FFB300]",
    accentSoftClass:
      "bg-amber-50 border-amber-200/80 dark:bg-[#FFB300]/12 dark:border-[#FFB300]/30",
    accentTextClass: "text-[#B45309] dark:text-[#FFC947]",
    accentDotClass: "bg-[#D97706] dark:bg-[#FFB300]",
    endpoint: "/api/chat/groq",
    defaultModel: "openai/gpt-oss-20b",
    envHint: "GROQ_API_KEY",
    allowCustomModel: true,
    variants: [
      {
        id: "openai/gpt-oss-20b",
        label: "GPT-OSS 20B",
        shortLabel: "gpt-oss-20b",
        note: "Active ultra-fast Groq model (128K ctx)",
      },
      {
        id: "allam-2-7b",
        label: "Allam 2 7B",
        shortLabel: "allam-2-7b",
        note: "Active bilingual model on Groq (4K ctx)",
      },
    ],
  },
};

export const DEFAULT_SETTINGS: StudioSettings = {
  enabledSlots: {
    gemini: true,
    "groq-gpt": true,
    "groq-qwen": true,
    "groq-llama": true,
  },
  visibleSlots: {
    gemini: true,
    "groq-gpt": true,
    "groq-qwen": true,
    "groq-llama": true,
  },
  selectedModels: {
    gemini: MODEL_SLOTS.gemini.defaultModel,
    "groq-gpt": MODEL_SLOTS["groq-gpt"].defaultModel,
    "groq-qwen": MODEL_SLOTS["groq-qwen"].defaultModel,
    "groq-llama": MODEL_SLOTS["groq-llama"].defaultModel,
  },
  systemPrompt: "",
  syncScroll: false,
  viewMode: "columns",
  soloSlot: null,
};

export interface StarterPrompt {
  label: string;
  prompt: string;
}

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    label: "Compare code refactor",
    prompt:
      "Refactor this JavaScript pattern so it handles async errors cleanly with retries and exponential backoff, and explain the trade-offs concisely.",
  },
  {
    label: "Urdu + English nuance",
    prompt:
      "Write a crisp, natural 3-line product launch caption in both English and Roman Urdu for a developer productivity app. Avoid cheesy buzzwords.",
  },
  {
    label: "SQL optimization",
    prompt:
      "Write a PostgreSQL query to find the top 3 customers by monthly spend over the last 90 days, excluding refunded orders, and suggest the best index.",
  },
  {
    label: "Explain clearly",
    prompt:
      "Explain how Server-Sent Events (SSE) differ from WebSockets for AI token streaming in 5 concise bullet points with a quick recommendation.",
  },
];

export function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function getShortModelLabel(slotId: SlotId, modelId: string): string {
  const slot = MODEL_SLOTS[slotId];
  const match = slot.variants.find((v) => v.id === modelId);
  if (match) return match.shortLabel;
  const parts = modelId.split("/");
  return parts[parts.length - 1] || modelId;
}
