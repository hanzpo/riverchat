import type { LLMModel, MessageNode, UsageMetadata } from '../types';
import { auth } from '../config/firebase';
import { captureException } from '../lib/analytics';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const STREAM_CHAT_URL = import.meta.env.VITE_STREAM_CHAT_URL || '';

const MAX_FETCH_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 500;
const IDLE_TIMEOUT_MS = 90_000;

export class LLMAPIService {
  private static toMessages(path: MessageNode[]): ChatMessage[] {
    return path.map((node) => ({
      role: node.type === 'user' ? 'user' : 'assistant',
      content: node.branchMetadata
        ? `[Selected text from previous message]\n"${node.branchMetadata.highlightedText}"\n\n${node.content}`
        : node.content,
    }));
  }

  static async streamResponse(
    model: LLMModel,
    path: MessageNode[],
    webSearchEnabled: boolean,
    onToken: (token: string) => void,
    onComplete: (usage: UsageMetadata | undefined, truncated: boolean) => void,
    onError: (error: string) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const context = this.toMessages(path);

    try {
      await this.streamViaProxy(
        model,
        context,
        webSearchEnabled,
        onToken,
        onComplete,
        onError,
        signal
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      onError(error instanceof Error ? error.message : 'Unknown error');
    }
  }

  private static delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private static async fetchWithRetry(
    url: string,
    init: RequestInit,
    signal: AbortSignal
  ): Promise<Response> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt++) {
      try {
        const response = await fetch(url, { ...init, signal });
        if (response.status >= 500 && attempt < MAX_FETCH_ATTEMPTS) {
          console.warn(
            `[LLM] Got ${response.status}, retrying (attempt ${attempt}/${MAX_FETCH_ATTEMPTS})`
          );
          await this.delay(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1));
          continue;
        }
        return response;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        lastError = error;
        if (attempt < MAX_FETCH_ATTEMPTS) {
          console.warn(
            `[LLM] Network error, retrying (attempt ${attempt}/${MAX_FETCH_ATTEMPTS}):`,
            error
          );
          await this.delay(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1));
        }
      }
    }

    throw lastError;
  }

  private static describeErrorPayload(raw: unknown): string | undefined {
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return raw;
    }
    if (raw && typeof raw === 'object') {
      const err = raw as { message?: unknown; metadata?: { raw?: unknown } };
      if (typeof err.metadata?.raw === 'string' && err.metadata.raw.trim().length > 0) {
        return err.metadata.raw;
      }
      if (typeof err.message === 'string' && err.message.trim().length > 0) {
        return err.message;
      }
    }
    return undefined;
  }

  private static parseUsagePayload(parsed: any): UsageMetadata | undefined {
    if (
      typeof parsed.cost !== 'number' ||
      !Number.isFinite(parsed.cost) ||
      typeof parsed.promptTokens !== 'number' ||
      !Number.isFinite(parsed.promptTokens) ||
      typeof parsed.completionTokens !== 'number' ||
      !Number.isFinite(parsed.completionTokens)
    ) {
      console.warn('[LLM] Ignoring malformed usage payload:', parsed);
      return undefined;
    }

    const b = parsed.balanceAfter;
    const balanceAfter =
      b &&
      typeof b.subscriptionCredits === 'number' &&
      typeof b.prepaidCredits === 'number' &&
      typeof b.total === 'number'
        ? {
            subscriptionCredits: b.subscriptionCredits,
            prepaidCredits: b.prepaidCredits,
            total: b.total,
          }
        : undefined;

    return {
      cost: parsed.cost,
      promptTokens: parsed.promptTokens,
      completionTokens: parsed.completionTokens,
      balanceAfter,
    };
  }

  private static async readErrorBody(response: Response): Promise<string> {
    const fallback = `The chat service returned an error (HTTP ${response.status}). Try again.`;
    const text = await response.text().catch(() => '');
    try {
      return this.describeErrorPayload(JSON.parse(text).error) ?? fallback;
    } catch {
      return text && text.length < 200 ? text : fallback;
    }
  }

  private static async streamViaProxy(
    model: LLMModel,
    messages: ChatMessage[],
    webSearchEnabled: boolean,
    onToken: (token: string) => void,
    onComplete: (usage: UsageMetadata | undefined, truncated: boolean) => void,
    onError: (error: string) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const controller = new AbortController();
    const abortUpstream = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', abortUpstream, { once: true });
    }
    let timedOut = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const resetIdleTimer = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, IDLE_TIMEOUT_MS);
    };
    resetIdleTimer();

    try {
      const user = auth.currentUser;
      if (!user) {
        onError('Not authenticated. Please sign in.');
        return;
      }
      const idToken = await user.getIdToken();

      if (!STREAM_CHAT_URL) {
        onError(
          'Chat service URL is not configured (VITE_STREAM_CHAT_URL is missing from the build environment).'
        );
        return;
      }

      const response = await this.fetchWithRetry(
        STREAM_CHAT_URL,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            model: model.id,
            messages,
            webSearch: webSearchEnabled,
          }),
        },
        controller.signal
      );

      if (!response.ok) {
        const errorMessage =
          response.status === 429
            ? 'Too many requests right now. Wait a moment and try again.'
            : await this.readErrorBody(response);

        captureException(new Error(errorMessage), {
          context: 'proxy_api',
          model: model.id,
          status: response.status,
          web_search_enabled: webSearchEnabled,
        });

        onError(errorMessage);
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        onError('No response body');
        return;
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let usageData: UsageMetadata | undefined;
      let truncated = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        resetIdleTimer();

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') {
              continue;
            }

            try {
              const parsed = JSON.parse(data);

              if (parsed.type === 'usage') {
                usageData = this.parseUsagePayload(parsed);
                continue;
              }

              if (parsed.error) {
                onError(
                  LLMAPIService.describeErrorPayload(parsed.error) ||
                    `${model.name} returned an error without details.`
                );
                return;
              }

              const choice = parsed.choices?.[0];
              const token = choice?.delta?.content;
              if (token) {
                onToken(token);
              }
              if (choice?.finish_reason === 'length') truncated = true;
            } catch {
              continue;
            }
          }
        }
      }

      onComplete(usageData, truncated);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (timedOut) {
          captureException(new Error('Request timed out'), {
            context: 'proxy_streaming',
            model: model.id,
            timeout_ms: IDLE_TIMEOUT_MS,
            web_search_enabled: webSearchEnabled,
          });
          onError('The model stopped responding. Please try again.');
        }
        return;
      }

      let errorMessage = 'Streaming error';
      if (error instanceof TypeError) {
        errorMessage =
          'Network error while contacting the chat service. Check your connection and try again.';
      } else if (error instanceof Error) {
        errorMessage = error.message;
      }

      captureException(error instanceof Error ? error : new Error(errorMessage), {
        context: 'proxy_streaming',
        model: model.id,
        web_search_enabled: webSearchEnabled,
      });

      onError(errorMessage);
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', abortUpstream);
    }
  }
}
