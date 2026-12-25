import {
  ChevronDown,
  MessageSquarePlus,
  Moon,
  PanelLeft,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import { Composer } from './components/Composer';
import { MessageItem } from './components/MessageItem';
import { SettingsDrawer } from './components/SettingsDrawer';
import { Sidebar } from './components/Sidebar';
import {
  MODEL_OPTIONS,
  type AssistantSettings,
  type Attachment,
  type ChatMessage,
  type CitationSource,
  type Conversation,
  type ModelId,
} from './types/chat';
import {
  createConversation,
  exportConversationJson,
  exportConversationMarkdown,
  loadActiveConversationId,
  loadConversations,
  loadSettings,
  loadTheme,
  readFileAsAttachment,
  saveActiveConversationId,
  saveConversations,
  saveSettings,
  saveTheme,
} from './utils/storage';

const STARTER_PROMPTS: Array<{
  title: string;
  description: string;
  prompt: string;
  webSearch?: boolean;
}> = [
  {
    title: 'Review and refactor code',
    description: 'Spot subtle bugs and simplify complex logic',
    prompt:
      'Explain common race conditions in Python asyncio tasks and show a clean, safe pattern with TaskGroup.',
  },
  {
    title: 'Search recent developments',
    description: 'Pull live web context with cited links',
    prompt: 'What are the most notable recent advances in solid-state EV batteries?',
    webSearch: true,
  },
  {
    title: 'Draft a clear message',
    description: 'Turn rough notes into direct, polished prose',
    prompt:
      'Write a concise, calm stakeholder update email explaining that a product launch is shifting by two weeks to finish QA testing.',
  },
  {
    title: 'Learn a concept clearly',
    description: 'Step-by-step intuition with a real example',
    prompt:
      'Explain how transformer self-attention works from first principles using a short four-word sentence as an example.',
  },
];

export default function App() {
  const [settings, setSettings] = useState<AssistantSettings>(() => loadSettings());
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(() => {
    const saved = loadActiveConversationId();
    const existing = loadConversations();
    if (saved && existing.some((c) => c.id === saved)) return saved;
    return existing[0]?.id ?? null;
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);

  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Read-aloud audio state
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingSpeechId, setLoadingSpeechId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const dragCounterRef = useRef(0);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  // Persist theme class and storage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveActiveConversationId(activeId);
  }, [activeId]);

  // Close model dropdown on outside click
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Auto-dismiss transient notices
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Auto-scroll smoothly when new content arrives and user is near bottom
  const lastMessageContentLen =
    activeConversation?.messages[activeConversation.messages.length - 1]?.content.length ?? 0;

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !shouldAutoScrollRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [activeConversation?.messages.length, lastMessageContentLen, streamingMessageId]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
      abortRef.current?.abort();
    };
  }, []);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeakingMessageId(null);
    setLoadingSpeechId(null);
  }, []);

  const handleThreadScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom < 120;
  };

  const handleUpdateSettings = useCallback(
    (patch: Partial<AssistantSettings>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
      if (activeId) {
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== activeId) return c;
            return {
              ...c,
              model: patch.model ?? c.model,
              thinkingLevel: patch.thinkingLevel ?? c.thinkingLevel,
              systemPrompt: patch.systemPrompt ?? c.systemPrompt,
              useWebSearch: patch.useWebSearch ?? c.useWebSearch,
              useUrlContext: patch.useUrlContext ?? c.useUrlContext,
            };
          }),
        );
      }
    },
    [activeId],
  );

  const handleSelectModel = (model: ModelId) => {
    const meta = MODEL_OPTIONS.find((m) => m.id === model);
    const nextThinking =
      meta && !meta.supportsMinimalThinking && settings.thinkingLevel === 'minimal'
        ? 'low'
        : settings.thinkingLevel;
    handleUpdateSettings({ model, thinkingLevel: nextThinking });
    setModelMenuOpen(false);
  };

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();
    setStreamingMessageId(null);
    setStreamingStatus(null);
    stopAudio();
    setInput('');
    setAttachments([]);
    setActiveId(null);
  }, [stopAudio]);

  const handleSelectChat = useCallback(
    (id: string) => {
      if (id === activeId) return;
      abortRef.current?.abort();
      setStreamingMessageId(null);
      setStreamingStatus(null);
      stopAudio();
      const target = conversations.find((c) => c.id === id);
      if (target) {
        setSettings((prev) => ({
          ...prev,
          model: target.model,
          thinkingLevel: target.thinkingLevel,
          systemPrompt: target.systemPrompt,
          useWebSearch: target.useWebSearch,
          useUrlContext: target.useUrlContext,
        }));
      }
      setActiveId(id);
      shouldAutoScrollRef.current = true;
    },
    [activeId, conversations, stopAudio],
  );

  const handleRenameChat = useCallback((id: string, title: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title, updatedAt: Date.now() } : c)),
    );
  }, []);

  const handleDeleteChat = useCallback(
    (id: string) => {
      if (id === activeId) {
        abortRef.current?.abort();
        setStreamingMessageId(null);
        setStreamingStatus(null);
        stopAudio();
      }
      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== id);
        if (activeId === id) {
          setActiveId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
    },
    [activeId, stopAudio],
  );

  const handleClearConversation = useCallback(() => {
    if (!activeId) return;
    abortRef.current?.abort();
    setStreamingMessageId(null);
    setStreamingStatus(null);
    stopAudio();
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeId
          ? { ...c, messages: [], title: 'New chat', updatedAt: Date.now() }
          : c,
      ),
    );
  }, [activeId, stopAudio]);

  const generateSmartTitle = useCallback(async (conversationId: string, prompt: string) => {
    try {
      const response = await fetch('/api/title', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      if (!response.ok) return;
      const data = (await response.json()) as { title?: string };
      if (data.title && data.title.trim()) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId && c.title === 'New chat'
              ? { ...c, title: data.title!.trim() }
              : c,
          ),
        );
      }
    } catch {
      // Fall back to keeping the quick fallback title
    }
  }, []);

  const streamCompletion = useCallback(
    async (
      conversationId: string,
      historyForModel: ChatMessage[],
      assistantMessageId: string,
      runSettings: AssistantSettings,
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setStreamingMessageId(assistantMessageId);
      setStreamingStatus(null);
      shouldAutoScrollRef.current = true;

      const patchAssistant = (updater: (msg: ChatMessage) => ChatMessage) => {
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== conversationId) return c;
            return {
              ...c,
              updatedAt: Date.now(),
              messages: c.messages.map((m) =>
                m.id === assistantMessageId ? updater(m) : m,
              ),
            };
          }),
        );
      };

      try {
        const response = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyForModel.map((m) => ({
              role: m.role,
              content: m.content,
              attachments: m.attachments?.map((a) => ({
                name: a.name,
                mimeType: a.mimeType,
                kind: a.kind,
                data: a.data,
              })),
            })),
            model: runSettings.model,
            systemPrompt: runSettings.systemPrompt,
            thinkingLevel: runSettings.thinkingLevel,
            useWebSearch: runSettings.useWebSearch,
            useUrlContext: runSettings.useUrlContext,
          }),
        });

        if (!response.ok) {
          let errMsg = `Request failed (${response.status}).`;
          try {
            const payload = (await response.json()) as { error?: string };
            if (payload.error) errMsg = payload.error;
          } catch {
            // Keep default message
          }
          patchAssistant((m) => ({ ...m, error: errMsg }));
          return;
        }

        const reader = response.body?.getReader();
        if (!reader) {
          patchAssistant((m) => ({ ...m, error: 'Streaming response body was empty.' }));
          return;
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const dataLines = frame
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trim());

            if (dataLines.length === 0) continue;
            const rawJson = dataLines.join('');
            let event: {
              type?: string;
              delta?: string;
              text?: string;
              status?: string;
              sources?: CitationSource[];
              error?: string;
            };
            try {
              event = JSON.parse(rawJson);
            } catch {
              continue;
            }

            if (event.type === 'text' && typeof event.delta === 'string') {
              setStreamingStatus(null);
              patchAssistant((m) => ({ ...m, content: m.content + event.delta }));
            } else if (event.type === 'thought' && typeof event.delta === 'string') {
              patchAssistant((m) => ({ ...m, thought: (m.thought ?? '') + event.delta }));
            } else if (event.type === 'thought_replace' && typeof event.text === 'string') {
              patchAssistant((m) => ({ ...m, thought: event.text }));
            } else if (event.type === 'status' && typeof event.status === 'string') {
              setStreamingStatus(event.status);
            } else if (event.type === 'sources' && Array.isArray(event.sources)) {
              patchAssistant((m) => {
                const existing = m.sources ?? [];
                const seen = new Set(existing.map((s) => s.url));
                const merged = [...existing];
                for (const s of event.sources!) {
                  if (s.url && !seen.has(s.url)) {
                    seen.add(s.url);
                    merged.push(s);
                  }
                }
                return { ...m, sources: merged };
              });
            } else if (event.type === 'error' && event.error) {
              patchAssistant((m) => ({ ...m, error: event.error }));
            }
          }
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
        patchAssistant((m) => ({
          ...m,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while streaming the response.',
        }));
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setStreamingMessageId((curr) => (curr === assistantMessageId ? null : curr));
        setStreamingStatus(null);
      }
    },
    [],
  );

  const sendMessage = useCallback(
    (overrideText?: string, overrideSettings?: Partial<AssistantSettings>) => {
      const text = (overrideText !== undefined ? overrideText : input).trim();
      const outgoingAttachments = overrideText !== undefined ? [] : attachments;

      if (!text && outgoingAttachments.length === 0) return;
      if (streamingMessageId) return;

      const effectiveSettings: AssistantSettings = {
        ...settings,
        ...(overrideSettings ?? {}),
      };
      if (overrideSettings) {
        setSettings(effectiveSettings);
      }

      let conv = activeConversation;
      let isFirstMessage = false;

      if (!conv) {
        conv = createConversation(effectiveSettings);
        isFirstMessage = true;
      } else {
        isFirstMessage = conv.messages.length === 0;
      }

      const userMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: text,
        attachments: outgoingAttachments.length > 0 ? outgoingAttachments : undefined,
        createdAt: Date.now(),
      };

      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: '',
        model: effectiveSettings.model,
        createdAt: Date.now(),
      };

      const nextHistory = [...conv.messages, userMessage];
      const updatedConv: Conversation = {
        ...conv,
        model: effectiveSettings.model,
        thinkingLevel: effectiveSettings.thinkingLevel,
        systemPrompt: effectiveSettings.systemPrompt,
        useWebSearch: effectiveSettings.useWebSearch,
        useUrlContext: effectiveSettings.useUrlContext,
        messages: [...nextHistory, assistantMessage],
        updatedAt: Date.now(),
      };

      setConversations((prev) => {
        const exists = prev.some((c) => c.id === updatedConv.id);
        if (exists) {
          return prev.map((c) => (c.id === updatedConv.id ? updatedConv : c));
        }
        return [updatedConv, ...prev];
      });
      setActiveId(updatedConv.id);

      if (overrideText === undefined) {
        setInput('');
        setAttachments([]);
      }

      if (isFirstMessage && text) {
        void generateSmartTitle(updatedConv.id, text);
      }

      void streamCompletion(updatedConv.id, nextHistory, assistantMessage.id, effectiveSettings);
    },
    [
      activeConversation,
      attachments,
      generateSmartTitle,
      input,
      settings,
      streamCompletion,
      streamingMessageId,
    ],
  );

  const handleStopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreamingMessageId(null);
    setStreamingStatus(null);
  }, []);

  const handleRegenerate = useCallback(
    (assistantMessageId: string) => {
      if (!activeConversation || streamingMessageId) return;
      const idx = activeConversation.messages.findIndex((m) => m.id === assistantMessageId);
      if (idx <= 0) return;

      const historyUpToUser = activeConversation.messages.slice(0, idx);
      const newAssistantId = crypto.randomUUID();
      const freshAssistant: ChatMessage = {
        id: newAssistantId,
        role: 'assistant',
        content: '',
        model: settings.model,
        createdAt: Date.now(),
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? {
                ...c,
                messages: [...historyUpToUser, freshAssistant],
                updatedAt: Date.now(),
              }
            : c,
        ),
      );

      void streamCompletion(activeConversation.id, historyUpToUser, newAssistantId, settings);
    },
    [activeConversation, settings, streamCompletion, streamingMessageId],
  );

  const handleEditUserMessage = useCallback(
    (messageId: string, newContent: string) => {
      if (!activeConversation || streamingMessageId) return;
      const idx = activeConversation.messages.findIndex((m) => m.id === messageId);
      if (idx < 0) return;

      const editedUser: ChatMessage = {
        ...activeConversation.messages[idx],
        content: newContent,
        createdAt: Date.now(),
      };
      const historyForModel = [...activeConversation.messages.slice(0, idx), editedUser];
      const newAssistantId = crypto.randomUUID();
      const freshAssistant: ChatMessage = {
        id: newAssistantId,
        role: 'assistant',
        content: '',
        model: settings.model,
        createdAt: Date.now(),
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? {
                ...c,
                messages: [...historyForModel, freshAssistant],
                updatedAt: Date.now(),
              }
            : c,
        ),
      );

      void streamCompletion(activeConversation.id, historyForModel, newAssistantId, settings);
    },
    [activeConversation, settings, streamCompletion, streamingMessageId],
  );

  const handleCopy = useCallback((content: string) => {
    void navigator.clipboard?.writeText(content);
  }, []);

  const handleToggleSpeak = useCallback(
    async (message: ChatMessage) => {
      if (speakingMessageId === message.id) {
        stopAudio();
        return;
      }

      stopAudio();
      setLoadingSpeechId(message.id);

      try {
        const response = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: message.content,
            voice: settings.voice,
          }),
        });
        const payload = (await response.json()) as {
          audioData?: string;
          mimeType?: string;
          error?: string;
        };

        if (!response.ok || !payload.audioData) {
          throw new Error(payload.error || 'Could not generate speech audio.');
        }

        const binary = atob(payload.audioData);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: payload.mimeType || 'audio/wav' });
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;

        const audio = new Audio(url);
        audioRef.current = audio;

        audio.onended = () => {
          stopAudio();
        };
        audio.onerror = () => {
          stopAudio();
          setNotice('Audio playback failed in this browser.');
        };

        setLoadingSpeechId(null);
        setSpeakingMessageId(message.id);
        await audio.play();
      } catch (err) {
        stopAudio();
        setNotice(err instanceof Error ? err.message : 'Speech playback failed.');
      }
    },
    [settings.voice, speakingMessageId, stopAudio],
  );

  // Drag-and-drop file attachment handling on the main workspace
  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);

    const files = Array.from(e.dataTransfer?.files ?? []);
    if (!files.length) return;

    const remaining = Math.max(0, 5 - attachments.length);
    if (remaining === 0) {
      setNotice('You can attach up to 5 files per message.');
      return;
    }

    const added: Attachment[] = [];
    for (const file of files.slice(0, remaining)) {
      try {
        added.push(await readFileAsAttachment(file));
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Could not attach dropped file.');
      }
    }
    if (added.length) {
      setAttachments((prev) => [...prev, ...added]);
    }
  };

  const activeModelMeta =
    MODEL_OPTIONS.find((m) => m.id === settings.model) ?? MODEL_OPTIONS[0];

  const messages = activeConversation?.messages ?? [];

  return (
    <div
      className="relative flex h-full w-full overflow-hidden bg-white dark:bg-[#0e1116] text-neutral-900 dark:text-neutral-100"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/85 dark:bg-[#0e1116]/85 backdrop-blur-xs pointer-events-none">
          <div className="px-8 py-6 rounded-2xl border-2 border-dashed border-teal-600 dark:border-teal-400 text-center">
            <p className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              Drop files to attach
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Images, PDFs, audio, or text and code files
            </p>
          </div>
        </div>
      )}

      {/* Left Sidebar */}
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        open={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onRenameChat={handleRenameChat}
        onDeleteChat={handleDeleteChat}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Main Workspace */}
      <main className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top bar */}
        <header className="flex items-center justify-between gap-4 h-14 px-4 shrink-0 border-b border-neutral-200/70 dark:border-neutral-800/70">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="p-2 rounded-lg text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors shrink-0 cursor-pointer"
              aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            >
              <PanelLeft className="w-4 h-4" />
            </button>

            {!sidebarOpen && (
              <button
                type="button"
                onClick={handleNewChat}
                className="p-2 rounded-lg text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors shrink-0 cursor-pointer"
                aria-label="New chat"
                title="New chat"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
            )}

            {/* Header model switcher */}
            <div ref={modelMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setModelMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-sm font-semibold text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-expanded={modelMenuOpen}
                aria-haspopup="listbox"
              >
                <span>{activeModelMeta.label}</span>
                <ChevronDown className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />
              </button>

              {modelMenuOpen && (
                <div
                  role="listbox"
                  className="absolute left-0 mt-1.5 w-[280px] rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#161b23] shadow-lg p-1.5 z-30"
                >
                  {MODEL_OPTIONS.map((model) => {
                    const selected = model.id === settings.model;
                    return (
                      <button
                        key={model.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => handleSelectModel(model.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors cursor-pointer ${
                          selected
                            ? 'bg-neutral-100 dark:bg-neutral-800'
                            : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                        }`}
                      >
                        <div className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
                          {model.label}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {model.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="p-2 rounded-lg text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-lg text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              aria-label="Open assistant settings"
              title="Assistant settings"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Inline non-blocking notification */}
        {notice && (
          <div className="w-full max-w-[760px] mx-auto px-4 pt-3 shrink-0">
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="p-0.5 rounded hover:bg-amber-200/50 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
                aria-label="Dismiss message"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Chat thread or Empty state */}
        <div
          ref={scrollContainerRef}
          onScroll={handleThreadScroll}
          className="flex-1 overflow-y-auto"
        >
          {messages.length === 0 ? (
            <div className="min-h-full flex flex-col items-center justify-center px-4 py-10 max-w-[760px] mx-auto">
              <div className="text-center mb-8">
                <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-50 [text-wrap:balance]">
                  What can I help you with?
                </h1>
                <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
                  Stream answers, search the web with sources, attach files, or dictate a message.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() =>
                      sendMessage(
                        item.prompt,
                        item.webSearch ? { useWebSearch: true } : undefined,
                      )
                    }
                    className="text-left p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13171e] hover:border-neutral-300 dark:hover:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-[#171c25] transition-colors cursor-pointer"
                  >
                    <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {item.title}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                      {item.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="w-full max-w-[760px] mx-auto px-4 py-7 space-y-7">
              {messages.map((msg) => (
                <MessageItem
                  key={msg.id}
                  message={msg}
                  isStreaming={msg.id === streamingMessageId}
                  streamingStatus={msg.id === streamingMessageId ? streamingStatus : null}
                  isSpeaking={speakingMessageId === msg.id}
                  isLoadingSpeech={loadingSpeechId === msg.id}
                  onCopy={handleCopy}
                  onRegenerate={
                    msg.role === 'assistant' && !streamingMessageId
                      ? () => handleRegenerate(msg.id)
                      : undefined
                  }
                  onEditUserMessage={handleEditUserMessage}
                  onToggleSpeak={handleToggleSpeak}
                />
              ))}
            </div>
          )}
        </div>

        {/* Bottom Composer */}
        <div className="shrink-0">
          <Composer
            value={input}
            onChange={setInput}
            attachments={attachments}
            onAddAttachments={(items) => setAttachments((prev) => [...prev, ...items])}
            onRemoveAttachment={(id) =>
              setAttachments((prev) => prev.filter((item) => item.id !== id))
            }
            useWebSearch={settings.useWebSearch}
            onToggleWebSearch={() =>
              handleUpdateSettings({ useWebSearch: !settings.useWebSearch })
            }
            useUrlContext={settings.useUrlContext}
            onToggleUrlContext={() =>
              handleUpdateSettings({ useUrlContext: !settings.useUrlContext })
            }
            isStreaming={Boolean(streamingMessageId)}
            onSend={() => sendMessage()}
            onStop={handleStopStreaming}
            onError={setNotice}
          />
        </div>
      </main>

      {/* Settings Drawer */}
      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        hasMessages={messages.length > 0}
        onExportMarkdown={() => {
          if (activeConversation) exportConversationMarkdown(activeConversation);
        }}
        onExportJson={() => {
          if (activeConversation) exportConversationJson(activeConversation);
        }}
        onClearConversation={handleClearConversation}
      />
    </div>
  );
}
