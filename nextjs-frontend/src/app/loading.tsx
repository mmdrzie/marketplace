export default function RootLoading() {
  return (
    <div role="status" aria-label="در حال بارگذاری" className="mx-auto w-full max-w-7xl px-4 py-10">
      <span className="sr-only">در حال بارگذاری...</span>
      <div className="mb-10 flex items-center justify-between gap-4">
        <div className="animate-shimmer h-10 w-40 rounded-xl" />
        <div className="flex gap-3">
          <div className="animate-shimmer h-10 w-24 rounded-xl" />
          <div className="animate-shimmer h-10 w-24 rounded-xl" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="animate-shimmer h-64 rounded-2xl md:col-span-2" />
        <div className="animate-shimmer h-64 rounded-2xl" />
      </div>
      <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="animate-shimmer h-32 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
