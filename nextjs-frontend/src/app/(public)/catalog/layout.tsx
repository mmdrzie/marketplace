'use client';

import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { ToastContainer } from '@/components/common/Toast';

export default function CatalogLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen text-foreground overflow-hidden">
      <div className="absolute bottom-0 right-1/4 w-[400px] h-[400px] bg-primary/5 rounded-full blur-[130px] z-0 pointer-events-none" />

      <div className="relative z-10 max-w-6xl mx-auto px-4 py-12 md:py-24">
        <ErrorBoundary>
          {children}
        </ErrorBoundary>
      </div>

      <ToastContainer />
    </div>
  );
}
