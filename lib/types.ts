import type { LanguageId } from "./languages";
import type { ModelId } from "./models";
import type { PersonaId } from "./personas";

export type MessageRole = "user" | "assistant";

export type VoiceState = "idle" | "listening" | "thinking" | "speaking";

export interface MessageTelemetry {
  ttftMs: number | null;
  totalTimeSec: number | null;
  tokensPerSec: number | null;
  outputTokens: number;
  modelId: ModelId;
  interrupted?: boolean;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: number;
  isStreaming?: boolean;
  telemetry?: MessageTelemetry;
}

export interface ChatRequestPayload {
  messages: Array<{
    role: MessageRole;
    content: string;
  }>;
  modelId: ModelId;
  personaId: PersonaId;
  languageId?: LanguageId;
}

export interface ChatErrorState {
  code: "MISSING_API_KEY" | "INVALID_API_KEY" | "RATE_LIMIT" | "NETWORK" | "SERVER";
  title: string;
  message: string;
  retryable: boolean;
  failedPrompt?: string;
}

export interface ApiStatusResponse {
  configured: boolean;
  reason?: "missing" | "placeholder";
}

export interface StreamEventChunk {
  type: "token" | "done" | "error";
  content?: string;
  usage?: {
    completion_tokens?: number;
    prompt_tokens?: number;
    total_tokens?: number;
    completion_time?: number;
  };
  error?: {
    code: ChatErrorState["code"];
    message: string;
  };
}
