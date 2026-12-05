import { Skeleton } from '@/components/common/Skeleton';

export default function ArticlesLoading() {
  return (
    <div className="relative min-h-screen overflow-hidden text-foreground">
      <div className="mx-auto w-full max-w-7xl px-4 py-10 md:py-14">
        <div className="mb-8 flex flex-col items-center">
          <Skeleton className="mb-4 h-6 w-44 rounded-full" />
          <Skeleton className="mb-3 h-10 w-64 rounded-xl md:h-12 md:w-80" />
          <Skeleton className="mb-4 h-5 w-full max-w-xl rounded-lg" />
          <div className="flex gap-3">
            <Skeleton className="h-4 w-24 rounded-lg" />
            <Skeleton className="h-4 w-24 rounded-lg" />
            <Skeleton className="h-4 w-32 rounded-lg" />
          </div>
          <Skeleton className="mt-6 h-14 w-full max-w-xl rounded-2xl" />
          <Skeleton className="mt-6 h-11 w-72 rounded-2xl" />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Skeleton className="aspect-[16/10] rounded-2xl lg:col-span-2" />
          <div className="glass rounded-2xl p-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 border-b border-border-subtle py-3 last:border-0">
                <Skeleton className="h-14 w-20 shrink-0 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-1/3 rounded" />
                  <Skeleton className="h-4 w-full rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12">
          <Skeleton className="mb-6 h-8 w-48 rounded-lg" />
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-20 rounded-2xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="aspect-[4/3] rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
