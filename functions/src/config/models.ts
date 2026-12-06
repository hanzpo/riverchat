import { type ModelCategory, MARKUP_MULTIPLIER } from './tiers.js';

export interface ModelConfig {
  id: string;
  displayName: string;
  provider: string;
  category: ModelCategory;
  contextLength: number;
  maxOutput: number;
  /** OpenRouter price per million tokens (in dollars) */
  openRouterPricing: {
    prompt: number;
    completion: number;
  };
  /** Our price per million tokens (in dollars, with markup) */
  pricing: {
    prompt: number;
    completion: number;
  };
}

interface ModelDef {
  id: string;
  displayName: string;
  provider: string;
  category: ModelCategory;
  contextLength: number;
  maxOutput: number;
  /** OpenRouter price per million tokens [prompt, completion] */
  orPrice: [number, number];
}

const MODEL_DEFS: ModelDef[] = [
  // Budget
  { id: 'meta-llama/llama-4-scout', displayName: 'Llama 4 Scout', provider: 'Meta', category: 'budget', contextLength: 1310720, maxOutput: 16384, orPrice: [0.1, 0.3] },
  { id: 'meta-llama/llama-4-maverick', displayName: 'Llama 4 Maverick', provider: 'Meta', category: 'budget', contextLength: 524288, maxOutput: 32768, orPrice: [0.35, 1.0] },
  { id: 'deepseek/deepseek-v4-flash-0731', displayName: 'DeepSeek V4 Flash', provider: 'DeepSeek', category: 'budget', contextLength: 1048576, maxOutput: 384000, orPrice: [0.06, 0.18] },
  { id: 'openai/gpt-5.6-luna', displayName: 'GPT-5.6 Luna', provider: 'OpenAI', category: 'budget', contextLength: 1050000, maxOutput: 128000, orPrice: [0.2, 1.2] },
  { id: 'tencent/hy3', displayName: 'Hy3', provider: 'Tencent', category: 'budget', contextLength: 262144, maxOutput: 128000, orPrice: [0.132, 0.528] },
  { id: 'xiaomi/mimo-v2.6-pro', displayName: 'MiMo V2.6 Pro', provider: 'Xiaomi', category: 'budget', contextLength: 1048576, maxOutput: 131072, orPrice: [0.435, 0.87] },
  { id: 'stepfun/step-3.7-flash', displayName: 'Step 3.7 Flash', provider: 'StepFun', category: 'budget', contextLength: 256000, maxOutput: 230400, orPrice: [0.2, 1.15] },

  // Standard
  { id: 'deepseek/deepseek-v4-pro', displayName: 'DeepSeek V4 Pro', provider: 'DeepSeek', category: 'standard', contextLength: 1048576, maxOutput: 393216, orPrice: [0.89, 1.507] },
  { id: 'minimax/minimax-m3', displayName: 'MiniMax M3', provider: 'MiniMax', category: 'standard', contextLength: 1048576, maxOutput: 512000, orPrice: [0.3, 1.2] },
  { id: 'openai/gpt-5.6-terra', displayName: 'GPT-5.6 Terra', provider: 'OpenAI', category: 'standard', contextLength: 1050000, maxOutput: 128000, orPrice: [2.0, 12.0] },
  { id: 'moonshotai/kimi-k2.6', displayName: 'Kimi K2.6', provider: 'Moonshot', category: 'standard', contextLength: 262144, maxOutput: 235929, orPrice: [0.95, 4.0] },
  { id: 'qwen/qwen3.7-plus', displayName: 'Qwen 3.7 Plus', provider: 'Qwen', category: 'standard', contextLength: 1000000, maxOutput: 131072, orPrice: [0.32, 1.28] },
  { id: 'mistralai/mistral-large-2512', displayName: 'Mistral Large 3', provider: 'Mistral', category: 'standard', contextLength: 262144, maxOutput: 209715, orPrice: [0.5, 1.5] },
  { id: 'google/gemini-3.6-flash', displayName: 'Gemini 3.6 Flash', provider: 'Google', category: 'standard', contextLength: 1048576, maxOutput: 65536, orPrice: [0.75, 3.75] },
  { id: 'z-ai/glm-5.2', displayName: 'GLM 5.2', provider: 'Z.ai', category: 'standard', contextLength: 1048576, maxOutput: 943718, orPrice: [0.007, 5.8] },
  { id: 'bytedance-seed/seed-2.0-lite', displayName: 'Seed 2.0 Lite', provider: 'ByteDance', category: 'standard', contextLength: 262144, maxOutput: 131072, orPrice: [0.25, 2.0] },
  { id: 'amazon/nova-2-lite-v1', displayName: 'Nova 2 Lite', provider: 'Amazon', category: 'standard', contextLength: 1000000, maxOutput: 65535, orPrice: [0.33, 2.75] },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b', displayName: 'Nemotron 3 Ultra', provider: 'NVIDIA', category: 'standard', contextLength: 262144, maxOutput: 235929, orPrice: [0.5, 2.15] },
  { id: 'thinkingmachines/inkling', displayName: 'Inkling', provider: 'Thinking Machines', category: 'standard', contextLength: 1048576, maxOutput: 471859, orPrice: [1.0, 4.05] },

  // Premium
  { id: 'anthropic/claude-haiku-4.5', displayName: 'Claude Haiku 4.5', provider: 'Anthropic', category: 'premium', contextLength: 200000, maxOutput: 64000, orPrice: [1.0, 5.0] },
  { id: 'meta/muse-spark-1.1', displayName: 'Muse Spark 1.1', provider: 'Meta', category: 'premium', contextLength: 1048576, maxOutput: 943718, orPrice: [1.25, 4.25] },
  { id: 'openai/gpt-5.3-codex', displayName: 'GPT-5.3 Codex', provider: 'OpenAI', category: 'premium', contextLength: 400000, maxOutput: 128000, orPrice: [1.75, 14.0] },
  { id: 'moonshotai/kimi-k3', displayName: 'Kimi K3', provider: 'Moonshot', category: 'premium', contextLength: 1048576, maxOutput: 943718, orPrice: [0.192, 15.9] },
  { id: 'google/gemini-3.1-pro-preview', displayName: 'Gemini 3.1 Pro', provider: 'Google', category: 'premium', contextLength: 1048576, maxOutput: 65536, orPrice: [2.0, 12.0] },
  // Sonnet 5 uses the $3/$15 sticker rate — OpenRouter's $2/$10 introductory
  // pricing ends 2026-08-31, and billing below post-intro cost erases the margin.
  { id: 'anthropic/claude-sonnet-5', displayName: 'Claude Sonnet 5', provider: 'Anthropic', category: 'premium', contextLength: 1000000, maxOutput: 128000, orPrice: [2.0, 10.0] },
  { id: 'x-ai/grok-4.5', displayName: 'Grok 4.5', provider: 'SpaceXAI', category: 'premium', contextLength: 500000, maxOutput: 450000, orPrice: [2.0, 6.0] },
  { id: 'qwen/qwen3.8-max-0902', displayName: 'Qwen3.8 Max', provider: 'Qwen', category: 'premium', contextLength: 1000000, maxOutput: 131072, orPrice: [2.0, 6.0] },

  // Frontier
  { id: 'anthropic/claude-opus-5', displayName: 'Claude Opus 5', provider: 'Anthropic', category: 'frontier', contextLength: 1000000, maxOutput: 128000, orPrice: [5.0, 25.0] },
  { id: 'anthropic/claude-fable-5', displayName: 'Claude Fable 5', provider: 'Anthropic', category: 'frontier', contextLength: 1000000, maxOutput: 128000, orPrice: [10.0, 50.0] },
  { id: 'openai/gpt-5.6-sol', displayName: 'GPT-5.6 Sol', provider: 'OpenAI', category: 'frontier', contextLength: 1050000, maxOutput: 128000, orPrice: [5.0, 30.0] },
  { id: 'sakana/fugu-ultra', displayName: 'Fugu Ultra', provider: 'Sakana', category: 'frontier', contextLength: 1000000, maxOutput: 128000, orPrice: [5.0, 30.0] },
  { id: 'openai/gpt-5.5-pro', displayName: 'GPT-5.5 Pro', provider: 'OpenAI', category: 'frontier', contextLength: 1050000, maxOutput: 128000, orPrice: [30.0, 180.0] },
];

// Cost math is done in integer micro-dollars (1 dollar = 1e6 micro-dollars)
// per million tokens so it is deterministic: prices are converted to integers
// once, and the only rounding happens at the final cents conversion.
const MICRO_DOLLARS_PER_DOLLAR = 1_000_000;
const MICRO_DOLLARS_PER_CENT = 10_000;
const TOKENS_PER_MILLION = 1_000_000;
const CENTS_DIVISOR = TOKENS_PER_MILLION * MICRO_DOLLARS_PER_CENT;

export const OUTPUT_TOKEN_CAP = 65_536;
export const MIN_OUTPUT_TOKENS = 256;

/** Convert a dollars-per-million-tokens price to integer micro-dollars per million tokens */
export function toMicroDollarsPerMillion(dollarsPerMillion: number): number {
  return Math.round(dollarsPerMillion * MICRO_DOLLARS_PER_DOLLAR);
}

/** Apply the markup to a price, in integer micro-dollars per million tokens */
function markupMicroDollarsPerMillion(dollarsPerMillion: number): number {
  return Math.round(dollarsPerMillion * MARKUP_MULTIPLIER * MICRO_DOLLARS_PER_DOLLAR);
}

/** All models with computed markup pricing */
export const MODEL_CATALOG: ModelConfig[] = MODEL_DEFS.map((def) => ({
  id: def.id,
  displayName: def.displayName,
  provider: def.provider,
  category: def.category,
  contextLength: def.contextLength,
  maxOutput: def.maxOutput,
  openRouterPricing: {
    prompt: def.orPrice[0],
    completion: def.orPrice[1],
  },
  // Display pricing derives from the same integer micro-dollar values used
  // by calculateCostCents, so the displayed price matches what is charged.
  pricing: {
    prompt: markupMicroDollarsPerMillion(def.orPrice[0]) / MICRO_DOLLARS_PER_DOLLAR,
    completion: markupMicroDollarsPerMillion(def.orPrice[1]) / MICRO_DOLLARS_PER_DOLLAR,
  },
}));

/** Lookup a model by ID */
export function getModelConfig(modelId: string): ModelConfig | undefined {
  return MODEL_CATALOG.find((m) => m.id === modelId);
}

/**
 * Calculate cost in cents for a request.
 * Uses OpenRouter pricing (our actual cost) for deduction tracking,
 * and our markup pricing for what we charge the user.
 */
export function calculateCostCents(
  modelId: string,
  promptTokens: number,
  completionTokens: number
): { ourCostCents: number; userCostCents: number } {
  const model = getModelConfig(modelId);
  if (!model) {
    throw new Error(`Unknown model: ${modelId}`);
  }

  // Work in integer micro-dollars per million tokens. The products below
  // stay well within Number.MAX_SAFE_INTEGER (tokens < 1e9, prices < 1e9),
  // so the math is exact until the single rounding at the cents conversion.
  const ourPromptMicro = toMicroDollarsPerMillion(model.openRouterPricing.prompt);
  const ourCompletionMicro = toMicroDollarsPerMillion(model.openRouterPricing.completion);
  const userPromptMicro = markupMicroDollarsPerMillion(model.openRouterPricing.prompt);
  const userCompletionMicro = markupMicroDollarsPerMillion(model.openRouterPricing.completion);

  // tokens * (micro-dollars / 1M tokens) = micro-dollars * 1M; divide once
  // by (1M * micro-dollars-per-cent) and round up at the final step.
  const ourNumerator =
    promptTokens * ourPromptMicro + completionTokens * ourCompletionMicro;
  const userNumerator =
    promptTokens * userPromptMicro + completionTokens * userCompletionMicro;

  return {
    ourCostCents: Math.ceil(ourNumerator / CENTS_DIVISOR),
    userCostCents: Math.ceil(userNumerator / CENTS_DIVISOR),
  };
}

/** User charge in integer cents for an OpenRouter-reported cost in USD. */
export function userCostCentsFromUsd(costUsd: number): number {
  const microDollars = Math.round(costUsd * MICRO_DOLLARS_PER_DOLLAR);
  return Math.ceil((microDollars * MARKUP_MULTIPLIER) / MICRO_DOLLARS_PER_CENT);
}

export interface OutputBudget {
  maxTokens: number;
  promptCostCents: number;
  reserveCents: number;
}

/**
 * Largest max_tokens the user can pay for, clamped to [minOutputTokens,
 * maxOutputTokens], and the cents to reserve for it. maxOutputTokens defaults
 * to the model's own output limit, capped at OUTPUT_TOKEN_CAP.
 * Returns null when the balance does not cover the prompt.
 */
export function planOutputBudget(
  modelId: string,
  promptTokens: number,
  availableCents: number,
  maxOutputTokens?: number,
  minOutputTokens = MIN_OUTPUT_TOKENS
): OutputBudget | null {
  const model = getModelConfig(modelId);
  if (!model) {
    throw new Error(`Unknown model: ${modelId}`);
  }
  const outputCap = maxOutputTokens ?? Math.min(model.maxOutput, OUTPUT_TOKEN_CAP);
  const promptMicro = markupMicroDollarsPerMillion(model.openRouterPricing.prompt);
  const completionMicro = markupMicroDollarsPerMillion(model.openRouterPricing.completion);
  const promptNumerator = promptTokens * promptMicro;
  const promptCostCents = Math.max(Math.ceil(promptNumerator / CENTS_DIVISOR), 1);
  if (availableCents < promptCostCents) return null;

  const costFor = (tokens: number) =>
    Math.ceil((promptNumerator + tokens * completionMicro) / CENTS_DIVISOR);

  let maxTokens = outputCap;
  if (availableCents < costFor(outputCap)) {
    const affordable = Math.floor(
      (availableCents * CENTS_DIVISOR - promptNumerator) / completionMicro
    );
    maxTokens = Math.max(minOutputTokens, Math.min(affordable, outputCap));
  }

  return {
    maxTokens,
    promptCostCents,
    reserveCents: Math.max(1, Math.min(costFor(maxTokens), availableCents)),
  };
}
