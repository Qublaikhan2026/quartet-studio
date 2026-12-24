export type SlotId = "gemini" | "groq-gpt" | "groq-qwen" | "groq-llama";

export type ProviderKey = "gemini" | "groq";

export type ResponseStatus = "idle" | "streaming" | "done" | "error" | "aborted";

export interface ModelVariant {
  id: string;
  label: string;
  shortLabel: string;
  note: string;
}

export interface SlotDefinition {
  id: SlotId;
  provider: ProviderKey;
  providerLabel: string;
  title: string;
  monogram: string;
  accentHex: string;
  accentSoftClass: string;
  accentTextClass: string;
  endpoint: string;
  defaultModel: string;
  variants: ModelVariant[];
  allowCustomModel?: boolean;
  envHint: string;
}

export interface ModelResponse {
  modelId: string;
  status: ResponseStatus;
  content: string;
  error?: string;
  errorCode?: string;
  durationMs?: number;
  ttftMs?: number;
}

export interface Turn {
  id: string;
  userText: string;
  createdAt: number;
  responses: Record<SlotId, ModelResponse>;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  systemPrompt: string;
  turns: Turn[];
}

export interface StudioSettings {
  enabledSlots: Record<SlotId, boolean>;
  selectedModels: Record<SlotId, string>;
  systemPrompt: string;
  syncScroll: boolean;
}

export interface ProviderAvailability {
  gemini: boolean;
  groq: boolean;
}
