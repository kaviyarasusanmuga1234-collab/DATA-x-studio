import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  LogIn,
  LogOut,
  Mic,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  User,
  UserPlus,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  detectOllamaServer,
  hashLocalPassword,
  OLLAMA_DOWNLOAD_URL,
  speakLocally,
  type OllamaDetectionResult,
} from '../engine/localOfflineAgent';
import { checkBackendAvailable } from '../lib/backendStatus';
import type { UserProfileData } from './UserProfileModal';

export type AiEngineMode = 'local_voice' | 'ollama' | 'gemini';

export interface AiEngineSettings {
  mode: AiEngineMode;
  llamafileUrl: string;
  vibeVoiceUrl: string;
  mcpServerUrl: string;
  voiceModel: string;
  ollamaUrl?: string;
  ollamaModel?: string;
  ollamaSource?: 'browser' | 'server';
  localVoiceURI?: string;
  localVoiceRate?: number;
  autoSpeakReplies?: boolean;
}

export interface LocalAuthAccount {
  email: string;
  name: string;
  role: string;
  salt: string;
  passwordHash: string;
  loggedInAt: string;
}

interface AiModelSettingsModalProps {
  isOpen: boolean;
  initialTab?: 'account' | 'ai' | 'voice';
  settings: AiEngineSettings;
  userProfile?: UserProfileData;
  onUpdateUserProfile?: (profile: UserProfileData) => void;
  onClose: () => void;
  onSave: (next: AiEngineSettings) => void;
}

const LS_AUTH_ACCOUNTS_KEY = 'schemapulse_local_accounts_v1';
const LS_AUTH_SESSION_KEY = 'schemapulse_local_session_v1';

export function getActiveLocalSession(): { email: string; name: string; role: string } | null {
  try {
    const raw = localStorage.getItem(LS_AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { email?: string; name?: string; role?: string };
    return parsed?.email ? { email: parsed.email, name: parsed.name || parsed.email, role: parsed.role || 'Architect' } : null;
  } catch {
    return null;
  }
}

export function AiModelSettingsModal({
  isOpen,
  initialTab = 'ai',
  settings,
  userProfile,
  onUpdateUserProfile,
  onClose,
  onSave,
}: AiModelSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<'account' | 'ai' | 'voice'>(initialTab);
  const [mode, setMode] = useState<AiEngineMode>(settings.mode || 'local_voice');
  const [voiceModel, setVoiceModel] = useState(settings.voiceModel || 'Zephyr (Clear)');
  const [ollamaUrl, setOllamaUrl] = useState(settings.ollamaUrl || 'http://127.0.0.1:11434');
  const [ollamaModel, setOllamaModel] = useState(settings.ollamaModel || '');
  const [ollamaStatus, setOllamaStatus] = useState<OllamaDetectionResult | null>(null);
  const [checkingOllama, setCheckingOllama] = useState(false);
  const [autoPollOllama, setAutoPollOllama] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [geminiModelName, setGeminiModelName] = useState('gemini-4-hydrogen');

  // Local offline voice settings
  const [localVoices, setLocalVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [localVoiceURI, setLocalVoiceURI] = useState(settings.localVoiceURI || '');
  const [localVoiceRate, setLocalVoiceRate] = useState(settings.localVoiceRate ?? 1);
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(settings.autoSpeakReplies ?? true);

  // Local account login state (salted SHA-256 in localStorage, no Firebase)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [session, setSession] = useState<{ email: string; name: string; role: string } | null>(null);
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMessage, setAuthMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [saved, setSaved] = useState(false);
  const pollTimerRef = useRef<number | null>(null);

  const runOllamaDetect = useCallback(
    async (silent = false) => {
      if (!silent) setCheckingOllama(true);
      const result = await detectOllamaServer(ollamaUrl, !silent);
      setOllamaStatus(result);
      if (result.available) {
        setAutoPollOllama(false);
        if (result.models.length > 0 && (!ollamaModel || !result.models.includes(ollamaModel))) {
          setOllamaModel(result.models[0]);
        }
      }
      if (!silent) setCheckingOllama(false);
      return result;
    },
    [ollamaModel, ollamaUrl]
  );

  useEffect(() => {
    if (!isOpen) {
      setAutoPollOllama(false);
      return;
    }
    setActiveTab(initialTab);
    setMode(settings.mode || 'local_voice');
    setVoiceModel(settings.voiceModel || 'Zephyr (Clear)');
    setOllamaUrl(settings.ollamaUrl || 'http://127.0.0.1:11434');
    setOllamaModel(settings.ollamaModel || '');
    setLocalVoiceURI(settings.localVoiceURI || '');
    setLocalVoiceRate(settings.localVoiceRate ?? 1);
    setAutoSpeakReplies(settings.autoSpeakReplies ?? true);
    setSession(getActiveLocalSession());
    setAuthMessage(null);

    // Check server Gemini status safely (never returns raw key, skips cleanly on static hosts like Vercel)
    void checkBackendAvailable().then((hasBackend) => {
      if (!hasBackend) {
        setGeminiConfigured(false);
        return;
      }
      fetch('/api/ai/status')
        .then(async (r) => {
          if (!r.ok) return null;
          const ct = r.headers.get('content-type') || '';
          if (!ct.includes('application/json')) return null;
          return (await r.json()) as { geminiConfigured?: boolean; geminiModel?: string };
        })
        .then((d) => {
          if (!d) {
            setGeminiConfigured(false);
            return;
          }
          setGeminiConfigured(Boolean(d.geminiConfigured));
          if (d.geminiModel) setGeminiModelName(d.geminiModel);
        })
        .catch(() => setGeminiConfigured(false));
    });

    // Populate local OS speech synthesis voices (100% offline, zero API key)
    let cleanupVoices: (() => void) | undefined;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const loadVoices = () => {
        try {
          setLocalVoices(window.speechSynthesis.getVoices() || []);
        } catch {
          setLocalVoices([]);
        }
      };
      loadVoices();
      try {
        window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
        cleanupVoices = () => {
          try {
            window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
          } catch {
            // ignore cleanup errors
          }
        };
      } catch {
        // ignore environments without EventTarget on speechSynthesis
      }
    }

    // Initial silent Ollama probe when opening AI tab
    void runOllamaDetect(true);
    return cleanupVoices;
  }, [initialTab, isOpen, runOllamaDetect, settings]);

  // Automatic polling after user clicks Download Ollama so it auto-connects once started
  useEffect(() => {
    if (!isOpen || !autoPollOllama) {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }
    pollTimerRef.current = window.setInterval(() => {
      void runOllamaDetect(true).then((res) => {
        if (res.available) {
          setMode('ollama');
          setAutoPollOllama(false);
        }
      });
    }, 4000);
    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [autoPollOllama, isOpen, runOllamaDetect]);

  if (!isOpen) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    const email = authEmail.trim().toLowerCase();
    const password = authPassword;
    if (!email || !password || password.length < 4) {
      setAuthMessage({ type: 'err', text: 'Enter a valid email and password (min 4 characters).' });
      return;
    }
    let accounts: LocalAuthAccount[] = [];
    try {
      const raw = localStorage.getItem(LS_AUTH_ACCOUNTS_KEY);
      if (raw) accounts = JSON.parse(raw) as LocalAuthAccount[];
    } catch {
      accounts = [];
    }

    if (authMode === 'signup') {
      if (accounts.some((a) => a.email === email)) {
        setAuthMessage({ type: 'err', text: 'Account already exists. Please sign in.' });
        return;
      }
      const salt = Math.random().toString(36).slice(2, 12);
      const passwordHash = await hashLocalPassword(password, salt);
      const name = authName.trim() || email.split('@')[0];
      const nextAcct: LocalAuthAccount = {
        email,
        name,
        role: userProfile?.role || 'Workspace Architect',
        salt,
        passwordHash,
        loggedInAt: new Date().toISOString(),
      };
      localStorage.setItem(LS_AUTH_ACCOUNTS_KEY, JSON.stringify([...accounts, nextAcct]));
      const nextSession = { email, name, role: nextAcct.role };
      localStorage.setItem(LS_AUTH_SESSION_KEY, JSON.stringify(nextSession));
      setSession(nextSession);
      onUpdateUserProfile?.({
        name,
        role: nextAcct.role,
        bio: userProfile?.bio || 'Building schemas & live UI apps with SchemaPulse Studio.',
        avatarUrl: userProfile?.avatarUrl,
      });
      setAuthPassword('');
      setAuthMessage({ type: 'ok', text: `Signed up & logged in as ${name}.` });
      return;
    }

    // Login
    const existing = accounts.find((a) => a.email === email);
    if (!existing) {
      setAuthMessage({ type: 'err', text: 'No local account found for this email. Switch to Create Account.' });
      return;
    }
    const candidateHash = await hashLocalPassword(password, existing.salt);
    if (candidateHash !== existing.passwordHash) {
      setAuthMessage({ type: 'err', text: 'Incorrect password.' });
      return;
    }
    const nextSession = { email: existing.email, name: existing.name, role: existing.role };
    localStorage.setItem(LS_AUTH_SESSION_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    onUpdateUserProfile?.({
      name: existing.name,
      role: existing.role,
      bio: userProfile?.bio || 'Building schemas & live UI apps with SchemaPulse Studio.',
      avatarUrl: userProfile?.avatarUrl,
    });
    setAuthPassword('');
    setAuthMessage({ type: 'ok', text: `Welcome back, ${existing.name}!` });
  };

  const handleLogout = () => {
    localStorage.removeItem(LS_AUTH_SESSION_KEY);
    setSession(null);
    setAuthMessage({ type: 'ok', text: 'Signed out cleanly.' });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...settings,
      mode,
      voiceModel,
      ollamaUrl,
      ollamaModel: ollamaModel || ollamaStatus?.models[0] || 'llama3.2',
      ollamaSource: ollamaStatus?.source,
      localVoiceURI,
      localVoiceRate,
      autoSpeakReplies,
    });
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 450);
  };

  return (
    <div
      role="dialog"
      aria-label="SchemaPulse Studio Settings"
      data-testid="studio-settings-modal"
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md"
    >
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-3xl border border-slate-200 dark:border-[#2A3055] bg-white dark:bg-[#0F1222] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-[#1E223D] shrink-0">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 via-cyan-500 to-violet-600 inline-flex items-center justify-center text-white shadow-lg">
              <Sliders className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                SchemaPulse Studio Settings
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Account Login • Gemini &amp; Ollama Brain • Offline Local Voice
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            data-testid="settings-close-btn"
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-slate-200 dark:border-[#1E223D] flex items-center gap-1.5 bg-slate-50/60 dark:bg-[#0B0E1A] shrink-0">
          {(
            [
              { id: 'ai', label: 'AI & Ollama', icon: Bot },
              { id: 'voice', label: 'Offline Voice', icon: WifiOff },
              { id: 'account', label: 'Account / Login', icon: User },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`settings-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                  active
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 text-xs">
          {activeTab === 'account' && (
            <div className="space-y-4" data-testid="settings-account-panel">
              {session ? (
                <div className="p-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center shrink-0">
                        {session.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {session.name}
                        </div>
                        <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 truncate">
                          {session.email}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-logout-btn"
                      onClick={handleLogout}
                      className="px-3 py-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300 font-semibold inline-flex items-center gap-1.5 hover:bg-rose-500/20"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Signed in locally with salted SHA-256 credentials. Your workspaces, schemas, and AI preferences persist offline in this browser.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleAuthSubmit} className="space-y-3">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#14182D]">
                    <button
                      type="button"
                      data-testid="auth-mode-login"
                      onClick={() => {
                        setAuthMode('login');
                        setAuthMessage(null);
                      }}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                        authMode === 'login' ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow' : 'text-slate-500'
                      }`}
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In</span>
                    </button>
                    <button
                      type="button"
                      data-testid="auth-mode-signup"
                      onClick={() => {
                        setAuthMode('signup');
                        setAuthMessage(null);
                      }}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                        authMode === 'signup' ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow' : 'text-slate-500'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Create Account</span>
                    </button>
                  </div>

                  {authMode === 'signup' && (
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Display Name</span>
                      <input
                        id="settings-auth-name"
                        name="displayName"
                        type="text"
                        required
                        data-testid="settings-auth-name"
                        value={authName}
                        onChange={(e) => setAuthName(e.target.value)}
                        placeholder="Your name"
                        className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#13172B] text-slate-900 dark:text-white"
                      />
                    </label>
                  )}

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Email</span>
                    <input
                      id="settings-auth-email"
                      name="accountEmail"
                      type="email"
                      required
                      data-testid="settings-auth-email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="architect@studio.local"
                      className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#13172B] text-slate-900 dark:text-white"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Password</span>
                    <input
                      id="settings-auth-password"
                      name="accountPassword"
                      type="password"
                      required
                      minLength={4}
                      data-testid="settings-auth-password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="Minimum 4 characters"
                      className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#13172B] text-slate-900 dark:text-white"
                    />
                  </label>

                  <button
                    type="submit"
                    data-testid="settings-auth-submit"
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-semibold shadow-lg hover:brightness-110"
                  >
                    {authMode === 'login' ? 'Sign In to Workspace' : 'Create Local Account & Sign In'}
                  </button>
                </form>
              )}

              {authMessage && (
                <div
                  data-testid="settings-auth-message"
                  className={`p-2.5 rounded-xl text-[11px] font-medium border ${
                    authMessage.type === 'ok'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  {authMessage.text}
                </div>
              )}
            </div>
          )}

          {activeTab === 'ai' && (
            <div className="space-y-4" data-testid="settings-ai-panel">
              {/* Active Brain Picker */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Active Project Brain
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'local_voice',
                        title: 'Local Offline',
                        desc: 'No API key needed',
                        icon: WifiOff,
                        accent: 'emerald',
                      },
                      {
                        id: 'ollama',
                        title: 'Ollama Brain',
                        desc: ollamaStatus?.available ? 'Detected & ready' : 'Auto-detect local',
                        icon: Bot,
                        accent: 'cyan',
                      },
                      {
                        id: 'gemini',
                        title: 'Gemini Live',
                        desc: geminiConfigured ? 'Server key ready' : 'Server secret',
                        icon: Sparkles,
                        accent: 'violet',
                      },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const selected = mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`ai-mode-${opt.id}`}
                        onClick={() => setMode(opt.id)}
                        className={`p-2.5 rounded-2xl border text-left transition-all ${
                          selected
                            ? 'border-cyan-400 bg-cyan-500/10 ring-1 ring-cyan-400/50'
                            : 'border-slate-200 dark:border-[#232946] hover:border-slate-400 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                          <Icon className="w-3.5 h-3.5 text-cyan-500" />
                          <span>{opt.title}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ollama Auto-Detect & Download Card */}
              <div className="p-3.5 rounded-2xl border border-cyan-500/35 bg-cyan-500/5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                    <Bot className="w-4 h-4 text-cyan-500" />
                    <span>Ollama Local Brain (Auto-Detect)</span>
                  </div>
                  <button
                    type="button"
                    data-testid="ollama-detect-btn"
                    onClick={() => void runOllamaDetect(false)}
                    disabled={checkingOllama}
                    className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${checkingOllama ? 'animate-spin' : ''}`} />
                    <span>{checkingOllama ? 'Scanning...' : 'Find & Connect'}</span>
                  </button>
                </div>

                <input
                  id="settings-ollama-url"
                  name="ollamaUrl"
                  type="text"
                  data-testid="ollama-url-input"
                  value={ollamaUrl}
                  onChange={(e) => setOllamaUrl(e.target.value)}
                  placeholder="http://127.0.0.1:11434"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#0B0F1E] font-mono text-[11px] text-slate-800 dark:text-slate-100"
                />

                {ollamaStatus?.available ? (
                  <div data-testid="ollama-connected-panel" className="space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        Ollama Connected ({ollamaStatus.source === 'browser' ? 'Direct Local' : 'Local Proxy'})
                        {ollamaStatus.version ? ` · v${ollamaStatus.version}` : ''}
                      </span>
                    </div>
                    {ollamaStatus.models.length > 0 ? (
                      <select
                        id="settings-ollama-model"
                        name="ollamaModel"
                        data-testid="ollama-model-select"
                        value={ollamaModel || ollamaStatus.models[0]}
                        onChange={(e) => {
                          setOllamaModel(e.target.value);
                          setMode('ollama');
                        }}
                        className="w-full h-8 px-2.5 rounded-lg border border-emerald-500/40 bg-white dark:bg-[#0B0F1E] text-xs font-mono text-slate-800 dark:text-slate-100"
                      >
                        {ollamaStatus.models.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="text-[10.5px] text-amber-600 dark:text-amber-300 font-mono">
                        No models pulled yet. Run: ollama pull llama3.2
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setMode('ollama')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-500"
                    >
                      Use Ollama Brain Now
                    </button>
                  </div>
                ) : (
                  <div data-testid="ollama-not-found-panel" className="space-y-2 text-[11px]">
                    <p className="text-slate-600 dark:text-slate-300">
                      Ollama wasn&apos;t detected on your system yet. Download and start Ollama, and SchemaPulse will auto-detect &amp; connect automatically.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={OLLAMA_DOWNLOAD_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="ollama-download-link"
                        onClick={() => setAutoPollOllama(true)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Ollama</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        data-testid="ollama-autopoll-btn"
                        onClick={() => setAutoPollOllama((p) => !p)}
                        className={`px-2.5 py-1.5 rounded-lg border font-medium ${
                          autoPollOllama
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {autoPollOllama ? 'Auto-Detecting (4s)...' : 'Watch & Auto-Connect'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Gemini Server Secret Status (No raw API key input field in client UI for security) */}
              <div className="p-3.5 rounded-2xl border border-violet-500/35 bg-violet-500/5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                    <KeyRound className="w-4 h-4 text-violet-400" />
                    <span>Gemini Cloud API ({geminiModelName})</span>
                  </div>
                  <span
                    data-testid="gemini-server-status-badge"
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      geminiConfigured
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {geminiConfigured === null
                      ? 'Checking...'
                      : geminiConfigured
                        ? 'Key Active (Server)'
                        : 'Not Configured'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                  <span>
                    For security, the Gemini API key is managed server-side via environment variable{' '}
                    <code className="font-mono text-[10.5px] px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800">
                      GEMINI_API_KEY
                    </code>{' '}
                    in AI Studio Secrets — never stored in the browser. For zero-key offline use, select{' '}
                    <strong>Local Offline</strong> or <strong>Ollama Brain</strong> above.
                  </span>
                </p>
              </div>
            </div>
          )}

          {activeTab === 'voice' && (
            <div className="space-y-4" data-testid="settings-voice-panel">
              <div className="p-3.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 space-y-2">
                <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
                  <WifiOff className="w-4 h-4" />
                  <span>Offline Local Voice Engine (Zero API Key)</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  Runs completely offline using your browser&apos;s built-in Speech Recognition and Speech Synthesis plus the on-device Tamil &amp; English command engine (or your local Ollama brain when connected).
                </p>
                <button
                  type="button"
                  data-testid="enable-offline-voice-btn"
                  onClick={() => setMode('local_voice')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 ${
                    mode === 'local_voice'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{mode === 'local_voice' ? 'Offline Local Voice Active' : 'Switch to Offline Local Voice'}</span>
                </button>
              </div>

              <label className="block space-y-1.5">
                <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Local System Voice (No API Key)</span>
                </span>
                <select
                  id="settings-local-voice"
                  name="localVoiceURI"
                  data-testid="local-voice-select"
                  value={localVoiceURI}
                  onChange={(e) => setLocalVoiceURI(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#13172B] text-slate-800 dark:text-slate-100 text-xs"
                >
                  <option value="">Auto-Match Device Voice (Tamil / English)</option>
                  {localVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  <span>Speech Speed</span>
                  <span className="font-mono text-cyan-500">{localVoiceRate.toFixed(1)}x</span>
                </div>
                <input
                  id="settings-local-voice-rate"
                  name="localVoiceRate"
                  type="range"
                  min={0.7}
                  max={1.5}
                  step={0.1}
                  value={localVoiceRate}
                  onChange={(e) => setLocalVoiceRate(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-[#232946] bg-slate-50 dark:bg-[#12162B] cursor-pointer">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Speak replies aloud automatically
                </span>
                <input
                  id="settings-auto-speak-replies"
                  name="autoSpeakReplies"
                  type="checkbox"
                  checked={autoSpeakReplies}
                  onChange={(e) => setAutoSpeakReplies(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="test-local-voice-btn"
                  onClick={() =>
                    speakLocally('SchemaPulse offline local voice is ready. Zero API key needed!', {
                      voiceURI: localVoiceURI || undefined,
                      rate: localVoiceRate,
                    })
                  }
                  className="px-3 py-2 rounded-xl border border-cyan-500/50 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 font-semibold inline-flex items-center gap-1.5 hover:bg-cyan-500/20"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Test Offline Voice</span>
                </button>

                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <Mic className="w-3.5 h-3.5 text-violet-400" />
                  <span>Gemini Voice:</span>
                  <select
                    id="settings-gemini-voice-profile"
                    name="geminiVoiceProfile"
                    value={voiceModel}
                    onChange={(e) => setVoiceModel(e.target.value)}
                    className="h-7 px-2 rounded-lg border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#13172B] text-[11px]"
                  >
                    <option value="Zephyr (Clear)">Zephyr</option>
                    <option value="Puck (Conversational)">Puck</option>
                    <option value="Kore (Warm)">Kore</option>
                    <option value="Charon (Deep)">Charon</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <form
          onSubmit={handleSave}
          className="px-6 py-3.5 border-t border-slate-200 dark:border-[#1E223D] bg-slate-50/70 dark:bg-[#0B0E1A] flex items-center justify-end gap-2 shrink-0"
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-[#252B48] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            data-testid="settings-save-btn"
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 text-white text-xs font-semibold shadow-lg hover:brightness-110 inline-flex items-center gap-1.5"
          >
            {saved ? <Check className="w-4 h-4" /> : <Sliders className="w-4 h-4" />}
            <span>{saved ? 'Saved!' : 'Save Settings'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
