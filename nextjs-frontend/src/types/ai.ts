export type AiSource = 'listings' | 'parts' | 'workshops' | 'tenders' | 'content';
export type AiResultType = 'listing' | 'part' | 'workshop' | 'tender' | 'content';

export interface AiFilter {
  key: string;
  label: string;
  value: string;
}

export interface AiResultItem {
  id: string;
  type: AiResultType;
  title: string;
  subtitle?: string;
  price?: string;
  city?: string;
  url: string;
  imageUrl?: string;
  matchScore: number;
  source: AiSource;
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiAssistantRequest {
  messages: AiChatMessage[];
  context?: { city?: string };
}

export type AiStatus =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'searching'
  | 'streaming'
  | 'speaking'
  | 'done'
  | 'error';

export type AiVoiceStatus =
  | 'unsupported'
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'speaking'
  | 'interrupted'
  | 'error';

export interface AiSourceState {
  source: AiSource;
  state: 'pending' | 'running' | 'done' | 'error';
  count: number;
}

export type AiEvent =
  | { type: 'intent'; filters: AiFilter[] }
  | { type: 'source_start'; source: AiSource }
  | { type: 'source_done'; source: AiSource; count: number }
  | { type: 'token'; text: string }
  | { type: 'results'; items: AiResultItem[] }
  | { type: 'done' }
  | { type: 'error'; code: string; fallback?: string };
