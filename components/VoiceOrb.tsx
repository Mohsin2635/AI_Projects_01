"use client";

import {
  ChevronDown,
  ChevronUp,
  Hand,
  Headphones,
  Loader2,
  Mic,
  Radio,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { VoicePreset } from "@/hooks/useVoiceEngine";
import type { VoiceState } from "@/lib/types";

interface VoiceOrbProps {
  expanded: boolean;
  onToggleExpand: () => void;
  voiceState: VoiceState;
  interimTranscript: string;
  sttSupported: boolean;
  ttsSupported: boolean;
  muted: boolean;
  autoListen: boolean;
  onToggleAutoListen: () => void;
  voicePreset: VoicePreset;
  onChangeVoicePreset: (preset: VoicePreset) => void;
  onOrbClick: () => void;
  onInterrupt: () => void;
  activeVoiceName: string | null;
}

const STATE_META: Record<
  VoiceState,
  {
    label: string;
    subtitle: string;
    badgeClass: string;
    orbGradient: string;
    glowClass: string;
  }
> = {
  idle: {
    label: "Idle",
    subtitle: "Click the orb to speak naturally",
    badgeClass: "border-slate-700 bg-slate-800/80 text-slate-300",
    orbGradient: "from-slate-800 via-cyan-950 to-indigo-950",
    glowClass: "shadow-[0_0_50px_rgba(34,211,238,0.22)]",
  },
  listening: {
    label: "Listening",
    subtitle: "Speak now — click orb when finished",
    badgeClass: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
    orbGradient: "from-emerald-400 via-cyan-500 to-sky-600",
    glowClass: "shadow-[0_0_75px_rgba(16,185,129,0.5)]",
  },
  thinking: {
    label: "Thinking",
    subtitle: "Streaming tokens from Groq LPU — click to interrupt",
    badgeClass: "border-indigo-400/40 bg-indigo-500/15 text-indigo-200",
    orbGradient: "from-indigo-500 via-violet-500 to-cyan-500",
    glowClass: "shadow-[0_0_75px_rgba(99,102,241,0.5)]",
  },
  speaking: {
    label: "Speaking",
    subtitle: "Sentence-level TTS active — click orb to barge in",
    badgeClass: "border-cyan-400/40 bg-cyan-500/15 text-cyan-200",
    orbGradient: "from-cyan-400 via-sky-500 to-indigo-600",
    glowClass: "shadow-[0_0_85px_rgba(34,211,238,0.55)]",
  },
};

export function VoiceOrb({
  expanded,
  onToggleExpand,
  voiceState,
  interimTranscript,
  sttSupported,
  ttsSupported,
  muted,
  autoListen,
  onToggleAutoListen,
  voicePreset,
  onChangeVoicePreset,
  onOrbClick,
  onInterrupt,
  activeVoiceName,
}: VoiceOrbProps) {
  const meta = STATE_META[voiceState];
  const canBargeIn = voiceState === "speaking" || voiceState === "thinking";

  // Compact top dock when Live Voice Mode is collapsed
  if (!expanded) {
    return (
      <div className="mx-auto mt-3 w-full max-w-4xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-900/55 px-3.5 py-2 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOrbClick}
              disabled={!sttSupported && voiceState === "idle"}
              className={`relative flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br ${meta.orbGradient} border border-white/20 transition-transform hover:scale-105 active:scale-95 disabled:opacity-40`}
              title={canBargeIn ? "Interrupt AI (Barge-In)" : "Start Voice Input"}
            >
              {voiceState === "listening" && (
                <span className="absolute inset-0 rounded-full border border-emerald-300/70 animate-orb-ripple" />
              )}
              {voiceState === "thinking" ? (
                <Loader2 className="h-4 w-4 animate-spin text-white" />
              ) : voiceState === "speaking" ? (
                <Volume2 className="h-4 w-4 text-white" />
              ) : (
                <Mic className="h-4 w-4 text-cyan-100" />
              )}
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                >
                  <Radio className="h-3 w-3" />
                  {meta.label}
                </span>
                {muted && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <VolumeX className="h-3 w-3" />
                    Muted
                  </span>
                )}
              </div>
              <p dir="auto" className="truncate text-xs text-slate-400">
                {interimTranscript ? `"${interimTranscript}"` : meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canBargeIn && (
              <button
                type="button"
                onClick={onInterrupt}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
              >
                <Hand className="h-3.5 w-3.5" />
                Interrupt
              </button>
            )}
            <button
              type="button"
              onClick={onToggleExpand}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
            >
              <Headphones className="h-3.5 w-3.5" />
              Expand Voice Stage
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Expanded Live Voice Stage with Centerpiece Animated Orb
  return (
    <div className="mx-auto mt-3 w-full max-w-4xl px-4 sm:px-6">
      <div className="relative overflow-hidden rounded-3xl border border-cyan-400/20 bg-slate-900/65 p-5 shadow-2xl shadow-cyan-950/30 backdrop-blur-2xl sm:p-6">
        {/* Decorative ambient glow inside card */}
        <div
          className={`pointer-events-none absolute -top-24 left-1/2 h-56 w-72 -translate-x-1/2 rounded-full blur-3xl transition-colors duration-700 ${
            voiceState === "listening"
              ? "bg-emerald-500/25"
              : voiceState === "thinking"
              ? "bg-indigo-500/30"
              : voiceState === "speaking"
              ? "bg-cyan-500/30"
              : "bg-cyan-500/10"
          }`}
        />

        {/* Top row inside stage */}
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-wide ${meta.badgeClass}`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {meta.label}
            </span>
            {activeVoiceName && ttsSupported && !muted && (
              <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-400 sm:inline-block">
                Voice: {activeVoiceName.replace(/Microsoft |Google /g, "").slice(0, 26)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Neural Voice Selector (Uzma Female / Asad Male) */}
            {ttsSupported && (
              <div
                className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] p-0.5 text-[11px]"
                role="group"
                aria-label="Select AI Neural Voice"
              >
                <button
                  type="button"
                  onClick={() => onChangeVoicePreset("female")}
                  className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                    voicePreset === "female"
                      ? "bg-cyan-500/25 text-cyan-100 ring-1 ring-cyan-400/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                  title="Uzma (Urdu) & Aria (English) Neural Voice"
                >
                  Uzma (F)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeVoicePreset("male")}
                  className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                    voicePreset === "male"
                      ? "bg-indigo-500/25 text-indigo-100 ring-1 ring-indigo-400/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                  title="Asad (Urdu) & Guy (English) Neural Voice"
                >
                  Asad (M)
                </button>
              </div>
            )}

            {/* Auto-Listen After Speaking Toggle */}
            <button
              type="button"
              onClick={onToggleAutoListen}
              disabled={!sttSupported}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                autoListen
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
              }`}
              title="Automatically re-open the microphone after the AI finishes speaking"
            >
              <span
                className={`h-2 w-2 rounded-full transition-colors ${
                  autoListen ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-slate-500"
                }`}
              />
              Auto-Listen after Speaking
            </button>

            <button
              type="button"
              onClick={onToggleExpand}
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 transition hover:bg-white/10"
              title="Minimize Voice Stage"
            >
              Hide
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Centerpiece Orb */}
        <div className="relative my-5 flex flex-col items-center justify-center">
          <div className="relative flex h-40 w-40 items-center justify-center">
            {/* Listening ripple rings */}
            {voiceState === "listening" && (
              <>
                <span className="pointer-events-none absolute inset-2 rounded-full border-2 border-emerald-400/60 animate-orb-ripple" />
                <span className="pointer-events-none absolute inset-2 rounded-full border-2 border-cyan-400/50 animate-orb-ripple-delayed" />
              </>
            )}

            {/* Thinking orbiting conic ring */}
            {voiceState === "thinking" && (
              <div
                className="pointer-events-none absolute inset-1 rounded-full p-[3px] animate-orb-spin"
                style={{
                  background:
                    "conic-gradient(from 0deg, transparent 0%, #22d3ee 35%, #818cf8 70%, transparent 100%)",
                }}
              >
                <div className="h-full w-full rounded-full bg-slate-950/90" />
              </div>
            )}

            {/* Speaking outer harmonic aura */}
            {voiceState === "speaking" && (
              <>
                <span className="pointer-events-none absolute inset-0 rounded-full bg-cyan-400/20 blur-md animate-orb-speak" />
                <span className="pointer-events-none absolute inset-3 rounded-full border border-cyan-300/50 animate-orb-ripple" />
              </>
            )}

            {/* Main Interactive Orb Button */}
            <button
              type="button"
              onClick={onOrbClick}
              disabled={!sttSupported && voiceState === "idle"}
              aria-label={
                voiceState === "idle"
                  ? "Start voice conversation"
                  : voiceState === "listening"
                  ? "Stop listening"
                  : "Interrupt AI response"
              }
              className={`group relative z-10 flex h-28 w-28 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-gradient-to-br ${meta.orbGradient} ${meta.glowClass} transition-all duration-300 hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                voiceState === "idle"
                  ? "animate-orb-breathe"
                  : voiceState === "speaking"
                  ? "animate-orb-speak"
                  : ""
              }`}
            >
              {/* Inner specular glass reflection */}
              <span className="pointer-events-none absolute inset-1.5 rounded-full bg-gradient-to-b from-white/25 via-transparent to-transparent" />

              {voiceState === "speaking" ? (
                <div className="flex h-10 items-center gap-1.5">
                  {[0, 120, 240, 360, 180].map((delay, idx) => (
                    <span
                      key={idx}
                      className="w-1.5 rounded-full bg-white/95 animate-eq-bar"
                      style={{
                        height: idx === 2 ? "34px" : idx === 1 || idx === 3 ? "26px" : "18px",
                        animationDelay: `${delay}ms`,
                      }}
                    />
                  ))}
                </div>
              ) : voiceState === "thinking" ? (
                <div className="flex flex-col items-center gap-1 text-white">
                  <Loader2 className="h-8 w-8 animate-spin" />
                </div>
              ) : voiceState === "listening" ? (
                <div className="flex h-10 items-center gap-1">
                  {[60, 180, 0, 240, 120].map((delay, idx) => (
                    <span
                      key={idx}
                      className="w-1.5 rounded-full bg-white animate-eq-bar"
                      style={{
                        height: idx === 2 ? "30px" : "20px",
                        animationDelay: `${delay}ms`,
                      }}
                    />
                  ))}
                </div>
              ) : (
                <Mic className="h-9 w-9 text-cyan-100 transition-transform group-hover:scale-110" />
              )}
            </button>
          </div>

          {/* Live Transcript or Status Caption */}
          <div className="mt-2 min-h-[2.75rem] max-w-xl text-center">
            {interimTranscript ? (
              <p
                dir="auto"
                className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-1.5 text-sm font-medium text-emerald-100"
              >
                &ldquo;{interimTranscript}&rdquo;
              </p>
            ) : (
              <p className="text-sm text-slate-300">{meta.subtitle}</p>
            )}
            {canBargeIn && (
              <p className="mt-1 text-[11px] text-cyan-300/80">
                Barge-in enabled: clicking the orb or typing cancels speech &amp; stream immediately.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
