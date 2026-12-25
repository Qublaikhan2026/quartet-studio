import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Crown, LayoutGrid, Moon, PanelLeft, Plus, SlidersHorizontal, Star, Sun } from "lucide-react";
import type {
  AttachedFile,
  Conversation,
  ModelResponse,
  ModelVariant,
  PendingAttachment,
  ProviderAvailability,
  SlotId,
  StudioSettings,
  Turn,
  ViewMode,
} from "./types";
import { MODEL_SLOTS, SLOT_ORDER, getShortModelLabel } from "./lib/models";
import type { LivePreviewPayload } from "./lib/codePreview";
import {
  deriveTitleFromPrompt,
  exportConversationsJson,
  generateId,
  loadActiveConversationId,
  loadConversations,
  loadPromptDraft,
  loadSettings,
  parseImportedConversations,
  saveActiveConversationId,
  saveConversations,
  savePromptDraft,
  saveSettings,
} from "./lib/storage";
import { streamModelResponse, type StreamMessage } from "./lib/streamClient";
import {
  buildPromptWithAttachments,
  detectAttachmentKind,
  extractTextFromFile,
} from "./lib/fileParser";
import { Sidebar } from "./components/Sidebar";
import { ModelColumn } from "./components/ModelColumn";
import { Composer } from "./components/Composer";
import { SystemPromptPopover } from "./components/SystemPromptPopover";
import { AiJudgeModal } from "./components/AiJudgeModal";
import { LiveCodePreviewModal } from "./components/LiveCodePreviewModal";

const FALLBACK_CHAIN: Array<{
  provider: "groq" | "gemini";
  endpoint: string;
  modelId: string;
  shortLabel: string;
}> = [
  { provider: "groq", endpoint: "/api/chat/groq", modelId: "openai/gpt-oss-120b", shortLabel: "120B" },
  { provider: "groq", endpoint: "/api/chat/groq", modelId: "openai/gpt-oss-20b", shortLabel: "20B" },
  {
    provider: "gemini",
    endpoint: "/api/chat/gemini",
    modelId: "gemini-3.5-flash-lite",
    shortLabel: "Gemini 3.5 Flash Lite",
  },
];

function getCompactModelLabel(slotId: SlotId, modelId: string): string {
  if (modelId === "openai/gpt-oss-120b") return "120B";
  if (modelId === "openai/gpt-oss-20b") return "20B";
  if (modelId === "gemini-3.5-flash-lite") return "Gemini 3.5 Flash Lite";
  return getShortModelLabel(slotId, modelId);
}

function isRateLimitError(code: string | undefined, message: string): boolean {
  if (code === "RATE_LIMIT") return true;
  return /\b429\b|rate.?limit|quota|too many requests|tokens per minute/i.test(message);
}

function buildHistoryForSlot(turns: Turn[], slotId: SlotId, uptoTurnId?: string): StreamMessage[] {
  const history: StreamMessage[] = [];
  for (const turn of turns) {
    history.push({
      role: "user",
      content: buildPromptWithAttachments(turn.userText, turn.attachedFiles),
    });
    if (uptoTurnId && turn.id === uptoTurnId) {
      break;
    }
    const resp = turn.responses[slotId];
    if (resp && resp.content && (resp.status === "done" || resp.status === "aborted")) {
      history.push({ role: "assistant", content: resp.content });
    }
  }
  return history;
}

function createEmptyResponses(
  settings: StudioSettings,
  onlyEnabledAsStreaming: boolean,
  allowedSlots?: SlotId[]
): Record<SlotId, ModelResponse> {
  const result = {} as Record<SlotId, ModelResponse>;
  const allowedSet = allowedSlots ? new Set(allowedSlots) : null;
  for (const id of SLOT_ORDER) {
    const active =
      settings.visibleSlots[id] &&
      settings.enabledSlots[id] &&
      (!allowedSet || allowedSet.has(id));
    result[id] = {
      modelId: settings.selectedModels[id],
      status: onlyEnabledAsStreaming && active ? "streaming" : "idle",
      content: "",
    };
  }
  return result;
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(() => {
    const stored = loadActiveConversationId();
    const list = loadConversations();
    if (stored && list.some((c) => c.id === stored)) return stored;
    return null;
  });
  const [settings, setSettings] = useState<StudioSettings>(() => loadSettings());
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [expandedSlot, setExpandedSlot] = useState<SlotId | null>(() => {
    const s = loadSettings();
    return s.viewMode === "solo" ? s.soloSlot ?? "gemini" : null;
  });
  const [soloSlot, setSoloSlot] = useState<SlotId | null>(() => {
    const s = loadSettings();
    return s.viewMode === "solo" ? s.soloSlot ?? "gemini" : null;
  });
  const [mobileTab, setMobileTab] = useState<SlotId>("gemini");
  const [promptInput, setPromptInput] = useState<string>(() => loadPromptDraft());
  const [previousDraft, setPreviousDraft] = useState<string | null>(null);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [promptModalOpen, setPromptModalOpen] = useState(false);
  const [providers, setProviders] = useState<ProviderAvailability | null>(null);
  const [liveGroqVariants, setLiveGroqVariants] = useState<ModelVariant[] | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);
  const [editingHeaderTitle, setEditingHeaderTitle] = useState(false);
  const [headerTitleDraft, setHeaderTitleDraft] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("sochai_theme_v1") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  const [replyTargetSlot, setReplyTargetSlot] = useState<SlotId | null>(null);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [livePreview, setLivePreview] = useState<LivePreviewPayload | null>(null);
  const [judgeOpen, setJudgeOpen] = useState(false);
  const [judgeContent, setJudgeContent] = useState("");
  const [judgeError, setJudgeError] = useState<string | null>(null);
  const [isJudging, setIsJudging] = useState(false);
  const [judgeCandidates, setJudgeCandidates] = useState<string[]>([]);
  const [judgePrompt, setJudgePrompt] = useState("");

  const abortRefs = useRef<Partial<Record<SlotId, AbortController>>>({});
  const enhanceAbortRef = useRef<AbortController | null>(null);
  const judgeAbortRef = useRef<AbortController | null>(null);
  const providersRef = useRef<ProviderAvailability | null>(null);
  const preSoloEnabledRef = useRef<Record<SlotId, boolean> | null>(null);
  const scrollRefs = useRef<Partial<Record<SlotId, HTMLDivElement | null>>>({});
  const syncLockRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleMobileTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    const t = e.touches[0];
    if (!t) return;
    // Ignore swipes starting inside horizontally scrollable code blocks or tables
    const target = e.target as HTMLElement | null;
    if (target?.closest("pre, table, input, textarea, select")) {
      touchStartRef.current = null;
      return;
    }
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }, []);

  const visibleSlotList = useMemo(() => {
    const list = SLOT_ORDER.filter((id) => settings.visibleSlots[id]);
    return list.length > 0 ? list : [SLOT_ORDER[0]];
  }, [settings.visibleSlots]);

  const [twoModePair, setTwoModePair] = useState<SlotId[]>(() => {
    const s = loadSettings();
    const visible = SLOT_ORDER.filter((id) => s.visibleSlots[id]);
    return visible.slice(0, 2);
  });

  // Keep twoModePair strictly valid against currently visible slots
  const activeTwoSlots = useMemo(() => {
    const valid = twoModePair.filter((id) => settings.visibleSlots[id]);
    for (const id of visibleSlotList) {
      if (valid.length >= 2) break;
      if (!valid.includes(id)) valid.push(id);
    }
    return valid.slice(0, 2);
  }, [twoModePair, settings.visibleSlots, visibleSlotList]);

  const effectiveMobileTab = settings.visibleSlots[mobileTab] ? mobileTab : visibleSlotList[0];

  const handleMobileTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || expandedSlot || soloSlot) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const curIdx = visibleSlotList.indexOf(effectiveMobileTab);
      if (dx < 0 && curIdx < visibleSlotList.length - 1) {
        setMobileTab(visibleSlotList[curIdx + 1]);
      } else if (dx > 0 && curIdx > 0) {
        setMobileTab(visibleSlotList[curIdx - 1]);
      }
    },
    [effectiveMobileTab, expandedSlot, soloSlot, visibleSlotList]
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  const currentTurns = activeConversation?.turns ?? [];
  const activeSystemPrompt = activeConversation?.systemPrompt ?? settings.systemPrompt;

  const isStreaming = useMemo(
    () =>
      currentTurns.some((t) =>
        SLOT_ORDER.some((id) => t.responses[id]?.status === "streaming")
      ),
    [currentTurns]
  );

  const effectiveReplyTarget =
    replyTargetSlot && settings.visibleSlots[replyTargetSlot] ? replyTargetSlot : null;

  const targetSendSlots = useMemo(() => {
    if (effectiveReplyTarget) return [effectiveReplyTarget];
    if (expandedSlot) return [expandedSlot];
    if (settings.viewMode === "two") {
      return activeTwoSlots.filter((id) => settings.visibleSlots[id] && settings.enabledSlots[id]);
    }
    return visibleSlotList.filter((id) => settings.enabledSlots[id]);
  }, [
    activeTwoSlots,
    effectiveReplyTarget,
    expandedSlot,
    settings.enabledSlots,
    settings.viewMode,
    settings.visibleSlots,
    visibleSlotList,
  ]);

  const enabledCount = targetSendSlots.length;

  const pinnedCount = useMemo(() => {
    let count = 0;
    for (const turn of currentTurns) {
      if (turn.pinnedUser) count += 1;
      for (const id of visibleSlotList) {
        if (turn.responses[id]?.pinned) count += 1;
      }
    }
    return count;
  }, [currentTurns, visibleSlotList]);

  const latestFinishedTurn = useMemo(() => {
    for (let i = currentTurns.length - 1; i >= 0; i -= 1) {
      const turn = currentTurns[i];
      const hasDone = visibleSlotList.some((id) => {
        const resp = turn.responses[id];
        return resp && resp.status === "done" && resp.content.trim().length > 0;
      });
      if (hasDone) return turn;
    }
    return null;
  }, [currentTurns, visibleSlotList]);

  const canRunJudge = !isStreaming && latestFinishedTurn !== null;

  const composerReplyTarget = useMemo(() => {
    if (!effectiveReplyTarget) return null;
    const slot = MODEL_SLOTS[effectiveReplyTarget];
    const label =
      effectiveReplyTarget === "groq-qwen"
        ? getShortModelLabel(effectiveReplyTarget, settings.selectedModels[effectiveReplyTarget])
        : slot.title;
    return {
      label,
      accentDotClass: slot.accentDotClass,
      accentSoftClass: slot.accentSoftClass,
      accentTextClass: slot.accentTextClass,
    };
  }, [effectiveReplyTarget, settings.selectedModels]);

  const readyModelCount = useMemo(() => {
    if (!providers) return visibleSlotList.length;
    return visibleSlotList.filter((id) => providers[MODEL_SLOTS[id].provider]).length;
  }, [providers, visibleSlotList]);

  useEffect(() => {
    providersRef.current = providers;
  }, [providers]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("sochai_theme_v1", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // Persist state to localStorage
  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveActiveConversationId(activeId);
  }, [activeId]);

  useEffect(() => {
    savePromptDraft(promptInput);
  }, [promptInput]);

  // Fetch server-side provider availability flags (never returns keys)
  useEffect(() => {
    let cancelled = false;
    fetch("/api/providers")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setProviders(data as ProviderAvailability);
      })
      .catch(() => {
        // Ignore network failure gracefully
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch live available Groq models for column 4 (excluding columns 2 & 3 default IDs)
  useEffect(() => {
    if (!providers?.groq) return;
    let cancelled = false;
    fetch("/api/models/groq")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { models?: Array<{ id: string; ownedBy?: string; contextWindow?: number }> } | null) => {
        if (cancelled || !data?.models?.length) return;
        const reserved = new Set([
          MODEL_SLOTS["groq-gpt"].defaultModel,
          MODEL_SLOTS["groq-qwen"].defaultModel,
        ]);
        const filtered = data.models.filter((m) => !reserved.has(m.id));
        const pool = filtered.length > 0 ? filtered : data.models;
        const variants: ModelVariant[] = pool.map((m) => {
          const short = m.id.split("/").pop() || m.id;
          return {
            id: m.id,
            label: m.id,
            shortLabel: short,
            note: m.contextWindow
              ? `${m.ownedBy || "Groq"} · ${Math.round(m.contextWindow / 1024)}K ctx`
              : m.ownedBy || "Groq",
          };
        });
        setLiveGroqVariants(variants);

        // If column 4 currently holds a model that is not live anymore, switch to first active model
        setSettings((prev) => {
          const current = prev.selectedModels["groq-llama"];
          if (data.models!.some((m) => m.id === current)) return prev;
          return {
            ...prev,
            selectedModels: { ...prev.selectedModels, "groq-llama": pool[0].id },
          };
        });
      })
      .catch(() => {
        // Keep static fallback variants gracefully
      });
    return () => {
      cancelled = true;
    };
  }, [providers?.groq]);

  // Global keyboard shortcuts: Esc restores expanded panel (and exits solo), Cmd/Ctrl+K starts new chat
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        (expandedSlot || soloSlot) &&
        !promptModalOpen &&
        !livePreview &&
        !judgeOpen
      ) {
        if (soloSlot) {
          const restored = preSoloEnabledRef.current ?? {
            gemini: true,
            "groq-gpt": true,
            "groq-qwen": true,
            "groq-llama": true,
          };
          setSettings((prev) => ({
            ...prev,
            enabledSlots: restored,
            viewMode: prev.viewMode === "solo" ? "columns" : prev.viewMode,
            soloSlot: null,
          }));
          preSoloEnabledRef.current = null;
          setSoloSlot(null);
        }
        setExpandedSlot(null);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const abortAllActive = useCallback(() => {
    for (const id of SLOT_ORDER) {
      const ctrl = abortRefs.current[id];
      if (ctrl) {
        ctrl.abort();
        delete abortRefs.current[id];
      }
    }
  }, []);

  const stopSingleSlot = useCallback((slotId: SlotId) => {
    const ctrl = abortRefs.current[slotId];
    if (ctrl) {
      ctrl.abort();
      delete abortRefs.current[slotId];
    }
  }, []);

  const updateSlotResponse = useCallback(
    (
      convId: string,
      turnId: string,
      slotId: SlotId,
      updater: (prev: ModelResponse) => ModelResponse
    ) => {
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== convId) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            turns: conv.turns.map((turn) => {
              if (turn.id !== turnId) return turn;
              const existing = turn.responses[slotId];
              return {
                ...turn,
                responses: {
                  ...turn.responses,
                  [slotId]: updater(existing),
                },
              };
            }),
          };
        })
      );
    },
    []
  );

  const launchSlotStream = useCallback(
    ({
      convId,
      turnId,
      slotId,
      modelId,
      endpointOverride,
      systemPrompt,
      messages,
      triedModels,
      originalFallbackFrom,
    }: {
      convId: string;
      turnId: string;
      slotId: SlotId;
      modelId: string;
      endpointOverride?: string;
      systemPrompt: string;
      messages: StreamMessage[];
      triedModels?: Set<string>;
      originalFallbackFrom?: string;
    }) => {
      // Abort any existing stream on the same slot
      abortRefs.current[slotId]?.abort();
      const controller = new AbortController();
      abortRefs.current[slotId] = controller;

      const slot = MODEL_SLOTS[slotId];
      const tried = new Set(triedModels);
      tried.add(modelId);

      void streamModelResponse({
        endpoint: endpointOverride ?? slot.endpoint,
        model: modelId,
        systemPrompt,
        messages,
        signal: controller.signal,
        callbacks: {
          onFirstToken: (ttftMs) => {
            updateSlotResponse(convId, turnId, slotId, (prev) => ({ ...prev, ttftMs }));
          },
          onDelta: (chunk) => {
            updateSlotResponse(convId, turnId, slotId, (prev) => ({
              ...prev,
              status: "streaming",
              content: prev.content + chunk,
            }));
          },
          onDone: (durationMs, ttftMs) => {
            if (abortRefs.current[slotId] === controller) delete abortRefs.current[slotId];
            updateSlotResponse(convId, turnId, slotId, (prev) => ({
              ...prev,
              status: "done",
              durationMs,
              ttftMs: ttftMs ?? prev.ttftMs,
            }));
          },
          onError: (message, code, durationMs) => {
            if (abortRefs.current[slotId] === controller) delete abortRefs.current[slotId];

            const isGroqChain = slot.provider === "groq" || Boolean(originalFallbackFrom);
            if (isGroqChain && isRateLimitError(code, message)) {
              const avail = providersRef.current;
              const next = FALLBACK_CHAIN.find(
                (candidate) =>
                  !tried.has(candidate.modelId) &&
                  (avail ? avail[candidate.provider] !== false : true)
              );
              if (next) {
                const firstFrom = originalFallbackFrom ?? getCompactModelLabel(slotId, modelId);
                const stepFrom = getCompactModelLabel(slotId, modelId);
                showToast(`${stepFrom} limit hit → switched to ${next.shortLabel}`);
                updateSlotResponse(convId, turnId, slotId, (prev) => ({
                  ...prev,
                  modelId: next.modelId,
                  status: "streaming",
                  content: "",
                  error: undefined,
                  errorCode: undefined,
                  durationMs: undefined,
                  ttftMs: undefined,
                  fallbackFrom: firstFrom,
                  fallbackTo: next.shortLabel,
                }));
                launchSlotStream({
                  convId,
                  turnId,
                  slotId,
                  modelId: next.modelId,
                  endpointOverride: next.endpoint,
                  systemPrompt,
                  messages,
                  triedModels: tried,
                  originalFallbackFrom: firstFrom,
                });
                return;
              }
            }

            updateSlotResponse(convId, turnId, slotId, (prev) => ({
              ...prev,
              status: "error",
              error: message,
              errorCode: code,
              durationMs,
            }));
          },
          onAbort: (durationMs) => {
            if (abortRefs.current[slotId] === controller) delete abortRefs.current[slotId];
            updateSlotResponse(convId, turnId, slotId, (prev) => ({
              ...prev,
              status: "aborted",
              durationMs,
            }));
          },
        },
      });
    },
    [showToast, updateSlotResponse]
  );

  const handleAddFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      for (const file of files) {
        const tempId = generateId("file");
        const pending: PendingAttachment = {
          id: tempId,
          name: file.name,
          sizeBytes: file.size,
          kind: detectAttachmentKind(file.name),
          status: "parsing",
        };
        setAttachments((prev) => [...prev, pending]);

        try {
          const parsed = await extractTextFromFile(file);
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === tempId
                ? {
                    ...item,
                    status: "ready",
                    content: parsed.content,
                    truncated: parsed.truncated,
                    language: parsed.language,
                    pageCount: parsed.pageCount,
                  }
                : item
            )
          );
          if (parsed.truncated) {
            showToast(`${file.name} truncated to 40,000 chars`);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Could not read file.";
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === tempId ? { ...item, status: "error", error: msg } : item
            )
          );
          showToast(msg);
        }
      }
    },
    [showToast]
  );

  const handleRemoveAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleSendPrompt = useCallback(
    (overrideText?: string) => {
      const rawText = (overrideText ?? promptInput).trim();
      const readyFiles: AttachedFile[] = attachments
        .filter((a) => a.status === "ready" && typeof a.content === "string")
        .map((a) => ({
          id: a.id,
          name: a.name,
          sizeBytes: a.sizeBytes,
          kind: a.kind,
          content: a.content!,
          truncated: a.truncated,
          language: a.language,
          pageCount: a.pageCount,
        }));

      const hasParsing = attachments.some((a) => a.status === "parsing");
      if ((!rawText && readyFiles.length === 0) || enabledCount === 0 || isStreaming || hasParsing) {
        return;
      }

      const displayText = rawText || `Analyze ${readyFiles.map((f) => f.name).join(", ")}`;
      const now = Date.now();
      const turnId = generateId("turn");
      const newTurn: Turn = {
        id: turnId,
        userText: displayText,
        createdAt: now,
        ...(readyFiles.length > 0 ? { attachedFiles: readyFiles } : {}),
        responses: createEmptyResponses(settings, true, targetSendSlots),
      };

      let targetConvId = activeConversation?.id ?? null;
      let priorTurns: Turn[] = [];
      let systemPrompt = activeSystemPrompt;

      if (targetConvId && activeConversation) {
        priorTurns = activeConversation.turns;
        systemPrompt = activeConversation.systemPrompt;
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  updatedAt: now,
                  title: c.turns.length === 0 ? deriveTitleFromPrompt(displayText) : c.title,
                  turns: [...c.turns, newTurn],
                }
              : c
          )
        );
      } else {
        targetConvId = generateId("chat");
        const created: Conversation = {
          id: targetConvId,
          title: deriveTitleFromPrompt(displayText),
          createdAt: now,
          updatedAt: now,
          systemPrompt: settings.systemPrompt,
          turns: [newTurn],
        };
        setConversations((prev) => [created, ...prev]);
        setActiveId(targetConvId);
      }

      setPromptInput("");
      setPreviousDraft(null);
      setAttachments([]);

      const allTurnsWithNew = [...priorTurns, newTurn];
      for (const slotId of targetSendSlots) {
        const messages = buildHistoryForSlot(allTurnsWithNew, slotId, turnId);
        launchSlotStream({
          convId: targetConvId,
          turnId,
          slotId,
          modelId: settings.selectedModels[slotId],
          systemPrompt,
          messages,
        });
      }
    },
    [
      activeConversation,
      activeSystemPrompt,
      attachments,
      enabledCount,
      isStreaming,
      launchSlotStream,
      promptInput,
      settings,
      targetSendSlots,
    ]
  );

  const handleRetryTurn = useCallback(
    (turnId: string, slotId: SlotId) => {
      if (!activeConversation) return;
      const modelId = settings.selectedModels[slotId];
      const messages = buildHistoryForSlot(activeConversation.turns, slotId, turnId);

      updateSlotResponse(activeConversation.id, turnId, slotId, (prev) => ({
        modelId,
        status: "streaming",
        content: "",
        ...(prev.pinned ? { pinned: true } : {}),
      }));

      launchSlotStream({
        convId: activeConversation.id,
        turnId,
        slotId,
        modelId,
        systemPrompt: activeConversation.systemPrompt,
        messages,
      });
    },
    [activeConversation, launchSlotStream, settings.selectedModels, updateSlotResponse]
  );

  const handleReplyOnly = useCallback(
    (slotId: SlotId) => {
      setReplyTargetSlot((cur) => {
        const next = cur === slotId ? null : slotId;
        if (next) {
          showToast(`Replying only to ${MODEL_SLOTS[next].title}`);
          setMobileTab(next);
          window.requestAnimationFrame(() => {
            document
              .querySelector<HTMLTextAreaElement>(
                "textarea:not([aria-label='Editable preview code'])"
              )
              ?.focus();
          });
        } else {
          showToast("Sending to all active models");
        }
        return next;
      });
    },
    [showToast]
  );

  const handleTogglePinUser = useCallback(
    (turnId: string) => {
      if (!activeId) return;
      let nextPinned = false;
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== activeId) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            turns: conv.turns.map((turn) => {
              if (turn.id !== turnId) return turn;
              nextPinned = !turn.pinnedUser;
              return { ...turn, pinnedUser: nextPinned };
            }),
          };
        })
      );
      showToast(nextPinned ? "Prompt pinned" : "Prompt unpinned");
    },
    [activeId, showToast]
  );

  const handleTogglePinResponse = useCallback(
    (turnId: string, slotId: SlotId) => {
      if (!activeId) return;
      let nextPinned = false;
      updateSlotResponse(activeId, turnId, slotId, (prev) => {
        nextPinned = !prev.pinned;
        return { ...prev, pinned: nextPinned };
      });
      showToast(nextPinned ? "Reply pinned" : "Reply unpinned");
    },
    [activeId, showToast, updateSlotResponse]
  );

  const handleRunAiJudge = useCallback(() => {
    if (!latestFinishedTurn || isStreaming) {
      showToast("Wait for active models to finish replying");
      return;
    }

    const candidates = visibleSlotList
      .map((id) => {
        const resp = latestFinishedTurn.responses[id];
        if (!resp || resp.status !== "done" || !resp.content.trim()) return null;
        const modelLabel = getShortModelLabel(id, resp.modelId || settings.selectedModels[id]);
        const title = MODEL_SLOTS[id].title;
        const fullLabel = resp.fallbackTo
          ? `${title} (fallback: ${resp.fallbackTo})`
          : `${title} (${modelLabel})`;
        return {
          label: fullLabel,
          content: resp.content.trim(),
        };
      })
      .filter((c): c is { label: string; content: string } => c !== null);

    if (candidates.length === 0) {
      showToast("No completed replies to judge yet");
      return;
    }

    judgeAbortRef.current?.abort();
    const controller = new AbortController();
    judgeAbortRef.current = controller;

    setJudgeOpen(true);
    setJudgeContent("");
    setJudgeError(null);
    setIsJudging(true);
    setJudgeCandidates(candidates.map((c) => c.label));
    setJudgePrompt(latestFinishedTurn.userText);

    const sections = candidates
      .map((c, idx) => `### Candidate ${idx + 1}: ${c.label}\n${c.content}`)
      .join("\n\n---\n\n");

    const evalMessage = `User Prompt:\n${latestFinishedTurn.userText}\n\nCandidate Model Replies:\n\n${sections}\n\nEvaluate all replies above and produce the best combined final answer.`;

    void streamModelResponse({
      endpoint: "/api/chat/gemini",
      model: settings.selectedModels.gemini || MODEL_SLOTS.gemini.defaultModel,
      systemPrompt:
        "You are an impartial, expert AI Judge inside SochAI. Given a user prompt and candidate answers from multiple AI models, do two things concisely in Markdown:\n1. Start with a short **Verdict** section naming which model performed best and why (1-3 tight bullets comparing key strengths or flaws across candidates).\n2. Follow with **Best Combined Answer** — a single, crisp, accurate, fully self-contained final response that merges the best ideas, code, and nuance from all replies while fixing any errors or omissions.",
      messages: [{ role: "user", content: evalMessage }],
      signal: controller.signal,
      callbacks: {
        onDelta: (chunk) => {
          setJudgeContent((prev) => prev + chunk);
        },
        onDone: () => {
          if (judgeAbortRef.current === controller) judgeAbortRef.current = null;
          setIsJudging(false);
        },
        onError: (msg) => {
          if (judgeAbortRef.current === controller) judgeAbortRef.current = null;
          setIsJudging(false);
          setJudgeError(msg || "AI Judge could not evaluate the replies.");
        },
        onAbort: () => {
          if (judgeAbortRef.current === controller) judgeAbortRef.current = null;
          setIsJudging(false);
        },
      },
    });
  }, [isStreaming, latestFinishedTurn, settings.selectedModels, showToast, visibleSlotList]);

  const handleNewChat = useCallback(() => {
    abortAllActive();
    judgeAbortRef.current?.abort();
    setJudgeOpen(false);
    setActiveId(null);
    setPromptInput("");
    setPreviousDraft(null);
    setAttachments([]);
    setReplyTargetSlot(null);
    setPinnedOnly(false);
  }, [abortAllActive]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      if (id === activeId) return;
      abortAllActive();
      judgeAbortRef.current?.abort();
      setJudgeOpen(false);
      setActiveId(id);
      setReplyTargetSlot(null);
      setPinnedOnly(false);
    },
    [abortAllActive, activeId]
  );

  const handleRenameConversation = useCallback((id: string, nextTitle: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: nextTitle, updatedAt: Date.now() } : c))
    );
  }, []);

  const handleDeleteConversation = useCallback(
    (id: string) => {
      if (id === activeId) {
        abortAllActive();
        setActiveId(null);
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      showToast("Chat deleted");
    },
    [abortAllActive, activeId, showToast]
  );

  const handleSaveSystemPrompt = useCallback(
    (nextPrompt: string) => {
      setSettings((prev) => ({ ...prev, systemPrompt: nextPrompt }));
      if (activeId) {
        setConversations((prev) =>
          prev.map((c) => (c.id === activeId ? { ...c, systemPrompt: nextPrompt } : c))
        );
      }
      showToast("Shared instructions saved");
    },
    [activeId, showToast]
  );

  const handleEnhancePrompt = useCallback(() => {
    const draft = promptInput.trim();
    if (!draft || isStreaming || isEnhancing) return;

    enhanceAbortRef.current?.abort();
    const controller = new AbortController();
    enhanceAbortRef.current = controller;

    const originalDraft = promptInput;
    let enhancedText = "";
    setIsEnhancing(true);

    void streamModelResponse({
      endpoint: "/api/chat/gemini",
      model: settings.selectedModels.gemini || MODEL_SLOTS.gemini.defaultModel,
      systemPrompt:
        "You are an expert prompt editor. Rewrite the user's draft prompt into clear, natural, well-structured English. Fix spelling, grammar, and clarity issues (translate Roman Urdu/Hinglish/other phrasing into crisp English while preserving exact intent, technical terms, constraints, and questions). Return ONLY the final improved prompt text with no preamble, no explanation, and no surrounding quotation marks.",
      messages: [{ role: "user", content: draft }],
      signal: controller.signal,
      callbacks: {
        onDelta: (chunk) => {
          enhancedText += chunk;
        },
        onDone: () => {
          if (enhanceAbortRef.current === controller) enhanceAbortRef.current = null;
          setIsEnhancing(false);
          const cleaned = enhancedText.trim().replace(/^["']|["']$/g, "");
          if (cleaned) {
            setPreviousDraft(originalDraft);
            setPromptInput(cleaned);
            showToast("Prompt enhanced in English");
          } else {
            showToast("Could not enhance prompt");
          }
        },
        onError: (msg) => {
          if (enhanceAbortRef.current === controller) enhanceAbortRef.current = null;
          setIsEnhancing(false);
          showToast(msg || "Could not enhance prompt");
        },
        onAbort: () => {
          if (enhanceAbortRef.current === controller) enhanceAbortRef.current = null;
          setIsEnhancing(false);
        },
      },
    });
  }, [isEnhancing, isStreaming, promptInput, settings.selectedModels.gemini, showToast]);

  const handleUndoEnhance = useCallback(() => {
    if (previousDraft === null) return;
    setPromptInput(previousDraft);
    setPreviousDraft(null);
    showToast("Original draft restored");
  }, [previousDraft, showToast]);

  const handleToggleVisibleSlot = useCallback(
    (slotId: SlotId) => {
      const currentlyVisible = settings.visibleSlots[slotId];
      const currentCount = SLOT_ORDER.filter((id) => settings.visibleSlots[id]).length;
      if (currentlyVisible && currentCount <= 1) {
        showToast("Keep at least one model visible");
        return;
      }
      const nextVisible = { ...settings.visibleSlots, [slotId]: !currentlyVisible };
      const remainingVisible = SLOT_ORDER.filter((id) => nextVisible[id]);

      setSettings((prev) => ({
        ...prev,
        visibleSlots: nextVisible,
        // Automatically enable when re-showing; mute when hiding
        enabledSlots: {
          ...prev.enabledSlots,
          [slotId]: !currentlyVisible,
        },
        ...(currentlyVisible && prev.soloSlot === slotId
          ? { soloSlot: remainingVisible[0] ?? null }
          : {}),
      }));

      if (currentlyVisible) {
        if (soloSlot === slotId) {
          const fallback = remainingVisible[0] ?? null;
          setSoloSlot(fallback);
          setExpandedSlot(fallback);
        } else if (expandedSlot === slotId) {
          setExpandedSlot(null);
        }
        if (mobileTab === slotId && remainingVisible[0]) {
          setMobileTab(remainingVisible[0]);
        }
        if (replyTargetSlot === slotId) {
          setReplyTargetSlot(null);
        }
        showToast(`${MODEL_SLOTS[slotId].title} hidden`);
      } else {
        showToast(`${MODEL_SLOTS[slotId].title} restored`);
      }
    },
    [expandedSlot, mobileTab, replyTargetSlot, settings.visibleSlots, showToast, soloSlot]
  );

  const handleSetViewMode = useCallback(
    (mode: ViewMode) => {
      if (mode === "solo") {
        const target =
          (soloSlot && settings.visibleSlots[soloSlot] ? soloSlot : null) ??
          (expandedSlot && settings.visibleSlots[expandedSlot] ? expandedSlot : null) ??
          visibleSlotList.find((id) => settings.enabledSlots[id]) ??
          visibleSlotList[0];
        if (!soloSlot) {
          preSoloEnabledRef.current = { ...settings.enabledSlots };
        }
        setSoloSlot(target);
        setExpandedSlot(target);
        setSettings((prev) => ({
          ...prev,
          viewMode: "solo",
          soloSlot: target,
          enabledSlots: {
            gemini: target === "gemini",
            "groq-gpt": target === "groq-gpt",
            "groq-qwen": target === "groq-qwen",
            "groq-llama": target === "groq-llama",
          },
        }));
      } else {
        const restored = preSoloEnabledRef.current ?? {
          gemini: settings.visibleSlots.gemini,
          "groq-gpt": settings.visibleSlots["groq-gpt"],
          "groq-qwen": settings.visibleSlots["groq-qwen"],
          "groq-llama": settings.visibleSlots["groq-llama"],
        };
        const wasSolo = soloSlot !== null || settings.viewMode === "solo";
        preSoloEnabledRef.current = null;
        setSoloSlot(null);
        setExpandedSlot(null);
        setSettings((prev) => ({
          ...prev,
          viewMode: mode,
          soloSlot: null,
          ...(wasSolo ? { enabledSlots: restored } : {}),
        }));
      }
    },
    [expandedSlot, settings.enabledSlots, settings.viewMode, settings.visibleSlots, soloSlot, visibleSlotList]
  );

  const handleToggleSolo = useCallback(
    (slotId: SlotId) => {
      if (soloSlot === slotId) {
        const restored = preSoloEnabledRef.current ?? {
          gemini: settings.visibleSlots.gemini,
          "groq-gpt": settings.visibleSlots["groq-gpt"],
          "groq-qwen": settings.visibleSlots["groq-qwen"],
          "groq-llama": settings.visibleSlots["groq-llama"],
        };
        preSoloEnabledRef.current = null;
        setSoloSlot(null);
        setExpandedSlot(null);
        setSettings((prev) => ({
          ...prev,
          enabledSlots: restored,
          viewMode: "columns",
          soloSlot: null,
        }));
        showToast("All visible models restored");
      } else {
        if (!soloSlot) {
          preSoloEnabledRef.current = { ...settings.enabledSlots };
        }
        setSoloSlot(slotId);
        setExpandedSlot(slotId);
        setSettings((prev) => ({
          ...prev,
          viewMode: "solo",
          soloSlot: slotId,
          enabledSlots: {
            gemini: slotId === "gemini",
            "groq-gpt": slotId === "groq-gpt",
            "groq-qwen": slotId === "groq-qwen",
            "groq-llama": slotId === "groq-llama",
          },
        }));
        showToast(`Solo mode: ${MODEL_SLOTS[slotId].title}`);
      }
    },
    [settings.enabledSlots, settings.visibleSlots, showToast, soloSlot]
  );

  const handleExport = useCallback(() => {
    const json = exportConversationsJson(conversations);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sochai-chats-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Chats exported");
  }, [conversations, showToast]);

  const handleImport = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const imported = parseImportedConversations(text);
        if (imported.length === 0) {
          showToast("No valid chats found in file");
          return;
        }
        setConversations((prev) => {
          const byId = new Map<string, Conversation>();
          for (const c of prev) byId.set(c.id, c);
          for (const c of imported) byId.set(c.id, c);
          return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
        });
        showToast(`Imported ${imported.length} ${imported.length === 1 ? "chat" : "chats"}`);
      } catch {
        showToast("Could not import backup file");
      }
    },
    [showToast]
  );

  const registerScrollRef = useCallback((slotId: SlotId, el: HTMLDivElement | null) => {
    scrollRefs.current[slotId] = el;
  }, []);

  const handleSyncedScroll = useCallback(
    (sourceId: SlotId, el: HTMLDivElement) => {
      if (!settings.syncScroll || syncLockRef.current) return;
      const maxSource = el.scrollHeight - el.clientHeight;
      if (maxSource <= 0) return;
      const ratio = el.scrollTop / maxSource;
      syncLockRef.current = true;
      for (const id of SLOT_ORDER) {
        if (id === sourceId) continue;
        const target = scrollRefs.current[id];
        if (!target) continue;
        const maxTarget = target.scrollHeight - target.clientHeight;
        if (maxTarget > 0) target.scrollTop = ratio * maxTarget;
      }
      window.requestAnimationFrame(() => {
        syncLockRef.current = false;
      });
    },
    [settings.syncScroll]
  );

  const renderColumn = (slotId: SlotId) => {
    const slot = MODEL_SLOTS[slotId];
    const providerReady = providers ? providers[slot.provider] : null;
    return (
      <ModelColumn
        key={slotId}
        slot={slot}
        selectedModel={settings.selectedModels[slotId]}
        variantOverrides={slotId === "groq-llama" ? liveGroqVariants : undefined}
        enabled={settings.enabledSlots[slotId]}
        isSolo={soloSlot === slotId}
        isReplyTarget={effectiveReplyTarget === slotId}
        pinnedOnly={pinnedOnly}
        chatTitle={activeConversation?.title}
        providerReady={providerReady}
        turns={currentTurns}
        expanded={expandedSlot === slotId}
        isAnyStreaming={isStreaming}
        onToggleEnabled={() => {
          if (soloSlot === slotId) {
            handleToggleSolo(slotId);
            return;
          }
          setSettings((prev) => ({
            ...prev,
            enabledSlots: { ...prev.enabledSlots, [slotId]: !prev.enabledSlots[slotId] },
          }));
        }}
        onToggleSolo={() => handleToggleSolo(slotId)}
        onSelectModel={(modelId) =>
          setSettings((prev) => ({
            ...prev,
            selectedModels: { ...prev.selectedModels, [slotId]: modelId },
          }))
        }
        onToggleExpand={() => {
          if (soloSlot === slotId) {
            handleToggleSolo(slotId);
          } else {
            setExpandedSlot((cur) => (cur === slotId ? null : slotId));
          }
        }}
        onReplyOnly={handleReplyOnly}
        onTogglePinUser={handleTogglePinUser}
        onTogglePinResponse={handleTogglePinResponse}
        onLivePreview={setLivePreview}
        onShowAllTurns={() => setPinnedOnly(false)}
        onRetryTurn={handleRetryTurn}
        onStopSlot={stopSingleSlot}
        registerScrollRef={registerScrollRef}
        onScroll={handleSyncedScroll}
        onCopyToast={showToast}
      />
    );
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F6F8FC] text-[#0F172A] dark:bg-[#0B0E14] dark:text-[#F8FAFC]">
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        isOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onSelect={handleSelectConversation}
        onNewChat={handleNewChat}
        onRename={handleRenameConversation}
        onDelete={handleDeleteConversation}
        onExport={handleExport}
        onImport={handleImport}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Slim minimal obsidian top header */}
        <header className="flex h-13 shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-[#E2E8F0] bg-white px-3 sm:px-4 dark:border-[#1F283A] dark:bg-[#0B0E14]">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-all duration-200 ease-out hover:bg-[#F1F5F9] hover:text-[#0F172A] active:scale-95 dark:text-[#94A3B8] dark:hover:bg-[#161D2E] dark:hover:text-[#F8FAFC] cursor-pointer"
              aria-label="Toggle saved chats sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
              <div
                className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#0B0E14] ring-1 ring-black/10 dark:ring-white/10"
                aria-hidden="true"
              >
                <img
                  src="/assets/aistudio/Gemini_Generated_Image_dd58e63de2c68dce_3058fb79.jpeg"
                  alt=""
                  className="h-full w-full scale-[1.72] object-cover origin-[50%_40%] select-none"
                  draggable={false}
                />
              </div>
              <div className="flex flex-col leading-none">
                <span className="font-display text-[15px] font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                  SochAI
                </span>
                <span className="mt-0.5 text-[9.5px] font-medium tracking-wide text-[#64748B] dark:text-[#64748B]">
                  by Qublai Khan
                </span>
              </div>
            </div>

            <span
              className="hidden text-[11px] font-medium text-[#64748B] dark:text-[#64748B] whitespace-nowrap shrink-0 lg:inline-flex items-center gap-1.5 ml-1"
              title={`${readyModelCount} models connected via server secrets`}
            >
              <span aria-hidden="true" className="text-[#CBD5E1] dark:text-[#283349]">|</span>
              <span>Active session</span>
              <span aria-hidden="true">·</span>
              <span>Saved locally</span>
            </span>

            {activeConversation && (
              <>
                <span className="hidden text-[#CBD5E1] dark:text-[#283349] 2xl:inline" aria-hidden="true">
                  /
                </span>
                {editingHeaderTitle ? (
                  <form
                    className="hidden min-w-0 2xl:block"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (headerTitleDraft.trim()) {
                        handleRenameConversation(activeConversation.id, headerTitleDraft.trim());
                      }
                      setEditingHeaderTitle(false);
                    }}
                  >
                    <input
                      autoFocus
                      value={headerTitleDraft}
                      onChange={(e) => setHeaderTitleDraft(e.target.value)}
                      onBlur={() => {
                        if (headerTitleDraft.trim()) {
                          handleRenameConversation(activeConversation.id, headerTitleDraft.trim());
                        }
                        setEditingHeaderTitle(false);
                      }}
                      className="w-48 rounded-md border border-[#0284C7]/60 bg-white px-2 py-0.5 text-xs text-[#0F172A] focus:outline-none dark:border-[#00C8FF]/60 dark:bg-[#0F141F] dark:text-[#F8FAFC]"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderTitleDraft(activeConversation.title);
                      setEditingHeaderTitle(true);
                    }}
                    title="Click to rename chat"
                    className="hidden max-w-[180px] truncate text-xs text-[#64748B] transition-colors hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC] 2xl:block cursor-pointer"
                  >
                    {activeConversation.title}
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Columns / 2 AI / 2x2 / Solo Layout Switcher */}
            <div
              className="hidden items-center rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] p-0.5 md:flex dark:border-[#1F283A] dark:bg-[#0F141F]"
              role="group"
              aria-label="Workspace layout view"
            >
              <button
                type="button"
                onClick={() => handleSetViewMode("columns")}
                aria-pressed={settings.viewMode === "columns" && !expandedSlot}
                title="Side-by-side columns view"
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium transition-all duration-200 ease-out active:scale-95 cursor-pointer whitespace-nowrap ${
                  settings.viewMode === "columns" && !expandedSlot
                    ? "bg-white text-[#0F172A] shadow-xs dark:bg-[#1C2538] dark:text-[#F8FAFC]"
                    : "text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
                }`}
              >
                <span className="inline-flex h-3 w-3.5 items-stretch gap-[1.5px]" aria-hidden="true">
                  <span className="flex-1 rounded-[1px] bg-current opacity-85" />
                  <span className="flex-1 rounded-[1px] bg-current opacity-85" />
                  <span className="flex-1 rounded-[1px] bg-current opacity-85" />
                  <span className="flex-1 rounded-[1px] bg-current opacity-85" />
                </span>
                <span>Columns</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetViewMode("two")}
                aria-pressed={settings.viewMode === "two" && !expandedSlot}
                title="2-AI quick comparison mode"
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium transition-all duration-200 ease-out active:scale-95 cursor-pointer whitespace-nowrap ${
                  settings.viewMode === "two" && !expandedSlot
                    ? "bg-white text-[#0F172A] shadow-xs dark:bg-[#1C2538] dark:text-[#F8FAFC]"
                    : "text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
                }`}
              >
                <span className="inline-flex h-3 w-3 items-stretch gap-[2px]" aria-hidden="true">
                  <span className="flex-1 rounded-[1px] bg-current opacity-85" />
                  <span className="flex-1 rounded-[1px] bg-current opacity-85" />
                </span>
                <span>2 AI</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetViewMode("grid")}
                aria-pressed={settings.viewMode === "grid" && !expandedSlot}
                title="2x2 Grid view"
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium transition-all duration-200 ease-out active:scale-95 cursor-pointer whitespace-nowrap ${
                  settings.viewMode === "grid" && !expandedSlot
                    ? "bg-white text-[#0F172A] shadow-xs dark:bg-[#1C2538] dark:text-[#F8FAFC]"
                    : "text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>2×2</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetViewMode("solo")}
                aria-pressed={settings.viewMode === "solo" || Boolean(expandedSlot)}
                title="Solo focus mode"
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium transition-all duration-200 ease-out active:scale-95 cursor-pointer whitespace-nowrap ${
                  settings.viewMode === "solo" || Boolean(expandedSlot)
                    ? "bg-white text-[#0F172A] shadow-xs dark:bg-[#1C2538] dark:text-[#F8FAFC]"
                    : "text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Solo</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPinnedOnly((v) => !v)}
              aria-pressed={pinnedOnly}
              title={pinnedOnly ? "Show all messages" : "Filter pinned messages"}
              aria-label="Toggle pinned messages filter"
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-all duration-200 ease-out active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${
                pinnedOnly
                  ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#FFB300]/45 dark:bg-[#FFB300]/15 dark:text-[#FFC947]"
                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:border-[#1F283A] dark:bg-[#0F141F] dark:text-[#CBD5E1] dark:hover:bg-[#1A2233] dark:hover:text-white"
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${pinnedOnly ? "fill-current" : ""}`} />
              <span className="hidden lg:inline">Pinned</span>
              {pinnedCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0 font-mono text-[10px] leading-4 ${
                    pinnedOnly
                      ? "bg-amber-200/80 text-amber-900 dark:bg-[#FFB300]/25 dark:text-[#FFC947]"
                      : "bg-[#E2E8F0] text-[#475569] dark:bg-[#1C2538] dark:text-[#94A3B8]"
                  }`}
                >
                  {pinnedCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleRunAiJudge}
              disabled={!canRunJudge}
              title={
                canRunJudge
                  ? "AI Judge: synthesize best combined answer"
                  : "Send a prompt and wait for replies to run AI Judge"
              }
              aria-label="Run AI Judge"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all duration-200 ease-out active:scale-95 whitespace-nowrap shrink-0 ${
                canRunJudge
                  ? "border-amber-200/90 bg-amber-50/90 text-amber-800 hover:bg-amber-100 dark:border-[#FFB300]/35 dark:bg-[#FFB300]/10 dark:text-[#FFC947] dark:hover:bg-[#FFB300]/18 cursor-pointer"
                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] opacity-55 cursor-not-allowed dark:border-[#1F283A] dark:bg-[#0F141F] dark:text-[#4F5D75]"
              }`}
            >
              <Crown className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Judge</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((cur) => (cur === "dark" ? "light" : "dark"))}
              title={theme === "dark" ? "Switch to Light mode" : "Switch to Dark mode"}
              aria-label={theme === "dark" ? "Switch to Light mode" : "Switch to Dark mode"}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] transition-all duration-200 ease-out hover:bg-[#F1F5F9] hover:text-[#0F172A] active:scale-95 dark:border-[#1F283A] dark:bg-[#0F141F] dark:text-[#CBD5E1] dark:hover:bg-[#1A2233] dark:hover:text-white cursor-pointer shrink-0"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setPromptModalOpen(true)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all duration-200 ease-out active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${
                activeSystemPrompt || visibleSlotList.length < 4
                  ? "border-[#0284C7]/35 bg-[#0284C7]/[0.08] text-[#0369A1] hover:bg-[#0284C7]/[0.14] dark:border-[#00C8FF]/40 dark:bg-[#00C8FF]/12 dark:text-[#4AD9FF]"
                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:border-[#1F283A] dark:bg-[#0F141F] dark:text-[#CBD5E1] dark:hover:bg-[#1A2233] dark:hover:text-white"
              }`}
              title="Settings, visible models & shared instructions"
              aria-label="Open settings and instructions"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Settings</span>
            </button>
            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B0E14] px-3 text-xs font-semibold text-white transition-all duration-200 ease-out hover:bg-[#1E293B] active:scale-95 dark:bg-[#F8FAFC] dark:text-[#0B0E14] dark:hover:bg-[#E2E8F0] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New chat</span>
            </button>
          </div>
        </header>

        {/* 2-AI quick pair picker strip (shown on desktop when >2 models are visible) */}
        {settings.viewMode === "two" && !expandedSlot && visibleSlotList.length > 2 && (
          <div className="animate-panel-in hidden shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 sm:px-4 md:flex dark:border-[#1F283A] dark:bg-[#0F141F]">
            <div className="flex items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-[#64748B] dark:text-[#64748B]">
                Comparing 2:
              </span>
              {visibleSlotList.map((id) => {
                const slot = MODEL_SLOTS[id];
                const active = activeTwoSlots.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      if (active) return;
                      setTwoModePair((prev) => {
                        const base = prev.filter((s) => settings.visibleSlots[s]);
                        return [base[1] ?? visibleSlotList[0], id].slice(0, 2);
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-all duration-200 ease-out active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? `${slot.accentSoftClass} ${slot.accentTextClass}`
                        : "border-transparent text-[#64748B] hover:bg-[#E2E8F0]/70 hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#161D2E] dark:hover:text-[#F8FAFC]"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${slot.accentDotClass}`} />
                    <span>{slot.title}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => handleSetViewMode("columns")}
              className="text-[11px] font-medium text-[#64748B] transition-all duration-200 ease-out hover:text-[#0F172A] active:scale-95 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC] whitespace-nowrap cursor-pointer"
            >
              Show all
            </button>
          </div>
        )}

        {/* Solo mode quick model selector bar */}
        {soloSlot && (
          <div className="animate-panel-in flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 sm:px-4 dark:border-[#1F283A] dark:bg-[#0F141F]">
            <div className="flex items-center gap-1.5">
              {visibleSlotList.map((id) => {
                const slot = MODEL_SLOTS[id];
                const active = soloSlot === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setSoloSlot(id);
                      setExpandedSlot(id);
                      setSettings((prev) => ({
                        ...prev,
                        viewMode: "solo",
                        soloSlot: id,
                        enabledSlots: {
                          gemini: id === "gemini",
                          "groq-gpt": id === "groq-gpt",
                          "groq-qwen": id === "groq-qwen",
                          "groq-llama": id === "groq-llama",
                        },
                      }));
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-all duration-200 ease-out active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? `${slot.accentSoftClass} ${slot.accentTextClass}`
                        : "border-transparent text-[#64748B] hover:bg-[#E2E8F0]/70 hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#161D2E] dark:hover:text-[#F8FAFC]"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${slot.accentDotClass}`} />
                    <span>{slot.title}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => handleSetViewMode("columns")}
              className="text-[11px] font-medium text-[#64748B] transition-all duration-200 ease-out hover:text-[#0F172A] active:scale-95 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC] whitespace-nowrap cursor-pointer"
            >
              Exit solo (Esc)
            </button>
          </div>
        )}

        {/* Mobile model tab bar (hidden on md+) */}
        {!expandedSlot && !soloSlot && (
          <nav
            aria-label="Model tabs"
            className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[#E2E8F0] bg-white px-2.5 py-1.5 md:hidden dark:border-[#1F283A] dark:bg-[#0F141F] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {visibleSlotList.map((id) => {
              const slot = MODEL_SLOTS[id];
              const active = effectiveMobileTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMobileTab(id)}
                  aria-current={active ? "page" : undefined}
                  className={`relative inline-flex flex-1 min-w-fit items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-medium transition-all duration-200 ease-out active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? `${slot.accentSoftClass} ${slot.accentTextClass} border font-semibold`
                      : "border border-transparent text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#161D2E]"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${slot.accentDotClass}`} />
                  <span>{slot.title}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Pinned messages filter indicator bar */}
        {pinnedOnly && (
          <div className="animate-panel-in flex shrink-0 items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/80 px-3 py-1.5 text-[11.5px] sm:px-4 dark:border-[#FFB300]/25 dark:bg-[#FFB300]/[0.08]">
            <div className="flex items-center gap-1.5 font-medium text-amber-800 dark:text-[#FFC947]">
              <Star className="h-3 w-3 fill-current" />
              <span>
                Showing pinned messages only ({pinnedCount})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPinnedOnly(false)}
              className="font-medium text-amber-900 underline-offset-2 transition-opacity hover:underline dark:text-[#FFC947] cursor-pointer whitespace-nowrap"
            >
              Show all
            </button>
          </div>
        )}

        {/* Main Studio Stage */}
        <main
          className="min-h-0 flex-1 overflow-hidden p-2 sm:p-2.5 md:p-3"
          onTouchStart={handleMobileTouchStart}
          onTouchEnd={handleMobileTouchEnd}
        >
          {expandedSlot ? (
            <div key={`exp-${expandedSlot}`} className="grid h-full grid-cols-1">
              {renderColumn(expandedSlot)}
            </div>
          ) : (
            <>
              <div key={`mob-${effectiveMobileTab}`} className="grid h-full grid-cols-1 md:hidden">
                {renderColumn(effectiveMobileTab)}
              </div>
              {settings.viewMode === "two" ? (
                <div
                  key={`two-${activeTwoSlots.join("-")}`}
                  className={`hidden h-full gap-3 md:grid ${
                    activeTwoSlots.length === 1 ? "md:grid-cols-1" : "md:grid-cols-2"
                  }`}
                >
                  {activeTwoSlots.map((id) => renderColumn(id))}
                </div>
              ) : settings.viewMode === "grid" ? (
                <div
                  key={`grid-${visibleSlotList.join("-")}`}
                  className={`hidden h-full gap-3 md:grid ${
                    visibleSlotList.length === 1
                      ? "md:grid-cols-1"
                      : visibleSlotList.length === 2
                        ? "md:grid-cols-2 md:grid-rows-1"
                        : "md:grid-cols-2 md:grid-rows-2"
                  }`}
                >
                  {visibleSlotList.map((id) => renderColumn(id))}
                </div>
              ) : (
                <div className="hidden h-full overflow-x-auto md:block">
                  <div
                    key={`cols-${visibleSlotList.join("-")}`}
                    className={`grid h-full grid-rows-1 gap-2.5 lg:gap-3 ${
                      visibleSlotList.length === 1
                        ? "grid-cols-1"
                        : visibleSlotList.length === 2
                          ? "grid-cols-2"
                          : visibleSlotList.length === 3
                            ? "min-w-[720px] grid-cols-3 lg:min-w-0"
                            : "min-w-[920px] grid-cols-4 lg:min-w-0"
                    }`}
                  >
                    {visibleSlotList.map((id) => renderColumn(id))}
                  </div>
                </div>
              )}
            </>
          )}
        </main>

        {/* Floating Bottom Prompt Bar */}
        <Composer
          value={promptInput}
          onChange={setPromptInput}
          attachments={attachments}
          onAddFiles={handleAddFiles}
          onRemoveAttachment={handleRemoveAttachment}
          onEnhancePrompt={handleEnhancePrompt}
          onUndoEnhance={handleUndoEnhance}
          isEnhancing={isEnhancing}
          canUndoEnhance={previousDraft !== null}
          onSubmit={() => handleSendPrompt()}
          onStopAll={abortAllActive}
          isStreaming={isStreaming}
          enabledCount={enabledCount}
          syncScroll={settings.syncScroll}
          onToggleSyncScroll={() =>
            setSettings((prev) => ({ ...prev, syncScroll: !prev.syncScroll }))
          }
          onVoiceNotice={showToast}
          replyTarget={composerReplyTarget}
          onClearReplyTarget={() => setReplyTargetSlot(null)}
        />
      </div>

      {/* Settings, Model Visibility & Shared Instructions Modal */}
      <SystemPromptPopover
        open={promptModalOpen}
        value={activeSystemPrompt}
        visibleSlots={settings.visibleSlots}
        onToggleVisibleSlot={handleToggleVisibleSlot}
        onClose={() => setPromptModalOpen(false)}
        onSave={handleSaveSystemPrompt}
      />

      {/* AI Judge Best Combined Answer Modal */}
      <AiJudgeModal
        open={judgeOpen}
        isJudging={isJudging}
        content={judgeContent}
        error={judgeError}
        userPrompt={judgePrompt}
        chatTitle={activeConversation?.title}
        candidateLabels={judgeCandidates}
        onClose={() => {
          judgeAbortRef.current?.abort();
          setIsJudging(false);
          setJudgeOpen(false);
        }}
        onRerun={handleRunAiJudge}
        onLivePreview={setLivePreview}
        onToast={showToast}
      />

      {/* Side-by-Side Sandboxed Live Code Preview Modal */}
      <LiveCodePreviewModal
        payload={livePreview}
        onClose={() => setLivePreview(null)}
        onToast={showToast}
      />

      {/* Quiet Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-panel-in fixed right-4 bottom-24 z-50 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] shadow-lg dark:border-[#2A354B] dark:bg-[#161D2E] dark:text-[#F8FAFC]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
