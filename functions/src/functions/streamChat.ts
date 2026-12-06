import { onRequest, type Request } from 'firebase-functions/v2/https';
import type { Response } from 'express';
import { verifyAuth, AuthError } from '../middleware/auth.js';
import {
  getModelConfig,
  calculateCostCents,
  planOutputBudget,
  userCostCentsFromUsd,
} from '../config/models.js';
import { tierCanAccessCategory, allowedCategories, TIER_CONFIGS } from '../config/tiers.js';
import { isAllowedOrigin } from '../config/origins.js';
import { systemPrompt } from '../services/systemPrompt.js';
import {
  getBalance,
  reserveCredits,
  reconcileReservation,
  refundReservation,
  InsufficientBalanceError,
  type CreditReservation,
  type DeductionResult,
} from '../services/credits.js';
import { recordUsage } from '../services/usage.js';
import {
  streamFromOpenRouter,
  getGenerationInfo,
  estimateTokenCount,
  OpenRouterError,
  type GenerationInfo,
} from '../services/openrouter.js';

// Request validation limits (generous — a full 200k-token context is ~800k
// chars, but no legitimate single chat request needs more than this).
const MAX_MESSAGE_COUNT = 200;
const MAX_TOTAL_CONTENT_CHARS = 400_000;

// Per-user concurrent stream cap.
// LIMITATION: this map is per function instance, so with N instances the
// effective global cap is N * MAX_CONCURRENT_STREAMS_PER_USER. We accept
// that: it still bounds abuse without the failure mode of a Firestore
// counter, which can leak permanently if an instance dies before the
// decrement in `finally` runs. In-memory state simply resets on recycle.
const MAX_CONCURRENT_STREAMS_PER_USER = 5;
const activeStreamsByUid = new Map<string, number>();

/**
 * User-facing message for an upstream OpenRouter failure. Provider error
 * text is passed through (it's the most actionable detail we have — e.g.
 * geo restrictions or model maintenance windows), except for 401/402, which
 * mean OUR OpenRouter credentials/credits are broken and must not be
 * confused with the user's own account or balance.
 */
function buildUpstreamErrorMessage(modelName: string, err: OpenRouterError): string {
  if (err.status === 401 || err.status === 402) {
    return 'The chat service is temporarily unavailable. Please try again later.';
  }
  if (err.status === 429) {
    return `${modelName} is receiving too many requests right now. Please try again in a moment.`;
  }
  if (err.status >= 500) {
    return `${modelName} is having temporary issues (provider error ${err.status}). Please try again shortly.`;
  }
  return `${modelName} could not process this request: ${err.providerMessage}`;
}

/** Final SSE usage event sent to the client after the stream completes. */
interface UsageEvent {
  type: 'usage';
  cost: number;
  promptTokens: number;
  completionTokens: number;
  balanceAfter?: DeductionResult;
}

/**
 * Structured, alertable log for credit refund/reconcile failures.
 * Keep the '[credit-reconcile-failure]' prefix stable — alerts match on it.
 */
function logCreditReconcileFailure(
  stage: 'refund' | 'partial-reconcile' | 'final-reconcile',
  context: {
    uid: string;
    modelId: string;
    reservation: CreditReservation;
    amountCents: number | null;
  },
  err: unknown
): void {
  console.error(
    '[credit-reconcile-failure]',
    JSON.stringify({
      stage,
      uid: context.uid,
      modelId: context.modelId,
      reservedCents: context.reservation.reservedCents,
      reservedFromSubscription: context.reservation.reservedFromSubscription,
      reservedFromPrepaid: context.reservation.reservedFromPrepaid,
      creditEpoch: context.reservation.creditEpoch,
      amountCents: context.amountCents,
    }),
    err
  );
}

export const streamChat = onRequest(
  {
    region: 'us-central1',
    timeoutSeconds: 300,
    memory: '256MiB',
    maxInstances: 100,
  },
  async (req, res) => {
    // CORS: explicit origin whitelist (mirrors the checkout functions).
    // Non-whitelisted origins get no Access-Control-Allow-Origin header,
    // so browsers will block cross-origin reads.
    const origin = req.headers.origin;
    if (isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    // CORS preflight
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '3600');
      res.status(204).send('');
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // 1. Authenticate
    let uid: string;
    try {
      const decoded = await verifyAuth(req);
      uid = decoded.uid;
    } catch (err) {
      const status = err instanceof AuthError ? 401 : 500;
      res.status(status).json({ error: (err as Error).message });
      return;
    }

    // 2. Enforce per-user concurrent stream cap (see limitation note above)
    const activeStreams = activeStreamsByUid.get(uid) ?? 0;
    if (activeStreams >= MAX_CONCURRENT_STREAMS_PER_USER) {
      res.status(429).json({
        error: 'Too many concurrent streams. Wait for an active response to finish.',
      });
      return;
    }
    activeStreamsByUid.set(uid, activeStreams + 1);
    try {
      await handleStreamRequest(req, res, uid);
    } finally {
      const count = activeStreamsByUid.get(uid) ?? 0;
      if (count <= 1) {
        activeStreamsByUid.delete(uid);
      } else {
        activeStreamsByUid.set(uid, count - 1);
      }
    }
  }
);

interface Charge {
  promptTokens: number;
  completionTokens: number;
  costCents: number;
}

async function resolveCharge(
  modelId: string,
  generationId: string | null,
  streamUsage: GenerationInfo | null,
  inputText: string,
  completionContent: string
): Promise<Charge> {
  let usage = streamUsage;
  if ((!usage || usage.costUsd === null) && generationId) {
    usage = (await getGenerationInfo(generationId)) ?? usage;
  }
  if (usage && usage.costUsd !== null) {
    return {
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      costCents: userCostCentsFromUsd(usage.costUsd),
    };
  }
  const promptTokens = usage?.promptTokens ?? estimateTokenCount(inputText);
  const completionTokens =
    usage?.completionTokens ?? estimateTokenCount(completionContent);
  return {
    promptTokens,
    completionTokens,
    costCents: calculateCostCents(modelId, promptTokens, completionTokens).userCostCents,
  };
}

function parseStreamUsage(usage: unknown): GenerationInfo | null {
  if (!usage || typeof usage !== 'object') return null;
  const u = usage as { prompt_tokens?: unknown; completion_tokens?: unknown; cost?: unknown };
  if (typeof u.prompt_tokens !== 'number' || typeof u.completion_tokens !== 'number') {
    return null;
  }
  return {
    promptTokens: u.prompt_tokens,
    completionTokens: u.completion_tokens,
    costUsd: typeof u.cost === 'number' && u.cost >= 0 ? u.cost : null,
  };
}

async function handleStreamRequest(
  req: Request,
  res: Response,
  uid: string
): Promise<void> {
  const upstreamAbort = new AbortController();
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let clientDisconnected = false;
  res.on('close', () => {
    if (res.writableEnded) return;
    clientDisconnected = true;
    upstreamAbort.abort();
    reader?.cancel().catch(() => {});
  });

  // 3. Parse and validate request
  const { model: modelId, messages: rawMessages, webSearch } = req.body ?? {};
  if (typeof modelId !== 'string' || modelId.length === 0) {
    res.status(400).json({ error: 'model must be a non-empty string' });
    return;
  }
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    res.status(400).json({ error: 'messages must be a non-empty array' });
    return;
  }
  if (rawMessages.length > MAX_MESSAGE_COUNT) {
    res.status(400).json({
      error: `Too many messages (max ${MAX_MESSAGE_COUNT})`,
    });
    return;
  }

  const VALID_ROLES = ['user', 'assistant'] as const;
  type ValidRole = (typeof VALID_ROLES)[number];
  const validRoleSet = new Set<string>(VALID_ROLES);
  const messages: Array<{ role: ValidRole | 'system'; content: string }> = [];
  let totalContentChars = 0;
  for (const msg of rawMessages) {
    if (!msg || typeof msg !== 'object') {
      res.status(400).json({ error: 'Each message must be an object' });
      return;
    }
    if (typeof msg.content !== 'string') {
      res.status(400).json({ error: 'Each message content must be a string' });
      return;
    }
    if (!validRoleSet.has(msg.role)) {
      res.status(400).json({ error: `Invalid message role: ${msg.role}` });
      return;
    }
    totalContentChars += msg.content.length;
    if (totalContentChars > MAX_TOTAL_CONTENT_CHARS) {
      res.status(400).json({
        error: `Total message content exceeds ${MAX_TOTAL_CONTENT_CHARS} characters`,
      });
      return;
    }
    messages.push({ role: msg.role as ValidRole, content: msg.content });
  }

  // 4. Validate model exists in the catalog
  const modelConfig = getModelConfig(modelId);
  if (!modelConfig) {
    res.status(400).json({ error: `Unknown model: ${modelId}` });
    return;
  }
  messages.unshift({ role: 'system', content: systemPrompt(modelConfig) });

  // 5. Check tier access
  let balance;
  try {
    balance = await getBalance(uid);
  } catch {
    res.status(500).json({ error: 'Failed to load user profile' });
    return;
  }

  if (!tierCanAccessCategory(balance.tier, modelConfig.category)) {
    res.status(403).json({
      error: `Your ${balance.tier} plan does not include ${modelConfig.category} models. Upgrade to access ${modelConfig.displayName}.`,
      requiredAccess: modelConfig.category,
      currentTier: balance.tier,
      allowedCategories: allowedCategories(balance.tier),
    });
    return;
  }

  // 6. Check web search access
  if (webSearch && !TIER_CONFIGS[balance.tier].webSearchEnabled) {
    res.status(403).json({
      error: 'Web search is not available on your plan. Upgrade to Pro or Max.',
    });
    return;
  }

  // 7. Reserve prompt + max_tokens cost atomically, sized to the balance
  const inputText = messages.map((m) => m.content).join(' ');
  const estimatedInputTokens = estimateTokenCount(inputText);

  let reservation: CreditReservation & { plan: { maxTokens: number } };
  try {
    reservation = await reserveCredits(uid, (available) =>
      planOutputBudget(modelId, estimatedInputTokens, available)
    );
  } catch (err) {
    if (err instanceof InsufficientBalanceError) {
      const promptCost =
        planOutputBudget(modelId, estimatedInputTokens, Number.MAX_SAFE_INTEGER)
          ?.promptCostCents ?? err.required;
      res.status(402).json({
        error: 'Insufficient credits for this request. Please top up or upgrade your plan.',
        balance: err.balance,
        estimatedCost: promptCost,
      });
      return;
    }
    throw err;
  }

  const refund = () =>
    refundReservation(reservation).catch((refundErr) =>
      logCreditReconcileFailure(
        'refund',
        { uid, modelId, reservation, amountCents: null },
        refundErr
      )
    );

  if (clientDisconnected) {
    await refund();
    return;
  }

  // 8. Set SSE headers and begin streaming
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  let generationId: string | null = null;
  let completionContent = '';
  let streamUsage: GenerationInfo | null = null;

  const safeWrite = (data: string): void => {
    if (clientDisconnected || res.writableEnded) return;
    try {
      res.write(data);
    } catch (writeErr) {
      clientDisconnected = true;
      console.error('Failed to write to client:', writeErr);
    }
  };

  try {
    const openRouterResponse = await streamFromOpenRouter({
      model: modelId,
      messages,
      webSearch: !!webSearch,
      maxTokens: reservation.plan.maxTokens,
      signal: upstreamAbort.signal,
    });

    reader = openRouterResponse.body?.getReader() ?? null;
    if (!reader) {
      await refund();
      safeWrite(`data: ${JSON.stringify({ error: 'No response body from OpenRouter' })}\n\n`);
      res.end();
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      buffer += chunk;

      safeWrite(chunk);

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ') && line.slice(6) !== '[DONE]') {
          try {
            const parsed = JSON.parse(line.slice(6));
            if (parsed.id && !generationId) {
              generationId = parsed.id;
            }
            const delta = parsed.choices?.[0]?.delta;
            if (typeof delta?.content === 'string') {
              completionContent += delta.content;
            }
            if (typeof delta?.reasoning === 'string') {
              completionContent += delta.reasoning;
            }
            streamUsage = parseStreamUsage(parsed.usage) ?? streamUsage;
          } catch {
            // Ignore parse errors
          }
        }
      }
    }
  } catch (err) {
    if (completionContent.length > 0 || streamUsage || (generationId && clientDisconnected)) {
      const charge = await resolveCharge(
        modelId,
        generationId,
        streamUsage,
        inputText,
        completionContent
      );
      await reconcileReservation(reservation, charge.costCents, {
        modelId,
        promptTokens: charge.promptTokens,
        completionTokens: charge.completionTokens,
      }).catch((reconcileErr) =>
        logCreditReconcileFailure(
          'partial-reconcile',
          { uid, modelId, reservation, amountCents: charge.costCents },
          reconcileErr
        )
      );
    } else {
      await refund();
    }
    if (clientDisconnected) return;
    console.error('Stream error:', err);
    let userErrorMessage = `${modelConfig.displayName} did not return a response. Please try again.`;
    if (err instanceof OpenRouterError) {
      userErrorMessage = buildUpstreamErrorMessage(modelConfig.displayName, err);
    }
    safeWrite(`data: ${JSON.stringify({ error: userErrorMessage })}\n\n`);
    if (!res.writableEnded) res.end();
    return;
  }

  // 9. Calculate actual cost
  const { promptTokens, completionTokens, costCents: userCostCents } =
    await resolveCharge(modelId, generationId, streamUsage, inputText, completionContent);

  // 10. Reconcile reservation with actual cost
  let deductionResult: DeductionResult | null;
  try {
    deductionResult = await reconcileReservation(reservation, userCostCents, {
      modelId,
      promptTokens,
      completionTokens,
    });
  } catch (err) {
    logCreditReconcileFailure(
      'final-reconcile',
      { uid, modelId, reservation, amountCents: userCostCents },
      err
    );
    deductionResult = null;
  }

  // 11. Record usage
  try {
    await recordUsage(uid, modelId, promptTokens, completionTokens, userCostCents);
  } catch (err) {
    console.error(
      `Usage recording failed for uid=${uid} model=${modelId}:`,
      err
    );
  }

  // 12. Send final usage event
  const usageEvent: UsageEvent = {
    type: 'usage',
    cost: userCostCents,
    promptTokens,
    completionTokens,
    ...(deductionResult ? { balanceAfter: deductionResult } : {}),
  };
  safeWrite(`data: ${JSON.stringify(usageEvent)}\n\n`);

  if (!res.writableEnded) res.end();
}
