'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import type { AiStatus, AiVoiceStatus } from '@/types/ai';
import { cn } from '@/lib/utils';
import { OrbEngine, type OrbSettings, type OrbVisualState } from '@/lib/orb/orbEngine';
import { NeuralCoreFallback } from './NeuralCoreFallback';

type Detail = 'hero' | 'rail' | 'avatar';

export interface NeuralCoreProps {
  state: AiStatus;
  voiceStatus?: AiVoiceStatus;
  /** Real microphone RMS (0..1). */
  level?: number;
  typing?: boolean;
  /** Each keystroke softly re-energises the glass — no new elements. */
  typingPulse?: number;
  /** Legacy hint for the 2D fallback; the WebGL orb is always glass. */
  glassy?: boolean;
  detail?: Detail;
  reducedMotion?: boolean;
  /** Pause GL work while the orb is not effectively visible. */
  active?: boolean;
  /** Live microphone analyser (real bass/mid/high + RMS). */
  micAnalyser?: AnalyserNode | null;
  /** Analyser attached to the assistant's actual TTS output. */
  speechAnalyser?: AnalyserNode | null;
  className?: string;
}

function resolveVisual(state: AiStatus, voiceStatus?: AiVoiceStatus): OrbVisualState {
  if (voiceStatus === 'speaking' || state === 'speaking') return 'speaking';
  if (
    voiceStatus === 'listening' ||
    voiceStatus === 'transcribing' ||
    state === 'listening' ||
    state === 'transcribing'
  ) {
    return 'listening';
  }
  if (state === 'searching') return 'searching';
  if (state === 'streaming' || state === 'thinking') return 'thinking';
  return 'idle';
}

function orbCoords(
  event: ReactPointerEvent<HTMLDivElement>,
): { x: number; y: number } {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
    y: 1 - ((event.clientY - rect.top) / rect.height) * 2,
  };
}

/**
 * The approved glass orb. The WebGL implementation lives in `lib/orb` and is a
 * direct port of the reference; `NeuralCoreFallback` keeps the previous 2D
 * renderer for WebGL failures and for the tiny in-message avatar (no extra GL
 * context).
 */
export function NeuralCore({
  state,
  voiceStatus,
  level = 0,
  typing = false,
  typingPulse = 0,
  glassy = false,
  detail = 'hero',
  reducedMotion = false,
  active = true,
  micAnalyser = null,
  speechAnalyser = null,
  className,
}: NeuralCoreProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<OrbEngine | null>(null);
  const dragPointerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);
  const lastPulseRef = useRef(typingPulse);
  const prevStateRef = useRef(state);
  const prevVoiceRef = useRef(voiceStatus);
  const [dragging, setDragging] = useState(false);
  const [failed, setFailed] = useState(false);
  const [generation, setGeneration] = useState(0);

  const visual = resolveVisual(state, voiceStatus);
  const isAvatar = detail === 'avatar';
  const orbDetail = detail === 'hero' ? 1 : detail === 'rail' ? 0.72 : 0;

  // Keep the latest values for engine (re)creation without re-running the
  // creation effect on every prop change.
  const settingsRef = useRef<OrbSettings>({
    state: visual,
    level: Math.max(0, Math.min(1, Number(level) || 0)),
    typing,
    detail: orbDetail,
    reduced: reducedMotion,
  });
  const analysersRef = useRef<{ mic: AnalyserNode | null; speech: AnalyserNode | null }>({
    mic: micAnalyser,
    speech: speechAnalyser,
  });
  const activeRef = useRef(active);

  // These three effects are declared before the creation effect so a freshly
  // created engine (including after a context restore) starts with current
  // settings. They also update the engine live.
  useEffect(() => {
    const next: OrbSettings = {
      state: visual,
      level: Math.max(0, Math.min(1, Number(level) || 0)),
      typing,
      detail: orbDetail,
      reduced: reducedMotion,
    };
    settingsRef.current = next;
    engineRef.current?.set(next);
  }, [visual, level, typing, orbDetail, reducedMotion]);

  useEffect(() => {
    analysersRef.current = { mic: micAnalyser, speech: speechAnalyser };
    engineRef.current?.setAnalysers(micAnalyser, speechAnalyser);
  }, [micAnalyser, speechAnalyser]);

  useEffect(() => {
    activeRef.current = active;
    engineRef.current?.setActive(active);
  }, [active]);

  useEffect(() => {
    if (isAvatar) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let engine: OrbEngine | null = null;
    let cancelled = false;
    // Create after commit so the first paint is not blocked, and so failure
    // recovery can update state from an external callback rather than the
    // effect body (React discourages synchronous cascading renders).
    const frame = requestAnimationFrame(() => {
      if (cancelled) return;
      try {
        engine = new OrbEngine(canvas);
        engineRef.current = engine;
        engine.set(settingsRef.current);
        engine.setAnalysers(analysersRef.current.mic, analysersRef.current.speech);
        engine.setActive(activeRef.current);
        setFailed(false);
      } catch {
        engineRef.current = null;
        setFailed(true);
      }
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      engine?.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [isAvatar, generation]);

  // WebGL context loss must never blank the assistant: the 2D renderer takes
  // over until the context is restored, then the GL engine is recreated.
  useEffect(() => {
    if (isAvatar) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onLost = (event: Event) => {
      event.preventDefault();
      engineRef.current?.dispose();
      engineRef.current = null;
      setFailed(true);
    };
    const onRestored = () => {
      setFailed(false);
      setGeneration((value) => value + 1);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [isAvatar]);

  useEffect(() => {
    if (typingPulse === lastPulseRef.current) return;
    lastPulseRef.current = typingPulse;
    engineRef.current?.keystroke();
  }, [typingPulse]);

  useEffect(() => {
    let wave = 0;
    if (state !== prevStateRef.current) {
      if (state === 'thinking') wave = -1;
      else if (state === 'streaming' || state === 'speaking') wave = 1;
      prevStateRef.current = state;
    }
    if (voiceStatus !== prevVoiceRef.current) {
      if (voiceStatus === 'speaking') wave = 1;
      prevVoiceRef.current = voiceStatus;
    }
    if (wave !== 0) engineRef.current?.wave(wave);
  }, [state, voiceStatus]);

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    const point = orbCoords(event);
    // Full pointer tracking on both mouse and touch, matching the desktop orb.
    engine.look(point.x, point.y);
    if (dragPointerRef.current !== event.pointerId || !dragStartRef.current) return;
    engine.moveDrag(point.x, point.y);
    const dx = point.x - dragStartRef.current.x;
    const dy = point.y - dragStartRef.current.y;
    if (dx * dx + dy * dy > 0.0004) suppressClickRef.current = true;
  }, []);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    suppressClickRef.current = false;
    const point = orbCoords(event);
    if (point.x * point.x + point.y * point.y >= 0.47 * 0.47) return;
    engine.touch(point.x, point.y);
    engine.look(point.x, point.y);
    dragPointerRef.current = event.pointerId;
    dragStartRef.current = point;
    setDragging(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // capture may be unavailable in older engines
    }
    engine.beginDrag(point.x, point.y);
  }, []);

  const finishDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragPointerRef.current !== event.pointerId) return;
    dragPointerRef.current = null;
    dragStartRef.current = null;
    setDragging(false);
    engineRef.current?.endDrag();
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // capture may already be released
    }
  }, []);

  const handlePointerLeave = useCallback(() => {
    if (dragPointerRef.current !== null) return;
    engineRef.current?.look(0, 0);
  }, []);

  const handleClickCapture = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    event.stopPropagation();
    event.preventDefault();
  }, []);

  if (isAvatar) {
    // The in-message avatar keeps the previous 2D look as a single static
    // frame: no extra WebGL context and no per-frame animation at 36px.
    return (
      <NeuralCoreFallback
        state={state}
        voiceStatus={voiceStatus}
        level={level}
        typing={typing}
        typingPulse={typingPulse}
        glassy={glassy}
        detail={detail}
        reducedMotion
        className={className}
      />
    );
  }

  return (
    <div
      className={cn(
        'relative h-full w-full touch-none select-none',
        failed ? 'cursor-default' : dragging ? 'cursor-grabbing' : 'cursor-grab',
        className,
      )}
      onPointerMove={failed ? undefined : handlePointerMove}
      onPointerDown={failed ? undefined : handlePointerDown}
      onPointerUp={failed ? undefined : finishDrag}
      onPointerCancel={failed ? undefined : finishDrag}
      onLostPointerCapture={failed ? undefined : finishDrag}
      onPointerLeave={failed ? undefined : handlePointerLeave}
      onClickCapture={failed ? undefined : handleClickCapture}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={cn('block h-full w-full', failed && 'invisible')}
      />
      {failed ? (
        <div className="absolute inset-0">
          <NeuralCoreFallback
            state={state}
            voiceStatus={voiceStatus}
            level={level}
            typing={typing}
            typingPulse={typingPulse}
            glassy={glassy}
            detail={detail}
            reducedMotion={reducedMotion}
            className="h-full w-full"
          />
        </div>
      ) : null}
    </div>
  );
}

export default NeuralCore;
