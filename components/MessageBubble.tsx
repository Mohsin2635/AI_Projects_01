"use client";

import { Fragment, useState } from "react";
import {
  Bot,
  Check,
  Clock,
  Copy,
  Gauge,
  OctagonX,
  User,
  Volume2,
  Zap,
} from "lucide-react";
import { getModelConfig } from "@/lib/models";
import type { ChatMessage } from "@/lib/types";

interface MessageBubbleProps {
  message: ChatMessage;
  onReplaySpeech?: (text: string) => void;
  ttsSupported: boolean;
  muted: boolean;
}

/**
 * Lightweight, dependency-free inline markdown renderer for crisp AI responses
 * (handles bold, italic, inline code).
 */
function renderInlineMarkdown(text: string): React.ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  const parts = text.split(pattern);

  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={index}
          className="rounded-md border border-white/10 bg-slate-950/90 px-1.5 py-0.5 font-mono text-[0.85em] text-cyan-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={index} className="italic text-slate-200">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

function FormattedContent({ content, isStreaming }: { content: string; isStreaming?: boolean }) {
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2.5 text-[15px] leading-relaxed text-slate-100">
      {segments.map((segment, segIdx) => {
        if (segment.startsWith("```") && segment.endsWith("```")) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf("\n");
          const language = firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : "";
          const code = firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;

          return (
            <div
              key={segIdx}
              className="overflow-hidden rounded-xl border border-white/10 bg-slate-950/90"
            >
              {language && (
                <div className="border-b border-white/10 bg-white/[0.03] px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  {language}
                </div>
              )}
              <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-cyan-100">
                <code>{code}</code>
              </pre>
            </div>
          );
        }

        const paragraphs = segment.split(/\n{2,}/).filter((p) => p.trim().length > 0);
        return paragraphs.map((para, pIdx) => {
          const lines = para.split("\n");
          const isLastSegment = segIdx === segments.length - 1;
          const isLastPara = pIdx === paragraphs.length - 1;

          return (
            <p key={`${segIdx}-${pIdx}`} dir="auto" className="whitespace-pre-wrap break-words">
              {lines.map((line, lIdx) => (
                <Fragment key={lIdx}>
                  {renderInlineMarkdown(line)}
                  {lIdx < lines.length - 1 && <br />}
                </Fragment>
              ))}
              {isStreaming && isLastSegment && isLastPara && (
                <span className="ml-1 inline-block h-4 w-1.5 align-middle rounded-sm bg-cyan-400 animate-cursor-blink" />
              )}
            </p>
          );
        });
      })}

      {!content && isStreaming && (
        <span className="inline-flex items-center gap-1.5 text-sm text-cyan-300">
          <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-400 [animation-delay:-0.2s]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-400 [animation-delay:-0.1s]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-400" />
        </span>
      )}
    </div>
  );
}

export function MessageBubble({
  message,
  onReplaySpeech,
  ttsSupported,
  muted,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const telemetry = message.telemetry;
  const model = telemetry ? getModelConfig(telemetry.modelId) : null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (isUser) {
    return (
      <div className="flex justify-end gap-3">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-cyan-400/25 bg-gradient-to-br from-cyan-500/20 via-sky-500/15 to-indigo-500/20 px-4 py-3 text-[15px] leading-relaxed text-slate-50 shadow-lg shadow-cyan-950/20 backdrop-blur-md sm:max-w-[75%]">
          <p dir="auto" className="whitespace-pre-wrap break-words">
            {message.content}
          </p>
        </div>
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/15 text-cyan-200">
          <User className="h-4 w-4" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-400/30 bg-gradient-to-br from-cyan-500/20 to-indigo-500/30 text-cyan-200 shadow-sm shadow-indigo-950/50">
        <Bot className="h-4 w-4" />
      </div>

      <div className="min-w-0 max-w-[90%] flex-1 sm:max-w-[82%]">
        <div className="rounded-2xl rounded-tl-sm border border-white/10 bg-slate-900/70 px-4 py-3.5 shadow-xl shadow-black/25 backdrop-blur-xl">
          <FormattedContent content={message.content} isStreaming={message.isStreaming} />

          {/* Per-response telemetry + utility actions */}
          {telemetry && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
                {model && (
                  <span className="rounded-md border border-indigo-400/25 bg-indigo-500/10 px-1.5 py-0.5 font-sans text-[10px] font-medium text-indigo-200">
                    {model.shortLabel}
                  </span>
                )}

                <span
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-emerald-300"
                  title="Time to First Token"
                >
                  <Zap className="h-3 w-3" />
                  {telemetry.ttftMs !== null ? `${Math.round(telemetry.ttftMs)}ms` : "..."}
                </span>

                <span
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-slate-300"
                  title="Total Response Time"
                >
                  <Clock className="h-3 w-3 text-indigo-300" />
                  {telemetry.totalTimeSec !== null ? `${telemetry.totalTimeSec.toFixed(2)}s` : "..."}
                </span>

                <span
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-cyan-200"
                  title="Estimated Generation Speed"
                >
                  <Gauge className="h-3 w-3 text-cyan-400" />
                  {telemetry.tokensPerSec !== null
                    ? `${Math.round(telemetry.tokensPerSec)} tok/s`
                    : "..."}
                </span>

                {telemetry.interrupted && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 font-sans text-[10px] font-medium text-amber-200">
                    <OctagonX className="h-3 w-3" />
                    Interrupted
                  </span>
                )}
              </div>

              {!message.isStreaming && message.content && (
                <div className="flex items-center gap-1">
                  {ttsSupported && !muted && onReplaySpeech && (
                    <button
                      type="button"
                      onClick={() => onReplaySpeech(message.content)}
                      className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-cyan-200"
                      title="Speak response aloud"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                    title="Copy response"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
