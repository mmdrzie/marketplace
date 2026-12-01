'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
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

/** Ambient effects live at the root so every page feels identical. */
export function ClientEffects() {
  const isTouch = useIsTouchDevice();
  const reduced = usePrefersReducedMotion();
  const pathname = usePathname();
  // The AI page has its own live core — no ambient particles behind it.
  const isAiPage = pathname === '/ai';
  const enabled = !isTouch && !reduced && !isAiPage;

  return (
    <>
      {enabled && <CustomCursor />}
      {enabled && <ParticleBackground className="fixed inset-0 z-[1] w-full h-full" />}
      {!isAiPage && !enabled && <MobileParticleBackground />}
    </>
  );
}
