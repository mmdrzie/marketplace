export default function PublicLoading() {
  return (
    <div role="status" aria-label="در حال بارگذاری" className="mx-auto w-full max-w-7xl px-4 py-16">
      <span className="sr-only">در حال بارگذاری...</span>
      <div className="flex flex-col items-center">
        <div className="animate-shimmer mb-6 h-6 w-48 rounded-full" />
        <div className="animate-shimmer mb-4 h-12 w-2/3 max-w-xl rounded-xl" />
        <div className="animate-shimmer mb-3 h-5 w-1/2 max-w-lg rounded-lg" />
        <div className="mt-10 flex gap-4">
          <div className="animate-shimmer h-12 w-40 rounded-xl" />
          <div className="animate-shimmer h-12 w-40 rounded-xl" />
        </div>
      </div>
      <div className="mt-16 grid grid-cols-2 gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="animate-shimmer h-24 rounded-2xl" />
        ))}
      </div>
      <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="animate-shimmer aspect-[4/5] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
