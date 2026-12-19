import { GoogleGenAI } from '@google/genai';

export interface ApiRequestLike {
  method?: string;
  body?: unknown;
  on?: (event: string, listener: (chunk?: unknown) => void) => void;
}

export interface ApiResponseLike {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
}

const ALLOWED_VOICES = new Set(['Zephyr', 'Puck', 'Kore', 'Charon', 'Fenrir']);
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

let cachedAudioAi: GoogleGenAI | null = null;
let cachedKey = '';

function getAudioAiClient(apiKey: string): GoogleGenAI {
  if (!cachedAudioAi || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioAi;
}

function sendJson(res: ApiResponseLike, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: ApiRequestLike): Promise<Record<string, unknown> | null> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (!req.body.trim()) return {};
      try {
        const parsed = JSON.parse(req.body);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    if (req.body && typeof req.body === 'object') {
      return req.body as Record<string, unknown>;
    }
    return null;
  }

  if (typeof req.on !== 'function') return {};

  return new Promise((resolve) => {
    const chunks: string[] = [];
    req.on?.('data', (chunk) => {
      chunks.push(
        typeof chunk === 'string'
          ? chunk
          : Buffer.isBuffer(chunk)
            ? chunk.toString('utf8')
            : String(chunk ?? '')
      );
    });
    req.on?.('end', () => {
      const raw = chunks.join('').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null);
      } catch {
        resolve(null);
      }
    });
    req.on?.('error', () => resolve(null));
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function resolveSpeechLanguage(rawLang: unknown, text: string): string {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta-IN';
  const code = typeof rawLang === 'string' ? rawLang.trim().toLowerCase() : 'auto';
  if (code === 'ta' || code === 'ta-in') return 'ta-IN';
  if (code === 'hi' || code === 'hi-in') return 'hi-IN';
  if (code === 'es') return 'es-ES';
  if (code === 'fr') return 'fr-FR';
  if (code === 'de') return 'de-DE';
  if (code === 'ja') return 'ja-JP';
  if (code === 'ar') return 'ar-XA';
  return 'en-US';
}

export default async function handler(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Allow', 'POST, OPTIONS');
    res.end('');
    return;
  }
  if (method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON request body.' });
    return;
  }

  const rawText = typeof body.text === 'string' ? body.text.trim() : '';
  if (!rawText) {
    sendJson(res, 400, { ok: false, error: 'Text is required for TTS.' });
    return;
  }
  const text = rawText.slice(0, 600);
  const requestedVoice = typeof body.voice === 'string' ? body.voice.trim() : 'Zephyr';
  const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Zephyr';
  const language = resolveSpeechLanguage(body.lang, text);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    sendJson(res, 503, {
      ok: false,
      code: 'MISSING_API_KEY',
      error: 'GEMINI_API_KEY is not configured on the server.',
    });
    return;
  }

  try {
    const audioAi = getAudioAiClient(apiKey);
    const interaction = await withTimeout(
      audioAi.interactions.create({
        model: TTS_MODEL,
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Natural, warm, crisp live assistant voice',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language,
              voice,
            },
          ],
        },
        store: false,
      }),
      12000,
      TTS_MODEL
    );

    const audio = interaction.output_audio;
    if (!audio?.data) {
      sendJson(res, 502, {
        ok: false,
        code: 'EMPTY_AUDIO',
        error: 'Gemini TTS returned no audio data.',
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      voice,
      language,
      modelUsed: TTS_MODEL,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini TTS failed.';
    const isAuth = /\b(401|403|API_KEY_INVALID|API key not valid|PERMISSION_DENIED)\b/i.test(message);
    console.error('[api/ai/tts]', { model: TTS_MODEL, error: message });
    sendJson(res, isAuth ? 401 : 503, {
      ok: false,
      code: isAuth ? 'INVALID_API_KEY' : 'TTS_UNAVAILABLE',
      error: message,
    });
  }
}
