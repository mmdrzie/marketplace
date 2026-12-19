'use client';

import { motion } from 'framer-motion';
import { use3DTilt } from '@/hooks/use3DTilt';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';

interface StepCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  index: number;
}

export function StepCard({ icon, title, description, index }: StepCardProps) {
  const tiltRef = use3DTilt({ maxTilt: 8, lerp: 0.08 });
  const reducedMotion = usePrefersReducedMotion();

  return (
    <div ref={tiltRef} className="glass-3d relative">
      {/* Connector towards the next step (steps are laid out in RTL). */}
      {index < 2 && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute top-8 start-1/2 h-px w-[calc(100%+1.5rem)] origin-right bg-gradient-to-l from-transparent via-border to-transparent"
          initial={reducedMotion ? { scaleX: 1 } : { scaleX: 0 }}
          whileInView={{ scaleX: 1 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: reducedMotion ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] }}
        />
      )}
      <div className="glass-3d__inner">
        <div className="glass-3d__spotlight"></div>
        <div className="glass-3d__content flex flex-col items-center text-center p-6">
          <div className="relative z-10 w-16 h-16 rounded-2xl bg-surface border border-border flex items-center justify-center text-primary mb-5">
            {icon}
            <span className="chrome-surface absolute -top-2 -start-2 w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">
              {(index + 1).toLocaleString('fa-IR')}
            </span>
          </div>
          <h3 className="text-lg font-semibold text-foreground mb-2">{title}</h3>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-[260px]">{description}</p>
        </div>
      </div>
    </div>
  );
}
