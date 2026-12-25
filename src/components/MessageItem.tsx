import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileAudio,
  FileCode2,
  FileText,
  Loader2,
  Pencil,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { useState } from 'react';
import { MODEL_OPTIONS, type Attachment, type ChatMessage } from '../types/chat';
import { formatFileSize, formatTime, isSafeLink, safeDomain } from '../utils/storage';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageItemProps {
  message: ChatMessage;
  isStreaming: boolean;
  streamingStatus?: string | null;
  isSpeaking: boolean;
  isLoadingSpeech: boolean;
  onCopy: (content: string) => void;
  onRegenerate?: () => void;
  onEditUserMessage?: (messageId: string, newContent: string) => void;
  onToggleSpeak: (message: ChatMessage) => void;
}

function AttachmentCard({ attachment }: { attachment: Attachment }) {
  if (attachment.kind === 'image' && attachment.data) {
    return (
      <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700/80 bg-neutral-100 dark:bg-neutral-900 max-w-[220px]">
        <img
          src={`data:${attachment.mimeType};base64,${attachment.data}`}
          alt={attachment.name}
          referrerPolicy="no-referrer"
          className="block max-h-[160px] w-full object-cover"
        />
      </div>
    );
  }

  const Icon =
    attachment.kind === 'audio'
      ? FileAudio
      : attachment.kind === 'text'
        ? FileCode2
        : FileText;

  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#161b23] max-w-[240px]">
      <Icon className="w-4 h-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
      <div className="min-w-0">
        <div className="text-xs font-medium text-neutral-800 dark:text-neutral-200 truncate">
          {attachment.name}
        </div>
        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
          {formatFileSize(attachment.size)}
        </div>
      </div>
    </div>
  );
}

export function MessageItem({
  message,
  isStreaming,
  streamingStatus,
  isSpeaking,
  isLoadingSpeech,
  onCopy,
  onRegenerate,
  onEditUserMessage,
  onToggleSpeak,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [showThought, setShowThought] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const handleCopy = () => {
    onCopy(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (message.role === 'user') {
    return (
      <div className="group flex flex-col items-end">
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2 mb-2">
            {message.attachments.map((att) => (
              <AttachmentCard key={att.id} attachment={att} />
            ))}
          </div>
        )}

        {isEditing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = draft.trim();
              if (trimmed && onEditUserMessage) {
                onEditUserMessage(message.id, trimmed);
              }
              setIsEditing(false);
            }}
            className="w-full max-w-[620px] rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#161b23] p-3"
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              autoFocus
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-neutral-900 dark:text-neutral-100 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2 mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setDraft(message.content);
                  setIsEditing(false);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!draft.trim()}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:bg-neutral-800 dark:hover:bg-white disabled:opacity-40 transition-colors cursor-pointer"
              >
                Save & send
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="max-w-[82%] sm:max-w-[76%] px-4 py-2.5 rounded-2xl bg-neutral-100 dark:bg-[#1c222c] text-neutral-900 dark:text-neutral-100 text-[15px] leading-relaxed whitespace-pre-wrap break-words">
              {message.content}
            </div>
            <div className="flex items-center gap-1 mt-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
              <span className="text-[11px] text-neutral-400 mr-1.5 tabular-nums">
                {formatTime(message.createdAt)}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                aria-label="Copy message"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              {onEditUserMessage && !isStreaming && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(message.content);
                    setIsEditing(true);
                  }}
                  className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                  aria-label="Edit message"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  const modelMeta = MODEL_OPTIONS.find((m) => m.id === message.model);
  const validSources = (message.sources ?? []).filter((s) => isSafeLink(s.url));

  return (
    <div className="group flex flex-col items-start">
      {/* Collapsible reasoning summary when available */}
      {message.thought && message.thought.trim().length > 0 && (
        <div className="mb-2.5 w-full">
          <button
            type="button"
            onClick={() => setShowThought((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors cursor-pointer"
          >
            {showThought ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <span>Reasoning notes</span>
          </button>
          {showThought && (
            <div className="mt-2 px-3.5 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-[#141820] text-xs leading-relaxed text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap">
              {message.thought}
            </div>
          )}
        </div>
      )}

      {/* Streaming progress state before first content token */}
      {isStreaming && !message.content && !message.error && (
        <div className="flex items-center gap-2 py-1 text-sm text-neutral-500 dark:text-neutral-400">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>{streamingStatus || 'Generating response...'}</span>
        </div>
      )}

      {/* Main assistant markdown content */}
      {message.content && (
        <div className="w-full min-w-0">
          <MarkdownRenderer content={message.content} />
          {isStreaming && (
            <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              {streamingStatus ? `${streamingStatus}...` : 'Streaming...'}
            </div>
          )}
        </div>
      )}

      {/* Error feedback */}
      {message.error && (
        <div className="mt-2 w-full flex items-start gap-2.5 px-3.5 py-3 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/30 text-sm text-red-800 dark:text-red-300">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
          <div className="flex-1 min-w-0">
            <p className="font-medium text-xs text-red-900 dark:text-red-200 mb-0.5">
              Request failed
            </p>
            <p className="text-[13px] leading-snug">{message.error}</p>
            {onRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-300 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Try again</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Grounded search citation links */}
      {validSources.length > 0 && (
        <div className="mt-3.5 pt-3 border-t border-neutral-200/80 dark:border-neutral-800/80 w-full">
          <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
            Sources
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {validSources.map((src, idx) => (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-teal-700 dark:text-teal-400 hover:underline max-w-[260px] truncate"
                title={src.title || src.url}
              >
                <span className="tabular-nums text-neutral-400 dark:text-neutral-500">
                  {idx + 1}.
                </span>
                <span className="truncate">{src.title || safeDomain(src.url)}</span>
                <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Action bar & quiet metadata */}
      {!isStreaming && (message.content || message.error) && (
        <div className="flex flex-wrap items-center gap-1 mt-2 text-neutral-500 dark:text-neutral-400">
          {message.content && (
            <>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                aria-label="Copy response"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span className="text-teal-700 dark:text-teal-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onToggleSpeak(message)}
                disabled={isLoadingSpeech}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs transition-colors cursor-pointer disabled:opacity-60 ${
                  isSpeaking
                    ? 'text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40'
                    : 'hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
                aria-label={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
              >
                {isLoadingSpeech ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Preparing</span>
                  </>
                ) : isSpeaking ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Read aloud</span>
                  </>
                )}
              </button>
            </>
          )}

          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              aria-label="Regenerate response"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Regenerate</span>
            </button>
          )}

          <span className="ml-1.5 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums whitespace-nowrap">
            {modelMeta ? `${modelMeta.shortLabel} · ` : ''}
            {formatTime(message.createdAt)}
          </span>
        </div>
      )}
    </div>
  );
}
