import type { DatabaseProject } from '../types/schema';
import type { VoiceLanguageCode } from './voiceActions';
import { checkBackendAvailable, safeJsonFetch } from '../lib/backendStatus';

export interface LocalActionCall {
  name: string;
  args: Record<string, unknown>;
}

export interface LocalOfflineResponse {
  text: string;
  functionCalls: LocalActionCall[];
  engine: 'local_offline' | 'ollama' | 'gemini';
}

export interface OllamaDetectionResult {
  available: boolean;
  url: string;
  models: string[];
  version?: string;
  error?: string;
  downloadUrl?: string;
  source?: 'browser' | 'server';
}

export const OLLAMA_DOWNLOAD_URL = 'https://ollama.com/download';

export function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

export function normalizeOllamaUrl(rawUrl?: string): string {
  const clean = (rawUrl || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
  return isLoopbackUrl(clean) ? clean : 'http://127.0.0.1:11434';
}

/**
 * Probes for a local Ollama server directly from the user's browser first (works even when the app
 * is hosted in the cloud and Ollama is installed on the user's computer), then falls back to the
 * backend loopback proxy route (/api/ollama/status).
 */
export async function detectOllamaServer(
  rawUrl = 'http://127.0.0.1:11434',
  allowBrowserProbe = false
): Promise<OllamaDetectionResult> {
  const url = normalizeOllamaUrl(rawUrl);

  // Attempt 1: Backend loopback proxy (clean, zero browser console errors when Express server runs locally)
  const hasBackend = await checkBackendAvailable();
  if (hasBackend) {
    try {
      const resp = await fetch(`/api/ollama/status?url=${encodeURIComponent(url)}`);
      if (resp.ok) {
        const ct = resp.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = (await resp.json()) as OllamaDetectionResult;
          if (data.available) {
            return { ...data, url, source: 'server' };
          }
        }
      }
    } catch {
      // fall through to optional direct browser probe
    }
  }

  // Attempt 2: Direct browser fetch only when hosted on a remote domain (cloud UI -> user's local Ollama)
  const isLocalHostOrigin =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1', '::1', '[::1]'].includes(window.location.hostname.toLowerCase());
  if (!allowBrowserProbe || isLocalHostOrigin) {
    return {
      available: false,
      url,
      models: [],
      downloadUrl: OLLAMA_DOWNLOAD_URL,
      error: 'Ollama not detected on this system yet. Download and start Ollama to auto-connect.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1600);
  try {
    const direct = await fetch(`${url}/api/tags`, { signal: controller.signal });
    if (direct.ok) {
      const json = (await direct.json()) as { models?: Array<{ name?: string; model?: string }> };
      const models = (json.models ?? [])
        .map((m) => String(m.name || m.model || '').trim())
        .filter(Boolean);
      return {
        available: true,
        url,
        models,
        source: 'browser',
      };
    }
  } catch {
    // not reachable
  } finally {
    clearTimeout(timer);
  }

  return {
    available: false,
    url,
    models: [],
    downloadUrl: OLLAMA_DOWNLOAD_URL,
    error: 'Ollama not detected on this system yet. Download and start Ollama to auto-connect.',
  };
}

/**
 * Sends a prompt to Ollama via server proxy (or direct browser loopback when hosted remotely)
 * and parses optional ```json {"actions":[...]} ``` tool calls.
 */
export async function sendPromptToOllama(params: {
  url: string;
  model: string;
  prompt: string;
  systemInstruction: string;
  source?: 'browser' | 'server';
}): Promise<LocalOfflineResponse> {
  const url = normalizeOllamaUrl(params.url);
  const model = params.model || 'llama3.2';

  const extractCalls = (rawContent: string): { text: string; calls: LocalActionCall[] } => {
    const calls: LocalActionCall[] = [];
    let displayText = rawContent;
    const match = rawContent.match(/```json\s*([\s\S]*?)\s*```/i);
    if (match) {
      try {
        const parsed = JSON.parse(match[1]) as { actions?: Array<{ name?: string; args?: Record<string, unknown> }> };
        if (Array.isArray(parsed.actions)) {
          for (const a of parsed.actions) {
            if (typeof a.name === 'string' && a.name.trim()) {
              calls.push({ name: a.name.trim(), args: a.args ?? {} });
            }
          }
        }
        displayText = rawContent.replace(match[0], '').trim();
      } catch {
        // leave text untouched if JSON malformed
      }
    }
    return { text: displayText || rawContent, calls };
  };

  if (params.source !== 'browser') {
    const res = await safeJsonFetch<{
      ok?: boolean;
      text?: string;
      functionCalls?: LocalActionCall[];
      error?: string;
    }>('/api/ollama/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        model,
        prompt: params.prompt,
        systemInstruction: params.systemInstruction,
      }),
    });
    if (res.ok && res.data && !res.data.error) {
      return {
        text: res.data.text || 'Done.',
        functionCalls: res.data.functionCalls ?? [],
        engine: 'ollama',
      };
    }
  }

  // Fallback direct browser loopback chat (when UI is cloud-hosted and Ollama runs on user's machine)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);
  try {
    const direct = await fetch(`${url}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          {
            role: 'system',
            content: `${params.systemInstruction}\nWhen asked to modify the database schema or preview, append a \`\`\`json {"actions":[{"name":"...","args":{}}]} \`\`\` block.`,
          },
          { role: 'user', content: params.prompt },
        ],
      }),
    });
    if (!direct.ok) {
      throw new Error(`Ollama returned HTTP ${direct.status}`);
    }
    const json = (await direct.json()) as { message?: { content?: string }; response?: string };
    const parsed = extractCalls(String(json.message?.content ?? json.response ?? '').trim());
    return {
      text: parsed.text || 'Completed via Ollama.',
      functionCalls: parsed.calls,
      engine: 'ollama',
    };
  } finally {
    clearTimeout(timer);
  }
}

function isTamilInput(text: string, lang: VoiceLanguageCode): boolean {
  if (lang === 'ta') return true;
  if (/[\u0B80-\u0BFF]/.test(text)) return true;
  return /\b(pannu|podu|vaai|kudu|kaami|eduthu|thaan|enna|table-a|column-a|kku|seiyu|maarru|azhichu)\b/i.test(text);
}

/**
 * 100% offline, zero-API-key on-device command engine (Tamil + English).
 * Understands schema creation, columns, relationships, dialect switches, layout,
 * live preview, error fixing, security hardening, and ZIP/SQL exports.
 */
export function runLocalOfflineCommand(
  rawPrompt: string,
  project: DatabaseProject,
  lang: VoiceLanguageCode = 'auto'
): LocalOfflineResponse {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();
  const tamil = isTamilInput(prompt, lang);

  if (!prompt) {
    return {
      text: tamil ? 'ஏதாவது ஒரு கட்டளையை சொல்லுங்கள் அல்லது டைப் செய்யுங்கள்.' : 'Please say or type a command.',
      functionCalls: [],
      engine: 'local_offline',
    };
  }

  // 0. Greetings & language-switch acknowledgement (prevents long fallback text on "Hello talking Tamil" / "ஹலோ டாக்கிங் தமிழ்")
  const isGreeting =
    /^(hi|hello|hey|good morning|good afternoon|good evening|vanakkam|halo|namaste|வணக்கம்|ஹலோ|நலமா)\b/i.test(
      lower
    ) || /(how are you|talking tamil|speak tamil|டாக்கிங் தமிழ்|தமிழ் பேச|தமிழில் பேச)/i.test(lower);
  const hasExplicitAction =
    /(create|add|delete|remove|drop|fix|export|zip|sql|connect|preview|arrange|switch|mysql|postgres|sqlite|table|column)/i.test(
      lower
    );
  if (isGreeting && !hasExplicitAction) {
    const wantsTaNow = tamil || /(tamil|தமிழ்)/i.test(lower);
    return {
      text: wantsTaNow
        ? project.tables.length > 0
          ? `வணக்கம்! நான் தமிழ்ல தயாராக இருக்கிறேன் (${project.tables.length} டேபிள்கள் உள்ளன). டேபிள் உருவாக்க, காலம் சேர்க்க அல்லது பிழை சரிசெய்ய சொல்லுங்கள்.`
          : 'வணக்கம்! நான் தமிழ்ல தயாராக இருக்கிறேன். தொடங்க "Create table Users" என்று சொல்லுங்கள்.'
        : project.tables.length > 0
          ? `Hello! I'm ready (${project.tables.length} tables loaded). Ask me to create a table, add a column, connect wires, or fix errors.`
          : 'Hello! I am ready. Say "Create table Users" to get started.',
      functionCalls: [],
      engine: 'local_offline',
    };
  }

  // 1. Dialect switch
  if (/(mysql|postgres|postgresql|sqlite|mariadb|sql server|mssql)/i.test(lower) && /(switch|change|use|set|maathu|maarru|mode)/i.test(lower)) {
    const dialect = lower.includes('mysql')
      ? 'mysql'
      : lower.includes('sqlite')
        ? 'sqlite'
        : lower.includes('mariadb')
          ? 'mariadb'
          : lower.includes('mssql') || lower.includes('sql server')
            ? 'mssql'
            : 'postgresql';
    return {
      text: tamil
        ? `SQL வகை ${dialect.toUpperCase()}-க்கு மாற்றப்படுகிறது.`
        : `Switching active SQL dialect to ${dialect.toUpperCase()}.`,
      functionCalls: [{ name: 'switch_dialect', args: { dialect } }],
      engine: 'local_offline',
    };
  }

  // 2. Fix errors & security harden
  if (/(fix|repair|error|security|harden|pentest|bug|சரி|பிழை|பாதுகாப்பு)/i.test(lower)) {
    return {
      text: tamil
        ? 'எல்லா பிழைகளையும் பாதுகாப்பு சோதனைகளையும் இப்போது சரிசெய்கிறேன்.'
        : 'Running automated error fixer and security hardening now.',
      functionCalls: [{ name: 'run_fix_errors_and_security', args: {} }],
      engine: 'local_offline',
    };
  }

  // 3. Export ZIP / SQL
  if (/(zip|export|download|பதிவிறக்கம்)/i.test(lower)) {
    if (lower.includes('sql')) {
      return {
        text: tamil ? 'SQL ஸ்கிரிப்ட் பதிவிறக்கத்திற்கு தயாராகிறது.' : 'Exporting SQL schema script.',
        functionCalls: [{ name: 'export_sql', args: {} }],
        engine: 'local_offline',
      };
    }
    return {
      text: tamil ? 'உங்கள் இணைக்கப்பட்ட முழு ப்ராஜெக்ட் ZIP ஏற்றுமதி ஆகிறது.' : 'Exporting connected full-stack project ZIP.',
      functionCalls: [{ name: 'export_project_zip', args: {} }],
      engine: 'local_offline',
    };
  }

  // 4. Arrange layout
  if (/(arrange|auto layout|organize|clean|வரிசை)/i.test(lower)) {
    return {
      text: tamil ? 'டேபிள்களை நேர்த்தியாக அடுக்கி வைக்கிறேன்.' : 'Arranging database tables cleanly.',
      functionCalls: [{ name: 'arrange_layout', args: {} }],
      engine: 'local_offline',
    };
  }

  // 5. Open live preview
  if (/(preview|ui|split|பிரிவியூ)/i.test(lower) && /(open|show|go|kaami|திற)/i.test(lower)) {
    return {
      text: tamil ? 'லைவ் ஸ்பிளிட் பிரிவியூ திறக்கப்படுகிறது.' : 'Opening Live Split Preview.',
      functionCalls: [{ name: 'open_live_preview', args: {} }],
      engine: 'local_offline',
    };
  }

  // 6. Auto-connect foreign keys
  if (/(connect|link|join|fk|foreign key|இணை)/i.test(lower) && !/(add column|column)/i.test(lower)) {
    return {
      text: tamil ? 'பொருந்தும் டேபிள் காலம்களை தானாக இணைக்கிறேன்.' : 'Auto-connecting matching foreign-key columns.',
      functionCalls: [{ name: 'auto_connect_columns', args: {} }],
      engine: 'local_offline',
    };
  }

  // 7. Add column to table (e.g. "add email column to users")
  const addColMatch =
    prompt.match(/add\s+(?:column\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s+(?:column\s+)?(?:to|in)\s+([a-zA-Z_][a-zA-Z0-9_]*)/i) ||
    prompt.match(/([a-zA-Z_][a-zA-Z0-9_]*)\s+column(?:-a|-ai)?\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+table)?/i);
  if (addColMatch) {
    const colName = addColMatch[1];
    const tableName = addColMatch[2];
    const target = project.tables.find((t) => t.name.toLowerCase() === tableName.toLowerCase());
    if (target) {
      const guessedType = /email|name|title|password|phone|url/i.test(colName)
        ? 'VARCHAR(255)'
        : /price|amount|rate|total/i.test(colName)
          ? 'DECIMAL(10,2)'
          : /count|qty|age|_id$/i.test(colName)
            ? 'INT'
            : /date|time|at$/i.test(colName)
              ? 'TIMESTAMP'
              : 'VARCHAR(255)';
      return {
        text: tamil
          ? `${target.name} டேபிளில் "${colName}" காலம் (${guessedType}) சேர்க்கப்படுகிறது.`
          : `Adding column "${colName}" (${guessedType}) to table "${target.name}".`,
        functionCalls: [
          {
            name: 'add_column',
            args: {
              tableName: target.name,
              columnName: colName,
              dataType: guessedType,
            },
          },
        ],
        engine: 'local_offline',
      };
    }
  }

  // 8. Create table (e.g. "create table orders" or "orders table create pannu")
  const createTableMatch =
    prompt.match(/create\s+(?:a\s+)?(?:new\s+)?table\s+(?:named\s+|called\s+)?([a-zA-Z_][a-zA-Z0-9_]*)/i) ||
    prompt.match(/([a-zA-Z_][a-zA-Z0-9_]*)\s+table(?:\s+create|\s+pannu|\s+podu|\s+உருவாக்கு)/i);
  if (createTableMatch) {
    const rawName = createTableMatch[1];
    const tableName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    return {
      text: tamil
        ? `"${tableName}" என்ற புதிய டேபிள் உருவாக்கப்படுகிறது.`
        : `Creating new table "${tableName}".`,
      functionCalls: [{ name: 'create_table', args: { tableName } }],
      engine: 'local_offline',
    };
  }

  // 9. Delete table
  const delMatch = prompt.match(/(?:delete|remove|drop)\s+table\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
  if (delMatch) {
    const targetName = delMatch[1];
    return {
      text: tamil ? `"${targetName}" டேபிள் நீக்கப்படுகிறது.` : `Deleting table "${targetName}".`,
      functionCalls: [{ name: 'delete_table', args: { tableName: targetName } }],
      engine: 'local_offline',
    };
  }

  // 10. Status / summary / count
  const totalRows = project.tables.reduce((acc, t) => acc + t.rows.length, 0);
  const totalCols = project.tables.reduce((acc, t) => acc + t.columns.length, 0);
  if (/(status|how many|count|list|tables|summary|show tables|எத்தனை|விவரம்)/i.test(lower)) {
    const names = project.tables.slice(0, 6).map((t) => t.name).join(', ');
    return {
      text: tamil
        ? `உங்கள் ப்ராஜெக்டில் ${project.tables.length} டேபிள்கள் (${names}${project.tables.length > 6 ? '...' : ''}), ${totalCols} காலம்கள் மற்றும் ${totalRows} ரோக்கள் உள்ளன.`
        : `Your project currently has ${project.tables.length} tables (${names}${project.tables.length > 6 ? '...' : ''}), ${totalCols} columns, and ${totalRows} rows.`,
      functionCalls: [],
      engine: 'local_offline',
    };
  }

  // Friendly offline fallback guidance
  return {
    text: tamil
      ? `ஆஃப்லைன் வாய்ஸ் ரெடியாக உள்ளது (${project.tables.length} டேபிள்கள்). "Create table Orders", "Add email column to Users", "Connect columns", "Fix errors", "Open preview" அல்லது "Export zip" என்று முயற்சி செய்யுங்கள். முழு AI மூளைக்கு Settings-ல் Ollama-வை இணைக்கலாம்.`
      : `Local offline voice is ready (${project.tables.length} tables). Try: "Create table Orders", "Add email column to Users", "Connect columns", "Fix errors", "Open preview", or "Export zip". Connect Ollama in Settings for full local LLM reasoning.`,
    functionCalls: [],
    engine: 'local_offline',
  };
}

let activeLocalUtterance: SpeechSynthesisUtterance | null = null;
let activeSpeechSafetyTimer: ReturnType<typeof setTimeout> | null = null;

function normalizeForEchoCheck(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detects when browser SpeechRecognition accidentally transcribes the assistant's
 * own SpeechSynthesis playback (e.g., speaker-to-mic acoustic feedback loop).
 */
export function isLikelySpeechEcho(transcript: string, lastSpokenText: string): boolean {
  const normTranscript = normalizeForEchoCheck(transcript);
  const normSpoken = normalizeForEchoCheck(lastSpokenText);
  if (!normTranscript || !normSpoken) return false;
  if (normTranscript.length < 4) return false;
  if (normSpoken.includes(normTranscript)) return true;

  const spokenWords = new Set(normSpoken.split(' ').filter((w) => w.length >= 2));
  const transcriptWords = normTranscript.split(' ').filter((w) => w.length >= 2);
  if (transcriptWords.length === 0) return false;
  let hits = 0;
  for (const w of transcriptWords) {
    if (spokenWords.has(w)) hits += 1;
  }
  return hits / transcriptWords.length >= 0.6;
}

export interface SpeechDiagnosticsReport {
  speechSynthesisSupported: boolean;
  speechRecognitionSupported: boolean;
  voiceCount: number;
  tamilVoiceAvailable: boolean;
  englishVoiceAvailable: boolean;
  secureContext: boolean;
  recommendedLang: 'ta-IN' | 'en-US';
}

export function runSpeechDiagnostics(preferredLang: VoiceLanguageCode = 'auto'): SpeechDiagnosticsReport {
  const hasWindow = typeof window !== 'undefined';
  const speechSynthesisSupported = hasWindow && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
  const speechRecognitionSupported = hasWindow && getSpeechRecognitionCtor() !== null;
  let voices: SpeechSynthesisVoice[] = [];
  if (speechSynthesisSupported) {
    try {
      voices = window.speechSynthesis.getVoices() || [];
    } catch {
      voices = [];
    }
  }
  const tamilVoiceAvailable = voices.some((v) => v.lang.toLowerCase().startsWith('ta'));
  const englishVoiceAvailable = voices.some((v) => v.lang.toLowerCase().startsWith('en'));
  const secureContext = hasWindow ? Boolean(window.isSecureContext) : false;
  return {
    speechSynthesisSupported,
    speechRecognitionSupported,
    voiceCount: voices.length,
    tamilVoiceAvailable,
    englishVoiceAvailable,
    secureContext,
    recommendedLang: preferredLang === 'ta' ? 'ta-IN' : 'en-US',
  };
}

let activeSpeechSessionId = 0;

function clearSpeechSafetyTimer(): void {
  if (activeSpeechSafetyTimer !== null) {
    clearTimeout(activeSpeechSafetyTimer);
    activeSpeechSafetyTimer = null;
  }
}

/** Safe check whether browser SpeechSynthesis is actively speaking or queued */
export function isSpeechSynthesisBusy(): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    return Boolean(window.speechSynthesis.speaking || window.speechSynthesis.pending);
  } catch {
    return false;
  }
}

/** Splits long responses into sentence-friendly chunks so Chromium TTS never silently stalls */
export function splitSpeechChunks(rawText: string, maxLen = 200): string[] {
  const clean = rawText.replace(/```[\s\S]*?```/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];
  const sentences = clean.match(/[^.!?।]+[.!?।]*\s*/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';
  for (const rawPart of sentences) {
    const part = rawPart.trim();
    if (!part) continue;
    if (part.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let i = 0; i < part.length; i += maxLen) {
        chunks.push(part.slice(i, i + maxLen).trim());
      }
      continue;
    }
    if (!current) {
      current = part;
    } else if (current.length + 1 + part.length <= maxLen) {
      current = `${current} ${part}`;
    } else {
      chunks.push(current);
      current = part;
    }
  }
  if (current) chunks.push(current);
  return chunks.filter(Boolean);
}

/** Waits briefly for Chromium/Edge/Safari async voice enumeration without throwing */
export function ensureSpeechVoicesLoaded(timeoutMs = 450): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  try {
    const immediate = window.speechSynthesis.getVoices() || [];
    if (immediate.length > 0) return Promise.resolve(immediate);
  } catch {
    return Promise.resolve([]);
  }

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        window.speechSynthesis.removeEventListener?.('voiceschanged', finish);
      } catch {
        // ignore
      }
      try {
        resolve(window.speechSynthesis.getVoices() || []);
      } catch {
        resolve([]);
      }
    };
    const timer = setTimeout(finish, Math.max(50, timeoutMs));
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', finish);
    } catch {
      finish();
    }
  });
}

/** Maps Web Speech API error codes to calm, actionable user messages */
export function getSpeechErrorMessage(errorCode?: string, isTamil = false): string | null {
  switch ((errorCode || '').toLowerCase()) {
    case '':
    case 'aborted':
    case 'no-speech':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return isTamil
        ? 'மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது — கீழே டைப் செய்து சாட் செய்யலாம்.'
        : 'Microphone permission denied — you can continue in Chat + Local Speaker mode below.';
    case 'audio-capture':
      return isTamil
        ? 'மைக்ரோஃபோன் கிடைக்கவில்லை — கீழே டைப் செய்து பயன்படுத்தலாம்.'
        : 'No microphone detected — switched smoothly to Chat + Local Speaker mode.';
    case 'network':
      return isTamil
        ? 'உலாவி வாய்ஸ் சேவை கிடைக்கவில்லை — சாட் & லோக்கல் ஸ்பீக்கர் செயல்படும்.'
        : 'Browser speech recognition service unreachable — switched to Chat + Local Speaker mode.';
    case 'language-not-supported':
      return isTamil
        ? 'தமிழ் வாய்ஸ் உள்ளீடு இந்த உலாவியில் இல்லை — ஆங்கிலம் (en-US) பயன்படுத்தப்படுகிறது.'
        : 'Selected speech language unsupported — fell back automatically to en-US.';
    default:
      return isTamil
        ? 'வாய்ஸ் உள்ளீட்டில் தற்காலிக சிக்கல் — கீழே டைப் செய்து தொடரலாம்.'
        : 'Voice input temporarily unavailable — type commands below anytime.';
  }
}

/** Browser-native zero-API-key TTS helper with async voice wait, chunk queue, GC protection, and safe error recovery */
export function speakLocally(
  text: string,
  options?: {
    voiceURI?: string;
    rate?: number;
    lang?: string;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (reason?: string) => void;
  }
): void {
  const chunks = splitSpeechChunks(text);
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof window.SpeechSynthesisUtterance !== 'function' ||
    chunks.length === 0
  ) {
    options?.onEnd?.();
    return;
  }

  const sessionId = ++activeSpeechSessionId;
  clearSpeechSafetyTimer();
  activeLocalUtterance = null;
  try {
    window.speechSynthesis.cancel();
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  } catch {
    // ignore browser restriction on cancel/resume before gesture
  }

  const pickVoice = (voices: SpeechSynthesisVoice[], wantsTamil: boolean) => {
    if (options?.voiceURI) {
      const exact = voices.find((v) => v.voiceURI === options.voiceURI);
      if (exact) return exact;
    }
    if (wantsTamil) {
      return voices.find((v) => v.lang.toLowerCase().startsWith('ta')) ?? null;
    }
    return voices.find((v) => v.lang.toLowerCase().startsWith('en')) ?? null;
  };

  let startedNotified = false;
  const finishAll = (errReason?: string) => {
    if (sessionId !== activeSpeechSessionId) return;
    clearSpeechSafetyTimer();
    activeLocalUtterance = null;
    if (errReason) {
      options?.onError?.(errReason);
    }
    options?.onEnd?.();
  };

  const runWithVoices = (voices: SpeechSynthesisVoice[]) => {
    if (sessionId !== activeSpeechSessionId) return;
    let idx = 0;

    const speakNext = () => {
      if (sessionId !== activeSpeechSessionId) return;
      if (idx >= chunks.length) {
        finishAll();
        return;
      }
      const chunk = chunks[idx];
      idx += 1;
      try {
        const utter = new SpeechSynthesisUtterance(chunk);
        activeLocalUtterance = utter;
        const wantsTamil = /[\u0B80-\u0BFF]/.test(chunk) || options?.lang === 'ta';
        utter.lang = wantsTamil ? 'ta-IN' : 'en-US';
        utter.rate = Math.max(0.7, Math.min(1.5, options?.rate ?? 1));
        const chosen = pickVoice(voices, wantsTamil);
        if (chosen) utter.voice = chosen;

        let chunkDone = false;
        const completeChunk = (errCode?: string) => {
          if (chunkDone || sessionId !== activeSpeechSessionId) return;
          chunkDone = true;
          clearSpeechSafetyTimer();
          if (activeLocalUtterance === utter) activeLocalUtterance = null;

          // Benign cancel/interrupt happens normally during rapid replies or mute
          if (errCode && errCode !== 'canceled' && errCode !== 'interrupted') {
            finishAll(errCode);
            return;
          }
          speakNext();
        };

        utter.onstart = () => {
          if (!startedNotified && sessionId === activeSpeechSessionId) {
            startedNotified = true;
            options?.onStart?.();
          }
        };
        utter.onend = () => completeChunk();
        utter.onerror = (ev) => completeChunk(ev.error);

        const maxDurationMs = Math.max(2500, Math.min(18000, chunk.length * 145));
        clearSpeechSafetyTimer();
        activeSpeechSafetyTimer = setTimeout(() => completeChunk(), maxDurationMs);

        if (!startedNotified) {
          startedNotified = true;
          options?.onStart?.();
        }
        window.speechSynthesis.speak(utter);
      } catch (err) {
        finishAll(err instanceof Error ? err.message : 'speech_error');
      }
    };

    speakNext();
  };

  try {
    const syncVoices = window.speechSynthesis.getVoices() || [];
    if (syncVoices.length > 0) {
      runWithVoices(syncVoices);
    } else {
      // Wait briefly for async browser voices on cold static page load, then speak immediately
      void ensureSpeechVoicesLoaded(450).then(runWithVoices);
    }
  } catch {
    runWithVoices([]);
  }
}

export function stopLocalSpeech(): void {
  activeSpeechSessionId += 1;
  clearSpeechSafetyTimer();
  activeLocalUtterance = null;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as ReturnType<
    typeof getSpeechRecognitionCtor
  >;
}

export function createSpeechRecognitionInstance(
  lang: 'ta-IN' | 'en-IN' | 'en-US' = 'en-IN',
  options?: { interimResults?: boolean }
): SpeechRecognitionLike | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;
  try {
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = options?.interimResults ?? false;
    rec.lang = lang;
    return rec;
  } catch {
    return null;
  }
}

/** Local salted SHA-256 helper for workspace account login (never stores plaintext passwords) */
export async function hashLocalPassword(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Safe deterministic fallback if subtle is unavailable in insecure context
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}
