"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getLanguageConfig, type LanguageId } from "@/lib/languages";
import { containsUrduScript } from "@/lib/speech";

export type VoicePreset = "female" | "male";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
  webkitAudioContext?: typeof AudioContext;
}

interface QueuedTtsItem {
  text: string;
  genId: number;
  controller: AbortController;
  audioPromise: Promise<{ url: string; voiceHeader: string | null } | null>;
}

export interface UseVoiceEngineOptions {
  muted: boolean;
  languageId: LanguageId;
  voicePreset: VoicePreset;
  onFinalTranscript: (transcript: string) => void;
  onSpeechFinished?: () => void;
  onVoiceError?: (message: string) => void;
}

export interface VoiceEngineApi {
  ready: boolean;
  sttSupported: boolean;
  ttsSupported: boolean;
  hasUrduVoice: boolean;
  isListening: boolean;
  isTranscribing: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  activeVoiceName: string | null;
  sttProvider: "whisper" | "browser";
  startListening: () => void;
  stopListening: () => void;
  enqueueSentence: (sentence: string) => void;
  markStreamComplete: () => void;
  resetSpeechStream: () => void;
  stopSpeaking: () => void;
}

function formatNeuralVoiceLabel(voiceId: string): string {
  const map: Record<string, string> = {
    "ur-PK-UzmaNeural": "Uzma Neural (Urdu)",
    "ur-PK-AsadNeural": "Asad Neural (Urdu)",
    "en-IN-NeerjaNeural": "Neerja Neural (Roman Urdu)",
    "en-IN-PrabhatNeural": "Prabhat Neural (Roman Urdu)",
    "en-US-AriaNeural": "Aria Neural (English)",
    "en-US-GuyNeural": "Guy Neural (English)",
  };
  return map[voiceId] ?? voiceId;
}

function defaultVoiceLabel(languageId: LanguageId, preset: VoicePreset): string {
  if (languageId === "urdu") {
    return preset === "male" ? "Asad Neural (Urdu)" : "Uzma Neural (Urdu)";
  }
  if (languageId === "roman-urdu") {
    return preset === "male" ? "Prabhat Neural (Roman Urdu)" : "Neerja Neural (Roman Urdu)";
  }
  if (languageId === "english") {
    return preset === "male" ? "Guy Neural (English)" : "Aria Neural (English)";
  }
  return preset === "male" ? "Asad / Guy Neural" : "Uzma / Aria Neural";
}

function pickSupportedRecorderMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

export function useVoiceEngine({
  muted,
  languageId,
  voicePreset,
  onFinalTranscript,
  onSpeechFinished,
  onVoiceError,
}: UseVoiceEngineOptions): VoiceEngineApi {
  const [ready, setReady] = useState(false);
  const [sttSupported, setSttSupported] = useState(true);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [sttProvider, setSttProvider] = useState<"whisper" | "browser">("whisper");
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [lastSpokenVoiceLabel, setLastSpokenVoiceLabel] = useState<string | null>(null);

  // Browser Web Speech fallback ref (STT)
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const finalBufferRef = useRef("");

  // Groq Whisper MediaRecorder + VAD refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const vadIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const shouldTranscribeRef = useRef(true);
  const transcribeAbortRef = useRef<AbortController | null>(null);

  // Neural TTS prefetch & HTMLAudio playback refs
  const audioQueueRef = useRef<QueuedTtsItem[]>([]);
  const isPlayingLoopRef = useRef(false);
  const streamCompleteRef = useRef(true);
  const hasQueuedAnyInStreamRef = useRef(false);
  const generationIdRef = useRef(0);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const resolveActivePlaybackRef = useRef<(() => void) | null>(null);

  // Latest options/callbacks in refs
  const mutedRef = useRef(muted);
  const languageIdRef = useRef<LanguageId>(languageId);
  const voicePresetRef = useRef<VoicePreset>(voicePreset);
  const sttProviderRef = useRef<"whisper" | "browser">("whisper");
  const onFinalTranscriptRef = useRef(onFinalTranscript);
  const onSpeechFinishedRef = useRef(onSpeechFinished);
  const onVoiceErrorRef = useRef(onVoiceError);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    languageIdRef.current = languageId;
    setLastSpokenVoiceLabel(null);
  }, [languageId]);

  useEffect(() => {
    voicePresetRef.current = voicePreset;
    setLastSpokenVoiceLabel(null);
  }, [voicePreset]);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    onSpeechFinishedRef.current = onSpeechFinished;
  }, [onSpeechFinished]);

  useEffect(() => {
    onVoiceErrorRef.current = onVoiceError;
  }, [onVoiceError]);

  // Detect MediaRecorder (Groq Whisper STT) + HTML5 Audio (Neural TTS) capabilities
  useEffect(() => {
    if (typeof window === "undefined") return;

    const win = window as WindowWithSpeech;
    const hasMediaRecorder =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";
    const hasBrowserStt = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    const hasAudio = typeof Audio !== "undefined";

    const provider: "whisper" | "browser" = hasMediaRecorder ? "whisper" : "browser";
    sttProviderRef.current = provider;
    setSttProvider(provider);
    setSttSupported(hasMediaRecorder || hasBrowserStt);
    setTtsSupported(hasAudio);
    setReady(true);
  }, []);

  const cleanupRecorderResources = useCallback(() => {
    if (vadIntervalRef.current) {
      clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  const stopActiveAudioElement = useCallback(() => {
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.onended = null;
        activeAudioRef.current.onerror = null;
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
        activeAudioRef.current.src = "";
      } catch {
        // Ignore cleanup errors
      }
      activeAudioRef.current = null;
    }
    if (activeObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      } catch {
        // Ignore
      }
      activeObjectUrlRef.current = null;
    }
    if (resolveActivePlaybackRef.current) {
      const resolve = resolveActivePlaybackRef.current;
      resolveActivePlaybackRef.current = null;
      resolve();
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    generationIdRef.current += 1;
    streamCompleteRef.current = true;
    hasQueuedAnyInStreamRef.current = false;

    // Abort all prefetched / queued neural TTS requests
    for (const item of audioQueueRef.current) {
      item.controller.abort();
      void item.audioPromise.then((res) => {
        if (res?.url) {
          try {
            URL.revokeObjectURL(res.url);
          } catch {
            // Ignore
          }
        }
      });
    }
    audioQueueRef.current = [];
    stopActiveAudioElement();
    isPlayingLoopRef.current = false;
    setIsSpeaking(false);

    if (transcribeAbortRef.current) {
      transcribeAbortRef.current.abort();
      transcribeAbortRef.current = null;
      setIsTranscribing(false);
      setInterimTranscript("");
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel errors
      }
    }
  }, [stopActiveAudioElement]);

  // Immediately silence TTS if user mutes mid-speech
  useEffect(() => {
    if (muted) {
      stopSpeaking();
    }
  }, [muted, stopSpeaking]);

  const speakWithBrowserFallback = useCallback((text: string, genId: number): Promise<void> => {
    return new Promise((resolve) => {
      if (
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        genId !== generationIdRef.current ||
        mutedRef.current
      ) {
        resolve();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = containsUrduScript(text) ? "ur-PK" : "en-US";
      utterance.rate = 1.02;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        resolve();
      }
    });
  }, []);

  const playAudioUrl = useCallback(
    (url: string, genId: number): Promise<void> => {
      return new Promise((resolve) => {
        if (genId !== generationIdRef.current || mutedRef.current) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // Ignore
          }
          resolve();
          return;
        }

        const audio = new Audio(url);
        activeAudioRef.current = audio;
        activeObjectUrlRef.current = url;

        const finish = () => {
          if (resolveActivePlaybackRef.current === finish) {
            resolveActivePlaybackRef.current = null;
          }
          if (activeAudioRef.current === audio) {
            activeAudioRef.current = null;
          }
          if (activeObjectUrlRef.current === url) {
            activeObjectUrlRef.current = null;
          }
          try {
            URL.revokeObjectURL(url);
          } catch {
            // Ignore
          }
          resolve();
        };

        resolveActivePlaybackRef.current = finish;
        audio.onended = finish;
        audio.onerror = finish;

        audio.play().catch(() => {
          finish();
        });
      });
    },
    []
  );

  const pumpAudioQueue = useCallback(async () => {
    if (isPlayingLoopRef.current) return;
    if (mutedRef.current) return;

    isPlayingLoopRef.current = true;

    try {
      while (audioQueueRef.current.length > 0) {
        const item = audioQueueRef.current.shift();
        if (!item) break;

        if (item.genId !== generationIdRef.current || mutedRef.current) {
          void item.audioPromise.then((res) => {
            if (res?.url) {
              try {
                URL.revokeObjectURL(res.url);
              } catch {
                // Ignore
              }
            }
          });
          break;
        }

        setIsSpeaking(true);

        const audioResult = await item.audioPromise;

        if (item.genId !== generationIdRef.current || mutedRef.current) {
          if (audioResult?.url) {
            try {
              URL.revokeObjectURL(audioResult.url);
            } catch {
              // Ignore
            }
          }
          break;
        }

        if (audioResult?.url) {
          if (audioResult.voiceHeader) {
            setLastSpokenVoiceLabel(formatNeuralVoiceLabel(audioResult.voiceHeader));
          }
          await playAudioUrl(audioResult.url, item.genId);
        } else {
          // Graceful fallback if neural TTS endpoint was temporarily unreachable
          await speakWithBrowserFallback(item.text, item.genId);
        }
      }
    } finally {
      isPlayingLoopRef.current = false;

      if (
        audioQueueRef.current.length > 0 &&
        !mutedRef.current
      ) {
        void pumpAudioQueue();
      } else if (streamCompleteRef.current) {
        setIsSpeaking(false);
        if (hasQueuedAnyInStreamRef.current) {
          hasQueuedAnyInStreamRef.current = false;
          onSpeechFinishedRef.current?.();
        }
      }
    }
  }, [playAudioUrl, speakWithBrowserFallback]);

  const resetSpeechStream = useCallback(() => {
    stopSpeaking();
    streamCompleteRef.current = false;
    hasQueuedAnyInStreamRef.current = false;
  }, [stopSpeaking]);

  const enqueueSentence = useCallback(
    (sentence: string) => {
      const cleaned = sentence.trim();
      if (!cleaned || mutedRef.current || !ttsSupported) return;

      const genId = generationIdRef.current;
      const controller = new AbortController();
      const langSnapshot = languageIdRef.current;
      const presetSnapshot = voicePresetRef.current;

      hasQueuedAnyInStreamRef.current = true;

      // Immediately prefetch neural MP3 audio in parallel while previous sentence plays
      const audioPromise = fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: cleaned,
          languageId: langSnapshot,
          voicePreset: presetSnapshot,
        }),
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) return null;
          const voiceHeader = res.headers.get("X-TTS-Voice");
          const blob = await res.blob();
          if (blob.size === 0) return null;
          return {
            url: URL.createObjectURL(blob),
            voiceHeader,
          };
        })
        .catch(() => null);

      audioQueueRef.current.push({
        text: cleaned,
        genId,
        controller,
        audioPromise,
      });

      void pumpAudioQueue();
    },
    [pumpAudioQueue, ttsSupported]
  );

  const markStreamComplete = useCallback(() => {
    streamCompleteRef.current = true;
    if (!isPlayingLoopRef.current && audioQueueRef.current.length === 0) {
      setIsSpeaking(false);
      if (hasQueuedAnyInStreamRef.current) {
        hasQueuedAnyInStreamRef.current = false;
        onSpeechFinishedRef.current?.();
      }
    }
  }, []);

  const transcribeBlob = useCallback(async (audioBlob: Blob) => {
    if (audioBlob.size < 800) {
      setInterimTranscript("");
      return;
    }

    const controller = new AbortController();
    transcribeAbortRef.current = controller;
    setIsTranscribing(true);
    setInterimTranscript("Understanding your voice...");

    try {
      const formData = new FormData();
      formData.append("audio", audioBlob, "voice.webm");
      formData.append("languageId", languageIdRef.current);

      const res = await fetch("/api/transcribe", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      if (!res.ok) {
        let msg = "Could not transcribe voice recording.";
        try {
          const errJson = (await res.json()) as { message?: string };
          if (errJson.message) msg = errJson.message;
        } catch {
          // Keep default
        }
        onVoiceErrorRef.current?.(msg);
        return;
      }

      const data = (await res.json()) as { text?: string };
      const text = (data.text ?? "").trim();

      if (text) {
        onFinalTranscriptRef.current(text);
      } else {
        onVoiceErrorRef.current?.(
          "No clear speech detected — speak clearly in Urdu or English and try again."
        );
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      onVoiceErrorRef.current?.(
        err instanceof Error ? err.message : "Voice transcription failed. Please retry."
      );
    } finally {
      if (transcribeAbortRef.current === controller) {
        transcribeAbortRef.current = null;
      }
      setIsTranscribing(false);
      setInterimTranscript("");
    }
  }, []);

  const stopListening = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      shouldTranscribeRef.current = true;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupRecorderResources();
      }
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }
    setIsListening(false);
  }, [cleanupRecorderResources]);

  const startWhisperListening = useCallback(async () => {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      onVoiceErrorRef.current?.("Microphone capture is unavailable in this browser.");
      return;
    }

    stopSpeaking();
    cleanupRecorderResources();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        onVoiceErrorRef.current?.(
          "Microphone access was blocked. Allow microphone permission in your browser bar to use Live Voice Mode."
        );
      } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        onVoiceErrorRef.current?.(
          "No microphone detected. Check your audio input device and try again."
        );
      } else {
        onVoiceErrorRef.current?.("Could not access microphone. Please check browser permissions.");
      }
      return;
    }

    mediaStreamRef.current = stream;
    recordedChunksRef.current = [];
    shouldTranscribeRef.current = true;

    const mimeType = pickSupportedRecorderMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        recordedChunksRef.current.push(event.data);
      }
    };

    recorder.onerror = () => {
      setIsListening(false);
      setInterimTranscript("");
      cleanupRecorderResources();
      onVoiceErrorRef.current?.("Audio recording error. Please try again.");
    };

    recorder.onstop = () => {
      const chunks = recordedChunksRef.current;
      const blobType = recorder.mimeType || mimeType || "audio/webm";
      const doTranscribe = shouldTranscribeRef.current;

      recordedChunksRef.current = [];
      setIsListening(false);
      cleanupRecorderResources();

      if (doTranscribe && chunks.length > 0) {
        const audioBlob = new Blob(chunks, { type: blobType });
        void transcribeBlob(audioBlob);
      } else {
        setInterimTranscript("");
      }
    };

    // Real-time Web Audio VAD: auto-stops after ~1.45s pause once user finishes speaking
    const win = window as WindowWithSpeech;
    const AudioCtx = window.AudioContext || win.webkitAudioContext;
    if (AudioCtx) {
      try {
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 2048;
        source.connect(analyser);

        const timeData = new Float32Array(analyser.fftSize);
        const startedAt = Date.now();
        let hasSpoken = false;
        let activeFrames = 0;
        let lastSpeechAt = startedAt;
        let noiseFloor = 0.008;
        let calibrationFrames = 0;

        vadIntervalRef.current = setInterval(() => {
          if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== "recording") {
            return;
          }

          analyser.getFloatTimeDomainData(timeData);
          let sumSq = 0;
          for (let i = 0; i < timeData.length; i += 1) {
            sumSq += timeData[i] * timeData[i];
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          const now = Date.now();

          if (!hasSpoken && calibrationFrames < 4) {
            noiseFloor = Math.max(noiseFloor, rms);
            calibrationFrames += 1;
          }

          const speechThreshold = Math.min(0.055, Math.max(0.015, noiseFloor * 2.2));

          if (rms > speechThreshold) {
            activeFrames += 1;
            if (activeFrames >= 2) {
              if (!hasSpoken) {
                hasSpoken = true;
                setInterimTranscript("Listening... pause when finished");
              }
              lastSpeechAt = now;
            }
          } else {
            activeFrames = 0;
          }

          if (hasSpoken && now - lastSpeechAt >= 1450) {
            shouldTranscribeRef.current = true;
            try {
              mediaRecorderRef.current.stop();
            } catch {
              cleanupRecorderResources();
            }
            return;
          }

          if (!hasSpoken && now - startedAt >= 8000) {
            shouldTranscribeRef.current = false;
            try {
              mediaRecorderRef.current.stop();
            } catch {
              cleanupRecorderResources();
            }
            onVoiceErrorRef.current?.("No speech heard — click the orb and speak clearly.");
            return;
          }

          if (now - startedAt >= 25000) {
            shouldTranscribeRef.current = true;
            try {
              mediaRecorderRef.current.stop();
            } catch {
              cleanupRecorderResources();
            }
          }
        }, 80);
      } catch {
        // AudioContext unavailable; user can click the orb to stop manually
      }
    }

    const langHint =
      languageIdRef.current === "urdu"
        ? "اردو میں بولیں..."
        : languageIdRef.current === "roman-urdu"
        ? "Urdu mein bolein..."
        : languageIdRef.current === "english"
        ? "Speak in English..."
        : "Speak in Urdu or English...";

    setInterimTranscript(langHint);
    setIsListening(true);
    recorder.start(250);
  }, [cleanupRecorderResources, stopSpeaking, transcribeBlob]);

  const startBrowserListening = useCallback(() => {
    if (typeof window === "undefined") return;
    const win = window as WindowWithSpeech;
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      onVoiceErrorRef.current?.(
        "Speech recognition is not available in this browser. Please use Chrome or Edge."
      );
      return;
    }

    stopSpeaking();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }

    const langConfig = getLanguageConfig(languageIdRef.current);
    const recognition = new SpeechRec();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = langConfig.sttLang.startsWith("auto") ? "en-US" : langConfig.sttLang;
    recognition.maxAlternatives = 1;

    finalBufferRef.current = "";
    setInterimTranscript("");

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = "";
      let finalChunk = "";

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }

      if (finalChunk) {
        finalBufferRef.current = `${finalBufferRef.current} ${finalChunk}`.trim();
      }

      const preview = `${finalBufferRef.current} ${interim}`.trim();
      setInterimTranscript(preview);
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      setIsListening(false);
      if (event.error === "aborted" || event.error === "no-speech") {
        return;
      }
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        onVoiceErrorRef.current?.(
          "Microphone access was blocked. Allow microphone permission in your browser bar to use Live Voice Mode."
        );
        return;
      }
      if (event.error === "audio-capture") {
        onVoiceErrorRef.current?.(
          "No microphone detected. Check your audio input device and try again."
        );
        return;
      }
      onVoiceErrorRef.current?.(`Voice input error: ${event.error}`);
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;

      const captured = finalBufferRef.current.trim();
      finalBufferRef.current = "";
      setInterimTranscript("");

      if (captured) {
        onFinalTranscriptRef.current(captured);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
    }
  }, [stopSpeaking]);

  const startListening = useCallback(() => {
    if (sttProviderRef.current === "whisper") {
      void startWhisperListening();
    } else {
      startBrowserListening();
    }
  }, [startBrowserListening, startWhisperListening]);

  useEffect(() => {
    return () => {
      shouldTranscribeRef.current = false;
      stopSpeaking();
      cleanupRecorderResources();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
      }
    };
  }, [cleanupRecorderResources, stopSpeaking]);

  const activeVoiceName = lastSpokenVoiceLabel ?? defaultVoiceLabel(languageId, voicePreset);

  return {
    ready,
    sttSupported,
    ttsSupported,
    hasUrduVoice: true,
    isListening,
    isTranscribing,
    isSpeaking,
    interimTranscript,
    activeVoiceName,
    sttProvider,
    startListening,
    stopListening,
    enqueueSentence,
    markStreamComplete,
    resetSpeechStream,
    stopSpeaking,
  };
}
