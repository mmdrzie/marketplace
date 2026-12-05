import { resolveAiProviderConfig, type AiProviderConfig } from '../config.js';
import { AnthropicProvider } from './AnthropicProvider.js';
import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.js';
import type { AiProvider } from '../types.js';

/**
 * Build the configured provider exactly once per call.
 *
 * Construction is pure: it validates the environment, never performs network
 * I/O and never logs. Missing credentials are not an error — both providers
 * report `isAvailable() === false`, which keeps the repository-backed local
 * assistant active.
 *
 * Errors thrown here are configuration errors (unsupported `AI_PROVIDER`,
 * unparsable base URL, missing model while a key is set). They are meant to be
 * surfaced at boot, not silently swallowed.
 */
export function createAiProvider(env: Record<string, string | undefined> = process.env): AiProvider {
  return createAiProviderFromConfig(resolveAiProviderConfig(env));
}

/** Same as {@link createAiProvider}, for callers that already resolved config. */
export function createAiProviderFromConfig(config: AiProviderConfig): AiProvider {
  if (config.kind === 'anthropic') return new AnthropicProvider(config);
  return new OpenAICompatibleProvider(config);
}
