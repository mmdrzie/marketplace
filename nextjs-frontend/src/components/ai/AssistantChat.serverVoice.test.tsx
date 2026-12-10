import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';

const { streamState, voiceState, serverState, capturedServerOptions, capturedVoiceOptions } =
  vi.hoisted(() => ({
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
      setStatus: vi.fn(),
    },
    voiceState: {
      status: 'idle',
      level: 0,
      partialTranscript: '',
      inputHint: null as string | null,
      supported: false,
      recognitionStarted: false,
      error: { code: 'service-unavailable', message: 'unavailable' },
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
      cillaProgress: null as {
        percent: number | null;
        loaded: number;
        total: number | null;
        file: string;
        cached: boolean;
      } | null,
      micAnalyser: null,
      speechAnalyser: null,
    },
    serverState: {
      supported: true,
      status: 'idle',
      error: null as { code: string; message: string } | null,
      hint: null as string | null,
      level: 0,
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
      toggle: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
    },
    capturedServerOptions: { current: null as Record<string, unknown> | null },
    capturedVoiceOptions: { current: null as Record<string, unknown> | null },
  }));

vi.mock('@/hooks/useAssistantStream', () => ({
  useAssistantStream: () => streamState,
}));
vi.mock('@/hooks/useVoiceSession', () => ({
  useVoiceSession: (options: Record<string, unknown>) => {
    capturedVoiceOptions.current = options;
    return voiceState;
  },
}));
vi.mock('@/hooks/useServerVoiceInput', () => ({
  useServerVoiceInput: (options: Record<string, unknown>) => {
    capturedServerOptions.current = options;
    return serverState;
  },
}));
vi.mock('@/hooks/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => true,
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: { children: ReactNode }) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('framer-motion', () => ({
  m: new Proxy({}, { get: (_target, tag) => tag }),
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('lucide-react', () => ({
  CircleAlert: () => null,
  Menu: () => null,
  Orbit: () => null,
  RotateCcw: () => null,
  Search: () => null,
}));
vi.mock('./ChatInput', () => ({
  ChatInput: (props: {
    serverVoiceStatus?: string;
    onServerVoiceToggle?: () => void;
    onLiveToggle?: () => void;
    callActive?: boolean;
  }) => (
    <div>
      <span data-testid="server-status">{props.serverVoiceStatus}</span>
      <span data-testid="call-active">{String(props.callActive ?? false)}</span>
      <button
        type="button"
        data-testid="server-toggle"
        onClick={() => props.onServerVoiceToggle?.()}
      />
      <button
        type="button"
        data-testid="call-toggle"
        onClick={() => props.onLiveToggle?.()}
      />
    </div>
  ),
}));
vi.mock('./ChatSidebar', () => ({ ChatSidebar: () => null }));
vi.mock('./PreparationDialog', () => ({
  PreparationDialog: ({
    open,
    percent,
  }: {
    open: boolean;
    percent: number | null;
  }) => (
    <div
      data-testid="preparation"
      data-open={String(open)}
      data-percent={percent ?? 'null'}
    />
  ),
}));
vi.mock('./IntentChips', () => ({ IntentChips: () => null }));
vi.mock('./MessageAssistant', () => ({ MessageAssistant: () => null }));
vi.mock('./MessageUser', () => ({ MessageUser: () => null }));
vi.mock('./NeuralCore', () => ({ NeuralCore: () => null }));
vi.mock('./ResultCarousel', () => ({ ResultCarousel: () => null }));
vi.mock('./SourceTracker', () => ({ SourceTracker: () => null }));

import { AssistantChat } from './AssistantChat';

describe('AssistantChat continuous server voice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
    streamState.status = 'idle';
    streamState.turnId = 0;
    streamState.messages = [];
    voiceState.status = 'idle';
    serverState.status = 'idle';
    serverState.error = null;
    serverState.hint = null;
    voiceState.cillaStatus = 'idle';
    voiceState.cillaProgress = null;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
  });

  it('re-arms the microphone automatically after the answer', () => {
    vi.useFakeTimers();
    serverState.status = 'waiting';
    render(<AssistantChat />);

    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(serverState.resume).toHaveBeenCalledTimes(1);
  });

  it('keeps the microphone paused while the assistant is busy or speaking', () => {
    vi.useFakeTimers();
    serverState.status = 'waiting';
    streamState.status = 'thinking';
    const screen = render(<AssistantChat />);

    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(serverState.pause).toHaveBeenCalled();
    expect(serverState.resume).not.toHaveBeenCalled();

    streamState.status = 'done';
    voiceState.status = 'speaking';
    act(() => screen.rerender(<AssistantChat />));
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(serverState.resume).not.toHaveBeenCalled();
  });

  it('re-arms even if the speech end event never arrives', () => {
    vi.useFakeTimers();
    serverState.status = 'waiting';
    voiceState.status = 'speaking';
    render(<AssistantChat />);

    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(serverState.resume).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(26_000);
    });
    expect(voiceState.cancelSpeech).toHaveBeenCalled();
    expect(serverState.resume).toHaveBeenCalledTimes(1);
  });

  it('pauses capture when the tab is hidden and resumes when visible', () => {
    vi.useFakeTimers();
    render(<AssistantChat />);
    serverState.status = 'listening';

    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: true,
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(serverState.pause).toHaveBeenCalled();

    // The real hook moves to `waiting` when capture pauses.
    serverState.status = 'waiting';
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(serverState.resume).toHaveBeenCalled();
  });

  it('shows a preparation dialog while the voice components load', () => {
    const screen = render(<AssistantChat />);
    act(() => {
      screen.getByTestId('server-toggle').click();
    });

    voiceState.cillaStatus = 'loading';
    voiceState.cillaProgress = {
      percent: 42,
      loaded: 42,
      total: 100,
      file: 'weights',
      cached: false,
    };
    act(() => screen.rerender(<AssistantChat />));

    const dialog = screen.getByTestId('preparation');
    expect(dialog.getAttribute('data-open')).toBe('true');
    expect(dialog.getAttribute('data-percent')).toBe('42');

    voiceState.cillaStatus = 'ready';
    voiceState.cillaProgress = null;
    act(() => screen.rerender(<AssistantChat />));
    expect(screen.getByTestId('preparation').getAttribute('data-open')).toBe(
      'false',
    );
  });

  it('routes the call button to the server engine by default', () => {
    const screen = render(<AssistantChat />);
    act(() => {
      screen.getByTestId('call-toggle').click();
    });

    expect(serverState.toggle).toHaveBeenCalledTimes(1);
    expect(voiceState.prepareSpeech).toHaveBeenCalledTimes(1);
    expect(voiceState.beginCall).not.toHaveBeenCalled();
  });

  it('toggles the orb above and below the chat at any time', () => {
    const screen = render(<AssistantChat />);

    expect(
      document
        .querySelector('[data-orb-stage="true"]')
        ?.getAttribute('data-orb-layer'),
    ).toBe('below-chat');

    act(() => {
      screen.getByRole('button', { name: 'نمایش اورب' }).click();
    });
    expect(
      document
        .querySelector('[data-orb-stage="true"]')
        ?.getAttribute('data-orb-layer'),
    ).toBe('above-chat');
    expect(
      screen.getAllByRole('button', { name: 'نمایش چت' }).length,
    ).toBeGreaterThan(0);

    act(() => {
      screen.getAllByRole('button', { name: 'نمایش چت' })[0].click();
    });
    expect(
      document
        .querySelector('[data-orb-stage="true"]')
        ?.getAttribute('data-orb-layer'),
    ).toBe('below-chat');
  });

  it('starts and stops the hands-free conversation from one button', () => {
    const screen = render(<AssistantChat />);
    expect(capturedVoiceOptions.current?.cilla).toBe(false);

    act(() => {
      screen.getByTestId('server-toggle').click();
    });
    expect(serverState.toggle).toHaveBeenCalledTimes(1);
    expect(voiceState.prepareSpeech).toHaveBeenCalledTimes(1);
    // Answers use the local Persian voice even when the browser has no
    // SpeechRecognition.
    expect(capturedVoiceOptions.current?.cilla).toBe(true);
    expect(capturedServerOptions.current?.enabled).toBe(true);

    serverState.status = 'listening';
    act(() => screen.rerender(<AssistantChat />));
    act(() => {
      screen.getByTestId('server-toggle').click();
    });
    expect(serverState.toggle).toHaveBeenCalledTimes(2);
    expect(capturedVoiceOptions.current?.cilla).toBe(false);
    expect(voiceState.cancelSpeech).toHaveBeenCalled();
  });
});
