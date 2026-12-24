import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanelLeft, Plus, SlidersHorizontal } from "lucide-react";
import type {
  Conversation,
  ModelResponse,
  ModelVariant,
  ProviderAvailability,
  SlotId,
  StudioSettings,
  Turn,
} from "./types";
import { MODEL_SLOTS, SLOT_ORDER, STARTER_PROMPTS } from "./lib/models";
import {
  deriveTitleFromPrompt,
  exportConversationsJson,
  generateId,
  loadActiveConversationId,
  loadConversations,
  loadSettings,
  parseImportedConversations,
  saveActiveConversationId,
  saveConversations,
  saveSettings,
} from "./lib/storage";
import { streamModelResponse, type StreamMessage } from "./lib/streamClient";
import { Sidebar } from "./components/Sidebar";
import { ModelColumn } from "./components/ModelColumn";
import { Composer } from "./components/Composer";
import { SystemPromptPopover } from "./components/SystemPromptPopover";

function buildHistoryForSlot(turns: Turn[], slotId: SlotId, uptoTurnId?: string): StreamMessage[] {
  const history: StreamMessage[] = [];
  for (const turn of turns) {
    history.push({ role: "user", content: turn.userText });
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
  onlyEnabledAsStreaming: boolean
): Record<SlotId, ModelResponse> {
  const result = {} as Record<SlotId, ModelResponse>;
  for (const id of SLOT_ORDER) {
    const enabled = settings.enabledSlots[id];
    result[id] = {
      modelId: settings.selectedModels[id],
      status: onlyEnabledAsStreaming && enabled ? "streaming" : "idle",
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
  const [expandedSlot, setExpandedSlot] = useState<SlotId | null>(null);
  const [mobileTab, setMobileTab] = useState<SlotId>("gemini");
  const [promptInput, setPromptInput] = useState("");
  const [promptModalOpen, setPromptModalOpen] = useState(false);
  const [providers, setProviders] = useState<ProviderAvailability | null>(null);
  const [liveGroqVariants, setLiveGroqVariants] = useState<ModelVariant[] | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);
  const [editingHeaderTitle, setEditingHeaderTitle] = useState(false);
  const [headerTitleDraft, setHeaderTitleDraft] = useState("");

  const abortRefs = useRef<Partial<Record<SlotId, AbortController>>>({});
  const scrollRefs = useRef<Partial<Record<SlotId, HTMLDivElement | null>>>({});
  const syncLockRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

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

  const enabledCount = useMemo(
    () => SLOT_ORDER.filter((id) => settings.enabledSlots[id]).length,
    [settings.enabledSlots]
  );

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

  // Global keyboard shortcuts: Esc restores expanded panel, Cmd/Ctrl+K starts new chat
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && expandedSlot && !promptModalOpen) {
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
      systemPrompt,
      messages,
    }: {
      convId: string;
      turnId: string;
      slotId: SlotId;
      modelId: string;
      systemPrompt: string;
      messages: StreamMessage[];
    }) => {
      // Abort any existing stream on the same slot
      abortRefs.current[slotId]?.abort();
      const controller = new AbortController();
      abortRefs.current[slotId] = controller;

      const slot = MODEL_SLOTS[slotId];
      void streamModelResponse({
        endpoint: slot.endpoint,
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
    [updateSlotResponse]
  );

  const handleSendPrompt = useCallback(
    (overrideText?: string) => {
      const text = (overrideText ?? promptInput).trim();
      if (!text || enabledCount === 0 || isStreaming) return;

      const now = Date.now();
      const turnId = generateId("turn");
      const newTurn: Turn = {
        id: turnId,
        userText: text,
        createdAt: now,
        responses: createEmptyResponses(settings, true),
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
                  title: c.turns.length === 0 ? deriveTitleFromPrompt(text) : c.title,
                  turns: [...c.turns, newTurn],
                }
              : c
          )
        );
      } else {
        targetConvId = generateId("chat");
        const created: Conversation = {
          id: targetConvId,
          title: deriveTitleFromPrompt(text),
          createdAt: now,
          updatedAt: now,
          systemPrompt: settings.systemPrompt,
          turns: [newTurn],
        };
        setConversations((prev) => [created, ...prev]);
        setActiveId(targetConvId);
      }

      setPromptInput("");

      const allTurnsWithNew = [...priorTurns, newTurn];
      for (const slotId of SLOT_ORDER) {
        if (!settings.enabledSlots[slotId]) continue;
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
      enabledCount,
      isStreaming,
      launchSlotStream,
      promptInput,
      settings,
    ]
  );

  const handleRetryTurn = useCallback(
    (turnId: string, slotId: SlotId) => {
      if (!activeConversation) return;
      const modelId = settings.selectedModels[slotId];
      const messages = buildHistoryForSlot(activeConversation.turns, slotId, turnId);

      updateSlotResponse(activeConversation.id, turnId, slotId, () => ({
        modelId,
        status: "streaming",
        content: "",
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

  const handleNewChat = useCallback(() => {
    abortAllActive();
    setActiveId(null);
    setExpandedSlot(null);
    setPromptInput("");
  }, [abortAllActive]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      if (id === activeId) return;
      abortAllActive();
      setActiveId(id);
      setExpandedSlot(null);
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

  const handleExport = useCallback(() => {
    const json = exportConversationsJson(conversations);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `quartet-studio-chats-${new Date().toISOString().slice(0, 10)}.json`;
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
        providerReady={providerReady}
        turns={currentTurns}
        expanded={expandedSlot === slotId}
        isAnyStreaming={isStreaming}
        onToggleEnabled={() =>
          setSettings((prev) => ({
            ...prev,
            enabledSlots: { ...prev.enabledSlots, [slotId]: !prev.enabledSlots[slotId] },
          }))
        }
        onSelectModel={(modelId) =>
          setSettings((prev) => ({
            ...prev,
            selectedModels: { ...prev.selectedModels, [slotId]: modelId },
          }))
        }
        onToggleExpand={() => setExpandedSlot((cur) => (cur === slotId ? null : slotId))}
        onRetryTurn={handleRetryTurn}
        onStopSlot={stopSingleSlot}
        registerScrollRef={registerScrollRef}
        onScroll={handleSyncedScroll}
        onCopyToast={showToast}
      />
    );
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#09090b] text-zinc-100">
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
        {/* Top Studio Bar */}
        <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-[#242429] bg-[#0d0d10] px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-[#191920] hover:text-zinc-100 cursor-pointer"
              aria-label="Toggle saved chats sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <span className="font-display text-[15px] font-semibold tracking-tight text-zinc-100 whitespace-nowrap shrink-0">
              Quartet Studio
            </span>

            {activeConversation && (
              <>
                <span className="hidden text-zinc-700 sm:inline" aria-hidden="true">
                  /
                </span>
                {editingHeaderTitle ? (
                  <form
                    className="hidden min-w-0 sm:block"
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
                      className="w-60 rounded border border-indigo-500/60 bg-[#09090b] px-2 py-0.5 text-xs text-zinc-100 focus:outline-none"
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
                    className="hidden max-w-[300px] truncate text-xs text-zinc-400 transition-colors hover:text-zinc-200 sm:block cursor-pointer"
                  >
                    {activeConversation.title}
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setPromptModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeSystemPrompt
                  ? "border-indigo-500/40 bg-indigo-500/12 text-indigo-200 hover:bg-indigo-500/20"
                  : "border-[#26262e] bg-[#141418] text-zinc-300 hover:bg-[#1c1c23] hover:text-zinc-100"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Instructions</span>
            </button>
            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#26262e] bg-[#141418] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-[#1c1c23] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New chat</span>
            </button>
          </div>
        </header>

        {/* Mobile model tab bar (hidden on md+) */}
        {!expandedSlot && (
          <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[#202026] bg-[#0d0d10] px-3 py-2 md:hidden">
            {SLOT_ORDER.map((id) => {
              const slot = MODEL_SLOTS[id];
              const active = mobileTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMobileTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-[#1d1d26] text-zinc-50"
                      : "text-zinc-400 hover:bg-[#16161c] hover:text-zinc-200"
                  }`}
                >
                  <span className={slot.accentTextClass}>{slot.monogram}</span>
                  <span>{slot.title}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick-start prompt strip shown cleanly on empty state */}
        {currentTurns.length === 0 && !expandedSlot && (
          <div className="shrink-0 border-b border-[#1c1c22] bg-[#0b0b0e] px-3 py-3 sm:px-4">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h1 className="font-display text-sm font-semibold text-zinc-100">
                  Compare four models in parallel
                </h1>
                <p className="text-xs text-zinc-500">
                  Send one prompt to Gemini, Groq GPT-OSS 120B, Groq Qwen, and Groq GPT-OSS 20B.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    onClick={() => {
                      setPromptInput(starter.prompt);
                    }}
                    className="rounded-lg border border-[#24242b] bg-[#131318] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-300 transition-colors hover:border-[#363644] hover:bg-[#191920] hover:text-zinc-100 cursor-pointer whitespace-nowrap"
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Main 4-Column Studio Stage */}
        <main className="min-h-0 flex-1 overflow-hidden p-2.5 sm:p-3">
          {expandedSlot ? (
            <div className="grid h-full grid-cols-1">{renderColumn(expandedSlot)}</div>
          ) : (
            <>
              {/* Mobile single selected column */}
              <div className="grid h-full grid-cols-1 md:hidden">{renderColumn(mobileTab)}</div>
              {/* Tablet 2x2 / Desktop 4-column side by side */}
              <div className="hidden h-full gap-2.5 md:grid md:grid-cols-2 md:grid-rows-2 xl:grid-cols-4 xl:grid-rows-1">
                {SLOT_ORDER.map((id) => renderColumn(id))}
              </div>
            </>
          )}
        </main>

        {/* Bottom Docked Prompt Composer */}
        <Composer
          value={promptInput}
          onChange={setPromptInput}
          onSubmit={() => handleSendPrompt()}
          onStopAll={abortAllActive}
          isStreaming={isStreaming}
          enabledCount={enabledCount}
          syncScroll={settings.syncScroll}
          onToggleSyncScroll={() =>
            setSettings((prev) => ({ ...prev, syncScroll: !prev.syncScroll }))
          }
        />
      </div>

      {/* Shared Instructions Modal */}
      <SystemPromptPopover
        open={promptModalOpen}
        value={activeSystemPrompt}
        onClose={() => setPromptModalOpen(false)}
        onSave={handleSaveSystemPrompt}
      />

      {/* Quiet Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-24 z-50 rounded-lg border border-[#2f2f39] bg-[#18181f] px-3 py-2 text-xs font-medium text-zinc-100 shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
