import { describe, it, expect } from 'vitest';
import { aiAssistantSchema, searchListingsToolSchema } from '../../src/validation/ai.js';

const userMessage = (content = 'دنبال تویوتا ۲۰۲۰ تهران هستم') => ({ role: 'user' as const, content });

describe('ai validation', () => {
  it('accepts a valid request with context', () => {
    const res = aiAssistantSchema.safeParse({
      messages: [userMessage(), { role: 'assistant', content: 'بله' }],
      context: { city: 'تهران' },
      mode: 'voice',
    });
    expect(res.success).toBe(true);
    expect(
      aiAssistantSchema.safeParse({ messages: [userMessage()], mode: 'video' }).success,
    ).toBe(false);
  });

  it('rejects 11 turns', () => {
    const res = aiAssistantSchema.safeParse({ messages: Array.from({ length: 11 }, () => userMessage()) });
    expect(res.success).toBe(false);
  });

  it('rejects messages longer than 1000 chars', () => {
    const res = aiAssistantSchema.safeParse({ messages: [userMessage('a'.repeat(1001))] });
    expect(res.success).toBe(false);
  });

  it('rejects unknown roles and empty content', () => {
    expect(aiAssistantSchema.safeParse({ messages: [{ role: 'system', content: 'x' }] }).success).toBe(false);
    expect(aiAssistantSchema.safeParse({ messages: [userMessage('')] }).success).toBe(false);
  });

  it('rejects a city longer than 100 chars and unknown body keys', () => {
    expect(aiAssistantSchema.safeParse({ messages: [userMessage()], context: { city: 'a'.repeat(101) } }).success).toBe(false);
    expect(aiAssistantSchema.safeParse({ messages: [userMessage()], debug: true }).success).toBe(false);
  });

  it('coerces numeric tool arguments', () => {
    const res = searchListingsToolSchema.safeParse({ brand: 'toyota', yearFrom: '1399', priceMax: '500000000' });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.yearFrom).toBe(1399);
      expect(res.data.priceMax).toBe(500000000);
    }
  });
});
