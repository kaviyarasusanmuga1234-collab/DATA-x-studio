import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Keyboard,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import type { DatabaseProject } from '../types/schema';
import type { AiEngineSettings } from './AiModelSettingsModal';
import {
  runLocalOfflineCommand,
  sendPromptToOllama,
  speakLocally,
  stopLocalSpeech,
} from '../engine/localOfflineAgent';
import { buildVoiceSystemInstruction, type VoiceLanguageCode, type VoicePreviewContext } from '../engine/voiceActions';
import { checkGeminiHttpAvailable, safeJsonFetch } from '../lib/backendStatus';

interface ChatBubble {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  engine?: 'local_offline' | 'ollama' | 'gemini';
}

interface QuickTextChatPopupProps {
  isOpen: boolean;
  project: DatabaseProject;
  aiSettings: AiEngineSettings;
  voiceLanguage: VoiceLanguageCode;
  previewContext?: VoicePreviewContext;
  onClose: () => void;
  onOpenSettings: () => void;
  onExecuteTool: (toolName: string, args: Record<string, unknown>) => { ok: boolean; resultMessage: string };
}

export function QuickTextChatPopup({
  isOpen,
  project,
  aiSettings,
  voiceLanguage,
  previewContext,
  onClose,
  onOpenSettings,
  onExecuteTool,
}: QuickTextChatPopupProps) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [speakOut, setSpeakOut] = useState(aiSettings.autoSpeakReplies ?? true);
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isOpen]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  if (!isOpen) return null;

  const activeMode = aiSettings.mode || 'local_voice';
  const modeLabel =
    activeMode === 'ollama'
      ? `Ollama (${aiSettings.ollamaModel || 'local'})`
      : activeMode === 'gemini'
        ? 'Gemini Live'
        : 'Offline Local (No Key)';

  const handleSend = async (rawPrompt: string) => {
    const prompt = rawPrompt.trim();
    if (!prompt || busy || inFlightRef.current) return;
    inFlightRef.current = true;
    setInput('');
    setMessages((prev) => [
      ...prev.slice(-24),
      { id: `u_${Date.now()}`, role: 'user', text: prompt },
    ]);
    setBusy(true);

    try {
      let replyText = '';
      let engineUsed: 'local_offline' | 'ollama' | 'gemini' = 'local_offline';
      const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

      if (activeMode === 'ollama') {
        try {
          const res = await sendPromptToOllama({
            url: aiSettings.ollamaUrl || 'http://127.0.0.1:11434',
            model: aiSettings.ollamaModel || 'llama3.2',
            prompt,
            systemInstruction: buildVoiceSystemInstruction(project, voiceLanguage, previewContext),
            source: aiSettings.ollamaSource,
          });
          replyText = res.text;
          calls.push(...res.functionCalls);
          engineUsed = 'ollama';
        } catch {
          const fallback = runLocalOfflineCommand(prompt, project, voiceLanguage);
          replyText = `(Ollama offline — ran locally) ${fallback.text}`;
          calls.push(...fallback.functionCalls);
          engineUsed = 'local_offline';
        }
      } else if (activeMode === 'gemini') {
        if (!isOnline) {
          const fallback = runLocalOfflineCommand(prompt, project, voiceLanguage);
          replyText = `(Offline — local reply) ${fallback.text}`;
          calls.push(...fallback.functionCalls);
          engineUsed = 'local_offline';
        } else {
          const statusInfo = await checkGeminiHttpAvailable(false);
          if (!statusInfo.reachable || !statusInfo.geminiConfigured) {
            replyText = statusInfo.reachable
              ? 'GEMINI_API_KEY is not configured on the server. Add it in Vercel Environment Variables and redeploy.'
              : 'Gemini Live API is currently unreachable. Please check your connection and try again.';
            engineUsed = 'gemini';
          } else {
            const resp = await safeJsonFetch<{
              ok?: boolean;
              text?: string;
              functionCalls?: Array<{ name: string; args?: Record<string, unknown> }>;
              error?: string;
            }>('/api/ai/live-command', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt,
                systemInstruction: buildVoiceSystemInstruction(project, voiceLanguage, previewContext),
              }),
            });
            if (!resp.ok || !resp.data || resp.data.error) {
              replyText =
                resp.error ||
                resp.data?.error ||
                'Gemini Live had a temporary issue. Please try again.';
              engineUsed = 'gemini';
            } else {
              replyText = resp.data.text || '';
              for (const fc of resp.data.functionCalls ?? []) {
                calls.push({ name: fc.name, args: fc.args ?? {} });
              }
              engineUsed = 'gemini';
            }
          }
        }
      } else {
        const localRes = runLocalOfflineCommand(prompt, project, voiceLanguage);
        replyText = localRes.text;
        calls.push(...localRes.functionCalls);
        engineUsed = 'local_offline';
      }

      const summaries: string[] = [];
      for (const call of calls) {
        const exec = onExecuteTool(call.name, call.args);
        summaries.push(exec.resultMessage);
      }

      const finalText = [replyText, ...summaries].filter(Boolean).join(' · ') || 'Done.';
      setMessages((prev) => [
        ...prev.slice(-24),
        { id: `a_${Date.now()}`, role: 'assistant', text: finalText, engine: engineUsed },
      ]);
      if (speakOut) {
        if (engineUsed === 'gemini' && isOnline) {
          void safeJsonFetch<{ ok?: boolean; audioBase64?: string; mimeType?: string }>('/api/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: finalText.slice(0, 600),
              voice: 'Zephyr',
              lang: voiceLanguage,
            }),
          }).then((ttsRes) => {
            if (ttsRes.ok && ttsRes.data?.audioBase64) {
              const audio = new Audio(`data:${ttsRes.data.mimeType || 'audio/wav'};base64,${ttsRes.data.audioBase64}`);
              void audio.play().catch(() => {
                speakLocally(finalText, {
                  voiceURI: aiSettings.localVoiceURI || undefined,
                  rate: aiSettings.localVoiceRate ?? 1,
                  lang: voiceLanguage,
                });
              });
            } else {
              speakLocally(finalText, {
                voiceURI: aiSettings.localVoiceURI || undefined,
                rate: aiSettings.localVoiceRate ?? 1,
                lang: voiceLanguage,
              });
            }
          });
        } else {
          speakLocally(finalText, {
            voiceURI: aiSettings.localVoiceURI || undefined,
            rate: aiSettings.localVoiceRate ?? 1,
            lang: voiceLanguage,
          });
        }
      }
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Quick Text Chat"
      data-testid="quick-text-chat-popup"
      className="fixed bottom-4 right-4 z-[90] w-[min(360px,calc(100vw-24px))] rounded-2xl border border-slate-200 dark:border-[#2A3055] bg-white/95 dark:bg-[#0F1222]/95 backdrop-blur-xl shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Compact Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-[#1E223D] flex items-center justify-between gap-2 bg-gradient-to-r from-violet-500/10 via-cyan-500/10 to-emerald-500/10">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-violet-600 text-white inline-flex items-center justify-center shrink-0">
            <Keyboard className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
              Quick Text Chat
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-[10px] font-mono text-cyan-600 dark:text-cyan-300 hover:underline inline-flex items-center gap-1"
            >
              {activeMode === 'ollama' ? (
                <Bot className="w-2.5 h-2.5" />
              ) : activeMode === 'gemini' ? (
                <Sparkles className="w-2.5 h-2.5" />
              ) : (
                <WifiOff className="w-2.5 h-2.5" />
              )}
              <span className="truncate">{modeLabel}</span>
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setSpeakOut((s) => {
                if (s) stopLocalSpeech();
                return !s;
              });
            }}
            title={speakOut ? 'Mute spoken replies' : 'Speak replies aloud'}
            className="p-1 rounded-lg text-slate-400 hover:text-cyan-400"
          >
            {speakOut ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            data-testid="quick-chat-close-btn"
            onClick={onClose}
            aria-label="Close quick chat"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        className="p-3 space-y-2 max-h-60 min-h-[120px] overflow-y-auto text-xs bg-slate-50/40 dark:bg-[#090B15]/60"
      >
        {messages.length === 0 ? (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Type any Tamil or English command — works offline with zero API key or with Ollama / Gemini:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Create table Orders',
                'Fix errors',
                'Connect columns',
                'Open preview',
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void handleSend(chip)}
                  className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13172B] text-[10.5px] font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-400"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              data-testid={`quick-chat-msg-${m.role}`}
              className={`px-2.5 py-2 rounded-xl text-[11.5px] leading-relaxed ${
                m.role === 'user'
                  ? 'ml-8 bg-violet-600 text-white'
                  : 'mr-6 bg-white dark:bg-[#151A30] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#262C4A]'
              }`}
            >
              {m.text}
            </div>
          ))
        )}
        {busy && (
          <div className="text-[10.5px] text-cyan-500 font-mono animate-pulse">
            Thinking ({modeLabel})...
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend(input);
        }}
        className="p-2.5 border-t border-slate-200 dark:border-[#1E223D] flex items-center gap-1.5 bg-white dark:bg-[#0F1222]"
      >
        <input
          ref={inputRef}
          id="quick-chat-command-input"
          name="quickChatCommand"
          type="text"
          data-testid="quick-chat-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type command (Tamil / English)..."
          className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#090B15] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
        />
        <button
          type="submit"
          data-testid="quick-chat-send-btn"
          disabled={!input.trim() || busy}
          className="h-8 w-8 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 text-white flex items-center justify-center disabled:opacity-40 hover:brightness-110"
          aria-label="Send chat message"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
