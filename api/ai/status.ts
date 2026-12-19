export interface ApiRequestLike {
  method?: string;
}

export interface ApiResponseLike {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
}

function sendJson(res: ApiResponseLike, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export default function handler(req: ApiRequestLike, res: ApiResponseLike): void {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    res.end('');
    return;
  }
  if (method !== 'GET' && method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
    return;
  }
  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0
  );
  sendJson(res, 200, {
    ok: true,
    geminiConfigured,
    geminiModel: 'gemini-3.5-flash-lite',
    ttsModel: 'gemini-3.8-flash-lite-tts',
    fallbackModels: ['gemini-helium', 'gemini-4-hydrogen'],
    offlineVoiceSupported: true,
    defaultOllamaUrl: 'http://127.0.0.1:11434',
    runtime: 'vercel-serverless',
    timestamp: new Date().toISOString(),
  });
}
