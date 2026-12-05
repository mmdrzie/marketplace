'use client';

import dynamic from 'next/dynamic';
import { useIsTouchDevice } from '@/hooks/useIsTouchDevice';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';

const CustomCursor = dynamic(
  () => import('./CustomCursor').then((mod) => mod.CustomCursor),
  { ssr: false },
);
const ParticleBackground = dynamic(
  () => import('./ParticleBackground').then((mod) => mod.ParticleBackground),
  { ssr: false },
);
const MobileParticleBackground = dynamic(
  () => import('./MobileParticleBackground').then((mod) => mod.MobileParticleBackground),
  { ssr: false },
);
const CursorSpotlight = dynamic(
  () => import('./CursorSpotlight').then((mod) => mod.CursorSpotlight),
  { ssr: false },
);

/** Ambient effects live at the root so every page feels identical. */
export function ClientEffects() {
  const isTouch = useIsTouchDevice();
  const reduced = usePrefersReducedMotion();
  const enabled = !isTouch && !reduced;

  return (
    <>
      {enabled && <CursorSpotlight />}
      {enabled && <CustomCursor />}
      {enabled && <ParticleBackground className="fixed inset-0 z-[1] w-full h-full" />}
      {!enabled && <MobileParticleBackground />}
    </>
  );
}
