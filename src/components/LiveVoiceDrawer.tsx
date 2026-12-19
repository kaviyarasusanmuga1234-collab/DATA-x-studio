import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Mic,
  MicOff,
  Radio,
  RefreshCw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  buildVoiceSystemInstruction,
  detectSpokenLanguageSwitch,
  VOICE_LANGUAGES,
  type VoiceLanguageCode,
  type VoicePreviewContext,
} from '../engine/voiceActions';
import {
  createSpeechRecognitionInstance,
  getSpeechErrorMessage,
  isLikelySpeechEcho,
  isSpeechSynthesisBusy,
  runLocalOfflineCommand,
  sendPromptToOllama,
  speakLocally,
  stopLocalSpeech,
  type SpeechRecognitionLike,
} from '../engine/localOfflineAgent';
import type { AiEngineSettings } from './AiModelSettingsModal';
import {
  checkBackendAvailable,
  checkGeminiHttpAvailable,
  safeJsonFetch,
} from '../lib/backendStatus';
import type { DatabaseProject } from '../types/schema';

export interface VoiceToolCallLog {
  id: string;
  toolName: string;
  summary: string;
  ok: boolean;
  timestamp: string;
}

export interface VoiceTranscriptEntry {
  id: string;
  speaker: 'user' | 'gemini' | 'system';
  text: string;
}

export type LiveVoiceStatus = 'idle' | 'connecting' | 'live' | 'error';

interface LiveVoiceDrawerProps {
  isVoiceActive: boolean;
  isPopupOpen: boolean;
  project: DatabaseProject;
  aiSettings?: AiEngineSettings;
  serverGeminiReady?: boolean;
  previewContext?: VoicePreviewContext;
  voiceLanguage?: VoiceLanguageCode;
  onVoiceLanguageChange?: (lang: VoiceLanguageCode) => void;
  onSwitchAiMode?: (mode: 'gemini' | 'local_voice' | 'ollama') => void;
  onClosePopup: () => void;
  onStatusChange?: (status: LiveVoiceStatus) => void;
  onExecuteVoiceTool: (
    toolName: string,
    args: Record<string, unknown>
  ) => { ok: boolean; resultMessage: string };
}

const VOICE_PRESETS = [
  { id: 'Zephyr', label: 'Zephyr (Clear)' },
  { id: 'Puck', label: 'Puck (Conversational)' },
  { id: 'Kore', label: 'Kore (Warm)' },
  { id: 'Charon', label: 'Charon (Deep)' },
  { id: 'Fenrir', label: 'Fenrir (Bold)' },
];

function float32ToPcm16Base64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function LiveVoiceDrawer({
  isVoiceActive,
  isPopupOpen,
  project,
  aiSettings,
  serverGeminiReady = false,
  previewContext,
  voiceLanguage = 'auto',
  onVoiceLanguageChange,
  onSwitchAiMode,
  onClosePopup,
  onStatusChange,
  onExecuteVoiceTool,
}: LiveVoiceDrawerProps) {
  const activeAiMode = aiSettings?.mode || 'local_voice';
  const [status, setStatus] = useState<LiveVoiceStatus>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micAvailable, setMicAvailable] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [voiceName, setVoiceName] = useState('Zephyr');
  const [textPrompt, setTextPrompt] = useState('');
  const [sendingText, setSendingText] = useState(false);
  const [transcripts, setTranscripts] = useState<VoiceTranscriptEntry[]>([]);
  const [toolLogs, setToolLogs] = useState<VoiceToolCallLog[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isLocalSpeakingRef = useRef(false);
  const speakCooldownUntilRef = useRef(0);
  const lastSpokenTextRef = useRef('');
  const localRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recRestartAttemptsRef = useRef(0);
  const recFatalErrorRef = useRef(false);
  const recLangFallbackUsedRef = useRef(false);
  const [isGeminiHttpMode, setIsGeminiHttpMode] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [geminiMissingKey, setGeminiMissingKey] = useState(false);
  const geminiHttpBridgeRef = useRef(false);
  const speechLoopActiveRef = useRef(false);
  const greetedSessionRef = useRef(false);
  const aiSettingsRef = useRef(aiSettings);
  aiSettingsRef.current = aiSettings;
  const activeAiModeRef = useRef(activeAiMode);
  activeAiModeRef.current = activeAiMode;
  const readyRef = useRef(false);
  const mutedRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const voiceNameRef = useRef(voiceName);
  const isPopupOpenRef = useRef(isPopupOpen);
  const isVoiceActiveRef = useRef(isVoiceActive);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const nextStartTimeRef = useRef(0);
  const aiSpeakingUntilRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);

  // Turn/anti-repetition & request-dedupe guards
  const sealNextBubbleRef = useRef<{ user: boolean; gemini: boolean }>({
    user: true,
    gemini: true,
  });
  const lastVoiceToolAtRef = useRef(0);
  const lastContextSentRef = useRef('');
  const inFlightTurnRef = useRef(false);
  const lastSubmittedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsSeqRef = useRef(0);

  const projectRef = useRef(project);
  projectRef.current = project;
  const previewContextRef = useRef(previewContext);
  previewContextRef.current = previewContext;
  const voiceLanguageRef = useRef<VoiceLanguageCode>(voiceLanguage);
  voiceLanguageRef.current = voiceLanguage;
  const onVoiceLanguageChangeRef = useRef(onVoiceLanguageChange);
  onVoiceLanguageChangeRef.current = onVoiceLanguageChange;
  const executeToolRef = useRef(onExecuteVoiceTool);
  executeToolRef.current = onExecuteVoiceTool;
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
  }, [speakerMuted]);

  useEffect(() => {
    voiceNameRef.current = voiceName;
  }, [voiceName]);

  useEffect(() => {
    isPopupOpenRef.current = isPopupOpen;
  }, [isPopupOpen]);

  useEffect(() => {
    isVoiceActiveRef.current = isVoiceActive;
  }, [isVoiceActive]);

  useEffect(() => {
    onStatusChangeRef.current?.(status);
  }, [status]);

  const appendTranscript = useCallback((speaker: 'user' | 'gemini' | 'system', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      const shouldSeal = speaker === 'system' ? true : sealNextBubbleRef.current[speaker];

      if (!shouldSeal && last && last.speaker === speaker && speaker !== 'system') {
        // Avoid accidental duplicate delta echoes within the same turn
        if (last.text === clean || last.text.endsWith(clean)) {
          return prev;
        }
        const joined =
          last.text.endsWith(' ') || clean.startsWith(' ')
            ? `${last.text}${clean}`
            : `${last.text} ${clean}`;
        return [...prev.slice(0, -1), { ...last, text: joined }];
      }

      if (speaker === 'gemini' && last && last.speaker === 'gemini' && last.text === clean) {
        return prev;
      }

      if (speaker !== 'system') {
        sealNextBubbleRef.current[speaker] = false;
      }

      return [
        ...prev.slice(-39),
        { id: `vt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, speaker, text: clean },
      ];
    });
  }, []);

  const clearAudioPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    aiSpeakingUntilRef.current = 0;
    isLocalSpeakingRef.current = false;
    speakCooldownUntilRef.current = 0;
    if (localRestartTimerRef.current !== null) {
      clearTimeout(localRestartTimerRef.current);
      localRestartTimerRef.current = null;
    }
    ttsSeqRef.current += 1;
    if (ttsAbortRef.current) {
      try {
        ttsAbortRef.current.abort();
      } catch {
        // ignore
      }
      ttsAbortRef.current = null;
    }
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.src = '';
      } catch {
        // ignore
      }
      ttsAudioRef.current = null;
    }
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    stopLocalSpeech();
  }, []);

  const speakAssistantReply = useCallback(
    (
      text: string,
      opts: {
        preferGeminiTts: boolean;
        onStart?: () => void;
        onDone?: () => void;
      }
    ) => {
      const clean = text.trim();
      if (!clean || speakerMutedRef.current) {
        opts.onDone?.();
        return;
      }

      const fallbackToLocal = () => {
        speakLocally(clean, {
          voiceURI: aiSettingsRef.current?.localVoiceURI || undefined,
          rate: aiSettingsRef.current?.localVoiceRate ?? 1,
          lang: voiceLanguageRef.current,
          onStart: () => opts.onStart?.(),
          onEnd: () => opts.onDone?.(),
          onError: () => opts.onDone?.(),
        });
      };

      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (!opts.preferGeminiTts || !isOnline) {
        fallbackToLocal();
        return;
      }

      const seq = ++ttsSeqRef.current;
      if (ttsAbortRef.current) {
        try {
          ttsAbortRef.current.abort();
        } catch {
          // ignore
        }
      }
      if (ttsAudioRef.current) {
        try {
          ttsAudioRef.current.pause();
          ttsAudioRef.current.src = '';
        } catch {
          // ignore
        }
        ttsAudioRef.current = null;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      opts.onStart?.();

      void safeJsonFetch<{
        ok?: boolean;
        audioBase64?: string;
        mimeType?: string;
      }>('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: clean.slice(0, 600),
          voice: voiceNameRef.current || 'Zephyr',
          lang: voiceLanguageRef.current,
        }),
      }).then((res) => {
        if (seq !== ttsSeqRef.current || speakerMutedRef.current) {
          opts.onDone?.();
          return;
        }
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
        if (res.ok && res.data?.audioBase64) {
          const mime = res.data.mimeType || 'audio/wav';
          const audio = new Audio(`data:${mime};base64,${res.data.audioBase64}`);
          ttsAudioRef.current = audio;
          let finished = false;
          const finish = () => {
            if (finished) return;
            finished = true;
            if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
            opts.onDone?.();
          };
          audio.onended = finish;
          audio.onerror = () => {
            if (finished) return;
            if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
            fallbackToLocal();
          };
          void audio.play().catch(() => {
            if (seq !== ttsSeqRef.current) {
              finish();
              return;
            }
            if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
            fallbackToLocal();
          });
          return;
        }
        fallbackToLocal();
      });
    },
    []
  );

  const playOutputChunk = useCallback((base64Audio: string) => {
    if (speakerMutedRef.current) return;
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const float32 = pcm16Base64ToFloat32(base64Audio);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime, nextStartTimeRef.current);
    const endTime = startTime + audioBuffer.duration;
    source.start(startTime);
    nextStartTimeRef.current = endTime;
    aiSpeakingUntilRef.current = Math.max(aiSpeakingUntilRef.current, endTime);
    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
  }, []);

  const stopSession = useCallback(() => {
    readyRef.current = false;
    geminiHttpBridgeRef.current = false;
    speechLoopActiveRef.current = false;
    greetedSessionRef.current = false;
    inFlightTurnRef.current = false;
    lastSubmittedRef.current = { text: '', at: 0 };
    setIsGeminiHttpMode(false);
    setInterimTranscript('');
    setIsThinking(false);
    setIsSpeaking(false);
    lastContextSentRef.current = '';
    sealNextBubbleRef.current = { user: true, gemini: true };
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // ignore
      }
      silentGainRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    clearAudioPlayback();
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    analyserRef.current = null;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        if (recognitionRef.current.abort) {
          recognitionRef.current.abort();
        } else {
          recognitionRef.current.stop();
        }
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setStatus('idle');
  }, [clearAudioPlayback]);

  const startWaveformLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    const draw = () => {
      if (!isVoiceActiveRef.current) {
        rafRef.current = 0;
        return;
      }
      if (isPopupOpenRef.current) {
        const canvas = waveCanvasRef.current;
        const analyser = analyserRef.current;
        if (canvas) {
          const ctx2d = canvas.getContext('2d');
          if (ctx2d) {
            const w = canvas.width;
            const h = canvas.height;
            ctx2d.clearRect(0, 0, w, h);
            const barCount = 24;
            const gap = 3;
            const barW = Math.max(2, Math.floor((w - gap * (barCount - 1)) / barCount));

            let bins: Uint8Array<ArrayBuffer> | null = null;
            if (analyser && !mutedRef.current) {
              bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
              analyser.getByteFrequencyData(bins);
            }

            for (let i = 0; i < barCount; i += 1) {
              const amp = bins ? (bins[i % bins.length] ?? 0) / 255 : 0.06;
              const barH = Math.max(4, Math.round(amp * (h - 6)));
              const x = i * (barW + gap);
              const y = Math.round((h - barH) / 2);
              ctx2d.fillStyle = amp > 0.25 ? '#10b981' : '#38bdf8';
              ctx2d.fillRect(x, y, barW, barH);
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);
  }, []);

  const attachMicrophoneInput = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicAvailable(false);
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      if (!isVoiceActiveRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return false;
      }
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume().catch(() => {});
      }
      inputCtxRef.current = inputCtx;

      const source = inputCtx.createMediaStreamSource(stream);
      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 64;
      analyserRef.current = analyser;
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;
      silentGainRef.current = silentGain;

      source.connect(analyser);
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        if (!readyRef.current || mutedRef.current) return;
        const activeWs = wsRef.current;
        if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;

        const channelData = e.inputBuffer.getChannelData(0);
        let sumSquares = 0;
        for (let i = 0; i < channelData.length; i += 1) {
          const sample = channelData[i];
          sumSquares += sample * sample;
        }
        const rms = Math.sqrt(sumSquares / channelData.length);

        const outCtx = outputCtxRef.current;
        const isAiSpeaking =
          !speakerMutedRef.current &&
          outCtx !== null &&
          (activeSourcesRef.current.size > 0 || outCtx.currentTime < aiSpeakingUntilRef.current + 0.38);

        if (isAiSpeaking && rms < 0.09) {
          return;
        }

        const base64 = float32ToPcm16Base64(channelData);
        activeWs.send(JSON.stringify({ type: 'audio', data: base64 }));
      };

      setMicAvailable(true);
      return true;
    } catch {
      setMicAvailable(false);
      return false;
    }
  }, []);

  const getSpeechRecognitionLocale = useCallback((langCode: VoiceLanguageCode): 'ta-IN' | 'en-IN' | 'en-US' => {
    if (recLangFallbackUsedRef.current) return 'en-US';
    if (langCode === 'ta') return 'ta-IN';
    if (langCode === 'en') return 'en-US';
    return 'en-IN';
  }, []);

  const attachWaveformOnlyMic = useCallback(async () => {
    if (analyserRef.current) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      if (!isVoiceActiveRef.current || !speechLoopActiveRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      streamRef.current = stream;
      const inputCtx = new AudioContext();
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume().catch(() => {});
      }
      inputCtxRef.current = inputCtx;
      const src = inputCtx.createMediaStreamSource(stream);
      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      analyserRef.current = analyser;
    } catch {
      // SpeechRecognition may still work independently; ignore waveform-only capture errors
    }
  }, []);

  const scheduleLocalRecognitionRestart = useCallback(
    (delayMs = 550, options?: { isNormalRestart?: boolean }) => {
      if (localRestartTimerRef.current !== null) {
        clearTimeout(localRestartTimerRef.current);
        localRestartTimerRef.current = null;
      }
      const isNormal = Boolean(options?.isNormalRestart);
      if (recFatalErrorRef.current) return;
      if (!isNormal && recRestartAttemptsRef.current >= 4) {
        return;
      }
      const backoff = isNormal
        ? Math.max(250, delayMs)
        : Math.min(2400, delayMs + recRestartAttemptsRef.current * 450);
      localRestartTimerRef.current = setTimeout(() => {
        localRestartTimerRef.current = null;
        if (
          !isVoiceActiveRef.current ||
          !speechLoopActiveRef.current ||
          mutedRef.current ||
          isLocalSpeakingRef.current ||
          recFatalErrorRef.current
        ) {
          return;
        }
        const rec = recognitionRef.current;
        if (!rec) return;
        rec.lang = getSpeechRecognitionLocale(voiceLanguageRef.current);
        try {
          if (!isNormal) {
            recRestartAttemptsRef.current += 1;
          } else {
            recRestartAttemptsRef.current = 0;
          }
          rec.start();
        } catch {
          // ignore already-started race or transient browser restriction
        }
      }, backoff);
    },
    [getSpeechRecognitionLocale]
  );

  const processLocalOrOllamaPrompt = useCallback(
    async (rawText: string) => {
      const txt = rawText.trim();
      if (!txt) return;

      // Eliminate duplicate concurrent POST /api/ai/live-command bursts from rapid SpeechRecognition events
      const normalizedKey = txt.toLowerCase().replace(/\s+/g, ' ');
      const nowMs = Date.now();
      if (
        lastSubmittedRef.current.text === normalizedKey &&
        nowMs - lastSubmittedRef.current.at < 2600
      ) {
        return;
      }
      if (inFlightTurnRef.current) {
        return;
      }
      inFlightTurnRef.current = true;
      lastSubmittedRef.current = { text: normalizedKey, at: nowMs };

      try {
        setInterimTranscript('');
        sealNextBubbleRef.current = { user: true, gemini: true };
        appendTranscript('user', txt);

        const detectedLang =
          detectSpokenLanguageSwitch(txt) ||
          (/[\u0B80-\u0BFF]|டாக்கிங் தமிழ்|தமிழ்/i.test(txt) ? 'ta' : null);
        if (detectedLang && detectedLang !== voiceLanguageRef.current) {
          voiceLanguageRef.current = detectedLang;
          if (recognitionRef.current) {
            recognitionRef.current.lang = getSpeechRecognitionLocale(detectedLang);
          }
          onVoiceLanguageChangeRef.current?.(detectedLang);
        }

        const modeNow = activeAiModeRef.current;
        const cfg = aiSettingsRef.current;
        const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
        let replyText = '';
        let calls: Array<{ name: string; args: Record<string, unknown> }> = [];
        let shouldRunOfflineEngine = false;
        let usedGeminiSuccess = false;
        let fallbackPrefix = '';

        if (geminiHttpBridgeRef.current && modeNow === 'gemini') {
          if (!isOnline) {
            shouldRunOfflineEngine = true;
            fallbackPrefix =
              voiceLanguageRef.current === 'ta'
                ? '(இணையம் இல்லை — ஆஃப்லைன் பதில்)'
                : '(Offline — local reply)';
          } else {
            setIsThinking(true);
            const res = await safeJsonFetch<{
              ok?: boolean;
              text?: string;
              functionCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
              error?: string;
              code?: string;
              modelUsed?: string;
              modelAttempted?: string;
            }>('/api/ai/live-command', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt: txt,
                systemInstruction: buildVoiceSystemInstruction(
                  projectRef.current,
                  voiceLanguageRef.current,
                  previewContextRef.current
                ),
              }),
            });
            setIsThinking(false);
            if (res.ok && res.data && !res.data.error) {
              replyText = (res.data.text || '').trim();
              calls = (res.data.functionCalls ?? []).map((fc) => ({
                name: fc.name,
                args: fc.args ?? {},
              }));
              usedGeminiSuccess = true;
              setErrorMsg(null);
              setGeminiMissingKey(false);
            } else {
              // When ONLINE in Gemini Live mode, NEVER silently substitute the built-in offline engine.
              // Only fall back locally if GEMINI_API_KEY is genuinely missing on the server.
              const isTa = voiceLanguageRef.current === 'ta';
              const errCode = res.data?.code;
              const detail = res.data?.error || res.error || 'Gemini Live request failed.';
              if (errCode === 'MISSING_API_KEY' || errCode === 'INVALID_API_KEY' || res.status === 401) {
                setGeminiMissingKey(true);
                setErrorMsg(detail);
                shouldRunOfflineEngine = false;
                replyText = isTa
                  ? 'Gemini API Key சரிபார்க்கவும். Vercel Environment Variables-ல் GEMINI_API_KEY சேர்த்து redeploy செய்யவும்.'
                  : 'Please check GEMINI_API_KEY in Vercel Environment Variables and redeploy.';
              } else {
                setGeminiMissingKey(false);
                setErrorMsg(detail);
                shouldRunOfflineEngine = false;
                replyText = isTa
                  ? 'Gemini Live இணைப்பில் தற்காலிக சிக்கல். தயவுசெய்து மீண்டும் முயற்சிக்கவும்.'
                  : 'Gemini Live had a temporary issue. Please try saying that again.';
              }
            }
          }
        } else if (modeNow === 'ollama') {
          setIsThinking(true);
          try {
            const ollamaRes = await sendPromptToOllama({
              url: cfg?.ollamaUrl || 'http://127.0.0.1:11434',
              model: cfg?.ollamaModel || 'llama3.2',
              prompt: txt,
              systemInstruction: buildVoiceSystemInstruction(
                projectRef.current,
                voiceLanguageRef.current,
                previewContextRef.current
              ),
              source: cfg?.ollamaSource,
            });
            replyText = ollamaRes.text;
            calls = ollamaRes.functionCalls;
          } catch {
            shouldRunOfflineEngine = true;
            fallbackPrefix = '(Ollama offline — ran locally)';
          } finally {
            setIsThinking(false);
          }
        } else {
          shouldRunOfflineEngine = true;
        }

        if (shouldRunOfflineEngine) {
          const localRes = runLocalOfflineCommand(txt, projectRef.current, voiceLanguageRef.current);
          replyText = fallbackPrefix ? `${fallbackPrefix} ${localRes.text}` : localRes.text;
          calls = localRes.functionCalls;
        }

        const summaries: string[] = [];
        for (const call of calls) {
          lastVoiceToolAtRef.current = Date.now();
          const res = executeToolRef.current(call.name, call.args);
          summaries.push(res.resultMessage);
          setToolLogs((prev) => [
            {
              id: `tl_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              toolName: call.name,
              summary: res.resultMessage,
              ok: res.ok,
              timestamp: new Date().toLocaleTimeString(),
            },
            ...prev.slice(0, 24),
          ]);
        }

        const finalMsg = [replyText, ...summaries].filter(Boolean).join(' · ') || 'Done.';
        sealNextBubbleRef.current = { user: true, gemini: true };
        appendTranscript('gemini', finalMsg);

        if (!speakerMutedRef.current && (cfg?.autoSpeakReplies ?? true)) {
          // Pause SpeechRecognition before speaking so mic never transcribes the assistant's own audio
          lastSpokenTextRef.current = finalMsg;
          isLocalSpeakingRef.current = true;
          setIsSpeaking(true);
          speakCooldownUntilRef.current = Date.now() + 2500;
          if (recognitionRef.current) {
            try {
              if (recognitionRef.current.abort) {
                recognitionRef.current.abort();
              } else {
                recognitionRef.current.stop();
              }
            } catch {
              // ignore
            }
          }
          speakAssistantReply(finalMsg, {
            preferGeminiTts: usedGeminiSuccess && modeNow === 'gemini',
            onStart: () => {
              isLocalSpeakingRef.current = true;
              setIsSpeaking(true);
            },
            onDone: () => {
              isLocalSpeakingRef.current = false;
              setIsSpeaking(false);
              speakCooldownUntilRef.current = Date.now() + 600;
              scheduleLocalRecognitionRestart(450, { isNormalRestart: true });
            },
          });
        }
      } finally {
        inFlightTurnRef.current = false;
      }
    },
    [appendTranscript, getSpeechRecognitionLocale, scheduleLocalRecognitionRestart, speakAssistantReply]
  );

  const startLocalVoiceSession = useCallback(
    (useGeminiHttp = false) => {
      stopSession();
      setErrorMsg(null);
      setInterimTranscript('');
      readyRef.current = true;
      speechLoopActiveRef.current = true;
      geminiHttpBridgeRef.current = useGeminiHttp;
      setIsGeminiHttpMode(useGeminiHttp);
      if (useGeminiHttp) {
        setGeminiMissingKey(false);
      }
      recRestartAttemptsRef.current = 0;
      recFatalErrorRef.current = false;
      recLangFallbackUsedRef.current = false;
      setStatus('live');
      startWaveformLoop();
      void attachWaveformOnlyMic();

      const speakInitialGreeting = () => {
        if (!useGeminiHttp || greetedSessionRef.current || speakerMutedRef.current) return;
        if (!(aiSettingsRef.current?.autoSpeakReplies ?? true)) return;
        greetedSessionRef.current = true;
        const greetText =
          voiceLanguageRef.current === 'ta'
            ? 'வணக்கம்! ஜெமினி லைவ் தயாராக உள்ளது. பேசுங்கள்!'
            : 'Hello! Gemini Live is ready. Go ahead and speak!';
        lastSpokenTextRef.current = greetText;
        isLocalSpeakingRef.current = true;
        setIsSpeaking(true);
        speakCooldownUntilRef.current = Date.now() + 2600;
        speakAssistantReply(greetText, {
          preferGeminiTts: true,
          onStart: () => {
            isLocalSpeakingRef.current = true;
            setIsSpeaking(true);
          },
          onDone: () => {
            isLocalSpeakingRef.current = false;
            setIsSpeaking(false);
            speakCooldownUntilRef.current = Date.now() + 600;
            scheduleLocalRecognitionRestart(350, { isNormalRestart: true });
          },
        });
      };

      const rec = createSpeechRecognitionInstance(
        getSpeechRecognitionLocale(voiceLanguageRef.current),
        { interimResults: true }
      );
      if (!rec) {
        setMicAvailable(false);
        appendTranscript(
          'system',
          useGeminiHttp
            ? 'Gemini Live (Voice HTTP Mode) ready · Type commands below (browser mic input unavailable here).'
            : activeAiModeRef.current === 'ollama'
              ? `Ollama Brain active (${aiSettingsRef.current?.ollamaModel || 'local'}) · Type commands below (browser voice input unavailable here).`
              : 'Offline Local Voice ready (Zero API key) · Type any Tamil/English command below or test speaker replies.'
        );
        speakInitialGreeting();
        return;
      }

      try {
        rec.onresult = (ev) => {
          if (mutedRef.current) return;
          recRestartAttemptsRef.current = 0;
          // Strict anti-echo guard: drop anything heard during SpeechSynthesis playback or cooldown window
          if (
            isLocalSpeakingRef.current ||
            isSpeechSynthesisBusy() ||
            Date.now() < speakCooldownUntilRef.current
          ) {
            setInterimTranscript('');
            return;
          }
          const last = ev.results[ev.results.length - 1];
          const text = last?.[0]?.transcript?.trim() || '';
          if (!text) return;
          if (!last.isFinal) {
            if (!isLikelySpeechEcho(text, lastSpokenTextRef.current)) {
              setInterimTranscript(text);
            }
            return;
          }
          setInterimTranscript('');
          if (isLikelySpeechEcho(text, lastSpokenTextRef.current)) {
            return;
          }
          void processLocalOrOllamaPrompt(text);
        };
        rec.onerror = (ev) => {
          const code = (ev?.error || '').toLowerCase();
          const isTa = voiceLanguageRef.current === 'ta';

          if (code === 'aborted' || code === 'no-speech') {
            return;
          }
          if (code === 'language-not-supported' && !recLangFallbackUsedRef.current) {
            recLangFallbackUsedRef.current = true;
            rec.lang = 'en-US';
            const fallbackNote = getSpeechErrorMessage(code, isTa);
            if (fallbackNote) appendTranscript('system', fallbackNote);
            scheduleLocalRecognitionRestart(300);
            return;
          }
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
            recFatalErrorRef.current = true;
            setMicAvailable(false);
            setInterimTranscript('');
            const msg = getSpeechErrorMessage(code, isTa);
            if (msg) appendTranscript('system', msg);
            return;
          }
          if (code === 'network') {
            if (recRestartAttemptsRef.current >= 3) {
              recFatalErrorRef.current = true;
              setMicAvailable(false);
              setInterimTranscript('');
              const msg = getSpeechErrorMessage(code, isTa);
              if (msg) appendTranscript('system', msg);
            }
            return;
          }
          const msg = getSpeechErrorMessage(code, isTa);
          if (msg && recRestartAttemptsRef.current >= 3) {
            recFatalErrorRef.current = true;
            setMicAvailable(false);
            setInterimTranscript('');
            appendTranscript('system', msg);
          }
        };
        rec.onend = () => {
          setInterimTranscript('');
          if (
            isVoiceActiveRef.current &&
            speechLoopActiveRef.current &&
            recognitionRef.current &&
            !isLocalSpeakingRef.current &&
            !mutedRef.current &&
            !recFatalErrorRef.current
          ) {
            scheduleLocalRecognitionRestart(350, { isNormalRestart: true });
          }
        };
        recognitionRef.current = rec;
        setMicAvailable(true);
        appendTranscript(
          'system',
          useGeminiHttp
            ? 'Gemini Live connected (Voice HTTP Mode — Tamil & English mic + spoken Gemini replies).'
            : activeAiModeRef.current === 'ollama'
              ? `Ollama Local Brain (${aiSettingsRef.current?.ollamaModel || 'local'}) + Offline Voice active — zero API key required.`
              : 'Offline Local Voice active (Zero API key) — speak or type in Tamil & English.'
        );
        if (useGeminiHttp) {
          // Greet aloud first; recognition starts automatically right after greeting finishes so zero self-echo occurs
          speakInitialGreeting();
          if (!isLocalSpeakingRef.current) {
            rec.start();
          }
        } else {
          rec.start();
        }
      } catch {
        recFatalErrorRef.current = true;
        setMicAvailable(false);
        appendTranscript(
          'system',
          useGeminiHttp
            ? 'Gemini Live (Voice HTTP Mode) ready in Chat + Speaker mode.'
            : 'Offline Local Voice ready in Chat + Local Speaker mode (zero API key required).'
        );
      }
    },
    [
      appendTranscript,
      attachWaveformOnlyMic,
      getSpeechRecognitionLocale,
      processLocalOrOllamaPrompt,
      scheduleLocalRecognitionRestart,
      speakAssistantReply,
      startWaveformLoop,
      stopSession,
    ]
  );

  const startLiveSession = useCallback(async (forceRecheckGemini = false) => {
    if (activeAiModeRef.current === 'local_voice' || activeAiModeRef.current === 'ollama') {
      startLocalVoiceSession(false);
      return;
    }
    stopSession();
    setErrorMsg(null);
    setStatus('connecting');
    setMicAvailable(false);

    // Check if persistent Express WebSocket server is reachable (AI Studio / local dev).
    // On Vercel serverless deployments, automatically use live turn-by-turn Gemini HTTP
    // (/api/ai/live-command + browser SpeechRecognition + echo-safe TTS), using the cached
    // status check so we never hammer /api/ai/status on every click.
    const backendOk = await checkBackendAvailable();
    if (!backendOk) {
      const geminiHttp = await checkGeminiHttpAvailable(forceRecheckGemini);
      if (geminiHttp.reachable && geminiHttp.geminiConfigured) {
        setGeminiMissingKey(false);
        startLocalVoiceSession(true);
      } else {
        const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
        setGeminiMissingKey(geminiHttp.reachable && !geminiHttp.geminiConfigured);
        if (!isOnline) {
          startLocalVoiceSession(false);
          appendTranscript('system', 'Offline detected — switched to Offline Local Voice.');
        } else {
          setStatus('error');
          setErrorMsg(
            geminiHttp.reachable
              ? 'GEMINI_API_KEY is not configured in Vercel Environment Variables. Add it & redeploy, then click Recheck.'
              : 'Gemini Live API endpoint is unreachable right now. Check connection and click Recheck.'
          );
          appendTranscript(
            'system',
            geminiHttp.reachable
              ? 'GEMINI_API_KEY missing on server — add it in Vercel Environment Variables and click "Recheck" to use Gemini Live.'
              : 'Gemini Live API unreachable — click "Reconnect Live" or switch manually to Offline Local Voice in Settings.'
          );
        }
      }
      return;
    }

    try {
      if (typeof AudioContext !== 'undefined') {
        const outputCtx = new AudioContext({ sampleRate: 24000 });
        outputCtxRef.current = outputCtx;
        nextStartTimeRef.current = outputCtx.currentTime;
        aiSpeakingUntilRef.current = 0;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live-voice`);
      wsRef.current = ws;

      ws.onopen = () => {
        const initialInstruction = buildVoiceSystemInstruction(
          projectRef.current,
          voiceLanguageRef.current,
          previewContextRef.current
        );
        lastContextSentRef.current = initialInstruction;
        ws.send(
          JSON.stringify({
            type: 'init',
            voiceName: voiceNameRef.current,
            systemInstruction: initialInstruction,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data as string) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          readyRef.current = true;
          setStatus('live');
          void attachMicrophoneInput().then((hasMic) => {
            appendTranscript(
              'system',
              hasMic
                ? 'Gemini Live connected (Mic + Chat + Full App Tools active).'
                : 'Gemini Live connected in Chat + Audio Speaker mode (Microphone unavailable — type any command below).'
            );
          });
          startWaveformLoop();
        } else if (msg.type === 'audio' && typeof msg.data === 'string') {
          if (outputCtxRef.current?.state === 'suspended') {
            void outputCtxRef.current.resume().catch(() => {});
          }
          playOutputChunk(msg.data);
        } else if (msg.type === 'input_transcript' && typeof msg.text === 'string') {
          sealNextBubbleRef.current.gemini = true;
          appendTranscript('user', msg.text);
          const detectedLang = detectSpokenLanguageSwitch(msg.text);
          if (detectedLang && detectedLang !== voiceLanguageRef.current) {
            onVoiceLanguageChangeRef.current?.(detectedLang);
          }
        } else if (msg.type === 'output_transcript' && typeof msg.text === 'string') {
          sealNextBubbleRef.current.user = true;
          appendTranscript('gemini', msg.text);
        } else if (msg.type === 'turn_complete') {
          sealNextBubbleRef.current = { user: true, gemini: true };
        } else if (msg.type === 'interrupted') {
          sealNextBubbleRef.current = { user: true, gemini: true };
          clearAudioPlayback();
        } else if (msg.type === 'tool_calls' && Array.isArray(msg.calls)) {
          lastVoiceToolAtRef.current = Date.now();
          const functionResponses: Array<{
            id?: string;
            name: string;
            response: Record<string, unknown>;
          }> = [];
          for (const rawCall of msg.calls) {
            const call = rawCall as {
              id?: string;
              name?: string;
              args?: Record<string, unknown>;
            };
            const name = String(call.name || '');
            const res = executeToolRef.current(name, call.args ?? {});
            setToolLogs((prev) => [
              {
                id: `tl_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                toolName: name,
                summary: res.resultMessage,
                ok: res.ok,
                timestamp: new Date().toLocaleTimeString(),
              },
              ...prev.slice(0, 24),
            ]);
            functionResponses.push({
              id: call.id,
              name,
              response: {
                result: res.resultMessage,
                ok: res.ok,
                tablesCount: projectRef.current.tables.length,
              },
            });
          }
          if (ws.readyState === WebSocket.OPEN && functionResponses.length > 0) {
            ws.send(JSON.stringify({ type: 'tool_response', functionResponses }));
          }
        } else if (msg.type === 'error' && typeof msg.error === 'string') {
          setErrorMsg(msg.error);
          setStatus('error');
          readyRef.current = false;
        } else if (msg.type === 'closed') {
          readyRef.current = false;
          setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
        }
      };

      ws.onerror = () => {
        if (!readyRef.current) {
          void checkGeminiHttpAvailable(false).then((geminiHttp) => {
            if (geminiHttp.reachable && geminiHttp.geminiConfigured) {
              setGeminiMissingKey(false);
              startLocalVoiceSession(true);
              appendTranscript(
                'system',
                'WebSocket unavailable — switched automatically to Gemini Live (Voice HTTP Mode).'
              );
            } else {
              setGeminiMissingKey(geminiHttp.reachable && !geminiHttp.geminiConfigured);
              startLocalVoiceSession(false);
              appendTranscript(
                'system',
                'Gemini Live WebSocket unavailable — switched automatically to Offline Local Voice.'
              );
            }
          });
          return;
        }
        setErrorMsg('Live audio stream interrupted — text commands still work below.');
        setStatus('error');
        readyRef.current = false;
      };

      ws.onclose = () => {
        readyRef.current = false;
        setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to start Gemini Live session.';
      setErrorMsg(message);
      setStatus('error');
    }
  }, [appendTranscript, attachMicrophoneInput, clearAudioPlayback, playOutputChunk, startLocalVoiceSession, startWaveformLoop, stopSession]);

  // Start immediately when top-bar Voice AI is toggled ON; stop ONLY when toggled OFF
  useEffect(() => {
    if (isVoiceActive) {
      void startLiveSession();
    } else {
      stopSession();
    }
  }, [isVoiceActive, activeAiMode, startLiveSession, stopSession]);

  // Clean up on full app unmount only
  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  // Keep Gemini Live synced ONLY on manual UI edits (skip right after voice tool execution to avoid turn repetition)
  useEffect(() => {
    if (!isVoiceActive || status !== 'live' || !readyRef.current) return;
    if (Date.now() - lastVoiceToolAtRef.current < 3500) return;

    const timer = setTimeout(() => {
      if (Date.now() - lastVoiceToolAtRef.current < 3500) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const nextInstruction = buildVoiceSystemInstruction(project, voiceLanguage, previewContext);
      if (nextInstruction === lastContextSentRef.current) return;
      lastContextSentRef.current = nextInstruction;
      ws.send(
        JSON.stringify({
          type: 'context_update',
          systemInstruction: nextInstruction,
        })
      );
    }, 600);
    return () => clearTimeout(timer);
  }, [isVoiceActive, previewContext, project, status, voiceLanguage]);

  const handleSendTextToLive = async (e: React.FormEvent) => {
    e.preventDefault();
    const txt = textPrompt.trim();
    if (!txt || sendingText) return;
    if (outputCtxRef.current?.state === 'suspended') {
      void outputCtxRef.current.resume().catch(() => {});
    }

    if (
      activeAiModeRef.current === 'local_voice' ||
      activeAiModeRef.current === 'ollama' ||
      geminiHttpBridgeRef.current
    ) {
      setSendingText(true);
      setErrorMsg(null);
      setTextPrompt('');
      try {
        await processLocalOrOllamaPrompt(txt);
      } finally {
        setSendingText(false);
      }
      return;
    }

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && readyRef.current) {
      sealNextBubbleRef.current = { user: true, gemini: true };
      ws.send(JSON.stringify({ type: 'text', text: txt }));
      appendTranscript('user', txt);
      setTextPrompt('');
      return;
    }

    // Reuse unified handler (deduped + real Gemini TTS + no silent offline fallback when online)
    setSendingText(true);
    setErrorMsg(null);
    setTextPrompt('');
    try {
      const prevBridge = geminiHttpBridgeRef.current;
      if (activeAiModeRef.current === 'gemini') {
        geminiHttpBridgeRef.current = true;
      }
      await processLocalOrOllamaPrompt(txt);
      geminiHttpBridgeRef.current = activeAiModeRef.current === 'gemini' ? true : prevBridge;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Gemini Live endpoint.');
    } finally {
      setSendingText(false);
    }
  };

  // Popup visibility is strictly decoupled from session lifecycle:
  // closing the popup keeps voice communication running in the background!
  if (!isPopupOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Gemini Live Voice Assistant"
      data-testid="live-voice-drawer"
      className="fixed bottom-4 right-4 z-50 w-[min(420px,calc(100vw-24px))] max-h-[80vh] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-gradient-to-r from-emerald-500/10 via-sky-500/10 to-violet-500/10">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              status === 'live'
                ? 'bg-emerald-500 text-white'
                : status === 'connecting'
                  ? 'bg-amber-500 text-white'
                  : 'bg-sky-500/15 text-sky-500 border border-sky-500/40'
            }`}
          >
            <Radio className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              {activeAiMode === 'ollama'
                ? `Ollama Voice (${aiSettings?.ollamaModel || 'local'})`
                : activeAiMode === 'gemini'
                  ? isGeminiHttpMode
                    ? 'Gemini Live (Voice HTTP)'
                    : 'Gemini Live Voice Control'
                  : 'Offline Local Voice (No API Key)'}
            </h3>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
              {status === 'live'
                ? `${micAvailable ? 'Mic + Voice Active' : 'Local Chat + Speaker Active'} (${VOICE_LANGUAGES.find((l) => l.code === voiceLanguage)?.label ?? 'Tamil & English'})`
                : status === 'connecting'
                  ? 'Connecting...'
                  : 'Chat & Voice Ready'}
            </p>
          </div>
        </div>
        <button
          type="button"
          data-testid="live-voice-close-btn"
          onClick={onClosePopup}
          aria-label="Close Live Voice popup (keep voice running)"
          title="Close popup (Voice AI continues running in background)"
          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Voice Controls & Waveform */}
      <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
            {status === 'live' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>{micAvailable ? 'Live Voice Active' : 'Gemini Live Ready'}</span>
              </span>
            ) : status === 'connecting' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40">
                <span>Connecting...</span>
              </span>
            ) : (
              <button
                type="button"
                data-testid="live-voice-retry-btn"
                onClick={() => void startLiveSession()}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reconnect Live</span>
              </button>
            )}
            {status === 'live' && !micAvailable && (
              <button
                type="button"
                onClick={() => void attachMicrophoneInput()}
                className="px-2 py-1 text-[10.5px] font-medium rounded-lg border border-cyan-500/50 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20"
              >
                Enable Mic
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={status !== 'live' || !micAvailable}
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              title={muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`p-1.5 rounded-lg border text-xs disabled:opacity-40 ${
                muted
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setSpeakerMuted((s) => !s);
                if (!speakerMuted) clearAudioPlayback();
              }}
              aria-label={speakerMuted ? 'Unmute AI audio' : 'Mute AI audio'}
              title={speakerMuted ? 'Unmute AI audio' : 'Mute AI audio'}
              className={`p-1.5 rounded-lg border text-xs ${
                speakerMuted
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {speakerMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            {activeAiMode === 'gemini' && (
              <select
                id="live-voice-preset-select"
                name="liveVoicePreset"
                aria-label="Gemini Live voice"
                disabled={!isGeminiHttpMode && (status === 'live' || status === 'connecting')}
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                className="px-2 py-1 text-[11px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 disabled:opacity-50"
              >
                {VOICE_PRESETS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            )}
            {(isGeminiHttpMode || activeAiMode !== 'gemini') && (
              <select
                id="live-voice-lang-select"
                name="liveVoiceLanguage"
                data-testid="live-voice-lang-select"
                aria-label="Voice language"
                value={voiceLanguage}
                onChange={(e) => {
                  const nextLang = e.target.value as VoiceLanguageCode;
                  voiceLanguageRef.current = nextLang;
                  recLangFallbackUsedRef.current = false;
                  onVoiceLanguageChangeRef.current?.(nextLang);
                  if (recognitionRef.current && speechLoopActiveRef.current) {
                    recognitionRef.current.lang = getSpeechRecognitionLocale(nextLang);
                    try {
                      if (recognitionRef.current.abort) {
                        recognitionRef.current.abort();
                      } else {
                        recognitionRef.current.stop();
                      }
                    } catch {
                      // ignore
                    }
                    scheduleLocalRecognitionRestart(250, { isNormalRestart: true });
                  }
                }}
                className="px-2 py-1 text-[11px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
              >
                <option value="auto">Auto (EN-IN / TA)</option>
                <option value="ta">தமிழ் (ta-IN)</option>
                <option value="en">English (en-US)</option>
              </select>
            )}
          </div>
        </div>

        <canvas
          ref={waveCanvasRef}
          width={360}
          height={28}
          className="w-full h-7 rounded-md bg-slate-900/5 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
        />

        {(isThinking || isSpeaking || interimTranscript) && (
          <div
            data-testid="live-voice-status-strip"
            className="px-2.5 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-[11px] text-cyan-700 dark:text-cyan-200 flex items-center gap-2"
          >
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse shrink-0" />
            <span className="truncate">
              {isThinking
                ? 'Gemini is thinking...'
                : isSpeaking
                  ? 'Gemini is speaking...'
                  : `Listening: "${interimTranscript}"`}
            </span>
          </div>
        )}

        {activeAiMode !== 'gemini' && serverGeminiReady && onSwitchAiMode && (
          <button
            type="button"
            data-testid="switch-to-gemini-live-btn"
            onClick={() => onSwitchAiMode('gemini')}
            className="w-full px-3 py-1.5 rounded-lg bg-violet-600/15 hover:bg-violet-600/25 border border-violet-500/40 text-[11px] font-semibold text-violet-700 dark:text-violet-200 flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Switch to Gemini Live Voice</span>
          </button>
        )}

        {geminiMissingKey && activeAiMode === 'gemini' && (
          <div
            data-testid="live-voice-missing-key"
            className="p-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2"
          >
            <span className="leading-snug">
              Add <code className="font-mono font-semibold">GEMINI_API_KEY</code> in Vercel Environment Variables &amp; redeploy for live Gemini voice.
            </span>
            <button
              type="button"
              data-testid="live-voice-recheck-gemini-btn"
              onClick={() => void startLiveSession(true)}
              className="px-2 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-semibold shrink-0"
            >
              Recheck
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            data-testid="live-voice-error"
            className="p-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-[11px] text-rose-600 dark:text-rose-300"
          >
            {errorMsg}
          </div>
        )}
      </div>

      {/* Live Transcript + Voice Tool Log */}
      <div className="flex-1 min-h-[160px] max-h-64 overflow-y-auto p-3 space-y-2.5 text-xs">
        {toolLogs.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <Wrench className="w-3 h-3" />
              <span>Executed Live Actions ({toolLogs.length})</span>
            </div>
            {toolLogs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                data-testid="voice-tool-log-item"
                className={`px-2 py-1.5 rounded-md border text-[11px] flex items-center justify-between gap-2 ${
                  log.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                }`}
              >
                <span className="truncate flex items-center gap-1.5">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{log.summary}</span>
                </span>
                <span className="font-mono text-[9.5px] opacity-75 shrink-0">{log.timestamp}</span>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-1.5">
          {transcripts.length === 0 ? (
            <div className="p-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400 space-y-1.5">
              <div className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                <span>Ask Gemini Live (Full App + Preview Access):</span>
              </div>
              <ul className="space-y-0.5 font-mono text-[10.5px]">
                <li>• &quot;Password box-ai users table password column-kku connect pannu&quot;</li>
                <li>• &quot;Test live form with email demo@app.com and password 1234&quot;</li>
                <li>• &quot;Fix all errors, run security checkup & export zip&quot;</li>
                <li>• &quot;Orders table create pannu & users-kku link pannu&quot;</li>
              </ul>
            </div>
          ) : (
            transcripts.map((item) => (
              <div
                key={item.id}
                className={`p-2 rounded-lg text-[11.5px] leading-relaxed ${
                  item.speaker === 'user'
                    ? 'ml-6 bg-sky-600 text-white'
                    : item.speaker === 'system'
                      ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-[10.5px]'
                      : 'mr-6 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {item.text}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Text Prompt inside Live Session */}
      <form
        onSubmit={handleSendTextToLive}
        className="p-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-1.5 bg-white dark:bg-slate-900"
      >
        <input
          id="live-voice-text-input"
          name="liveVoicePrompt"
          type="text"
          data-testid="live-voice-text-input"
          value={textPrompt}
          onChange={(e) => setTextPrompt(e.target.value)}
          placeholder="Type a voice command or follow-up..."
          className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:border-emerald-400"
        />
        <button
          type="submit"
          data-testid="live-voice-send-text-btn"
          disabled={!textPrompt.trim()}
          className="p-1.5 rounded-lg bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-40"
          aria-label="Send message to Gemini Live"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
