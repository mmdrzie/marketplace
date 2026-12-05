'use client';

import { m } from 'framer-motion';
import type { AiStatus, AiVoiceStatus } from '@/types/ai';
import { cn } from '@/lib/utils';
import { NeuralCore } from './NeuralCore';

export interface AiHeroProps {
  state: AiStatus;
  voiceStatus: AiVoiceStatus;
  level: number;
  typing?: boolean;
  typingPulse?: number;
  busy?: boolean;
  showOrb?: boolean;
  reducedMotion: boolean;
  micAnalyser?: AnalyserNode | null;
  speechAnalyser?: AnalyserNode | null;
  className?: string;
}

export function AiHero({
  state,
  voiceStatus,
  level,
  typing = false,
  typingPulse = 0,
  showOrb = true,
  reducedMotion,
  micAnalyser = null,
  speechAnalyser = null,
  className,
}: AiHeroProps) {
  return (
    <section
      className={cn('flex flex-col items-center px-1 pt-6 text-center sm:pt-10', className)}
    >
      {showOrb ? (
        <div className="relative h-80 w-80 sm:h-96 sm:w-96">
          <m.div
            className="h-full w-full"
            animate={reducedMotion ? undefined : { y: [0, -8, 0] }}
            transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <NeuralCore
              state={state}
              voiceStatus={voiceStatus}
              level={level}
              typing={typing}
              typingPulse={typingPulse}
              detail="hero"
              reducedMotion={reducedMotion}
              micAnalyser={micAnalyser}
              speechAnalyser={speechAnalyser}
            />
          </m.div>
          <div className="pointer-events-none absolute inset-x-16 bottom-2 h-px bg-gradient-to-r from-transparent via-amber/40 to-transparent" />
        </div>
      ) : null}

    </section>
  );
}

export default AiHero;
