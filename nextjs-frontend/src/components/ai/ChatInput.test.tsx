import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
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
    reducedMotion: true,
    ...overrides,
  };
  return render(<ChatInput {...props} />);
}

describe('ChatInput continuous server voice fallback', () => {
  it('starts a hands-free conversation with one tap', () => {
    const onServerVoiceToggle = vi.fn();
    renderInput({ onServerVoiceToggle });

    const button = screen.getByRole('button', {
      name: 'شروع مکالمه صوتی',
    });
    fireEvent.click(button);
    expect(onServerVoiceToggle).toHaveBeenCalledTimes(1);
  });

  it('shows that listening continues until silence and can be stopped', () => {
    renderInput({ serverVoiceStatus: 'listening' });

    expect(
      screen.getByRole('button', { name: 'پایان مکالمه صوتی' }),
    ).toBeTruthy();
    expect(
      screen.getByText('گوش می‌دهم… با کمی سکوت خودکار ارسال می‌شود'),
    ).toBeTruthy();
  });

  it('shows the transcription state and still allows stopping', () => {
    const onServerVoiceToggle = vi.fn();
    renderInput({ serverVoiceStatus: 'transcribing', onServerVoiceToggle });

    const button = screen.getByRole('button', {
      name: 'در حال تبدیل صدا…',
    });
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(button.getAttribute('aria-busy')).toBe('true');

    fireEvent.click(button);
    expect(onServerVoiceToggle).toHaveBeenCalledTimes(1);
  });

  it('keeps the session active and stoppable while the assistant answers', () => {
    renderInput({ serverVoiceStatus: 'waiting' });

    expect(
      screen.getByRole('button', { name: 'پایان مکالمه صوتی' }),
    ).toBeTruthy();
  });

  it('shows the local Persian voice controls in hands-free mode', () => {
    renderInput({ handsFree: true, ttsStatus: 'loading' });

    expect(screen.getByLabelText('صوت دستیار')).toBeTruthy();
    expect(screen.getByText(/آماده.*سازی صدای فارسی/)).toBeTruthy();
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
