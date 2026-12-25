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
    <aside className="flex h-full w-[232px] shrink-0 flex-col border-r border-[#E2E8F0] bg-white dark:border-[#1F283A] dark:bg-[#0F141F]">
      <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-[#0B0E14] px-3 py-2 text-xs font-semibold text-white transition-all duration-200 ease-out hover:bg-[#1E293B] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#0284C7] dark:border-[#2A354B] dark:bg-[#182032] dark:text-[#F8FAFC] dark:hover:border-[#00C8FF]/45 dark:hover:bg-[#1F2940] dark:focus-visible:outline-[#00C8FF] cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New chat</span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#182032] dark:hover:text-[#F8FAFC] lg:hidden cursor-pointer"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-3 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B] dark:text-[#64748B]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved chats"
            aria-label="Search saved chats"
            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FC] py-1.5 pr-7 pl-8 text-xs text-[#0F172A] placeholder:text-[#64748B] focus:border-[#0284C7]/70 focus:bg-white focus:outline-none dark:border-[#1F283A] dark:bg-[#0B0E14] dark:text-[#F8FAFC] dark:placeholder:text-[#64748B] dark:focus:border-[#00C8FF]/60"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] dark:text-[#64748B] dark:hover:text-[#F8FAFC] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2">
        {groups.length === 0 ? (
          <div className="px-3 py-10 text-center">
            <MessageSquare className="mx-auto mb-2 h-5 w-5 text-[#CBD5E1] dark:text-[#2E3A52]" />
            <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
              {query ? "No matching chats" : "No saved chats yet"}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#64748B]">
              {query ? "Try a different keyword." : "Your prompts auto-save locally."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#64748B]">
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
                        className={`group relative flex items-center rounded-lg px-2.5 py-2 transition-colors ${
                          isActive
                            ? "bg-[#EFF6FF] text-[#0F172A] dark:bg-[#192236] dark:text-[#F8FAFC]"
                            : "text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#151C2C] dark:hover:text-[#F8FAFC]"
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
                              className="min-w-0 flex-1 rounded-md border border-[#0284C7]/60 bg-white px-1.5 py-0.5 text-xs text-[#0F172A] focus:outline-none dark:border-[#00C8FF]/60 dark:bg-[#0B0E14] dark:text-[#F8FAFC]"
                            />
                            <button
                              type="submit"
                              onMouseDown={(e) => e.preventDefault()}
                              className="p-1 text-[#0284C7] dark:text-[#00C8FF] cursor-pointer"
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
                              <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#64748B] dark:text-[#64748B] tabular-nums">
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
                                  className="rounded-md bg-red-50 px-1.5 py-0.5 text-[10.5px] font-medium text-red-700 hover:bg-red-100 dark:bg-red-500/15 dark:text-red-400 dark:hover:bg-red-500/25 cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="p-1 text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC] cursor-pointer"
                                  aria-label="Cancel delete"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <div
                                className={`ml-1 flex items-center gap-0.5 shrink-0 transition-opacity ${
                                  isActive
                                    ? "opacity-100"
                                    : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(conv.id);
                                    setEditingTitle(conv.title);
                                  }}
                                  className="rounded-md p-1 text-[#64748B] hover:bg-white hover:text-[#0F172A] dark:text-[#64748B] dark:hover:bg-[#232E45] dark:hover:text-[#F8FAFC] cursor-pointer"
                                  aria-label="Rename chat"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(conv.id)}
                                  className="rounded-md p-1 text-[#64748B] hover:bg-red-50 hover:text-red-600 dark:text-[#64748B] dark:hover:bg-red-500/15 dark:hover:text-red-400 cursor-pointer"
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

      <div className="border-t border-[#E2E8F0] p-3 dark:border-[#1F283A]">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExport}
            disabled={conversations.length === 0}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[11.5px] font-medium text-[#334155] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-40 disabled:cursor-not-allowed dark:border-[#1F283A] dark:bg-[#121826] dark:text-[#CBD5E1] dark:hover:bg-[#1A2233] dark:hover:text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3 w-3" />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[11.5px] font-medium text-[#334155] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:border-[#1F283A] dark:bg-[#121826] dark:text-[#CBD5E1] dark:hover:bg-[#1A2233] dark:hover:text-white cursor-pointer whitespace-nowrap"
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
        <p className="mt-2 text-center text-[10.5px] text-[#64748B] dark:text-[#64748B]">
          SochAI · Saved locally in this browser
        </p>
      </div>
    </aside>
  );

  return (
    <>
      {isOpen && <div className="hidden h-full lg:block">{sidebarContent}</div>}
      {isOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px] dark:bg-black/70"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
