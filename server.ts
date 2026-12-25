import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Primary server-side Gemini client for text, multimodal, grounding, and streaming.
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for speech transcription and text-to-speech models.
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_MODELS = new Set([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

const ALLOWED_THINKING_LEVELS = new Set(['minimal', 'low', 'medium', 'high']);

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

const ALLOWED_BINARY_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
]);

const MAX_ATTACHMENTS_PER_MESSAGE = 5;
const MAX_SINGLE_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_MESSAGES = 120;

interface IncomingAttachment {
  name?: string;
  mimeType?: string;
  kind?: string;
  data?: string;
}

interface IncomingMessage {
  role?: string;
  content?: string;
  attachments?: IncomingAttachment[];
}

interface CitationSource {
  url: string;
  title?: string;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const errorObj = err as { status?: number; code?: number; message?: string };
  const rawMessage = typeof errorObj?.message === 'string' ? errorObj.message : 'Unexpected server error.';
  const statusCode =
    typeof errorObj?.status === 'number'
      ? errorObj.status
      : typeof errorObj?.code === 'number'
        ? errorObj.code
        : 500;

  if (
    statusCode === 403 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.toLowerCase().includes('api key not valid') ||
    !process.env.GEMINI_API_KEY
  ) {
    return {
      status: statusCode >= 400 && statusCode < 600 ? statusCode : 400,
      message:
        'Please check that a valid GEMINI_API_KEY is configured in the Settings > Secrets panel and try again.',
    };
  }

  if (statusCode === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Rate limit or quota reached for this model. Wait a moment or switch to a lighter model, or select a billing-enabled key in Settings > Secrets.',
    };
  }

  if (statusCode === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: 'The selected model endpoint was not found. Please switch models and retry.',
    };
  }

  const cleanMsg = rawMessage.length > 360 ? `${rawMessage.slice(0, 360)}...` : rawMessage;
  return {
    status: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    message: cleanMsg,
  };
}

function buildContentBlocks(msg: IncomingMessage): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];
  const attachments = Array.isArray(msg.attachments) ? msg.attachments.slice(0, MAX_ATTACHMENTS_PER_MESSAGE) : [];

  for (const att of attachments) {
    if (!att || typeof att.data !== 'string' || typeof att.mimeType !== 'string') continue;

    if (att.kind === 'text') {
      const safeName = typeof att.name === 'string' ? att.name.slice(0, 120) : 'file.txt';
      blocks.push({
        type: 'text',
        text: `--- Attached file: ${safeName} ---\n${att.data.slice(0, 200_000)}\n--- End of ${safeName} ---`,
      });
      continue;
    }

    const mime = att.mimeType.toLowerCase();
    if (!ALLOWED_BINARY_MIMES.has(mime)) continue;

    // Rough byte estimate for base64 data
    const estBytes = Math.floor((att.data.length * 3) / 4);
    if (estBytes > MAX_SINGLE_ATTACHMENT_BYTES) continue;

    if (mime.startsWith('image/')) {
      blocks.push({ type: 'image', mime_type: mime, data: att.data });
    } else if (mime.startsWith('audio/')) {
      blocks.push({ type: 'audio', mime_type: mime, data: att.data });
    } else if (mime === 'application/pdf') {
      blocks.push({ type: 'document', mime_type: mime, data: att.data });
    }
  }

  const text = typeof msg.content === 'string' ? msg.content : '';
  if (text.trim().length > 0 || blocks.length === 0) {
    blocks.push({ type: 'text', text });
  }

  return blocks;
}

function extractCitationsFromSteps(steps: unknown): CitationSource[] {
  const seen = new Set<string>();
  const sources: CitationSource[] = [];
  if (!Array.isArray(steps)) return sources;

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; content?: unknown[] };
    if (s.type !== 'model_output' || !Array.isArray(s.content)) continue;

    for (const block of s.content) {
      if (!block || typeof block !== 'object') continue;
      const b = block as { type?: string; annotations?: unknown[] };
      if (b.type !== 'text' || !Array.isArray(b.annotations)) continue;

      for (const ann of b.annotations) {
        if (!ann || typeof ann !== 'object') continue;
        const a = ann as { type?: string; url?: string; title?: string };
        if (a.type === 'url_citation' && typeof a.url === 'string' && isSafeHttpUrl(a.url) && !seen.has(a.url)) {
          seen.add(a.url);
          sources.push({
            url: a.url,
            title: typeof a.title === 'string' && a.title.trim() ? a.title.trim() : undefined,
          });
        }
      }
    }
  }

  return sources;
}

function extractThoughtText(summary: unknown): string {
  if (!Array.isArray(summary)) return '';
  return summary
    .filter(
      (c): c is { type: string; text?: string } =>
        Boolean(c) && typeof c === 'object' && (c as { type?: string }).type === 'text',
    )
    .map((c) => (typeof c.text === 'string' ? c.text : ''))
    .join('');
}

function sendSseEvent(res: Response, payload: Record<string, unknown>): void {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const body = req.body as {
      messages?: IncomingMessage[];
      model?: string;
      systemPrompt?: string;
      thinkingLevel?: string;
      useWebSearch?: boolean;
      useUrlContext?: boolean;
    };

    const rawMessages = Array.isArray(body?.messages) ? body.messages.slice(-MAX_MESSAGES) : [];
    const validMessages = rawMessages.filter(
      (m) =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        ((typeof m.content === 'string' && m.content.trim().length > 0) ||
          (Array.isArray(m.attachments) && m.attachments.length > 0)),
    );

    if (validMessages.length === 0) {
      res.status(400).json({ error: 'Please enter a message or attach a file.' });
      return;
    }

    const model =
      typeof body?.model === 'string' && ALLOWED_MODELS.has(body.model)
        ? body.model
        : 'gemini-helium';

    let thinkingLevel =
      typeof body?.thinkingLevel === 'string' && ALLOWED_THINKING_LEVELS.has(body.thinkingLevel)
        ? body.thinkingLevel
        : undefined;

    // gemini-4-hydrogen rejects thinking_level: "minimal" with HTTP 400.
    if (model === 'gemini-4-hydrogen' && thinkingLevel === 'minimal') {
      thinkingLevel = 'low';
    }

    const systemPrompt =
      typeof body?.systemPrompt === 'string' && body.systemPrompt.trim().length > 0
        ? body.systemPrompt.trim().slice(0, 8000)
        : 'You are a helpful, concise, and accurate AI assistant.';

    const tools: Array<{ type: 'google_search' } | { type: 'url_context' }> = [];
    if (body?.useWebSearch === true) {
      tools.push({ type: 'google_search' });
    }
    if (body?.useUrlContext === true) {
      tools.push({ type: 'url_context' });
    }

    // Build stateless multi-turn input steps for ai.interactions.create
    const inputSteps = validMessages.map((msg) => {
      if (msg.role === 'assistant') {
        return {
          type: 'model_output' as const,
          content: [{ type: 'text' as const, text: typeof msg.content === 'string' ? msg.content : '' }],
        };
      }
      return {
        type: 'user_input' as const,
        content: buildContentBlocks(msg),
      };
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    const seenSources = new Set<string>();
    const emitUniqueSources = (items: CitationSource[]) => {
      const fresh = items.filter((s) => !seenSources.has(s.url));
      if (fresh.length === 0) return;
      for (const s of fresh) seenSources.add(s.url);
      sendSseEvent(res, { type: 'sources', sources: fresh });
    };

    try {
      const requestParams: Record<string, unknown> = {
        model,
        input: inputSteps,
        system_instruction: systemPrompt,
        stream: true,
        store: false,
      };

      if (thinkingLevel) {
        requestParams.generation_config = { thinking_level: thinkingLevel };
      }

      if (tools.length > 0) {
        requestParams.tools = tools;
      }

      const stream = await ai.interactions.create(
        requestParams as unknown as Parameters<typeof ai.interactions.create>[0],
      );

      for await (const rawEvent of stream as unknown as AsyncIterable<Record<string, unknown>>) {
        if (clientClosed) break;

        const eventType = rawEvent?.event_type;

        if (eventType === 'step.start') {
          const step = rawEvent.step as { type?: string } | undefined;
          if (step?.type === 'google_search_call') {
            sendSseEvent(res, { type: 'status', status: 'Searching the web' });
          } else if (step?.type === 'url_context_call') {
            sendSseEvent(res, { type: 'status', status: 'Reading linked page' });
          }
          continue;
        }

        if (eventType === 'step.delta') {
          const delta = rawEvent.delta as
            | {
                type?: string;
                text?: string;
                content?: { type?: string; text?: string };
                annotations?: Array<{ type?: string; url?: string; title?: string }>;
              }
            | undefined;

          if (!delta) continue;

          if (delta.type === 'text' && typeof delta.text === 'string' && delta.text.length > 0) {
            sendSseEvent(res, { type: 'text', delta: delta.text });
          } else if (delta.type === 'thought_summary') {
            const thoughtChunk =
              typeof delta.text === 'string'
                ? delta.text
                : delta.content?.type === 'text' && typeof delta.content.text === 'string'
                  ? delta.content.text
                  : '';
            if (thoughtChunk) {
              sendSseEvent(res, { type: 'thought', delta: thoughtChunk });
            }
          }

          if (Array.isArray(delta.annotations)) {
            const inlineSources: CitationSource[] = [];
            for (const ann of delta.annotations) {
              if (ann?.type === 'url_citation' && typeof ann.url === 'string' && isSafeHttpUrl(ann.url)) {
                inlineSources.push({
                  url: ann.url,
                  title: typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim() : undefined,
                });
              }
            }
            emitUniqueSources(inlineSources);
          }
          continue;
        }

        if (eventType === 'step.stop') {
          const step = rawEvent.step as { type?: string; summary?: unknown; content?: unknown[] } | undefined;
          if (step?.type === 'thought' && step.summary) {
            const fullThought = extractThoughtText(step.summary);
            if (fullThought) {
              sendSseEvent(res, { type: 'thought_replace', text: fullThought });
            }
          } else if (step?.type === 'model_output') {
            emitUniqueSources(extractCitationsFromSteps([step]));
          }
          continue;
        }

        if (eventType === 'interaction.completed') {
          const interaction = rawEvent.interaction as { steps?: unknown[] } | undefined;
          if (interaction?.steps) {
            emitUniqueSources(extractCitationsFromSteps(interaction.steps));
          }
          continue;
        }
      }

      if (!clientClosed) {
        sendSseEvent(res, { type: 'done' });
      }
      res.end();
    } catch (err) {
      const formatted = formatGeminiError(err);
      if (!clientClosed) {
        sendSseEvent(res, { type: 'error', error: formatted.message });
      }
      res.end();
    }
  });

  app.post('/api/title', async (req: Request, res: Response) => {
    const { prompt } = (req.body ?? {}) as { prompt?: string };
    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: `Write a concise 3 to 5 word title for a chat that starts with the message below. Return only the plain title text, no quotes, no trailing period.\n\nMessage: ${prompt.trim().slice(0, 600)}`,
        store: false,
      });

      const title = (interaction.output_text ?? '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/[.!?]+$/, '')
        .trim()
        .slice(0, 60);

      res.json({ title: title || prompt.trim().slice(0, 42) });
    } catch {
      res.json({ title: prompt.trim().slice(0, 42) });
    }
  });

  app.post('/api/transcribe', async (req: Request, res: Response) => {
    const { data, mimeType } = (req.body ?? {}) as { data?: string; mimeType?: string };
    if (typeof data !== 'string' || !data.length) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }

    const baseMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
    const safeMime = ALLOWED_BINARY_MIMES.has(baseMime) && baseMime.startsWith('audio/') ? baseMime : 'audio/webm';

    const estBytes = Math.floor((data.length * 3) / 4);
    if (estBytes > MAX_SINGLE_ATTACHMENT_BYTES) {
      res.status(413).json({ error: 'Audio recording is too large. Please keep clips under 10 MB.' });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data,
            mime_type: safeMime,
          },
          {
            type: 'text',
            text: 'Transcribe this audio verbatim. Return only the spoken text.',
          },
        ],
        store: false,
      });

      res.json({ text: (interaction.output_text ?? '').trim() });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    const { text, voice } = (req.body ?? {}) as { text?: string; voice?: string };
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech generation.' });
      return;
    }

    const safeVoice = typeof voice === 'string' && ALLOWED_VOICES.has(voice) ? voice : 'Kore';
    // Strip verbose markdown fences slightly so speech sounds natural and stays responsive
    const spokenText = text
      .replace(/```[\s\S]*?```/g, ' [code block omitted] ')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
      .replace(/[#*_`>~]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 3500);

    if (!spokenText) {
      res.status(400).json({ error: 'No readable prose found in this message.' });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: spokenText,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Natural, calm, articulate conversational assistant',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: safeVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'No audio was returned by the speech service.' });
        return;
      }

      res.json({
        audioData: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Loom Chat server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
