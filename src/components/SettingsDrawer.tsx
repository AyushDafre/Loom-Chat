import { Download, RotateCcw, Trash2, X } from 'lucide-react';
import {
  MODEL_OPTIONS,
  PERSONA_PRESETS,
  TTS_VOICES,
  type AssistantSettings,
  type ModelId,
  type ThinkingLevel,
  type TtsVoice,
} from '../types/chat';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: AssistantSettings;
  onUpdateSettings: (patch: Partial<AssistantSettings>) => void;
  hasMessages: boolean;
  onExportMarkdown: () => void;
  onExportJson: () => void;
  onClearConversation: () => void;
}

const THINKING_LEVELS: { id: ThinkingLevel; label: string }[] = [
  { id: 'minimal', label: 'Minimal' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

export function SettingsDrawer({
  open,
  onClose,
  settings,
  onUpdateSettings,
  hasMessages,
  onExportMarkdown,
  onExportJson,
  onClearConversation,
}: SettingsDrawerProps) {
  if (!open) return null;

  const activeModelMeta =
    MODEL_OPTIONS.find((m) => m.id === settings.model) ?? MODEL_OPTIONS[0];

  const handleModelChange = (model: ModelId) => {
    const nextMeta = MODEL_OPTIONS.find((m) => m.id === model);
    if (nextMeta && !nextMeta.supportsMinimalThinking && settings.thinkingLevel === 'minimal') {
      onUpdateSettings({ model, thinkingLevel: 'low' });
    } else {
      onUpdateSettings({ model });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Assistant settings">
      <div
        className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col w-full max-w-[380px] h-full bg-white dark:bg-[#13171e] border-l border-neutral-200 dark:border-neutral-800">
        {/* Header */}
        <div className="flex items-center justify-between h-14 px-5 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
            Assistant settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Model Selection */}
          <section>
            <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 mb-2.5">
              Model
            </h3>
            <div className="space-y-2">
              {MODEL_OPTIONS.map((model) => {
                const selected = model.id === settings.model;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => handleModelChange(model.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'border-teal-700 dark:border-teal-400 bg-teal-50/60 dark:bg-teal-950/30'
                        : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                    }`}
                  >
                    <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {model.label}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {model.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Thinking depth */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                Reasoning depth
              </h3>
              <span className="text-xs text-neutral-500 dark:text-neutral-400 capitalize">
                {settings.thinkingLevel}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-[#0e1116] border border-neutral-200/80 dark:border-neutral-800">
              {THINKING_LEVELS.map((lvl) => {
                const disabled = lvl.id === 'minimal' && !activeModelMeta.supportsMinimalThinking;
                const active = settings.thinkingLevel === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onUpdateSettings({ thinkingLevel: lvl.id })}
                    className={`py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-white dark:bg-[#1c222c] text-neutral-900 dark:text-neutral-100 shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                    title={disabled ? `${activeModelMeta.label} starts at Low reasoning` : undefined}
                  >
                    {lvl.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1.5">
              Higher depth gives more thorough answers; lower depth replies faster.
            </p>
          </section>

          {/* Persona Presets & System Prompt */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                System prompt
              </h3>
              <button
                type="button"
                onClick={() => onUpdateSettings({ systemPrompt: PERSONA_PRESETS[0].prompt })}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {PERSONA_PRESETS.map((preset) => {
                const isActive = settings.systemPrompt.trim() === preset.prompt.trim();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateSettings({ systemPrompt: preset.prompt })}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'border-teal-700 dark:border-teal-400 bg-teal-50/70 dark:bg-teal-950/35 text-teal-800 dark:text-teal-300'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <textarea
              value={settings.systemPrompt}
              onChange={(e) => onUpdateSettings({ systemPrompt: e.target.value })}
              rows={4}
              placeholder="Guide how the assistant should respond..."
              className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0e1116] px-3 py-2.5 text-xs leading-relaxed text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600 dark:focus:border-teal-500 resize-y"
            />
          </section>

          {/* Voice settings */}
          <section>
            <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 mb-2">
              Read-aloud voice
            </h3>
            <div className="grid grid-cols-1 gap-1.5">
              {TTS_VOICES.map((v) => {
                const active = settings.voice === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onUpdateSettings({ voice: v.id as TtsVoice })}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-teal-700 dark:border-teal-400 bg-teal-50/60 dark:bg-teal-950/30 text-neutral-900 dark:text-neutral-100'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                    }`}
                  >
                    <span className="font-medium">{v.label}</span>
                    <span className="text-neutral-500 dark:text-neutral-400">{v.tone}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Export & clear */}
          <section className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
            <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 mb-2">
              Conversation
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!hasMessages}
                onClick={onExportMarkdown}
                className="flex items-center justify-center gap-1.5 h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Markdown</span>
              </button>
              <button
                type="button"
                disabled={!hasMessages}
                onClick={onExportJson}
                className="flex items-center justify-center gap-1.5 h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>
            </div>
            <button
              type="button"
              disabled={!hasMessages}
              onClick={() => {
                onClearConversation();
                onClose();
              }}
              className="w-full flex items-center justify-center gap-1.5 h-9 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear conversation</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
