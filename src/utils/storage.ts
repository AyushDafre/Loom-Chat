import {
  DEFAULT_SETTINGS,
  type AssistantSettings,
  type Attachment,
  type Conversation,
} from '../types/chat';

const STORAGE_CONVERSATIONS_KEY = 'loom-chat-conversations-v1';
const STORAGE_SETTINGS_KEY = 'loom-chat-settings-v1';
const STORAGE_ACTIVE_ID_KEY = 'loom-chat-active-id-v1';
const STORAGE_THEME_KEY = 'loom-chat-theme';

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages));
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    // Strip heavy binary attachment base64 payloads if quota gets tight
    localStorage.setItem(STORAGE_CONVERSATIONS_KEY, JSON.stringify(conversations));
  } catch {
    try {
      const compact = conversations.map((c) => ({
        ...c,
        messages: c.messages.map((m) => ({
          ...m,
          attachments: m.attachments?.map((a) =>
            a.kind === 'text' ? a : { ...a, data: '' },
          ),
        })),
      }));
      localStorage.setItem(STORAGE_CONVERSATIONS_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
}

export function loadSettings(): AssistantSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AssistantSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AssistantSettings): void {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadActiveConversationId(): string | null {
  try {
    return localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function saveActiveConversationId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(STORAGE_ACTIVE_ID_KEY, id);
    } else {
      localStorage.removeItem(STORAGE_ACTIVE_ID_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // Ignore
  }
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(STORAGE_THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

export function createConversation(settings: AssistantSettings): Conversation {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    title: 'New chat',
    messages: [],
    systemPrompt: settings.systemPrompt,
    model: settings.model,
    thinkingLevel: settings.thinkingLevel,
    useWebSearch: settings.useWebSearch,
    useUrlContext: settings.useUrlContext,
    createdAt: now,
    updatedAt: now,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function safeDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function isSafeLink(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'yaml', 'yml',
  'js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'py', 'rb', 'go', 'rs',
  'java', 'kt', 'c', 'cpp', 'h', 'hpp', 'cs', 'php', 'sql', 'sh',
  'bash', 'zsh', 'html', 'css', 'scss', 'toml', 'ini', 'log', 'env',
]);

export async function readFileAsAttachment(file: File): Promise<Attachment> {
  const maxBytes = 10 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`"${file.name}" exceeds the 10 MB attachment limit.`);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isText =
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    file.type === 'application/xml' ||
    TEXT_EXTENSIONS.has(ext);

  if (isText) {
    const text = await file.text();
    return {
      id: crypto.randomUUID(),
      name: file.name,
      mimeType: file.type || 'text/plain',
      size: file.size,
      kind: 'text',
      data: text.slice(0, 200_000),
    };
  }

  const kind: Attachment['kind'] = file.type.startsWith('image/')
    ? 'image'
    : file.type.startsWith('audio/')
      ? 'audio'
      : 'document';

  const supportedBinary =
    kind === 'image' || kind === 'audio' || file.type === 'application/pdf';
  if (!supportedBinary) {
    throw new Error(
      `Unsupported file type for "${file.name}". Try images, PDF, audio, or text/code files.`,
    );
  }

  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });

  return {
    id: crypto.randomUUID(),
    name: file.name,
    mimeType: file.type,
    size: file.size,
    kind,
    data: base64,
  };
}

export function exportConversationMarkdown(conv: Conversation): void {
  const lines: string[] = [
    `# ${conv.title}`,
    '',
    `Model: ${conv.model} | Thinking: ${conv.thinkingLevel} | Updated: ${new Date(conv.updatedAt).toLocaleString()}`,
    '',
  ];

  for (const msg of conv.messages) {
    lines.push(`## ${msg.role === 'user' ? 'You' : 'Assistant'}`);
    lines.push('');
    lines.push(msg.content);
    if (msg.sources && msg.sources.length > 0) {
      lines.push('');
      lines.push('Sources:');
      for (const s of msg.sources) {
        lines.push(`- [${s.title || safeDomain(s.url)}](${s.url})`);
      }
    }
    lines.push('');
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${sanitizeFilename(conv.title)}.md`);
}

export function exportConversationJson(conv: Conversation): void {
  const blob = new Blob([JSON.stringify(conv, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `${sanitizeFilename(conv.title)}.json`);
}

function sanitizeFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'conversation'
  );
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
