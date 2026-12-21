"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, KeyRound, RefreshCw } from "lucide-react";

interface SetupBannerProps {
  reason: "missing" | "placeholder" | "invalid";
  onRecheck: () => Promise<void>;
  checking: boolean;
}

const ENV_SNIPPET = "GROQ_API_KEY=gsk_your_free_groq_api_key_here";

export function SetupBanner({ reason, onRecheck, checking }: SetupBannerProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ENV_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const title =
    reason === "invalid"
      ? "Groq API Key Rejected (401 Unauthorized)"
      : reason === "placeholder"
      ? "Replace Placeholder GROQ_API_KEY in .env.local"
      : "Connect Your Free Groq API Key to Start Streaming";

  return (
    <div className="mx-auto mt-3 w-full max-w-4xl px-4 sm:px-6">
      <div className="rounded-2xl border border-amber-400/30 bg-amber-500/[0.08] p-4 shadow-lg shadow-amber-950/20 backdrop-blur-xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
              <KeyRound className="h-4.5 w-4.5" />
            </div>
            <div className="space-y-1.5 text-sm">
              <h2 className="font-semibold text-amber-100">{title}</h2>
              <p className="text-xs leading-relaxed text-amber-200/80">
                Groq offers a 100% free developer tier with sub-second LPU streaming. Add your key
                to <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-amber-100">.env.local</code>{" "}
                in the project root, then restart <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-amber-100">npm run dev</code>.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5 font-mono text-xs text-cyan-200">
                  <span>{ENV_SNIPPET}</span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="rounded p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                    title="Copy .env.local line"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <a
                  href="https://console.groq.com/keys"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/25"
                >
                  Get Free Key
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>

                <button
                  type="button"
                  onClick={onRecheck}
                  disabled={checking}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
                  {checking ? "Checking..." : "Re-check Key"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
