import { Skeleton } from '@/components/common/Skeleton';

export default function ArticleLoading() {
  return (
    <div className="relative min-h-screen overflow-hidden text-foreground">
      <div className="mx-auto max-w-5xl px-4 pt-8 md:pt-10">
        <Skeleton className="h-4 w-64 rounded-lg" />
      </div>
      <div className="mx-auto max-w-5xl px-4 py-8 md:py-12">
        <div className="mb-4 flex gap-2">
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-6 w-28 rounded-full" />
        </div>
        <Skeleton className="mb-4 h-10 w-full rounded-xl md:h-14" />
        <Skeleton className="mb-8 h-6 w-4/5 rounded-lg" />
        <div className="mb-8 flex items-center justify-between border-b border-border pb-6">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-24 rounded" />
              <Skeleton className="h-3 w-20 rounded" />
            </div>
          </div>
          <Skeleton className="h-9 w-32 rounded-xl" />
        </div>
        <Skeleton className="mb-8 aspect-[16/6] rounded-2xl" />
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-5 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}
