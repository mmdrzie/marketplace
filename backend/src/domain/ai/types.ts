/**
 * Shared contracts for the AI assistant.
 *
 * SSE wire format (chosen, single shape for every event):
 *   data: {"type":"intent","filters":[...]}\n\n
 *   data: {"type":"source_start","source":"listings"}\n\n
 *   data: {"type":"source_done","source":"listings","count":6}\n\n
 *   data: {"type":"token","text":"..."}\n\n
 *   data: {"type":"results","items":[...]}\n\n
 *   data: {"type":"done"}\n\n
 *   data: {"type":"error","code":"ai_unavailable","fallback":"/search?q=..."}\n\n
 *
 * There is no separate `event:` SSE field: the discriminator is the `type`
 * key inside the single JSON `data:` line. Every message is exactly one line.
 */
import type { z } from 'zod';
import type {
  aiAssistantSchema,
  searchListingsToolSchema,
  searchPartsToolSchema,
  searchTendersToolSchema,
  searchWorkshopsToolSchema,
  searchContentToolSchema,
} from '../../validation/ai.js';

export type AiSource = 'listings' | 'parts' | 'workshops' | 'tenders' | 'content';
export type AiResultType = 'listing' | 'part' | 'workshop' | 'tender' | 'content';

export const AI_SOURCES: readonly AiSource[] = ['listings', 'parts', 'workshops', 'tenders', 'content'];

export interface AiFilter {
  key: string;
  label: string;
  value: string;
}

export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiContext {
  city?: string;
}

export type AiAssistantInput = z.infer<typeof aiAssistantSchema>;

export type AiToolName =
  | 'search_listings'
  | 'search_parts'
  | 'search_workshops'
  | 'search_tenders'
  | 'search_content';

export type AiToolInputMap = {
  search_listings: z.infer<typeof searchListingsToolSchema>;
  search_parts: z.infer<typeof searchPartsToolSchema>;
  search_workshops: z.infer<typeof searchWorkshopsToolSchema>;
  search_tenders: z.infer<typeof searchTendersToolSchema>;
  search_content: z.infer<typeof searchContentToolSchema>;
};

/** A normalized item produced by a tool, before ranking. */
export interface AiToolItem {
  id: string;
  type: AiResultType;
  title: string;
  subtitle?: string;
  price?: number;
  city?: string;
  url: string;
  imageUrl?: string;
  source: AiSource;
  /** Extra fields used by the deterministic ranker, never sent to the client. */
  brand?: string;
  model?: string;
  year?: number;
}

/** Public result shape shared with the frontend (`price` is a display string). */
export interface AiResultItem {
  id: string;
  type: AiResultType;
  title: string;
  subtitle?: string;
  price?: string;
  city?: string;
  url: string;
  imageUrl?: string;
  source: AiSource;
  matchScore: number;
}

export interface AiToolResult {
  source: AiSource;
  items: AiToolItem[];
}

/** Executes an Anthropic tool call against existing repositories/services. */
export interface AiToolRunner {
  run(name: string, input: unknown): Promise<AiToolResult | null>;
}

/** Provider-side content blocks (Anthropic wire model). */
export interface ProviderTextBlock {
  type: 'text';
  text: string;
}
export interface ProviderToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
}
export interface ProviderToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
}
export type ProviderContentBlock = ProviderTextBlock | ProviderToolUseBlock | ProviderToolResultBlock;

export interface ProviderMessage {
  role: 'user' | 'assistant';
  content: string | ProviderContentBlock[];
}

export interface AiToolDefinition {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface AiProviderRequest {
  system: string;
  messages: ProviderMessage[];
  tools: AiToolDefinition[];
  signal: AbortSignal;
  maxTokens: number;
}

export type AiProviderEvent =
  | { kind: 'text'; text: string }
  | { kind: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { kind: 'done' };

/** Network-facing abstraction. Implementations must not be called by tests. */
export interface AiProvider {
  readonly model: string;
  isAvailable(): boolean;
  stream(request: AiProviderRequest): AsyncIterable<AiProviderEvent>;
}

export type AiEvent =
  | { type: 'intent'; filters: AiFilter[] }
  | { type: 'source_start'; source: AiSource }
  | { type: 'source_done'; source: AiSource; count: number }
  | { type: 'token'; text: string }
  | { type: 'results'; items: AiResultItem[] }
  | { type: 'done' }
  | { type: 'error'; code: string; fallback?: string };
