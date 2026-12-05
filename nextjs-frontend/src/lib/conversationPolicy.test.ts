import { describe, expect, it } from 'vitest';
import {
  adaptiveSilenceMs,
  endpointDelayMs,
  endpointHint,
  isBackchannel,
  isStopWord,
  toSpokenAnswer,
} from './conversationPolicy';

describe('conversationPolicy', () => {
  it('detects stop words without treating ordinary short answers as stops', () => {
    expect(isStopWord('بس')).toBe(true);
    expect(isStopWord('بس کن')).toBe(true);
    expect(isStopWord('صبر کن')).toBe(true);
    expect(isStopWord('نه')).toBe(true);
    expect(isStopWord('لطفا قطع کن')).toBe(true);
    expect(isStopWord('ولش کن')).toBe(true);
    expect(isStopWord('یه لحظه صبر کن')).toBe(true);
    expect(isStopWord('باید گوش کنم')).toBe(false);
    expect(isStopWord('قیمت این آگهی چنده')).toBe(false);
    expect(isStopWord('نه، این یکی رو می‌خوام')).toBe(false);
  });

  it('detects backchannels separately from stop words', () => {
    expect(isBackchannel('آره')).toBe(true);
    expect(isBackchannel('اوهوم')).toBe(true);
    expect(isBackchannel('باشه')).toBe(true);
    expect(isBackchannel('خب')).toBe(true);
    expect(isBackchannel('دقیقا')).toBe(true);
    expect(isBackchannel('نه')).toBe(false);
    expect(isBackchannel('آره ولی قیمت مهمه')).toBe(false);
  });

  it('extends the endpoint after a conjunction or comma', () => {
    expect(endpointHint('می‌خوام بگم که')).toMatchObject({
      continuation: true,
      reason: 'continuation',
    });
    expect(endpointHint('اول این،')).toMatchObject({
      continuation: true,
      reason: 'comma',
    });
    expect(endpointHint('تمام شد.')).toMatchObject({
      continuation: false,
      reason: 'terminator',
    });
    expect(endpointHint('یک جمله معمولی')).toMatchObject({
      continuation: false,
      reason: 'default',
    });
  });

  it('clamps endpoint delays to a safe conversational range', () => {
    expect(endpointDelayMs('تمام شد.', 600)).toBe(450);
    expect(endpointDelayMs('می‌خوام بگم که', 600)).toBe(1050);
    expect(endpointDelayMs('اول این،', 600)).toBe(1000);
    expect(endpointDelayMs('یک جمله معمولی', 600)).toBe(600);
    expect(endpointDelayMs('می‌خوام بگم که', 1900)).toBe(2000);
  });

  it('adapts the acoustic silence without touching test-zero configs', () => {
    expect(adaptiveSilenceMs('می‌خوام بگم که', 900)).toBe(1200);
    expect(adaptiveSilenceMs('تمام شد.', 900)).toBe(700);
    expect(adaptiveSilenceMs('یک جمله معمولی', 900)).toBe(900);
    expect(adaptiveSilenceMs('می‌خوام بگم که', 0)).toBe(0);
  });

  it('strips non-spoken content without dropping the message', () => {
    const input =
      '## قیمت\n**این آگهی** ۲۵۰ میلیون است.\n\n- لینک: https://example.com/a\n- کد `npm run dev` را اجرا کن\n\nجزئیات بیشتر می‌خوای؟';
    const spoken = toSpokenAnswer(input);
    expect(spoken).toContain('این آگهی ۲۵۰ میلیون است.');
    expect(spoken).toContain('جزئیات بیشتر می‌خوای؟');
    expect(spoken).not.toContain('http');
    expect(spoken).not.toContain('npm');
    expect(spoken).not.toContain('**');
    expect(spoken).not.toContain('##');
  });
});
