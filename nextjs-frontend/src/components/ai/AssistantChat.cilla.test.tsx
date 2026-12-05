import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';

const { streamState, voiceState, capturedVoiceOptions } = vi.hoisted(() => ({
  streamState: {
    messages: [] as { role: 'user' | 'assistant'; content: string }[],
    assistantText: '',
    status: 'idle',
    finalizedTurnId: null as number | null,
    turnId: 0,
    filters: [],
    sources: [],
    results: [],
    error: null,
    send: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn(),
    clear: vi.fn(),
    reset: vi.fn(),
    setStatus: vi.fn(),
  },
  voiceState: {
    status: 'idle',
    level: 0,
    partialTranscript: '',
    inputHint: null as string | null,
    supported: true,
    recognitionStarted: false,
    error: null,
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn(),
    speak: vi.fn(),
    cancelSpeech: vi.fn(),
    toggle: vi.fn(),
    resume: vi.fn().mockResolvedValue(undefined),
    beginCall: vi.fn(),
    prepareSpeech: vi.fn(),
    setVoice: vi.fn(),
    interrupt: vi.fn().mockReturnValue(true),
    setCallState: vi.fn(),
    callState: 'idle',
    cillaStatus: 'idle',
  },
  capturedVoiceOptions: { current: null as Record<string, unknown> | null },
}));

vi.mock('@/hooks/useAssistantStream', () => ({ useAssistantStream: () => streamState }));
vi.mock('@/hooks/useVoiceSession', () => ({
  useVoiceSession: (options: Record<string, unknown>) => {
    capturedVoiceOptions.current = options;
    return voiceState;
  },
}));
vi.mock('@/hooks/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => false,
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: { children: ReactNode }) => <a {...props}>{children}</a>,
}));
vi.mock('framer-motion', () => ({
  m: new Proxy({}, { get: (_target, tag) => tag }),
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('lucide-react', () => ({
  CircleAlert: () => null,
  Menu: () => null,
  PhoneOff: () => null,
  RotateCcw: () => null,
  Search: () => null,
}));
vi.mock('./ChatInput', () => ({
  ChatInput: ({
    onLiveToggle,
    voiceId,
    onVoiceChange,
    voiceHint,
  }: {
    onLiveToggle?: () => void;
    voiceId?: string;
    onVoiceChange?: (voice: 'parisa' | 'voice1' | 'voice2') => void;
    voiceHint?: string | null;
  }) => (
    <div>
      <button type="button" data-testid="live-toggle" onClick={() => onLiveToggle?.()}>
        live
      </button>
      {voiceHint ? <span data-testid="voice-hint">{voiceHint}</span> : null}
      <select
        aria-label="صوت دستیار"
        data-testid="voice-select"
        value={voiceId}
        onChange={(event) => onVoiceChange?.(event.target.value as 'parisa' | 'voice1' | 'voice2')}
      >
        <option value="parisa">پریسا</option>
        <option value="voice1">صدای ۲</option>
        <option value="voice2">صدای ۳</option>
      </select>
    </div>
  ),
}));
vi.mock('./AiHero', () => ({ AiHero: () => null }));
vi.mock('./ChatSidebar', () => ({ ChatSidebar: () => null }));
vi.mock('./IntentChips', () => ({ IntentChips: () => null }));
vi.mock('./MessageAssistant', () => ({ MessageAssistant: () => null }));
vi.mock('./MessageUser', () => ({
  MessageUser: ({
    message,
    live,
  }: {
    message: { content: string };
    live?: boolean;
  }) => (
    <div data-testid={live ? 'live-transcript' : 'user-message'}>{message.content}</div>
  ),
}));
vi.mock('./NeuralCore', () => ({ NeuralCore: () => null }));
vi.mock('./ResultCarousel', () => ({ ResultCarousel: () => null }));
vi.mock('./SourceTracker', () => ({ SourceTracker: () => null }));

import { AssistantChat } from './AssistantChat';
import { CILLA_VOICE_STORAGE_KEY } from '@/lib/cillaVoice';

describe('AssistantChat voice-call playback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    streamState.messages = [];
    streamState.assistantText = '';
    streamState.status = 'idle';
    streamState.finalizedTurnId = null;
    streamState.turnId = 0;
    voiceState.status = 'idle';
    voiceState.cillaStatus = 'idle';
    voiceState.partialTranscript = '';
    voiceState.inputHint = null;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('speaks a sentence that ends the current stream after a short settle window', () => {
    vi.useFakeTimers();
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    streamState.turnId = 21;
    streamState.status = 'streaming';
    streamState.assistantText = 'پاسخ کامل شد.';
    act(() => screen.rerender(<AssistantChat />));
    // Not spoken on the first render: the stream may still continue it.
    expect(voiceState.speak).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(voiceState.speak).toHaveBeenCalledTimes(1);
    expect(voiceState.speak).toHaveBeenCalledWith('پاسخ کامل شد.', true, false);

    // Finalization after the settle window does not replay the sentence.
    streamState.status = 'done';
    streamState.finalizedTurnId = 21;
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(1);
  });

  it('speaks stable sentences during streaming, then the tail, without replay', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    expect(voiceState.prepareSpeech).toHaveBeenCalledTimes(1);

    streamState.messages = [{ role: 'user', content: 'پیام کاربر' }];
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).not.toHaveBeenCalled();

    streamState.turnId = 7;
    streamState.status = 'streaming';
    streamState.assistantText = 'پاسخ ج';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).not.toHaveBeenCalled();

    // First complete sentence is spoken before the response is finalized.
    streamState.assistantText = 'سلام، چطور میتونم کمکت کنم؟ این';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(1);
    expect(voiceState.speak).toHaveBeenNthCalledWith(
      1,
      'سلام، چطور میتونم کمکت کنم؟',
      true,
      false,
    );

    // Incomplete trailing text is not spoken while streaming.
    streamState.assistantText = 'سلام، چطور میتونم کمکت کنم؟ این یک پاسخ است.';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(1);

    // On finalization only the remaining tail is spoken.
    streamState.status = 'done';
    streamState.finalizedTurnId = 7;
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(2);
    expect(voiceState.speak).toHaveBeenNthCalledWith(
      2,
      'این یک پاسخ است.',
      true,
      true,
    );

    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(2);

    // New turn: previous answer is never repeated, new sentences stay in order.
    streamState.turnId = 8;
    streamState.status = 'thinking';
    streamState.finalizedTurnId = null;
    streamState.assistantText = '';
    act(() => screen.rerender(<AssistantChat />));

    streamState.status = 'streaming';
    streamState.assistantText = 'پاسخ دوم کامل شد. موارد بعدی';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(3);
    expect(voiceState.speak).toHaveBeenNthCalledWith(
      3,
      'پاسخ دوم کامل شد.',
      true,
      false,
    );

    streamState.status = 'done';
    streamState.finalizedTurnId = 8;
    streamState.assistantText = 'پاسخ دوم کامل شد. موارد بعدی هم هست.';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(4);
    expect(voiceState.speak).toHaveBeenNthCalledWith(
      4,
      'موارد بعدی هم هست.',
      true,
      true,
    );

    act(() => screen.getByTestId('live-toggle').click());
    expect(voiceState.stop).toHaveBeenCalled();
  });

  it('cancels speech and never speaks an incomplete failed response', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    streamState.turnId = 9;
    streamState.status = 'streaming';
    streamState.assistantText = 'یک پاسخ ناقص';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).not.toHaveBeenCalled();

    streamState.status = 'error';
    streamState.finalizedTurnId = null;
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.cancelSpeech).toHaveBeenCalled();
    expect(voiceState.speak).not.toHaveBeenCalled();
  });

  it('defaults to parisa, applies selected voices to the engine and persists them', () => {
    const screen = render(<AssistantChat />);
    const select = screen.getByTestId('voice-select') as HTMLSelectElement;
    expect(select.value).toBe('parisa');
    expect((capturedVoiceOptions.current as { voice: string }).voice).toBe('parisa');

    act(() => {
      select.value = 'voice1';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(voiceState.setVoice).toHaveBeenCalledWith('voice1');
    expect(window.localStorage.getItem(CILLA_VOICE_STORAGE_KEY)).toBe('voice1');

    act(() => {
      select.value = 'voice2';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(voiceState.setVoice).toHaveBeenCalledWith('voice2');
    expect(window.localStorage.getItem(CILLA_VOICE_STORAGE_KEY)).toBe('voice2');

    // Changing voice does not stop playback or recognition.
    expect(voiceState.cancelSpeech).not.toHaveBeenCalled();
    expect(voiceState.stop).not.toHaveBeenCalled();
  });

  it('restores a stored voice after remount (page reload equivalent)', async () => {
    window.localStorage.setItem(CILLA_VOICE_STORAGE_KEY, 'voice2');
    const screen = render(<AssistantChat />);
    await act(async () => {
      await Promise.resolve();
    });
    expect((screen.getByTestId('voice-select') as HTMLSelectElement).value).toBe('voice2');
    expect(voiceState.setVoice).toHaveBeenCalledWith('voice2');
  });

  it('does not cancel playback or recognition from the user-speech notification', () => {
    render(<AssistantChat />);
    const options = capturedVoiceOptions.current as {
      onUserSpeech?: () => void;
    };
    act(() => options.onUserSpeech?.());
    expect(voiceState.cancelSpeech).not.toHaveBeenCalled();
    expect(voiceState.stop).not.toHaveBeenCalled();
  });

  it('renders the progressive user transcript without creating a message', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());

    voiceState.partialTranscript = 'سلام دنیا';
    act(() => screen.rerender(<AssistantChat />));
    expect(screen.getByTestId('live-transcript').textContent).toBe('سلام دنیا');
    expect(screen.getByTestId('orb-transcript').textContent).toContain('سلام دنیا');
    expect(screen.queryByTestId('user-message')).toBeNull();
    expect(streamState.messages).toHaveLength(0);

    // The final transcript replaces the live bubble with one committed message.
    voiceState.partialTranscript = '';
    streamState.messages = [{ role: 'user', content: 'سلام دنیا' }];
    act(() => screen.rerender(<AssistantChat />));
    expect(screen.queryByTestId('live-transcript')).toBeNull();
    expect(screen.getByTestId('user-message').textContent).toBe('سلام دنیا');
  });

  it('starts the first Cilla chunk at a clause boundary before a long sentence ends', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    streamState.turnId = 31;
    streamState.status = 'streaming';
    streamState.assistantText =
      'امروز می‌خواهم درباره وضعیت بازار طلا و ارز و مسکن، و خودرو صحبت کنم و بعد به بررسی روند کلی بازار بپردازم و سپس سناریوهای احتمالی را توضیح بدهم';
    act(() => screen.rerender(<AssistantChat />));

    expect(voiceState.speak).toHaveBeenCalledTimes(1);
    const [chunk, append, final] = voiceState.speak.mock.calls[0] as [string, boolean, boolean];
    expect(chunk.length).toBeLessThanOrEqual(140);
    expect(chunk.endsWith('،')).toBe(true);
    expect(append).toBe(true);
    expect(final).toBe(false);
  });

  it('waits for a real clause instead of cutting the first chunk mid-word', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    streamState.turnId = 32;
    streamState.status = 'streaming';
    // 80 characters, no punctuation: too short for the early-clause rule.
    streamState.assistantText = 'کلمه '.repeat(16);
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).not.toHaveBeenCalled();

    // A comma arrives before the chunk limit; the first chunk starts there.
    streamState.assistantText = `کلمه ${'کلمه '.repeat(15)}، ${'کلمه '.repeat(20)}`;
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(1);
    expect((voiceState.speak.mock.calls[0] as [string])[0].endsWith('،')).toBe(true);
  });

  it('lets the voice input state win over the assistant stream status', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    streamState.status = 'streaming';

    voiceState.status = 'transcribing';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.setCallState).toHaveBeenLastCalledWith('user_speaking');

    voiceState.status = 'speaking';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.setCallState).toHaveBeenLastCalledWith('assistant_speaking');
  });

  it('shows the voice repair hint after an empty turn', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    voiceState.inputHint = 'متوجه نشدم؛ دوباره بگو.';
    act(() => screen.rerender(<AssistantChat />));
    expect(screen.getByTestId('voice-hint').textContent).toContain('متوجه نشدم');
  });

  it('ignores partial SSE tokens and speaks each normalized sentence once', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    streamState.turnId = 11;
    streamState.status = 'streaming';

    // Token boundaries from a normalized SSE stream need not align with
    // sentence boundaries: complete sentences are spoken as soon as stable.
    const chunks = ['قیمت', ' ۲۵۰', ' هزار', ' تومان', ' است.', ' میتونم', ' کمکت', ' کنم؟'];
    let text = '';
    for (const chunk of chunks) {
      text += chunk;
      streamState.assistantText = text;
      act(() => screen.rerender(<AssistantChat />));
    }
    expect(voiceState.speak).toHaveBeenCalledTimes(1);
    expect(voiceState.speak).toHaveBeenCalledWith(
      'قیمت ۲۵۰ هزار تومان است.',
      true,
      false,
    );

    // The trailing sentence has no terminator followed by whitespace, so it is
    // deferred until the backend flushes the final tail at `done`.
    streamState.status = 'done';
    streamState.finalizedTurnId = 11;
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(2);
    expect(voiceState.speak).toHaveBeenNthCalledWith(
      2,
      'میتونم کمکت کنم؟',
      true,
      true,
    );

    // Re-renders must not replay a finalized response.
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(2);
  });

  it('speaks the complete multi-sentence sample without truncation or replay', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    streamState.turnId = 15;
    streamState.status = 'streaming';

    const sample =
      'سلام، امروز می‌خوام درباره وضعیت بازار طلا صحبت کنیم. اول روند کلی رو بررسی می‌کنیم و بعد سناریوهای احتمالی رو توضیح می‌دم.';
    const words = sample.split(' ');
    let text = '';
    for (const word of words) {
      text = text ? `${text} ${word}` : word;
      streamState.assistantText = text;
      act(() => screen.rerender(<AssistantChat />));
    }

    // The first sentence is spoken as soon as the second one starts; the tail
    // is deferred until the stream is finalized.
    expect(voiceState.speak).toHaveBeenCalledTimes(1);
    expect(voiceState.speak).toHaveBeenNthCalledWith(
      1,
      'سلام، امروز می‌خوام درباره وضعیت بازار طلا صحبت کنیم.',
      true,
      false,
    );

    streamState.status = 'done';
    streamState.finalizedTurnId = 15;
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(2);
    expect(voiceState.speak).toHaveBeenNthCalledWith(
      2,
      'اول روند کلی رو بررسی می‌کنیم و بعد سناریوهای احتمالی رو توضیح می‌دم.',
      true,
      true,
    );

    // Playback-state updates must not replay or cancel the complete answer.
    voiceState.status = 'speaking';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(2);
    expect(voiceState.cancelSpeech).not.toHaveBeenCalled();
  });

  it('starts a new request on a voice utterance during streaming without replaying the old answer', () => {
    const screen = render(<AssistantChat />);
    act(() => screen.getByTestId('live-toggle').click());
    streamState.turnId = 12;
    streamState.status = 'streaming';
    streamState.assistantText = 'جواب قدیمی کامل شد. ادامه';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(1);
    expect(voiceState.speak).toHaveBeenCalledWith(
      'جواب قدیمی کامل شد.',
      true,
      false,
    );

    const options = capturedVoiceOptions.current as {
      onTranscript?: (text: string) => void;
    };
    act(() => options.onTranscript?.('پیام جدید'));
    expect(streamState.send).toHaveBeenCalledWith('پیام جدید', undefined, {
      mode: 'voice',
    });
    expect(voiceState.cancelSpeech).toHaveBeenCalled();

    // Late chunks from the abandoned stream must not be spoken.
    streamState.assistantText = 'جواب قدیمی کامل شد. و ادامه دارد.';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(1);

    streamState.turnId = 13;
    streamState.status = 'streaming';
    streamState.assistantText = '';
    act(() => screen.rerender(<AssistantChat />));
    streamState.assistantText = 'پاسخ جدید کامل شد. و موارد بعدی';
    act(() => screen.rerender(<AssistantChat />));
    expect(voiceState.speak).toHaveBeenCalledTimes(2);
    expect(voiceState.speak).toHaveBeenNthCalledWith(
      2,
      'پاسخ جدید کامل شد.',
      true,
      false,
    );
  });
});
