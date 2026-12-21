"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  Briefcase,
  Cpu,
  GraduationCap,
  Headphones,
  Info,
  Languages,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { MessageBubble } from "@/components/MessageBubble";
import { SetupBanner } from "@/components/SetupBanner";
import { TelemetryBar } from "@/components/TelemetryBar";
import { VoiceOrb } from "@/components/VoiceOrb";
import { useVoiceEngine, type VoicePreset } from "@/hooks/useVoiceEngine";
import {
  DEFAULT_LANGUAGE_ID,
  LANGUAGES,
  MULTILINGUAL_STARTER_PROMPTS,
  getLanguageConfig,
  type LanguageId,
} from "@/lib/languages";
import {
  DEFAULT_MODEL_ID,
  MAX_CONTEXT_MESSAGES,
  MODELS,
  type ModelId,
} from "@/lib/models";
import {
  DEFAULT_PERSONA_ID,
  PERSONAS,
  getPersonaConfig,
  type PersonaId,
} from "@/lib/personas";
import {
  cleanTextForSpeech,
  estimateTokenCount,
  extractSpeakableSentences,
} from "@/lib/speech";
import type {
  ApiStatusResponse,
  ChatErrorState,
  ChatMessage,
  MessageTelemetry,
  StreamEventChunk,
  VoiceState,
} from "@/lib/types";

const PERSONA_ICONS: Record<PersonaId, typeof Bot> = {
  general: Bot,
  tutor: GraduationCap,
  interviewer: Briefcase,
};

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function ChatApp() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [modelId, setModelId] = useState<ModelId>(DEFAULT_MODEL_ID);
  const [personaId, setPersonaId] = useState<PersonaId>(DEFAULT_PERSONA_ID);
  const [languageId, setLanguageId] = useState<LanguageId>(DEFAULT_LANGUAGE_ID);

  // Voice & Audio UI states
  const [liveVoiceMode, setLiveVoiceMode] = useState(true);
  const [muted, setMuted] = useState(false);
  const [autoListen, setAutoListen] = useState(false);
  const [voicePreset, setVoicePreset] = useState<VoicePreset>("female");
  const [dismissedBrowserNotice, setDismissedBrowserNotice] = useState(false);

  // Streaming & Telemetry state
  const [isStreaming, setIsStreaming] = useState(false);
  const [latestTelemetry, setLatestTelemetry] = useState<MessageTelemetry | null>(null);

  // Configuration & Error states
  const [apiKeyIssue, setApiKeyIssue] = useState<"missing" | "placeholder" | "invalid" | null>(
    null
  );
  const [checkingKey, setCheckingKey] = useState(false);
  const [errorState, setErrorState] = useState<ChatErrorState | null>(null);
  const [voiceToast, setVoiceToast] = useState<string | null>(null);

  // Refs for latest state inside async callbacks / streaming loops
  const messagesRef = useRef<ChatMessage[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const autoListenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const liveVoiceModeRef = useRef(liveVoiceMode);
  const autoListenRef = useRef(autoListen);
  const mutedRef = useRef(muted);
  const modelIdRef = useRef(modelId);
  const personaIdRef = useRef(personaId);
  const languageIdRef = useRef(languageId);
  const isStreamingRef = useRef(isStreaming);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    liveVoiceModeRef.current = liveVoiceMode;
  }, [liveVoiceMode]);
  useEffect(() => {
    autoListenRef.current = autoListen;
  }, [autoListen]);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  useEffect(() => {
    modelIdRef.current = modelId;
  }, [modelId]);
  useEffect(() => {
    personaIdRef.current = personaId;
  }, [personaId]);
  useEffect(() => {
    languageIdRef.current = languageId;
  }, [languageId]);
  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  const activePersona = useMemo(() => getPersonaConfig(personaId), [personaId]);
  const activeLanguage = useMemo(() => getLanguageConfig(languageId), [languageId]);

  const checkApiStatus = useCallback(async () => {
    setCheckingKey(true);
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as ApiStatusResponse;
      if (!data.configured) {
        setApiKeyIssue(data.reason ?? "missing");
      } else {
        setApiKeyIssue(null);
      }
    } catch {
      // Ignore transient dev-server reconnect
    } finally {
      setCheckingKey(false);
    }
  }, []);

  useEffect(() => {
    void checkApiStatus();
  }, [checkApiStatus]);

  // Ref for sendMessage so voice hook can dispatch voice transcripts cleanly
  const sendMessageRef = useRef<((text: string, options?: { isRetry?: boolean }) => void) | null>(
    null
  );

  const handleVoiceError = useCallback((msg: string) => {
    setVoiceToast(msg);
  }, []);

  // Auto-dismiss transient voice toast after 5 seconds
  useEffect(() => {
    if (!voiceToast) return;
    const timer = setTimeout(() => setVoiceToast(null), 5000);
    return () => clearTimeout(timer);
  }, [voiceToast]);

  const startListeningRef = useRef<() => void>(() => {});

  const handleSpeechFinished = useCallback(() => {
    if (
      autoListenRef.current &&
      liveVoiceModeRef.current &&
      !mutedRef.current &&
      !isStreamingRef.current
    ) {
      if (autoListenTimerRef.current) {
        clearTimeout(autoListenTimerRef.current);
      }
      // Small echo-avoidance buffer before re-opening microphone
      autoListenTimerRef.current = setTimeout(() => {
        if (autoListenRef.current && liveVoiceModeRef.current && !isStreamingRef.current) {
          startListeningRef.current();
        }
      }, 320);
    }
  }, []);

  const voice = useVoiceEngine({
    muted,
    languageId,
    voicePreset,
    onFinalTranscript: (transcript) => {
      if (transcript.trim()) {
        sendMessageRef.current?.(transcript.trim());
      }
    },
    onSpeechFinished: handleSpeechFinished,
    onVoiceError: handleVoiceError,
  });

  useEffect(() => {
    startListeningRef.current = voice.startListening;
  }, [voice.startListening]);

  // Cleanup auto-listen timer on unmount
  useEffect(() => {
    return () => {
      if (autoListenTimerRef.current) {
        clearTimeout(autoListenTimerRef.current);
      }
    };
  }, []);

  // Derived 4-state Voice Orb state machine
  const voiceState: VoiceState = useMemo(() => {
    if (voice.isListening) return "listening";
    if (voice.isSpeaking) return "speaking";
    if (isStreaming || voice.isTranscribing) return "thinking";
    return "idle";
  }, [voice.isListening, voice.isSpeaking, isStreaming, voice.isTranscribing]);

  // Interrupt / Barge-In handler: immediately stops TTS + aborts SSE stream
  const interruptActiveInteraction = useCallback(() => {
    if (autoListenTimerRef.current) {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }

    voice.stopSpeaking();

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (isStreamingRef.current) {
      setIsStreaming(false);
      setMessages((prev) =>
        prev.map((m) =>
          m.isStreaming
            ? {
                ...m,
                isStreaming: false,
                telemetry: m.telemetry ? { ...m.telemetry, interrupted: true } : undefined,
              }
            : m
        )
      );
    }
  }, [voice]);

  // Core sub-second streaming chat + sentence-level TTS dispatcher
  const sendMessage = useCallback(
    async (rawText: string, options?: { isRetry?: boolean }) => {
      const prompt = rawText.trim();
      if (!prompt) return;

      // Barge-in if anything is active
      interruptActiveInteraction();
      if (voice.isListening) {
        voice.stopListening();
      }

      setErrorState(null);
      setVoiceToast(null);

      const currentModel = modelIdRef.current;
      const currentPersona = personaIdRef.current;

      // Build sliding-window conversation history (last 10 messages)
      const existingHistory = messagesRef.current.filter(
        (m) => m.content.trim().length > 0 && !m.isStreaming
      );

      let nextMessages: ChatMessage[];
      let payloadMessages: Array<{ role: "user" | "assistant"; content: string }>;

      const assistantMsgId = createId();
      const initialTelemetry: MessageTelemetry = {
        ttftMs: null,
        totalTimeSec: null,
        tokensPerSec: null,
        outputTokens: 0,
        modelId: currentModel,
      };

      if (options?.isRetry) {
        // Avoid duplicating the user message on retry
        const base = existingHistory;
        payloadMessages = base.slice(-MAX_CONTEXT_MESSAGES).map((m) => ({
          role: m.role,
          content: m.content,
        }));
        nextMessages = [
          ...base,
          {
            id: assistantMsgId,
            role: "assistant",
            content: "",
            createdAt: Date.now(),
            isStreaming: true,
            telemetry: initialTelemetry,
          },
        ];
      } else {
        const userMsg: ChatMessage = {
          id: createId(),
          role: "user",
          content: prompt,
          createdAt: Date.now(),
        };
        const withUser = [...existingHistory, userMsg];
        payloadMessages = withUser.slice(-MAX_CONTEXT_MESSAGES).map((m) => ({
          role: m.role,
          content: m.content,
        }));
        nextMessages = [
          ...withUser,
          {
            id: assistantMsgId,
            role: "assistant",
            content: "",
            createdAt: Date.now(),
            isStreaming: true,
            telemetry: initialTelemetry,
          },
        ];
      }

      setMessages(nextMessages);
      setInput("");
      setIsStreaming(true);

      // Prepare sentence-level TTS stream when unmuted
      const shouldSpeak = !mutedRef.current && voice.ttsSupported;
      if (shouldSpeak) {
        voice.resetSpeechStream();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const requestStart = performance.now();
      let firstTokenAt: number | null = null;
      let accumulatedText = "";
      let sentenceBuffer = "";
      let hasSpokenFirstChunk = false;

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: payloadMessages,
            modelId: currentModel,
            personaId: currentPersona,
            languageId: languageIdRef.current,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          let errCode: ChatErrorState["code"] = "SERVER";
          let errMsg = `Request failed with status ${response.status}.`;
          try {
            const errJson = (await response.json()) as {
              code?: ChatErrorState["code"];
              message?: string;
            };
            if (errJson.code) errCode = errJson.code;
            if (errJson.message) errMsg = errJson.message;
          } catch {
            // Keep default message
          }

          // Remove empty placeholder assistant bubble on immediate failure
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
          setIsStreaming(false);

          if (errCode === "MISSING_API_KEY") {
            setApiKeyIssue("missing");
          } else if (errCode === "INVALID_API_KEY") {
            setApiKeyIssue("invalid");
          }

          setErrorState({
            code: errCode,
            title:
              errCode === "RATE_LIMIT"
                ? "Rate Limit Reached"
                : errCode === "INVALID_API_KEY"
                ? "Invalid Groq API Key"
                : errCode === "MISSING_API_KEY"
                ? "Groq API Key Required"
                : "Inference Error",
            message: errMsg,
            retryable: errCode !== "MISSING_API_KEY" && errCode !== "INVALID_API_KEY",
            failedPrompt: prompt,
          });
          return;
        }

        if (!response.body) {
          throw new Error("Streaming response body is unavailable.");
        }

        // Clear any prior setup banner once a valid stream starts
        setApiKeyIssue(null);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = "";
        let finalUsage: StreamEventChunk["usage"] | undefined;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          sseBuffer += decoder.decode(value, { stream: true });
          const frames = sseBuffer.split("\n\n");
          sseBuffer = frames.pop() ?? "";

          for (const frame of frames) {
            const trimmed = frame.trim();
            if (!trimmed.startsWith("data:")) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;

            let event: StreamEventChunk;
            try {
              event = JSON.parse(jsonStr) as StreamEventChunk;
            } catch {
              continue;
            }

            if (event.type === "error" && event.error) {
              if (event.error.code === "INVALID_API_KEY") {
                setApiKeyIssue("invalid");
              }
              setErrorState({
                code: event.error.code,
                title:
                  event.error.code === "RATE_LIMIT"
                    ? "Rate Limit Reached"
                    : "Stream Interrupted",
                message: event.error.message,
                retryable: true,
                failedPrompt: prompt,
              });
              break;
            }

            if (event.type === "done") {
              finalUsage = event.usage;
              continue;
            }

            if (event.type === "token" && event.content) {
              const now = performance.now();
              if (firstTokenAt === null) {
                firstTokenAt = now;
              }

              accumulatedText += event.content;
              sentenceBuffer += event.content;

              // Parse complete sentences on the fly and queue into Web Speech TTS immediately
              if (shouldSpeak && !mutedRef.current) {
                const { sentences, remainder } = extractSpeakableSentences(sentenceBuffer, {
                  isFirstChunk: !hasSpokenFirstChunk,
                });
                sentenceBuffer = remainder;

                for (const sentence of sentences) {
                  hasSpokenFirstChunk = true;
                  voice.enqueueSentence(sentence);
                }
              }

              // Real-time telemetry updates while streaming
              const ttftMs = firstTokenAt - requestStart;
              const totalTimeSec = (now - requestStart) / 1000;
              const genSec = Math.max(0.02, (now - firstTokenAt) / 1000);
              const estTokens = estimateTokenCount(accumulatedText);
              const liveTelemetry: MessageTelemetry = {
                ttftMs,
                totalTimeSec,
                tokensPerSec: estTokens / genSec,
                outputTokens: estTokens,
                modelId: currentModel,
              };

              setLatestTelemetry(liveTelemetry);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: accumulatedText, telemetry: liveTelemetry }
                    : m
                )
              );
            }
          }
        }

        // Flush any remaining partial sentence to TTS once stream completes
        if (shouldSpeak && !mutedRef.current && !controller.signal.aborted) {
          const tail = cleanTextForSpeech(sentenceBuffer);
          if (tail.length > 0) {
            voice.enqueueSentence(tail);
          }
          voice.markStreamComplete();
        }

        // Compute final accurate telemetry
        const endTime = performance.now();
        const totalTimeSec = (endTime - requestStart) / 1000;
        const ttftMs = firstTokenAt !== null ? firstTokenAt - requestStart : totalTimeSec * 1000;
        const genSec =
          firstTokenAt !== null
            ? Math.max(0.02, (endTime - firstTokenAt) / 1000)
            : Math.max(0.02, totalTimeSec);
        const outputTokens =
          finalUsage?.completion_tokens ?? estimateTokenCount(accumulatedText);
        const tokensPerSec =
          finalUsage?.completion_tokens && finalUsage?.completion_time
            ? finalUsage.completion_tokens / Math.max(0.01, finalUsage.completion_time)
            : outputTokens / genSec;

        const finalTelemetry: MessageTelemetry = {
          ttftMs,
          totalTimeSec,
          tokensPerSec,
          outputTokens,
          modelId: currentModel,
        };

        if (accumulatedText.trim().length === 0) {
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        } else {
          setLatestTelemetry(finalTelemetry);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: accumulatedText,
                    isStreaming: false,
                    telemetry: finalTelemetry,
                  }
                : m
            )
          );
        }
      } catch (err) {
        if (controller.signal.aborted) {
          // User barged in / interrupted intentionally
          return;
        }
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantMsgId && m.content.trim().length === 0))
        );
        setErrorState({
          code: "NETWORK",
          title: "Network Connection Error",
          message:
            err instanceof Error
              ? err.message
              : "Could not reach the streaming server. Check your internet connection and retry.",
          retryable: true,
          failedPrompt: prompt,
        });
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [interruptActiveInteraction, voice]
  );

  useEffect(() => {
    sendMessageRef.current = (text, opts) => {
      void sendMessage(text, opts);
    };
  }, [sendMessage]);

  // Smooth auto-scroll on new messages/tokens
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, isStreaming]);

  // Voice Orb click handler with instant Barge-In
  const handleOrbClick = useCallback(() => {
    if (voiceState === "listening") {
      voice.stopListening();
      return;
    }

    if (voiceState === "speaking" || voiceState === "thinking") {
      // Barge-In: immediately cancel TTS + abort stream, then listen if supported
      interruptActiveInteraction();
      if (voice.sttSupported) {
        setTimeout(() => {
          voice.startListening();
        }, 80);
      }
      return;
    }

    // Idle -> start listening
    if (voice.sttSupported) {
      voice.startListening();
    }
  }, [voiceState, voice, interruptActiveInteraction]);

  // Typing while the bot is speaking/thinking triggers instant Barge-In
  const handleInputChange = (value: string) => {
    if ((voice.isSpeaking || isStreaming) && value.length > input.length) {
      interruptActiveInteraction();
    }
    setInput(value);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim()) return;
    void sendMessage(input);
  };

  const handleClearChat = () => {
    interruptActiveInteraction();
    if (voice.isListening) {
      voice.stopListening();
    }
    setMessages([]);
    setLatestTelemetry(null);
    setErrorState(null);
  };

  const handleReplaySpeech = useCallback(
    (text: string) => {
      if (muted || !voice.ttsSupported) return;
      interruptActiveInteraction();
      voice.resetSpeechStream();
      const { sentences, remainder } = extractSpeakableSentences(text);
      for (const s of sentences) {
        voice.enqueueSentence(s);
      }
      const tail = cleanTextForSpeech(remainder);
      if (tail) {
        voice.enqueueSentence(tail);
      }
      voice.markStreamComplete();
    },
    [muted, voice, interruptActiveInteraction]
  );

  const activeContextCount = useMemo(
    () =>
      Math.min(
        messages.filter((m) => m.content.trim().length > 0).length,
        MAX_CONTEXT_MESSAGES
      ),
    [messages]
  );

  const showBrowserNotice =
    voice.ready && (!voice.sttSupported || !voice.ttsSupported) && !dismissedBrowserNotice;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/80 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="relative flex h-10 w-10 items-center justify-center rounded-2xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/25 via-sky-500/20 to-indigo-600/30 shadow-lg shadow-cyan-950/40">
              <Sparkles className="h-5 w-5 text-cyan-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  Nova Realtime AI
                </h1>
                <span className="hidden rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300 sm:inline-block">
                  Groq LPU
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Sub-Second Voice &amp; Streaming Conversational Engine
              </p>
            </div>
          </div>

          {/* Right Controls: Model Switcher + Live Voice Mode + Mute + Clear */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Live Model Switcher */}
            <div
              className="flex items-center rounded-xl border border-white/10 bg-slate-900/90 p-1"
              role="group"
              aria-label="Select Groq AI Model"
            >
              {MODELS.map((m) => {
                const selected = modelId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModelId(m.id)}
                    title={`${m.name} — ${m.description}`}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left transition ${
                      selected
                        ? "bg-gradient-to-r from-cyan-500/25 to-indigo-500/25 text-white ring-1 ring-cyan-400/40"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {m.tier === "speed" ? (
                      <Zap
                        className={`h-3.5 w-3.5 shrink-0 ${
                          selected ? "text-cyan-300" : "text-slate-500"
                        }`}
                      />
                    ) : (
                      <Cpu
                        className={`h-3.5 w-3.5 shrink-0 ${
                          selected ? "text-indigo-300" : "text-slate-500"
                        }`}
                      />
                    )}
                    <div className="leading-tight">
                      <div className="text-[11px] font-semibold">{m.shortLabel}</div>
                      <div className="hidden text-[10px] text-slate-400 md:block">{m.label}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Prominent Live Voice Mode Toggle */}
            <button
              type="button"
              onClick={() => setLiveVoiceMode((prev) => !prev)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                liveVoiceMode
                  ? "border-cyan-400/50 bg-gradient-to-r from-cyan-500/25 to-indigo-500/25 text-cyan-100 shadow-lg shadow-cyan-950/40"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
              }`}
            >
              <Headphones className="h-4 w-4 text-cyan-300" />
              <span>Live Voice Mode</span>
              <span
                className={`h-2 w-2 rounded-full ${
                  liveVoiceMode
                    ? "bg-cyan-400 shadow-[0_0_8px_#22d3ee]"
                    : "bg-slate-600"
                }`}
              />
            </button>

            {/* Mute / Unmute Voice Output */}
            <button
              type="button"
              onClick={() => setMuted((prev) => !prev)}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                muted
                  ? "border-rose-400/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
              }`}
              title={muted ? "Unmute AI Voice (TTS)" : "Mute AI Voice (TTS)"}
              aria-label={muted ? "Unmute AI Voice" : "Mute AI Voice"}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            {/* Clear Chat */}
            <button
              type="button"
              onClick={handleClearChat}
              disabled={messages.length === 0 && !isStreaming}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-300 transition hover:border-rose-400/30 hover:bg-rose-500/10 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40"
              title="Clear conversation & reset memory window"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          </div>
        </div>

        {/* Top Live Performance Telemetry Bar */}
        <TelemetryBar
          telemetry={latestTelemetry}
          contextCount={activeContextCount}
          isStreaming={isStreaming}
          voiceState={voiceState}
        />

        {/* AI Persona & Language Selector Strip */}
        <div className="border-b border-white/[0.06] bg-slate-950/40">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
            {/* Persona Selector */}
            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="shrink-0 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Persona
              </span>
              <div className="flex items-center gap-1.5">
                {PERSONAS.map((persona) => {
                  const Icon = PERSONA_ICONS[persona.id];
                  const active = personaId === persona.id;
                  return (
                    <button
                      key={persona.id}
                      type="button"
                      onClick={() => setPersonaId(persona.id)}
                      title={persona.description}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-100 shadow-sm shadow-cyan-950/50"
                          : "border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-slate-200"
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 ${active ? "text-cyan-300" : "text-slate-500"}`}
                      />
                      <span>{persona.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Language Selector */}
            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                <Languages className="h-3.5 w-3.5 text-indigo-400" />
                Language
              </span>
              <div className="flex items-center gap-1">
                {LANGUAGES.map((lang) => {
                  const active = languageId === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setLanguageId(lang.id)}
                      title={lang.description}
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? "border-indigo-400/45 bg-indigo-500/20 text-indigo-100 shadow-sm shadow-indigo-950/50"
                          : "border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-slate-200"
                      }`}
                    >
                      {lang.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Browser Compatibility Notice (Web Speech API Fallback) */}
      {showBrowserNotice && (
        <div className="mx-auto mt-3 w-full max-w-4xl px-4 sm:px-6">
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-sky-400/25 bg-sky-500/10 px-4 py-3 text-xs text-sky-100 backdrop-blur-xl">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
              <p className="leading-relaxed">
                <strong className="font-semibold text-white">Voice API Notice:</strong> Your
                current browser has limited Web Speech API support (
                {!voice.sttSupported ? "Speech Recognition unavailable" : ""}
                {!voice.sttSupported && !voice.ttsSupported ? " & " : ""}
                {!voice.ttsSupported ? "Speech Synthesis unavailable" : ""}). For the full
                real-time hands-free voice demo, open this app in{" "}
                <strong className="text-cyan-200">Google Chrome</strong> or{" "}
                <strong className="text-cyan-200">Microsoft Edge</strong>. Text streaming chat
                remains 100% functional!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedBrowserNotice(true)}
              className="rounded-lg p-1 text-sky-300 transition hover:bg-white/10 hover:text-white"
              aria-label="Dismiss notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Missing / Invalid GROQ_API_KEY Setup Banner */}
      {apiKeyIssue && (
        <SetupBanner
          reason={apiKeyIssue}
          onRecheck={checkApiStatus}
          checking={checkingKey}
        />
      )}

      {/* Expandable Live Voice Orb Header */}
      <VoiceOrb
        expanded={liveVoiceMode}
        onToggleExpand={() => setLiveVoiceMode((prev) => !prev)}
        voiceState={voiceState}
        interimTranscript={voice.interimTranscript}
        sttSupported={voice.sttSupported}
        ttsSupported={voice.ttsSupported}
        muted={muted}
        autoListen={autoListen}
        onToggleAutoListen={() => setAutoListen((prev) => !prev)}
        voicePreset={voicePreset}
        onChangeVoicePreset={setVoicePreset}
        onOrbClick={handleOrbClick}
        onInterrupt={interruptActiveInteraction}
        activeVoiceName={voice.activeVoiceName}
      />

      {/* Voice Permission / Mic Toast */}
      {voiceToast && (
        <div className="mx-auto mt-3 w-full max-w-4xl px-4 sm:px-6">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100">
            <div className="flex items-center gap-2">
              <MicOff className="h-4 w-4 shrink-0 text-amber-300" />
              <span>{voiceToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setVoiceToast(null)}
              className="rounded p-1 hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Scrollable Chat Transcript */}
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-5 sm:px-6">
        {messages.length === 0 ? (
          <div className="my-auto flex flex-col items-center justify-center py-6 text-center">
            <div className="mb-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-300">
              <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
              <span>
                Active: <strong className="text-white">{activePersona.name}</strong> •{" "}
                <strong className="text-indigo-200">{activeLanguage.label}</strong>
              </span>
            </div>

            <h2 className="bg-gradient-to-r from-white via-cyan-100 to-indigo-200 bg-clip-text text-2xl font-bold tracking-tight text-transparent sm:text-3xl">
              Ask Anything — English, اردو, or Roman Urdu
            </h2>
            <p className="mt-2 max-w-xl text-sm text-slate-400">
              In <strong className="text-slate-200">Auto</strong> mode, speak or type in English,
              Urdu, or Roman Urdu — <strong className="text-slate-200">Groq Whisper</strong>{" "}
              understands spoken Urdu &amp; English automatically. Select{" "}
              <strong className="text-slate-200">اردو</strong> or{" "}
              <strong className="text-slate-200">Roman Urdu</strong> to lock responses in that
              script.
            </p>

            {/* Quick Starter Prompt Chips */}
            <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(languageId === "urdu" || languageId === "roman-urdu"
                ? MULTILINGUAL_STARTER_PROMPTS[languageId]
                : activePersona.starterPrompts
              ).map((chip) => (
                <button
                  key={chip.title}
                  type="button"
                  onClick={() => void sendMessage(chip.prompt)}
                  className="group rounded-2xl border border-white/10 bg-slate-900/55 p-3.5 text-left transition hover:border-cyan-400/40 hover:bg-slate-900/85 hover:shadow-lg hover:shadow-cyan-950/30"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      dir="auto"
                      className="text-xs font-semibold text-cyan-200 group-hover:text-cyan-100"
                    >
                      {chip.title}
                    </span>
                    <ArrowUp className="h-3.5 w-3.5 shrink-0 rotate-45 text-slate-500 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-cyan-300" />
                  </div>
                  <p
                    dir="auto"
                    className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400 group-hover:text-slate-300"
                  >
                    {chip.prompt}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4 pb-4">
            {messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                onReplaySpeech={handleReplaySpeech}
                ttsSupported={voice.ttsSupported}
                muted={muted}
              />
            ))}
            <div ref={transcriptEndRef} />
          </div>
        )}

        {/* Retryable Inline Error Banner */}
        {errorState && (
          <div className="mt-3 rounded-2xl border border-rose-400/35 bg-rose-500/10 p-3.5 backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                <div>
                  <h3 className="text-xs font-semibold text-rose-100">{errorState.title}</h3>
                  <p className="mt-0.5 text-xs text-rose-200/85">{errorState.message}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {errorState.retryable && errorState.failedPrompt && (
                  <button
                    type="button"
                    onClick={() =>
                      void sendMessage(errorState.failedPrompt!, { isRetry: true })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300/30 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/35"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setErrorState(null)}
                  className="rounded-lg p-1 text-rose-300 transition hover:bg-white/10"
                  aria-label="Dismiss error"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Sticky Bottom Composer */}
      <footer className="sticky bottom-0 z-20 border-t border-white/10 bg-slate-950/85 backdrop-blur-2xl">
        <div className="mx-auto max-w-4xl px-4 py-3 sm:px-6">
          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 rounded-2xl border border-white/15 bg-slate-900/80 p-2 shadow-xl shadow-black/40 transition focus-within:border-cyan-400/50 focus-within:ring-2 focus-within:ring-cyan-500/15"
          >
            {/* Quick Mic Button */}
            <button
              type="button"
              onClick={handleOrbClick}
              disabled={!voice.sttSupported && voiceState === "idle"}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition disabled:cursor-not-allowed disabled:opacity-40 ${
                voiceState === "listening"
                  ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                  : voiceState === "speaking" || voiceState === "thinking"
                  ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-cyan-200"
              }`}
              title={
                voiceState === "listening"
                  ? "Stop listening"
                  : voiceState === "speaking" || voiceState === "thinking"
                  ? "Barge-in & speak"
                  : `Speak with microphone (${activeLanguage.sttLang})`
              }
              aria-label="Voice input button"
            >
              <Mic className="h-4.5 w-4.5" />
            </button>

            {/* Text Input */}
            <textarea
              ref={textareaRef}
              dir="auto"
              rows={1}
              value={input}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                voiceState === "speaking"
                  ? "Start typing to interrupt AI immediately..."
                  : voiceState === "listening"
                  ? `Listening (${activeLanguage.sttLang})... or type here`
                  : languageId === "urdu"
                  ? "اردو میں سوال لکھیں یا مائیک دبائیں..."
                  : languageId === "roman-urdu"
                  ? "Roman Urdu mein sawal likhein ya mic par bolein..."
                  : `Message ${activePersona.shortName} in English, Urdu, or Roman Urdu...`
              }
              className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />

            {/* Stop / Barge-In OR Send Button */}
            {isStreaming || voice.isSpeaking || voice.isTranscribing ? (
              <button
                type="button"
                onClick={interruptActiveInteraction}
                className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30"
                title="Stop generating & silence voice"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-lg shadow-cyan-950/50 transition hover:from-cyan-400 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-35"
                aria-label="Send message"
              >
                <ArrowUp className="h-4.5 w-4.5" />
              </button>
            )}
          </form>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
            <span>
              Zero-cost stack: Groq LLM +{" "}
              {voice.sttProvider === "whisper" ? "Groq Whisper v3 STT" : "Browser STT"} + Neural
              Urdu/EN Voice ({activeLanguage.sttLang})
            </span>
            <span className="font-mono text-slate-400">
              {modelId} • {activeLanguage.shortLabel} • Window {activeContextCount}/{MAX_CONTEXT_MESSAGES}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
