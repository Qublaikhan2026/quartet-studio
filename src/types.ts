export type SlotId = "gemini" | "groq-gpt" | "groq-qwen" | "groq-llama";

export type ProviderKey = "gemini" | "groq";

export type ResponseStatus = "idle" | "streaming" | "done" | "error" | "aborted";

export interface ModelVariant {
  id: string;
  label: string;
  shortLabel: string;
  note: string;
}

export type ViewMode = "columns" | "two" | "grid" | "solo";

export interface SlotDefinition {
  id: SlotId;
  provider: ProviderKey;
  providerLabel: string;
  title: string;
  monogram: string;
  accentHex: string;
  accentTopBorderClass: string;
  accentSoftClass: string;
  accentTextClass: string;
  accentDotClass: string;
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
  pinned?: boolean;
  fallbackFrom?: string;
  fallbackTo?: string;
}

export type AttachmentKind = "code" | "text" | "pdf" | "doc";

export interface AttachedFile {
  id: string;
  name: string;
  sizeBytes: number;
  kind: AttachmentKind;
  content: string;
  truncated?: boolean;
  language?: string;
  pageCount?: number;
}

export interface PendingAttachment {
  id: string;
  name: string;
  sizeBytes: number;
  kind: AttachmentKind;
  status: "parsing" | "ready" | "error";
  content?: string;
  truncated?: boolean;
  language?: string;
  pageCount?: number;
  error?: string;
}

export interface Turn {
  id: string;
  userText: string;
  createdAt: number;
  attachedFiles?: AttachedFile[];
  responses: Record<SlotId, ModelResponse>;
  pinnedUser?: boolean;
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
  visibleSlots: Record<SlotId, boolean>;
  selectedModels: Record<SlotId, string>;
  systemPrompt: string;
  syncScroll: boolean;
  viewMode: ViewMode;
  soloSlot: SlotId | null;
}

export interface ProviderAvailability {
  gemini: boolean;
  groq: boolean;
}
