/** Bounded, documented defaults for the assistant. Env vars always win. */
export const AI_DEFAULT_MODEL = 'claude-3-5-haiku-20241022';
export const AI_API_URL = 'https://api.anthropic.com/v1/messages';
export const AI_API_VERSION = '2023-06-01';

export const AI_LIMITS = {
  maxMessages: 10,
  maxMessageChars: 1000,
  maxContextChars: 100,
  maxToolRounds: 3,
  maxItemsPerTool: 6,
  maxItemsInResults: 12,
  maxTokensPerResponse: 700,
  maxTokenCharsPerChunk: 400,
  maxUntrustedChars: 6000,
  timeoutMs: 25_000,
} as const;

export function aiModel(): string {
  return process.env.AI_MODEL?.trim() || AI_DEFAULT_MODEL;
}

export function aiApiKey(): string {
  return process.env.ANTHROPIC_API_KEY?.trim() || '';
}
