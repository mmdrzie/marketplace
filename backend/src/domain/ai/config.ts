/** Bounded, documented defaults for the assistant. Env vars always win. */
export const AI_DEFAULT_MODEL = 'claude-sonnet-4-5';
export const AI_API_URL = 'https://api.anthropic.com/v1/messages';
export const AI_API_VERSION = '2023-06-01';

export const AI_DEFAULT_TIMEOUT_MS = 45_000;
export const AI_DEFAULT_MAX_TOKENS = 700;

export const AI_LIMITS = {
  maxMessages: 10,
  maxMessageChars: 1000,
  maxContextChars: 100,
  maxToolRounds: 3,
  maxItemsPerTool: 6,
  maxItemsInResults: 12,
  maxTokenCharsPerChunk: 400,
  maxUntrustedChars: 6000,
} as const;

export type AiProviderKind = 'anthropic' | 'openai-compatible';

export interface AiProviderConfig {
  kind: AiProviderKind;
  /** Preset name used for logs and diagnostics — never a secret. */
  provider: string;
  apiKey: string;
  /**
   * Anthropic: Messages API endpoint (or an API root, normalized by the
   * provider). OpenAI-compatible: API root, e.g. `https://host/v1`.
   */
  baseUrl: string;
  model: string;
  timeoutMs: number;
  maxTokens: number;
}

/** Default API roots for OpenAI-compatible destinations. */
const OPENAI_COMPATIBLE_PRESETS: Readonly<Record<string, string>> = {
  openai: 'https://api.openai.com/v1',
  agnes: 'https://apihub.agnes-ai.com/v1',
  kilo: 'https://ai-gateway.kilo.ai/api/v1',
  deepseek: 'https://api.deepseek.com',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  together: 'https://api.together.xyz/v1',
  fireworks: 'https://api.fireworks.ai/inference/v1',
  mistral: 'https://api.mistral.ai/v1',
  ollama: 'http://localhost:11434/v1',
  vllm: 'http://localhost:8000/v1',
};

export const AI_PROVIDER_IDS: readonly string[] = [
  'anthropic',
  'openai-compatible',
  ...Object.keys(OPENAI_COMPATIBLE_PRESETS),
];

type Env = Record<string, string | undefined>;

function readEnv(env: Env, key: string): string {
  const value = env[key];
  return typeof value === 'string' ? value.trim() : '';
}

function parseBoundedInt(raw: string, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

function configError(message: string): Error {
  return new Error(`AI configuration error: ${message}`);
}

/**
 * Resolve and validate the provider configuration from the environment.
 *
 * - No `AI_PROVIDER`: legacy behaviour — Anthropic, key from
 *   `ANTHROPIC_API_KEY`, local assistant fallback when the key is absent.
 * - `anthropic`: key from `AI_API_KEY` or `ANTHROPIC_API_KEY`.
 * - `openai-compatible` plus a preset name (`kilo`, `openai`, `groq`, …):
 *   key from `AI_API_KEY`, base URL from `AI_BASE_URL` or the preset.
 *
 * Missing credentials are NOT an error: the provider reports itself as
 * unavailable and the repository-backed local assistant keeps working.
 */
export function resolveAiProviderConfig(env: Env = process.env): AiProviderConfig {
  const rawProvider = readEnv(env, 'AI_PROVIDER').toLowerCase();
  const timeoutMs = parseBoundedInt(
    readEnv(env, 'AI_TIMEOUT_MS'),
    AI_DEFAULT_TIMEOUT_MS,
    5_000,
    180_000,
  );
  const maxTokens = parseBoundedInt(
    readEnv(env, 'AI_MAX_TOKENS'),
    AI_DEFAULT_MAX_TOKENS,
    1,
    8_192,
  );

  if (!rawProvider || rawProvider === 'anthropic') {
    const apiKey = readEnv(env, 'AI_API_KEY') || readEnv(env, 'ANTHROPIC_API_KEY');
    const baseUrl = normalizeBaseUrl(readEnv(env, 'AI_BASE_URL') || AI_API_URL);
    const model = readEnv(env, 'AI_MODEL') || AI_DEFAULT_MODEL;
    return { kind: 'anthropic', provider: 'anthropic', apiKey, baseUrl, model, timeoutMs, maxTokens };
  }

  const presetBaseUrl = OPENAI_COMPATIBLE_PRESETS[rawProvider];
  if (rawProvider !== 'openai-compatible' && !presetBaseUrl) {
    throw configError(
      `unsupported AI_PROVIDER "${rawProvider}". Use one of: ${AI_PROVIDER_IDS.join(', ')}.`,
    );
  }

  const apiKey = readEnv(env, 'AI_API_KEY');
  const configuredBaseUrl = normalizeBaseUrl(readEnv(env, 'AI_BASE_URL'));
  const baseUrl = configuredBaseUrl || presetBaseUrl || '';
  if (!baseUrl) {
    throw configError(
      `AI_PROVIDER="${rawProvider}" requires AI_BASE_URL (an OpenAI-compatible API root, e.g. https://host/v1).`,
    );
  }
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw configError('AI_BASE_URL must be an absolute http(s) URL.');
  }
  try {
    // Reject values that match the scheme but are not absolute URLs.
    new URL(baseUrl);
  } catch {
    throw configError('AI_BASE_URL is not a valid absolute URL.');
  }

  const model = readEnv(env, 'AI_MODEL');
  // A missing model is tolerated only while the provider has no key: in that
  // state the request falls back to the local assistant and never hits the API.
  if (apiKey && !model) {
    throw configError(
      `AI_MODEL is required when AI_PROVIDER="${rawProvider}" and AI_API_KEY is set.`,
    );
  }

  return {
    kind: 'openai-compatible',
    provider: rawProvider,
    apiKey,
    baseUrl,
    model,
    timeoutMs,
    maxTokens,
  };
}

export interface AiProviderInfo {
  provider: string;
  kind: AiProviderKind | 'invalid';
  model: string;
  baseHost: string;
  configured: boolean;
  error?: string;
}

function safeHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return '';
  }
}

/** Log-safe provider description. Never contains the API key. */
export function describeAiProvider(env: Env = process.env): AiProviderInfo {
  try {
    const config = resolveAiProviderConfig(env);
    return {
      provider: config.provider,
      kind: config.kind,
      model: config.model,
      baseHost: safeHost(config.baseUrl),
      configured: Boolean(config.apiKey),
    };
  } catch (error) {
    return {
      provider: readEnv(env, 'AI_PROVIDER') || 'anthropic',
      kind: 'invalid',
      model: '',
      baseHost: '',
      configured: false,
      error: error instanceof Error ? error.message : 'invalid AI configuration',
    };
  }
}

/** Legacy accessors kept for callers that only need the model or the key. */
export function aiModel(): string {
  return resolveAiProviderConfig().model;
}

export function aiApiKey(): string {
  return resolveAiProviderConfig().apiKey;
}

export function aiTimeoutMs(): number {
  return resolveAiProviderConfig().timeoutMs;
}

export function aiMaxTokens(): number {
  return resolveAiProviderConfig().maxTokens;
}
