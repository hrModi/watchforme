function Shimmer({ className }: { className: string }) {
  return (
    <div
      className={`animate-pulse rounded ${className}`}
      style={{ backgroundColor: 'var(--surface-2)' }}
    />
  )
}

export default function PricePageSkeleton() {
  return (
    <>
      {/* Back link */}
      <nav className="max-w-6xl mx-auto px-4 sm:px-6 pt-3 pb-0">
        <Shimmer className="h-3 w-24" />
      </nav>

      {/* Hero */}
      <div className="px-4 sm:px-6 py-6" style={{ borderBottom: '1px solid var(--border)', backgroundColor: 'var(--surface)' }}>
        <div className="max-w-6xl mx-auto">
          <Shimmer className="h-8 w-64 mb-2" />
          <Shimmer className="h-3 w-32 mb-4" />

          {/* Tabs */}
          <div className="flex gap-2 mb-5">
            <Shimmer className="h-8 w-20 rounded-lg" />
            <Shimmer className="h-8 w-20 rounded-lg" />
            <Shimmer className="h-8 w-20 rounded-lg" />
          </div>

          {/* Price */}
          <Shimmer className="h-14 w-44 mb-2" />
          <Shimmer className="h-3 w-36" />
        </div>
      </div>

      {/* Body */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-8">
        {/* Chart */}
        <Shimmer className="h-44 w-full rounded-xl" />

        {/* Nearby grid */}
        <div>
          <Shimmer className="h-4 w-32 mb-4" />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Shimmer key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
