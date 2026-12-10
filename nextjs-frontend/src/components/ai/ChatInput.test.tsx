import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ChatInput } from './ChatInput';

function renderInput(overrides: Partial<ComponentProps<typeof ChatInput>> = {}) {
  const props: ComponentProps<typeof ChatInput> = {
    value: '',
    onChange: vi.fn(),
    onSend: vi.fn(),
    busy: false,
    onStop: vi.fn(),
    voiceStatus: 'unsupported',
    voiceSupported: false,
    onVoiceToggle: vi.fn(),
    serverVoiceSupported: true,
    serverVoiceStatus: 'idle',
    onServerVoiceToggle: vi.fn(),
    onLiveToggle: vi.fn(),
    reducedMotion: true,
    ...overrides,
  };
  return render(<ChatInput {...props} />);
}

describe('ChatInput server-first voice controls', () => {
  it('starts the server call from the call button and hides the duplicate mic', () => {
    const onLiveToggle = vi.fn();
    renderInput({ onLiveToggle });

    expect(
      screen.queryByRole('button', { name: 'شروع مکالمه صوتی' }),
    ).toBeNull();

    const button = screen.getByRole('button', {
      name: 'شروع مکالمه پیوسته',
    });
    fireEvent.click(button);
    expect(onLiveToggle).toHaveBeenCalledTimes(1);
  });

  it('shows that listening continues until silence and can be stopped', () => {
    renderInput({ serverVoiceStatus: 'listening', callActive: true });

    expect(
      screen.getByRole('button', { name: 'پایان مکالمه پیوسته' }),
    ).toBeTruthy();
    expect(
      screen.getByText('گوش می‌دهم… با کمی سکوت خودکار ارسال می‌شود'),
    ).toBeTruthy();
  });

  it('shows the transcription state and still allows stopping', () => {
    const onLiveToggle = vi.fn();
    renderInput({
      serverVoiceStatus: 'transcribing',
      callActive: true,
      onLiveToggle,
    });

    expect(screen.getByText('در حال تبدیل صدا…')).toBeTruthy();
    const button = screen.getByRole('button', {
      name: 'پایان مکالمه پیوسته',
    });
    fireEvent.click(button);
    expect(onLiveToggle).toHaveBeenCalledTimes(1);
  });

  it('keeps the call active and stoppable while the assistant answers', () => {
    renderInput({ serverVoiceStatus: 'waiting', callActive: true });

    expect(
      screen.getByRole('button', { name: 'پایان مکالمه پیوسته' }),
    ).toBeTruthy();
  });

  it('exposes the one-shot mic and live call in browser mode', () => {
    const onVoiceToggle = vi.fn();
    const onLiveToggle = vi.fn();
    renderInput({
      voiceEngine: 'browser',
      voiceSupported: true,
      serverVoiceSupported: false,
      onVoiceToggle,
      onLiveToggle,
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'شروع صحبت با دستیار' }),
    );
    expect(onVoiceToggle).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole('button', { name: 'شروع مکالمه زنده' }),
    );
    expect(onLiveToggle).toHaveBeenCalledTimes(1);
  });

  it('hides the one-shot mic while a browser live call is active', () => {
    renderInput({
      voiceEngine: 'browser',
      voiceSupported: true,
      serverVoiceSupported: false,
      callActive: true,
      onLiveToggle: vi.fn(),
    });

    expect(
      screen.queryByRole('button', { name: 'شروع صحبت با دستیار' }),
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: 'پایان مکالمه زنده' }),
    ).toBeTruthy();
  });

  it('shows the local Persian voice controls in hands-free mode', () => {
    renderInput({ handsFree: true, ttsStatus: 'loading' });

    const voiceSelect = screen.getByLabelText('صوت دستیار');
    expect(screen.getByText(/آماده.*سازی صدای فارسی/)).toBeTruthy();
    expect(within(voiceSelect).queryByRole('option', { name: 'پریسا' })).toBeNull();
    expect(
      Array.from(voiceSelect.querySelectorAll('option')).map(
        (option) => option.value,
      ),
    ).toEqual(['voice1', 'voice2']);
  });

  it('lets the user prefer the server input path on every browser', () => {
    const onVoiceEngineChange = vi.fn();
    renderInput({ voiceEngine: 'server', onVoiceEngineChange });

    const select = screen.getByLabelText('موتور ورودی صدا');
    expect((select as HTMLSelectElement).value).toBe('server');
    fireEvent.change(select, { target: { value: 'browser' } });
    expect(onVoiceEngineChange).toHaveBeenCalledWith('browser');
  });
});
