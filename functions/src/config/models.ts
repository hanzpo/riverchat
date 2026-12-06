import { type ModelCategory, MARKUP_MULTIPLIER } from './tiers.js';

export interface ModelConfig {
  id: string;
  displayName: string;
  provider: string;
  category: ModelCategory;
  contextLength: number;
  maxOutput: number;
  openRouterPricing: {
    prompt: number;
    completion: number;
  };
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
  orPrice: [number, number];
}

export const DEFAULT_MODEL_ID = 'deepseek/deepseek-v4.1-flash-1017';

const MODEL_DEFS: ModelDef[] = [
  { id: 'deepseek/deepseek-v4.1-flash-1017', displayName: 'DeepSeek V4.1 Flash', provider: 'DeepSeek', category: 'budget', contextLength: 1048576, maxOutput: 384000, orPrice: [0.02, 0.2] },
  { id: 'anthropic/claude-haiku-5.5', displayName: 'Claude Haiku 5.5', provider: 'Anthropic', category: 'budget', contextLength: 1000000, maxOutput: 128000, orPrice: [0.1, 0.5] },
  { id: 'openai/gpt-6-luna', displayName: 'GPT-6 Luna', provider: 'OpenAI', category: 'budget', contextLength: 1050000, maxOutput: 128000, orPrice: [0.1, 0.5] },
  { id: 'meta/muse-ember', displayName: 'Muse Ember', provider: 'Meta', category: 'budget', contextLength: 1048576, maxOutput: 524288, orPrice: [0.1, 0.5] },
  { id: 'qwen/qwen4-35b-a3b', displayName: 'Qwen4 35B A3B', provider: 'Qwen', category: 'budget', contextLength: 1048576, maxOutput: 65536, orPrice: [0.06, 0.36] },
  { id: 'tencent/hy4-flash', displayName: 'Hy4 Flash', provider: 'Tencent', category: 'budget', contextLength: 1048576, maxOutput: 65536, orPrice: [0.07, 0.281] },
  { id: 'thinkingmachines/inkling-2-small', displayName: 'Inkling 2 Small', provider: 'Thinking Machines', category: 'budget', contextLength: 1048576, maxOutput: 943718, orPrice: [0.15, 0.5] },
  { id: 'nvidia/nemotron-3.5-super-vl', displayName: 'Nemotron 3.5 Super', provider: 'NVIDIA', category: 'budget', contextLength: 1048576, maxOutput: 943718, orPrice: [0.15, 0.47] },
  { id: 'xiaomi/mimo-v2.6-pro', displayName: 'MiMo V2.6 Pro', provider: 'Xiaomi', category: 'budget', contextLength: 1048576, maxOutput: 131072, orPrice: [0.435, 0.87] },

  { id: 'openai/gpt-6.1-terra', displayName: 'GPT-6.1 Terra', provider: 'OpenAI', category: 'standard', contextLength: 1050000, maxOutput: 128000, orPrice: [1.0, 5.0] },
  { id: 'google/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', provider: 'Google', category: 'standard', contextLength: 1048576, maxOutput: 65536, orPrice: [0.825, 4.125] },
  { id: 'deepseek/deepseek-v4-pro', displayName: 'DeepSeek V4 Pro', provider: 'DeepSeek', category: 'standard', contextLength: 1048576, maxOutput: 393216, orPrice: [0.89, 1.5069] },
  { id: 'minimax/minimax-m4', displayName: 'MiniMax M4', provider: 'MiniMax', category: 'standard', contextLength: 1000000, maxOutput: 524288, orPrice: [0.8, 3.1] },
  { id: 'z-ai/glm-5.4', displayName: 'GLM 5.4', provider: 'Z.ai', category: 'standard', contextLength: 1048576, maxOutput: 943718, orPrice: [1.4, 4.4] },
  { id: 'mistralai/mistral-large-4-0', displayName: 'Mistral Large 4', provider: 'Mistral', category: 'standard', contextLength: 1048576, maxOutput: 262144, orPrice: [0.7, 2.1] },
  { id: 'stepfun/step-5', displayName: 'Step 5', provider: 'StepFun', category: 'standard', contextLength: 1048576, maxOutput: 943718, orPrice: [1.0, 2.7] },
  { id: 'amazon/ergo-1.0', displayName: 'Ergo', provider: 'Amazon', category: 'standard', contextLength: 1048576, maxOutput: 131072, orPrice: [1.0, 3.0] },
  { id: 'meta/muse-spark-1.3', displayName: 'Muse Spark 1.3', provider: 'Meta', category: 'standard', contextLength: 1048576, maxOutput: 943718, orPrice: [1.25, 4.25] },
  { id: 'qwen/qwen4-max', displayName: 'Qwen4 Max', provider: 'Qwen', category: 'standard', contextLength: 1000000, maxOutput: 131072, orPrice: [1.425, 4.275] },

  { id: 'anthropic/claude-sonnet-5.5', displayName: 'Claude Sonnet 5.5', provider: 'Anthropic', category: 'premium', contextLength: 1000000, maxOutput: 128000, orPrice: [2.0, 10.0] },
  { id: 'openai/gpt-6.2-sol', displayName: 'GPT-6.2 Sol', provider: 'OpenAI', category: 'premium', contextLength: 1050000, maxOutput: 128000, orPrice: [2.0, 10.0] },
  { id: 'google/gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen', provider: 'Google', category: 'premium', contextLength: 1048576, maxOutput: 943718, orPrice: [1.5, 7.5] },
  { id: 'x-ai/grok-4.7', displayName: 'Grok 4.7', provider: 'xAI', category: 'premium', contextLength: 500000, maxOutput: 450000, orPrice: [2.0, 6.0] },
  { id: 'moonshotai/kimi-k3.1-pro', displayName: 'Kimi K3.1 Pro', provider: 'Moonshot', category: 'premium', contextLength: 1048576, maxOutput: 943718, orPrice: [0.253, 8.1] },
  { id: 'google/gemini-4-neon', displayName: 'Gemini 4 Neon', provider: 'Google', category: 'premium', contextLength: 1048576, maxOutput: 943718, orPrice: [3.0, 15.0] },

  { id: 'anthropic/claude-opus-5.5', displayName: 'Claude Opus 5.5', provider: 'Anthropic', category: 'frontier', contextLength: 1000000, maxOutput: 128000, orPrice: [4.0, 20.0] },
  { id: 'anthropic/claude-fable-5.2', displayName: 'Claude Fable 5.2', provider: 'Anthropic', category: 'frontier', contextLength: 1000000, maxOutput: 128000, orPrice: [8.0, 40.0] },
  { id: 'openai/gpt-6.2-astra', displayName: 'GPT-6.2 Astra', provider: 'OpenAI', category: 'frontier', contextLength: 1050000, maxOutput: 128000, orPrice: [8.0, 40.0] },
  { id: 'google/gemini-4-carbon', displayName: 'Gemini 4 Carbon', provider: 'Google', category: 'frontier', contextLength: 1048576, maxOutput: 943718, orPrice: [4.0, 20.0] },
  { id: 'meta/muse-wonder', displayName: 'Muse Wonder', provider: 'Meta', category: 'frontier', contextLength: 1048576, maxOutput: 943718, orPrice: [4.0, 20.0] },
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
  pricing: {
    prompt: markupMicroDollarsPerMillion(def.orPrice[0]) / MICRO_DOLLARS_PER_DOLLAR,
    completion: markupMicroDollarsPerMillion(def.orPrice[1]) / MICRO_DOLLARS_PER_DOLLAR,
  },
}));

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
