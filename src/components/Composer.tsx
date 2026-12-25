import {
  ArrowUp,
  FileAudio,
  FileCode2,
  FileText,
  Globe,
  Link2,
  Loader2,
  Mic,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import type { Attachment } from '../types/chat';
import { formatFileSize, readFileAsAttachment } from '../utils/storage';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachments: Attachment[];
  onAddAttachments: (items: Attachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  useWebSearch: boolean;
  onToggleWebSearch: () => void;
  useUrlContext: boolean;
  onToggleUrlContext: () => void;
  isStreaming: boolean;
  onSend: () => void;
  onStop: () => void;
  onError: (msg: string) => void;
}

const ACCEPTED_FILES =
  'image/png,image/jpeg,image/webp,image/gif,application/pdf,audio/*,text/*,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.go,.rs,.sql,.yaml,.yml,.html,.css';

export function Composer({
  value,
  onChange,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  useWebSearch,
  onToggleWebSearch,
  useUrlContext,
  onToggleUrlContext,
  isStreaming,
  onSend,
  onStop,
  onError,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  // Auto-grow textarea height smoothly up to a comfortable cap
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  // Release mic stream on unmount
  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !isStreaming && !isTranscribing;

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) onSend();
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;

    const remaining = Math.max(0, 5 - attachments.length);
    if (remaining === 0) {
      onError('You can attach up to 5 files per message.');
      return;
    }

    const picked = files.slice(0, remaining);
    const added: Attachment[] = [];
    for (const file of picked) {
      try {
        added.push(await readFileAsAttachment(file));
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Failed to attach file.');
      }
    }
    if (added.length > 0) {
      onAddAttachments(added);
    }
  };

  const stopTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  const transcribeAudioBlob = async (blob: Blob, mimeType: string) => {
    setIsTranscribing(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Could not read recorded audio.'));
        reader.readAsDataURL(blob);
      });

      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: base64, mimeType }),
      });

      const payload = (await response.json()) as { text?: string; error?: string };
      if (!response.ok) {
        throw new Error(payload.error || 'Transcription failed.');
      }

      const transcript = (payload.text ?? '').trim();
      if (transcript) {
        onChange(value.trim() ? `${value.trim()} ${transcript}` : transcript);
        textareaRef.current?.focus();
      } else {
        onError('No speech was detected in that recording.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not transcribe audio.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        stopTracks();
        if (blob.size > 200) {
          void transcribeAudioBlob(blob, finalMime);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      stopTracks();
      onError('Microphone permission was denied. Allow microphone access to dictate messages.');
    }
  };

  return (
    <div className="w-full max-w-[760px] mx-auto px-4 pb-4 pt-2">
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-[#f8f9fb] dark:bg-[#161b23] focus-within:border-neutral-400 dark:focus-within:border-neutral-600 transition-colors">
        {/* Attached files preview row */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="relative flex items-center gap-2 pr-7 pl-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0e1116]"
              >
                {att.kind === 'image' && att.data ? (
                  <img
                    src={`data:${att.mimeType};base64,${att.data}`}
                    alt={att.name}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded object-cover shrink-0"
                  />
                ) : att.kind === 'audio' ? (
                  <FileAudio className="w-4 h-4 text-neutral-500 shrink-0" />
                ) : att.kind === 'text' ? (
                  <FileCode2 className="w-4 h-4 text-neutral-500 shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-neutral-500 shrink-0" />
                )}
                <div className="min-w-0 max-w-[150px]">
                  <div className="text-[11px] font-medium text-neutral-800 dark:text-neutral-200 truncate">
                    {att.name}
                  </div>
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {formatFileSize(att.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  className="p-0.5 rounded-full text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 absolute right-1.5 top-1.5 cursor-pointer"
                  aria-label={`Remove ${att.name}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Message textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder={
            isRecording
              ? 'Listening... tap stop when finished'
              : isTranscribing
                ? 'Transcribing voice note...'
                : 'Message Loom Chat...'
          }
          className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-relaxed text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none max-h-[200px]"
        />

        {/* Bottom action toolbar */}
        <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
          <div className="flex items-center gap-1 flex-wrap">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_FILES}
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              title="Attach files (images, PDF, audio, code/text)"
              aria-label="Attach files"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleToggleRecording}
              disabled={isTranscribing}
              className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                isRecording
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
              }`}
              title={isRecording ? 'Stop recording' : 'Voice dictation'}
              aria-label={isRecording ? 'Stop recording' : 'Start voice dictation'}
            >
              {isTranscribing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isRecording ? (
                <Square className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
              {(isRecording || isTranscribing) && (
                <span>{isRecording ? 'Stop' : 'Transcribing'}</span>
              )}
            </button>

            <span className="h-4 w-px bg-neutral-200 dark:bg-neutral-700 mx-1 hidden sm:block" aria-hidden="true" />

            <button
              type="button"
              onClick={onToggleWebSearch}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                useWebSearch
                  ? 'bg-teal-700/12 dark:bg-teal-400/15 text-teal-800 dark:text-teal-300 border border-teal-700/25 dark:border-teal-400/30'
                  : 'text-neutral-600 dark:text-neutral-400 border border-transparent hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
              }`}
              aria-pressed={useWebSearch}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>

            <button
              type="button"
              onClick={onToggleUrlContext}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                useUrlContext
                  ? 'bg-teal-700/12 dark:bg-teal-400/15 text-teal-800 dark:text-teal-300 border border-teal-700/25 dark:border-teal-400/30'
                  : 'text-neutral-600 dark:text-neutral-400 border border-transparent hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
              }`}
              aria-pressed={useUrlContext}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>URLs</span>
            </button>
          </div>

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:bg-neutral-800 dark:hover:bg-white transition-colors shrink-0 cursor-pointer"
              aria-label="Stop generating"
              title="Stop generating"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!canSend}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:bg-neutral-800 dark:hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
              aria-label="Send message"
              title="Send message"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <p className="mt-2 text-center text-[11px] text-neutral-400 dark:text-neutral-500">
        Enter to send · Shift+Enter for new line · Chats are stored locally in this browser
      </p>
    </div>
  );
}
