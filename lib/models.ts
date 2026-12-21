export type ModelId = "qwen/qwen3.8-27b" | "openai/gpt-oss-120b";

export interface ModelConfig {
  id: ModelId;
  name: string;
  label: string;
  shortLabel: string;
  description: string;
  maxTokens: number;
  contextWindow: string;
  tier: "speed" | "intelligence";
  reasoningEffort: "none" | "low";
}

export const MAX_CONTEXT_MESSAGES = 10;

export const MODELS: readonly ModelConfig[] = [
  {
    id: "qwen/qwen3.8-27b",
    name: "Qwen 3.8 27B",
    label: "Ultra-Fast • Sub-Second",
    shortLabel: "Qwen 3.8 27B",
    description: "Lowest TTFT (~100–250ms) with instant direct output for live voice demos.",
    maxTokens: 450,
    contextWindow: "128K",
    tier: "speed",
    reasoningEffort: "none",
  },
  {
    id: "openai/gpt-oss-120b",
    name: "GPT-OSS 120B",
    label: "Smart • Balanced",
    shortLabel: "GPT-OSS 120B",
    description: "120B flagship open-weights model for deeper reasoning & technical interviews.",
    maxTokens: 768,
    contextWindow: "128K",
    tier: "intelligence",
    reasoningEffort: "low",
  },
] as const;

export interface FallbackModelSpec {
  id: string;
  maxTokens: number;
  reasoningEffort: "none" | "low";
}

export const FALLBACK_MODELS: readonly FallbackModelSpec[] = [
  {
    id: "openai/gpt-oss-20b",
    maxTokens: 512,
    reasoningEffort: "low",
  },
] as const;

export const DEFAULT_MODEL_ID: ModelId = "qwen/qwen3.8-27b";

export function isValidModelId(id: string): id is ModelId {
  return MODELS.some((model) => model.id === id);
}

export function getModelConfig(id: string): ModelConfig {
  return MODELS.find((model) => model.id === id) ?? MODELS[0];
}
