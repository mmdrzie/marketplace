/**
 * Provider-neutral error contract for the AI assistant.
 *
 * Adapters translate every upstream failure into one of these codes; the
 * service and the SSE layer never see vendor-specific error payloads, HTTP
 * bodies or credentials.
 */

export type AiErrorCode =
  | 'ai_auth'
  | 'ai_balance'
  | 'ai_rate_limit'
  | 'ai_unavailable'
  | 'ai_timeout'
  | 'ai_network'
  | 'ai_bad_response'
  | 'ai_stream_interrupted';

const AI_ERROR_CODES: ReadonlySet<string> = new Set<AiErrorCode>([
  'ai_auth',
  'ai_balance',
  'ai_rate_limit',
  'ai_unavailable',
  'ai_timeout',
  'ai_network',
  'ai_bad_response',
  'ai_stream_interrupted',
]);

export class AiProviderError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
    /** Upstream HTTP status, when the failure came from a response. */
    readonly status?: number,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

/** Map an upstream HTTP status to a stable, non-vendor error code. */
export function providerErrorCode(status: number): AiErrorCode {
  if (status === 401 || status === 403) return 'ai_auth';
  if (status === 402) return 'ai_balance';
  if (status === 429) return 'ai_rate_limit';
  if (status === 408 || status === 504) return 'ai_timeout';
  if (status === 400 || status === 404 || status === 413 || status === 422) {
    return 'ai_bad_response';
  }
  if (status >= 500) return 'ai_unavailable';
  return 'ai_unavailable';
}

/**
 * Normalize anything thrown by a provider (including aborts and network
 * failures) into an `AiErrorCode`. Unknown failures are reported as
 * `ai_unavailable`; no upstream message ever reaches the client.
 */
export function toAiErrorCode(error: unknown, aborted = false): AiErrorCode {
  if (error instanceof AiProviderError) return error.code;
  if (aborted) return 'ai_timeout';
  if (error instanceof Error && error.name === 'AbortError') return 'ai_timeout';
  // `fetch` rejects with a TypeError when the connection cannot be established.
  if (error instanceof TypeError) return 'ai_network';
  return 'ai_unavailable';
}

export function isAiErrorCode(value: unknown): value is AiErrorCode {
  return typeof value === 'string' && AI_ERROR_CODES.has(value);
}
