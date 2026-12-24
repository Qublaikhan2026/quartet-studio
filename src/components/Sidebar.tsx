import { useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { Conversation } from "../types";

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  isOpen: boolean;
  onCloseMobile: () => void;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onRename: (id: string, nextTitle: string) => void;
  onDelete: (id: string) => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

function groupByRecency(list: Conversation[]) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const today: Conversation[] = [];
  const week: Conversation[] = [];
  const older: Conversation[] = [];

  for (const conv of list) {
    if (conv.updatedAt >= startOfToday) today.push(conv);
    else if (conv.updatedAt >= sevenDaysAgo) week.push(conv);
    else older.push(conv);
  }

  return [
    { label: "Today", items: today },
    { label: "Previous 7 days", items: week },
    { label: "Older", items: older },
  ].filter((g) => g.items.length > 0);
}

export function Sidebar({
  conversations,
  activeId,
  isOpen,
  onCloseMobile,
  onSelect,
  onNewChat,
  onRename,
  onDelete,
  onExport,
  onImport,
}: SidebarProps) {
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((c) => {
      if (c.title.toLowerCase().includes(q)) return true;
      return c.turns.some(
        (t) =>
          t.userText.toLowerCase().includes(q) ||
          Object.values(t.responses).some((r) => r.content.toLowerCase().includes(q))
      );
    });
  }, [conversations, query]);

  const groups = useMemo(() => groupByRecency(filtered), [filtered]);

  const commitRename = () => {
    if (editingId && editingTitle.trim()) {
      onRename(editingId, editingTitle.trim());
    }
    setEditingId(null);
    setEditingTitle("");
  };

  const sidebarContent = (
    <aside className="flex h-full w-[256px] shrink-0 flex-col border-r border-[#242429] bg-[#0e0e11]">
      <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#2a2a33] bg-[#16161c] px-3 py-2 text-xs font-medium text-zinc-100 transition-colors hover:border-[#393945] hover:bg-[#1d1d25] focus-visible:outline-2 focus-visible:outline-indigo-500 cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New chat</span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-[#1a1a21] hover:text-zinc-100 lg:hidden cursor-pointer"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-3 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved chats"
            aria-label="Search saved chats"
            className="w-full rounded-lg border border-[#222228] bg-[#131317] py-1.5 pr-7 pl-8 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-[#383844] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2">
        {groups.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <MessageSquare className="mx-auto mb-2 h-5 w-5 text-zinc-600" />
            <p className="text-xs font-medium text-zinc-400">
              {query ? "No matching chats" : "No saved chats yet"}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {query ? "Try a different keyword." : "Your prompts auto-save locally."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-zinc-500">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((conv) => {
                    const isActive = conv.id === activeId;
                    const isEditing = editingId === conv.id;
                    const isConfirming = confirmDeleteId === conv.id;

                    return (
                      <div
                        key={conv.id}
                        className={`group relative flex items-center rounded-lg px-2 py-1.5 transition-colors ${
                          isActive
                            ? "bg-[#1c1c23] text-zinc-50"
                            : "text-zinc-400 hover:bg-[#15151a] hover:text-zinc-200"
                        }`}
                      >
                        {isEditing ? (
                          <form
                            className="flex w-full items-center gap-1"
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename();
                            }}
                          >
                            <input
                              autoFocus
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              onBlur={commitRename}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                  setEditingId(null);
                                  setEditingTitle("");
                                }
                              }}
                              className="min-w-0 flex-1 rounded border border-indigo-500/60 bg-[#0b0b0e] px-1.5 py-0.5 text-xs text-zinc-100 focus:outline-none"
                            />
                            <button
                              type="submit"
                              onMouseDown={(e) => e.preventDefault()}
                              className="p-1 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                              aria-label="Save chat title"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onSelect(conv.id);
                                setConfirmDeleteId(null);
                                onCloseMobile();
                              }}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="truncate text-[12.5px] font-medium leading-snug">
                                {conv.title}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-zinc-500 tabular-nums">
                                <span>
                                  {conv.turns.length} {conv.turns.length === 1 ? "turn" : "turns"}
                                </span>
                              </div>
                            </button>

                            {isConfirming ? (
                              <div className="ml-1 flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDelete(conv.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded bg-red-500/15 px-1.5 py-0.5 text-[10.5px] font-medium text-red-400 hover:bg-red-500/25 cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                                  aria-label="Cancel delete"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <div
                                className={`ml-1 flex items-center gap-0.5 shrink-0 transition-opacity ${
                                  isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(conv.id);
                                    setEditingTitle(conv.title);
                                  }}
                                  className="rounded p-1 text-zinc-500 hover:bg-[#26262f] hover:text-zinc-200 cursor-pointer"
                                  aria-label="Rename chat"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(conv.id)}
                                  className="rounded p-1 text-zinc-500 hover:bg-[#26262f] hover:text-red-400 cursor-pointer"
                                  aria-label="Delete chat"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-[#242429] p-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExport}
            disabled={conversations.length === 0}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#242429] bg-[#141418] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-300 transition-colors hover:bg-[#1c1c23] hover:text-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3 w-3" />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#242429] bg-[#141418] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-300 transition-colors hover:bg-[#1c1c23] hover:text-zinc-100 cursor-pointer whitespace-nowrap"
          >
            <Upload className="h-3 w-3" />
            <span>Import</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImport(file);
              e.target.value = "";
            }}
          />
        </div>
        <p className="mt-2 text-center text-[10.5px] text-zinc-500">
          Saved locally in this browser
        </p>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent collapsible rail */}
      {isOpen && <div className="hidden h-full lg:block">{sidebarContent}</div>}

      {/* Mobile / tablet slide-over drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/65 backdrop-blur-[1px]" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
