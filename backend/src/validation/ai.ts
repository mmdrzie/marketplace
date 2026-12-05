import { z } from 'zod';

const LIMITS = {
  messages: 10,
  messageChars: 1000,
  contextChars: 100,
  textChars: 200,
} as const;

export const aiMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1, 'Message content is required').max(LIMITS.messageChars, 'Message content is too long'),
}).strict();

export const aiAssistantSchema = z.object({
  messages: z.array(aiMessageSchema).min(1, 'At least one message is required').max(LIMITS.messages, 'Too many messages'),
  context: z.object({
    city: z.string().max(LIMITS.contextChars, 'City is too long').optional(),
  }).strict().optional(),
  /** The same assistant answers a written chat or a live voice call. */
  mode: z.enum(['text', 'voice']).optional(),
}).strict();

// Tool inputs: models often send numeric values as strings, hence coerce.
const optionalText = z.string().max(LIMITS.textChars).optional();
const optionalNumber = z.coerce.number().finite().optional();

export const searchListingsToolSchema = z.object({
  brand: optionalText,
  model: optionalText,
  yearFrom: z.coerce.number().int().optional(),
  yearTo: z.coerce.number().int().optional(),
  priceMin: optionalNumber,
  priceMax: optionalNumber,
  city: optionalText,
  category: optionalText,
}).strict();

export const searchPartsToolSchema = z.object({
  q: optionalText,
  brand: optionalText,
}).strict();

export const searchWorkshopsToolSchema = z.object({
  specialty: optionalText,
  city: optionalText,
}).strict();

export const searchTendersToolSchema = z.object({
  q: optionalText,
}).strict();

export const searchContentToolSchema = z.object({
  q: optionalText,
}).strict();

export type AiAssistantInput = z.infer<typeof aiAssistantSchema>;
