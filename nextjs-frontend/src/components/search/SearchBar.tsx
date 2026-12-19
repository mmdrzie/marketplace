'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { LiveBorder } from '@/components/common/LiveBorder';
import { ChromeShaderSurface } from '@/components/common/ChromeShaderSurface';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  }
}

interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  [index: number]: SpeechRecognitionAlternative;
  isFinal: boolean;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionErrorEvent {
  error: string;
}

export function SearchBar({ value, onChange, onSubmit }: SearchBarProps) {
  const [listening, setListening] = useState(false);
  const [focused, setFocused] = useState(false);
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const supported = hydrated && !!(window.SpeechRecognition || window.webkitSpeechRecognition);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onSubmit?.();
  };

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.onresult = null;
      recognitionRef.current.onerror = null;
      recognitionRef.current.onend = null;
      try { recognitionRef.current.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  const startListening = useCallback(() => {
    if (listening) { stopListening(); return; }
    const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionAPI) return;

    const recognition = new SpeechRecognitionAPI();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'fa-IR';

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const transcript = event.results[event.results.length - 1][0].transcript;
      onChange(transcript);
    };

    recognition.onerror = () => {
      stopListening();
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  }, [listening, onChange, stopListening]);

  useEffect(() => {
    return () => { if (recognitionRef.current) { try { recognitionRef.current.abort(); } catch { /* ignore */ } } };
  }, []);

  return (
    <form onSubmit={handleSubmit} className="flex w-full items-center gap-3">
      <div
        dir="rtl"
        className="relative flex min-w-0 flex-1 items-center gap-1.5 rounded-[26px] border border-border-subtle bg-transparent p-2"
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setFocused(false);
          }
        }}
      >
        <LiveBorder active={focused} radius={26} speed={7} />

        <button
          type="submit"
          aria-label="جستجو"
          style={{ outline: 'none' }}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-muted-foreground transition-colors duration-200 hover:text-primary focus-visible:outline-none"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </button>

        <input
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="جستجو در هزاران آگهی خودرو و ماشین‌آلات..."
          aria-label="جستجو در آگهی‌ها"
          style={{ outline: 'none' }}
          className="min-w-0 flex-1 border-0 bg-transparent px-2 py-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:outline-none focus:ring-0"
        />

        {supported && (
          <button
            type="button"
            onClick={startListening}
            style={{ outline: 'none' }}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl transition-colors duration-200 focus-visible:outline-none ${
              listening ? 'text-destructive' : 'text-muted-foreground hover:text-primary'
            }`}
            title={listening ? 'توقف ضبط صدا' : 'جستجوی صوتی'}
            aria-label={listening ? 'توقف ضبط صدا' : 'جستجوی صوتی'}
          >
            {listening ? (
              <span className="relative flex items-center justify-center">
                <span className="absolute h-5 w-5 animate-ping rounded-full bg-destructive/30" />
                <svg xmlns="http://www.w3.org/2000/svg" className="relative h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              </span>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </svg>
            )}
          </button>
        )}
      </div>

      <button
        type="submit"
        style={{ outline: 'none' }}
        className="btn btn-primary chrome-surface btn-lg relative isolate flex shrink-0 items-center justify-center gap-2 overflow-hidden px-6 py-4"
      >
        <ChromeShaderSurface inset="-120px" maxPixelCount={400_000} />
        <span className="relative z-10">جستجو</span>
        <svg xmlns="http://www.w3.org/2000/svg" className="relative z-10 h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      </button>
    </form>
  );
}
