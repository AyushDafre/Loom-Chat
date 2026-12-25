export type ModelId = 'gemini-helium' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export type TtsVoice = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type MessageRole = 'user' | 'assistant';

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'audio' | 'document' | 'text';
  data: string; // base64 string (no data: prefix) for binary, or raw text for text files
}

export interface CitationSource {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  thought?: string;
  sources?: CitationSource[];
  attachments?: Attachment[];
  model?: ModelId;
  createdAt: number;
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  systemPrompt: string;
  model: ModelId;
  thinkingLevel: ThinkingLevel;
  useWebSearch: boolean;
  useUrlContext: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AssistantSettings {
  model: ModelId;
  thinkingLevel: ThinkingLevel;
  systemPrompt: string;
  useWebSearch: boolean;
  useUrlContext: boolean;
  voice: TtsVoice;
}

export interface ModelOption {
  id: ModelId;
  label: string;
  shortLabel: string;
  description: string;
  supportsMinimalThinking: boolean;
}

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    shortLabel: 'Helium',
    description: 'Balanced speed, reasoning, and multimodal chat.',
    supportsMinimalThinking: true,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    shortLabel: 'Hydrogen',
    description: 'Stronger reasoning for coding, analysis, and complex prompts.',
    supportsMinimalThinking: false,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    shortLabel: 'Flash Lite',
    description: 'Lowest latency for quick answers and drafting.',
    supportsMinimalThinking: true,
  },
];

export const TTS_VOICES: { id: TtsVoice; label: string; tone: string }[] = [
  { id: 'Kore', label: 'Kore', tone: 'Calm & clear' },
  { id: 'Puck', label: 'Puck', tone: 'Warm & lively' },
  { id: 'Charon', label: 'Charon', tone: 'Measured & deep' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Crisp & direct' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Light & bright' },
];

export interface PersonaPreset {
  id: string;
  label: string;
  description: string;
  prompt: string;
}

export const PERSONA_PRESETS: PersonaPreset[] = [
  {
    id: 'default',
    label: 'General Assistant',
    description: 'Helpful, concise, and accurate.',
    prompt: 'You are a helpful, concise, and accurate AI assistant. Format responses cleanly with Markdown when useful.',
  },
  {
    id: 'engineer',
    label: 'Software Engineer',
    description: 'Production-ready code and clear tradeoffs.',
    prompt:
      'You are a senior software engineer. Provide clean, well-structured, production-ready code, briefly explain key tradeoffs, and call out edge cases without unnecessary fluff.',
  },
  {
    id: 'researcher',
    label: 'Research Analyst',
    description: 'Structured synthesis with cited evidence.',
    prompt:
      'You are a thorough research analyst. Break questions down systematically, distinguish established facts from uncertainty, summarize key takeaways first, and cite sources when web search is enabled.',
  },
  {
    id: 'editor',
    label: 'Writing Editor',
    description: 'Tight prose, clarity, and natural tone.',
    prompt:
      'You are an experienced editor. Improve clarity, rhythm, and precision while preserving the author’s voice. Avoid clichés and filler words.',
  },
  {
    id: 'tutor',
    label: 'Patient Tutor',
    description: 'Step-by-step explanations with examples.',
    prompt:
      'You are a patient, clear tutor. Explain concepts from first principles using concrete examples, then suggest one quick check-for-understanding question.',
  },
];

export const DEFAULT_SETTINGS: AssistantSettings = {
  model: 'gemini-helium',
  thinkingLevel: 'medium',
  systemPrompt: PERSONA_PRESETS[0].prompt,
  useWebSearch: false,
  useUrlContext: false,
  voice: 'Kore',
};
