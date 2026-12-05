import type { AiProvider } from '../types.js';
import { createAiProvider } from './createProvider.js';

/**
 * Process-wide provider selected once at startup.
 *
 * Changing `AI_*` variables requires a restart, which keeps behaviour
 * predictable and avoids silently switching vendors mid-conversation. Tests
 * reset it through {@link resetAiProviderForTests}.
 */
let selected: AiProvider | null = null;

export function getAiProvider(): AiProvider {
  if (!selected) selected = createAiProvider();
  return selected;
}

/** Test-only seam; production code must never call this. */
export function resetAiProviderForTests(): void {
  selected = null;
}
