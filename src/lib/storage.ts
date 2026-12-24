import type { Conversation, StudioSettings } from "../types";
import { DEFAULT_SETTINGS, SLOT_ORDER } from "./models";

const CONVERSATIONS_KEY = "quartet_studio_conversations_v1";
const SETTINGS_KEY = "quartet_studio_settings_v1";
const ACTIVE_ID_KEY = "quartet_studio_active_id_v1";

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Conversation =>
        Boolean(item && typeof item.id === "string" && typeof item.title === "string" && Array.isArray(item.turns))
    );
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]) {
  try {
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations));
  } catch {
    // Ignore quota overflow silently
  }
}

export function loadSettings(): StudioSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<StudioSettings>;
    const enabledSlots = { ...DEFAULT_SETTINGS.enabledSlots };
    const selectedModels = { ...DEFAULT_SETTINGS.selectedModels };
    const retiredGroqIds = new Set(["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]);
    for (const id of SLOT_ORDER) {
      if (typeof parsed.enabledSlots?.[id] === "boolean") {
        enabledSlots[id] = parsed.enabledSlots[id];
      }
      if (typeof parsed.selectedModels?.[id] === "string" && parsed.selectedModels[id].trim()) {
        const candidate = parsed.selectedModels[id].trim();
        if (id === "groq-llama" && retiredGroqIds.has(candidate)) {
          selectedModels[id] = DEFAULT_SETTINGS.selectedModels["groq-llama"];
        } else {
          selectedModels[id] = candidate;
        }
      }
    }
    return {
      enabledSlots,
      selectedModels,
      systemPrompt: typeof parsed.systemPrompt === "string" ? parsed.systemPrompt : "",
      syncScroll: Boolean(parsed.syncScroll),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: StudioSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadActiveConversationId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function saveActiveConversationId(id: string | null) {
  try {
    if (id) localStorage.setItem(ACTIVE_ID_KEY, id);
    else localStorage.removeItem(ACTIVE_ID_KEY);
  } catch {
    // ignore
  }
}

export function generateId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function deriveTitleFromPrompt(prompt: string): string {
  const clean = prompt.replace(/\s+/g, " ").trim();
  if (!clean) return "Untitled chat";
  if (clean.length <= 44) return clean;
  return `${clean.slice(0, 42).trimEnd()}…`;
}

export function exportConversationsJson(conversations: Conversation[]): string {
  return JSON.stringify(
    {
      app: "Quartet Studio",
      version: 1,
      exportedAt: new Date().toISOString(),
      conversations,
    },
    null,
    2
  );
}

export function parseImportedConversations(rawJson: string): Conversation[] {
  const parsed = JSON.parse(rawJson) as { conversations?: unknown } | unknown[];
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.conversations)
      ? parsed.conversations
      : null;
  if (!list) {
    throw new Error("Invalid backup file. Expected a Quartet Studio JSON export.");
  }
  const valid: Conversation[] = [];
  for (const item of list) {
    if (
      item &&
      typeof item === "object" &&
      typeof (item as Conversation).id === "string" &&
      typeof (item as Conversation).title === "string" &&
      Array.isArray((item as Conversation).turns)
    ) {
      valid.push(item as Conversation);
    }
  }
  return valid;
}
