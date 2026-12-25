import type { Conversation, StudioSettings } from "../types";
import { DEFAULT_SETTINGS, SLOT_ORDER } from "./models";

const CONVERSATIONS_KEY = "sochai_conversations_v1";
const SETTINGS_KEY = "sochai_settings_v1";
const ACTIVE_ID_KEY = "sochai_active_id_v1";
const DRAFT_KEY = "sochai_draft_v1";

const LEGACY_CONVERSATIONS_KEY = "quartet_studio_conversations_v1";
const LEGACY_SETTINGS_KEY = "quartet_studio_settings_v1";
const LEGACY_ACTIVE_ID_KEY = "quartet_studio_active_id_v1";

const BLANK_CHAT_SENTINEL = "__blank__";

function readWithLegacyFallback(primaryKey: string, legacyKey: string): string | null {
  try {
    const current = localStorage.getItem(primaryKey);
    if (current !== null) return current;
    const legacy = localStorage.getItem(legacyKey);
    if (legacy !== null) {
      localStorage.setItem(primaryKey, legacy);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadConversations(): Conversation[] {
  try {
    const raw = readWithLegacyFallback(CONVERSATIONS_KEY, LEGACY_CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Conversation =>
          Boolean(
            item &&
              typeof item.id === "string" &&
              typeof item.title === "string" &&
              Array.isArray(item.turns)
          )
      )
      .map((conv) => ({
        ...conv,
        turns: conv.turns.map((turn) => {
          let changed = false;
          const nextResponses = { ...turn.responses };
          for (const id of SLOT_ORDER) {
            const resp = nextResponses[id];
            if (resp && resp.status === "streaming") {
              changed = true;
              nextResponses[id] = {
                ...resp,
                status: resp.content ? "aborted" : "error",
                ...(resp.content ? {} : { error: "Interrupted by page reload." }),
              };
            }
          }
          return changed ? { ...turn, responses: nextResponses } : turn;
        }),
      }));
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
    const raw = readWithLegacyFallback(SETTINGS_KEY, LEGACY_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<StudioSettings>;
    const enabledSlots = { ...DEFAULT_SETTINGS.enabledSlots };
    const visibleSlots = { ...DEFAULT_SETTINGS.visibleSlots };
    const selectedModels = { ...DEFAULT_SETTINGS.selectedModels };
    const retiredGroqIds = new Set(["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]);
    for (const id of SLOT_ORDER) {
      if (typeof parsed.enabledSlots?.[id] === "boolean") {
        enabledSlots[id] = parsed.enabledSlots[id];
      }
      if (typeof parsed.visibleSlots?.[id] === "boolean") {
        visibleSlots[id] = parsed.visibleSlots[id];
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
    // Guarantee at least one model stays visible
    if (!SLOT_ORDER.some((id) => visibleSlots[id])) {
      visibleSlots.gemini = true;
    }
    const validViewMode =
      parsed.viewMode === "columns" ||
      parsed.viewMode === "two" ||
      parsed.viewMode === "grid" ||
      parsed.viewMode === "solo"
        ? parsed.viewMode
        : DEFAULT_SETTINGS.viewMode;
    const validSoloSlot =
      parsed.soloSlot && SLOT_ORDER.includes(parsed.soloSlot) ? parsed.soloSlot : null;
    return {
      enabledSlots,
      visibleSlots,
      selectedModels,
      systemPrompt: typeof parsed.systemPrompt === "string" ? parsed.systemPrompt : "",
      syncScroll: Boolean(parsed.syncScroll),
      viewMode: validViewMode,
      soloSlot: validSoloSlot,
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
  const stored = readWithLegacyFallback(ACTIVE_ID_KEY, LEGACY_ACTIVE_ID_KEY);
  if (stored === BLANK_CHAT_SENTINEL) return null;
  if (stored) return stored;
  // Fallback to most recently updated conversation if not explicitly cleared
  const list = loadConversations();
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  return sorted[0].id;
}

export function saveActiveConversationId(id: string | null) {
  try {
    if (id) localStorage.setItem(ACTIVE_ID_KEY, id);
    else localStorage.setItem(ACTIVE_ID_KEY, BLANK_CHAT_SENTINEL);
  } catch {
    // ignore
  }
}

export function loadPromptDraft(): string {
  try {
    return localStorage.getItem(DRAFT_KEY) ?? "";
  } catch {
    return "";
  }
}

export function savePromptDraft(draft: string) {
  try {
    if (draft) localStorage.setItem(DRAFT_KEY, draft);
    else localStorage.removeItem(DRAFT_KEY);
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
      app: "SochAI",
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
    throw new Error("Invalid backup file. Expected a SochAI JSON export.");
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
