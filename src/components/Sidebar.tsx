import {
  Check,
  MessageSquarePlus,
  Pencil,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Conversation } from '../types/chat';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  open: boolean;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onDeleteChat: (id: string) => void;
  onOpenSettings: () => void;
}

interface GroupedConversations {
  label: string;
  items: Conversation[];
}

function groupByDate(conversations: Conversation[]): GroupedConversations[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;
  const startOfYesterday = startOfToday - oneDay;
  const startOfLast7 = startOfToday - 6 * oneDay;

  const today: Conversation[] = [];
  const yesterday: Conversation[] = [];
  const week: Conversation[] = [];
  const older: Conversation[] = [];

  for (const conv of conversations) {
    const ts = conv.updatedAt || conv.createdAt;
    if (ts >= startOfToday) today.push(conv);
    else if (ts >= startOfYesterday) yesterday.push(conv);
    else if (ts >= startOfLast7) week.push(conv);
    else older.push(conv);
  }

  const groups: GroupedConversations[] = [];
  if (today.length) groups.push({ label: 'Today', items: today });
  if (yesterday.length) groups.push({ label: 'Yesterday', items: yesterday });
  if (week.length) groups.push({ label: 'Previous 7 days', items: week });
  if (older.length) groups.push({ label: 'Older', items: older });
  return groups;
}

export function Sidebar({
  conversations,
  activeId,
  open,
  onCloseMobile,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  onOpenSettings,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) return sorted;
    return sorted.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [conversations, query]);

  const groups = useMemo(() => groupByDate(filtered), [filtered]);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const commitRename = (id: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      onRenameChat(id, trimmed);
    }
    setEditingId(null);
    setEditingTitle('');
  };

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/35 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col w-[268px] shrink-0 bg-[#f6f7f9] dark:bg-[#13171e] border-r border-neutral-200 dark:border-neutral-800/90 transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full lg:hidden'
        }`}
        aria-label="Conversation history"
      >
        {/* Top brand & close */}
        <div className="flex items-center justify-between h-14 px-4 shrink-0">
          <span className="text-[15px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
            Loom Chat
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors lg:hidden cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* New chat action */}
        <div className="px-3 pb-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="w-full flex items-center justify-center gap-2 h-10 px-3 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-sm font-medium hover:bg-neutral-800 dark:hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4 shrink-0" />
            <span>New chat</span>
          </button>
        </div>

        {/* Search input */}
        <div className="px-3 py-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats"
              className="w-full h-9 pl-8 pr-8 rounded-lg bg-white dark:bg-[#0e1116] border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 dark:focus:border-teal-500 transition-shadow"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* History list */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-5">
          {groups.length === 0 ? (
            <p className="px-2 py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
              {query.trim() ? 'No matching chats.' : 'Your saved conversations will appear here.'}
            </p>
          ) : (
            groups.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 mb-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  {group.label}
                </div>
                <ul className="space-y-0.5">
                  {group.items.map((conv) => {
                    const isActive = conv.id === activeId;
                    const isEditing = editingId === conv.id;

                    return (
                      <li key={conv.id} className="group relative">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(conv.id);
                            }}
                            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#0e1116] border border-teal-600/60"
                          >
                            <input
                              type="text"
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="flex-1 min-w-0 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none"
                            />
                            <button
                              type="submit"
                              className="p-1 text-teal-600 dark:text-teal-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded cursor-pointer"
                              aria-label="Save title"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <div
                            className={`flex items-center rounded-lg transition-colors ${
                              isActive
                                ? 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-50'
                                : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/45 dark:hover:bg-neutral-800/55'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSelectChat(conv.id);
                                onCloseMobile();
                              }}
                              className="flex-1 min-w-0 text-left px-2.5 py-2 text-[13px] font-medium truncate cursor-pointer"
                              title={conv.title}
                            >
                              {conv.title}
                            </button>
                            <div
                              className={`flex items-center gap-0.5 pr-1.5 shrink-0 ${
                                isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                              } transition-opacity`}
                            >
                              <button
                                type="button"
                                onClick={() => startRename(conv)}
                                className="p-1 rounded text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-300/50 dark:hover:bg-neutral-700/70 cursor-pointer"
                                aria-label="Rename conversation"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteChat(conv.id)}
                                className="p-1 rounded text-neutral-500 hover:text-red-600 dark:text-neutral-400 dark:hover:text-red-400 hover:bg-neutral-300/50 dark:hover:bg-neutral-700/70 cursor-pointer"
                                aria-label="Delete conversation"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </nav>

        {/* Bottom settings entry */}
        <div className="p-3 border-t border-neutral-200 dark:border-neutral-800/90 shrink-0">
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13px] font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/55 dark:hover:bg-neutral-800/70 hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>Assistant settings</span>
          </button>
        </div>
      </aside>
    </>
  );
}
