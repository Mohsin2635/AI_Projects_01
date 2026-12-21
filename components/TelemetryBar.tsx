"use client";

import { Activity, Clock, Database, Gauge, Zap } from "lucide-react";
import { MAX_CONTEXT_MESSAGES } from "@/lib/models";
import type { MessageTelemetry, VoiceState } from "@/lib/types";

interface TelemetryBarProps {
  telemetry: MessageTelemetry | null;
  contextCount: number;
  isStreaming: boolean;
  voiceState: VoiceState;
}

export function TelemetryBar({
  telemetry,
  contextCount,
  isStreaming,
  voiceState,
}: TelemetryBarProps) {
  const ttftDisplay =
    telemetry?.ttftMs !== null && telemetry?.ttftMs !== undefined
      ? `${Math.round(telemetry.ttftMs)} ms`
      : "—";

  const totalDisplay =
    telemetry?.totalTimeSec !== null && telemetry?.totalTimeSec !== undefined
      ? `${telemetry.totalTimeSec.toFixed(2)} s`
      : "—";

  const speedDisplay =
    telemetry?.tokensPerSec !== null && telemetry?.tokensPerSec !== undefined
      ? `${Math.round(telemetry.tokensPerSec)} tok/s`
      : "—";

  const memoryPercent = Math.min(100, Math.round((contextCount / MAX_CONTEXT_MESSAGES) * 100));
  const isSubSecondTtft =
    telemetry?.ttftMs !== null && telemetry?.ttftMs !== undefined && telemetry.ttftMs < 600;

  return (
    <section
      aria-label="Live AI Performance Telemetry"
      className="border-b border-white/10 bg-slate-950/70 backdrop-blur-xl"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
          <span className="relative flex h-2 w-2">
            {(isStreaming || voiceState !== "idle") && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
            )}
            <span
              className={`relative inline-flex h-2 w-2 rounded-full ${
                isStreaming
                  ? "bg-cyan-400"
                  : voiceState === "listening"
                  ? "bg-emerald-400"
                  : voiceState === "speaking"
                  ? "bg-indigo-400"
                  : "bg-slate-500"
              }`}
            />
          </span>
          <Activity className="h-3.5 w-3.5 text-cyan-400" />
          <span className="hidden uppercase tracking-wider text-slate-300 sm:inline">
            Live Telemetry
          </span>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-2 sm:flex sm:flex-initial sm:flex-wrap sm:items-center sm:gap-3">
          {/* TTFT */}
          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1">
            <Zap
              className={`h-3.5 w-3.5 shrink-0 ${
                isSubSecondTtft ? "text-emerald-400" : "text-cyan-400"
              }`}
            />
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] text-slate-400">TTFT</span>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  isSubSecondTtft ? "text-emerald-300" : "text-slate-100"
                }`}
              >
                {ttftDisplay}
              </span>
            </div>
          </div>

          {/* Total Response Time */}
          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1">
            <Clock className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] text-slate-400">Total</span>
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-100">
                {totalDisplay}
              </span>
            </div>
          </div>

          {/* Generation Speed */}
          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1">
            <Gauge className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] text-slate-400">Speed</span>
              <span className="font-mono text-xs font-semibold tabular-nums text-cyan-200">
                {speedDisplay}
              </span>
            </div>
          </div>

          {/* Sliding Window Context Memory */}
          <div
            className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1"
            title={`Sliding memory window sends the last ${MAX_CONTEXT_MESSAGES} messages to maintain multi-turn context.`}
          >
            <Database className="h-3.5 w-3.5 shrink-0 text-violet-400" />
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400">Memory</span>
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-100">
                {contextCount}/{MAX_CONTEXT_MESSAGES}
              </span>
              <div className="hidden h-1.5 w-10 overflow-hidden rounded-full bg-slate-800 md:block">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-500 transition-all duration-300"
                  style={{ width: `${memoryPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
