'use client';

import type { CSSProperties } from 'react';
import type { AiStatus, AiVoiceStatus } from '@/types/ai';
import { cn } from '@/lib/utils';

export type AiOrbVisualState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'searching'
  | 'speaking';

export interface AiOrbProps {
  state: AiStatus;
  voiceStatus?: AiVoiceStatus;
  /** Analyser level, 0..1. Driven into the CSS var --amp. */
  level?: number;
  reducedMotion?: boolean;
  className?: string;
}

interface OrbPreset {
  haloScale: number;
  haloOpacity: number;
  haloAmp: number;
  ringScale: number;
  ringOpacity: number;
  ringAmp: number;
  coreScale: number;
  coreAmp: number;
  rotation: string;
}

const PRESETS: Record<AiOrbVisualState, OrbPreset> = {
  idle: {
    haloScale: 0.04,
    haloOpacity: 0.16,
    haloAmp: 0.1,
    ringScale: 0.07,
    ringOpacity: 0.26,
    ringAmp: 0.16,
    coreScale: 0.1,
    coreAmp: 0.18,
    rotation: '0deg',
  },
  listening: {
    haloScale: 0.26,
    haloOpacity: 0.24,
    haloAmp: 0.55,
    ringScale: 0.34,
    ringOpacity: 0.3,
    ringAmp: 0.6,
    coreScale: 0.42,
    coreAmp: 0.55,
    rotation: '0deg',
  },
  thinking: {
    haloScale: 0.1,
    haloOpacity: 0.2,
    haloAmp: 0.18,
    ringScale: 0.16,
    ringOpacity: 0.32,
    ringAmp: 0.24,
    coreScale: 0.22,
    coreAmp: 0.26,
    rotation: '16deg',
  },
  searching: {
    haloScale: 0.14,
    haloOpacity: 0.22,
    haloAmp: 0.24,
    ringScale: 0.2,
    ringOpacity: 0.34,
    ringAmp: 0.3,
    coreScale: 0.26,
    coreAmp: 0.3,
    rotation: '-16deg',
  },
  speaking: {
    haloScale: 0.3,
    haloOpacity: 0.3,
    haloAmp: 0.6,
    ringScale: 0.38,
    ringOpacity: 0.38,
    ringAmp: 0.58,
    coreScale: 0.46,
    coreAmp: 0.5,
    rotation: '0deg',
  },
};

function resolveVisual(state: AiStatus, voiceStatus?: AiVoiceStatus): AiOrbVisualState {
  if (voiceStatus === 'speaking') return 'speaking';
  if (
    voiceStatus === 'listening' ||
    voiceStatus === 'transcribing' ||
    state === 'listening' ||
    state === 'transcribing'
  ) {
    return 'listening';
  }
  if (state === 'streaming' || state === 'thinking') return 'thinking';
  if (state === 'searching') return 'searching';
  return 'idle';
}

/**
 * Four DOM nodes, no SVG/canvas and no fake audio keyframes.
 * Every visual change is a transform or opacity driven by --amp + status.
 */
export function AiOrb({
  state,
  voiceStatus,
  level = 0,
  reducedMotion = false,
  className,
}: AiOrbProps) {
  const visual = resolveVisual(state, voiceStatus);
  const preset = PRESETS[visual];
  const amp = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
  const transition = reducedMotion
    ? 'none'
    : 'transform var(--duration-250) ease-out, opacity var(--duration-250) ease-out';

  const haloStyle: CSSProperties = {
    transform: `scale(calc(1 + var(--amp, 0) * ${preset.haloScale}))`,
    opacity: `calc(${preset.haloOpacity} + var(--amp, 0) * ${preset.haloAmp})`,
    transition,
  };
  const ringStyle: CSSProperties = {
    transform: `rotate(${preset.rotation}) scale(calc(1 + var(--amp, 0) * ${preset.ringScale}))`,
    opacity: `calc(${preset.ringOpacity} + var(--amp, 0) * ${preset.ringAmp})`,
    transition,
  };
  const coreStyle: CSSProperties = {
    transform: `rotate(${preset.rotation}) scale(calc(1 + var(--amp, 0) * ${preset.coreScale}))`,
    opacity: `calc(0.88 + var(--amp, 0) * ${preset.coreAmp})`,
    transition,
  };

  return (
    <div
      aria-hidden="true"
      className={cn('relative isolate aspect-square w-full', className)}
      style={{ '--amp': amp } as CSSProperties}
    >
      <div
        className="absolute inset-0 rounded-full border border-amber/30 bg-amber/10"
        style={haloStyle}
      />
      <div
        className="absolute inset-[13%] rounded-full border border-amber-bright/40 bg-gradient-to-br from-amber-bright/10 to-primary/10"
        style={ringStyle}
      />
      <div
        className="absolute inset-[29%] rounded-full bg-gradient-to-br from-amber-bright via-amber to-primary shadow-amber"
        style={coreStyle}
      />
    </div>
  );
}

export default AiOrb;
