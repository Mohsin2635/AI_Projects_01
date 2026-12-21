import Groq from "groq-sdk";
import { NextResponse } from "next/server";
import {
  DEFAULT_LANGUAGE_ID,
  getLanguageConfig,
  isValidLanguageId,
} from "@/lib/languages";
import {
  DEFAULT_MODEL_ID,
  FALLBACK_MODELS,
  MAX_CONTEXT_MESSAGES,
  MODELS,
  getModelConfig,
  isValidModelId,
} from "@/lib/models";
import {
  DEFAULT_PERSONA_ID,
  getPersonaConfig,
  isValidPersonaId,
} from "@/lib/personas";
import type { ChatRequestPayload, StreamEventChunk } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isPlaceholderKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  return (
    normalized.length < 10 ||
    normalized.includes("your_groq_api_key") ||
    normalized.includes("replace_me")
  );
}

function encodeSseEvent(payload: StreamEventChunk): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

function classifyGroqError(err: unknown): {
  status: number;
  code: "INVALID_API_KEY" | "RATE_LIMIT" | "SERVER";
  message: string;
} {
  const errorObj = err as { status?: number; message?: string; error?: { message?: string } };
  const status = typeof errorObj?.status === "number" ? errorObj.status : 500;
  const rawMessage = errorObj?.error?.message || errorObj?.message || "Unexpected inference error.";

  if (status === 401 || status === 403 || /invalid api key|unauthorized/i.test(rawMessage)) {
    return {
      status: 401,
      code: "INVALID_API_KEY",
      message:
        "Your GROQ_API_KEY appears to be invalid or revoked. Generate a free key at console.groq.com/keys and update .env.local.",
    };
  }

  if (status === 429 || /rate limit|too many requests/i.test(rawMessage)) {
    const retryMatch = rawMessage.match(/try again in ([0-9.]+(?:ms|s|m))/i);
    const retryHint = retryMatch ? ` Retry in ~${retryMatch[1]}.` : " Wait a few seconds and retry.";
    return {
      status: 429,
      code: "RATE_LIMIT",
      message: `Groq free-tier rate limit reached momentarily.${retryHint}`,
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    code: "SERVER",
    message: rawMessage,
  };
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.GROQ_API_KEY?.trim();

  if (!apiKey || isPlaceholderKey(apiKey)) {
    return NextResponse.json(
      {
        code: "MISSING_API_KEY",
        message:
          "GROQ_API_KEY is missing. Create a free API key at https://console.groq.com/keys and add it to .env.local.",
      },
      { status: 503 }
    );
  }

  let body: Partial<ChatRequestPayload>;
  try {
    body = (await request.json()) as Partial<ChatRequestPayload>;
  } catch {
    return NextResponse.json(
      { code: "SERVER", message: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const sanitizedMessages = rawMessages
    .filter(
      (m): m is { role: "user" | "assistant"; content: string } =>
        Boolean(m) &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0
    )
    .slice(-MAX_CONTEXT_MESSAGES)
    .map((m) => ({
      role: m.role,
      content: m.content.trim(),
    }));

  if (sanitizedMessages.length === 0) {
    return NextResponse.json(
      { code: "SERVER", message: "Please provide at least one non-empty message." },
      { status: 400 }
    );
  }

  const modelId =
    typeof body.modelId === "string" && isValidModelId(body.modelId)
      ? body.modelId
      : DEFAULT_MODEL_ID;
  const personaId =
    typeof body.personaId === "string" && isValidPersonaId(body.personaId)
      ? body.personaId
      : DEFAULT_PERSONA_ID;
  const languageId =
    typeof body.languageId === "string" && isValidLanguageId(body.languageId)
      ? body.languageId
      : DEFAULT_LANGUAGE_ID;

  const modelConfig = getModelConfig(modelId);
  const personaConfig = getPersonaConfig(personaId);
  const languageConfig = getLanguageConfig(languageId);

  const combinedSystemPrompt = `${personaConfig.systemPrompt}\n\n${languageConfig.systemInstruction}`;

  const groq = new Groq({ apiKey });

  // Primary selected model first, then automatic fallbacks if Groq returns a 429 rate limit
  const candidateModels: Array<{
    id: string;
    maxTokens: number;
    reasoningEffort: "none" | "low";
  }> = [
    {
      id: modelConfig.id,
      maxTokens: modelConfig.maxTokens,
      reasoningEffort: modelConfig.reasoningEffort,
    },
    ...FALLBACK_MODELS,
    ...MODELS.filter((m) => m.id !== modelConfig.id).map((m) => ({
      id: m.id,
      maxTokens: m.maxTokens,
      reasoningEffort: m.reasoningEffort,
    })),
  ];

  let completionStream: Awaited<ReturnType<typeof groq.chat.completions.create>> | null = null;
  let lastError: unknown = null;

  for (const candidate of candidateModels) {
    try {
      completionStream = await groq.chat.completions.create(
        {
          model: candidate.id,
          messages: [
            { role: "system", content: combinedSystemPrompt },
            ...sanitizedMessages,
          ],
          stream: true,
          temperature: personaId === "interviewer" ? 0.6 : 0.65,
          max_tokens: candidate.maxTokens,
          reasoning_effort: candidate.reasoningEffort,
        } as Parameters<typeof groq.chat.completions.create>[0] & {
          stream: true;
          reasoning_effort?: "none" | "low" | "medium" | "high";
        },
        { signal: request.signal }
      );
      break;
    } catch (err) {
      if (request.signal.aborted) {
        return new Response(null, { status: 499 });
      }
      lastError = err;
      const classified = classifyGroqError(err);
      if (classified.code !== "RATE_LIMIT") {
        return NextResponse.json(
          { code: classified.code, message: classified.message },
          { status: classified.status }
        );
      }
    }
  }

  if (!completionStream) {
    const classified = classifyGroqError(lastError);
    return NextResponse.json(
      { code: classified.code, message: classified.message },
      { status: classified.status }
    );
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let usage: StreamEventChunk["usage"] | undefined;
      try {
        for await (const chunk of completionStream) {
          if (request.signal.aborted) {
            break;
          }

          const delta = chunk.choices?.[0]?.delta?.content;
          if (delta) {
            controller.enqueue(
              encodeSseEvent({
                type: "token",
                content: delta,
              })
            );
          }

          // Groq attaches final token & timing telemetry on x_groq.usage in the last chunk
          const maybeGroqMeta = (
            chunk as unknown as {
              x_groq?: {
                usage?: {
                  completion_tokens?: number;
                  prompt_tokens?: number;
                  total_tokens?: number;
                  completion_time?: number;
                };
              };
            }
          ).x_groq;

          if (maybeGroqMeta?.usage) {
            usage = maybeGroqMeta.usage;
          }
        }

        if (!request.signal.aborted) {
          controller.enqueue(
            encodeSseEvent({
              type: "done",
              usage,
            })
          );
        }
      } catch (err) {
        if (!request.signal.aborted) {
          const classified = classifyGroqError(err);
          controller.enqueue(
            encodeSseEvent({
              type: "error",
              error: {
                code: classified.code,
                message: classified.message,
              },
            })
          );
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Stream may already be closed on client abort
        }
      }
    },
    cancel() {
      // Client disconnected / barge-in aborted
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
