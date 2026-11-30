export default function MarketingLoading() {
  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse">
      <div className="space-y-3">
        <div className="h-5 w-40 rounded-full bg-[#EAF4E3]" />
        <div className="h-9 w-72 sm:w-96 rounded-2xl bg-slate-200/80" />
        <div className="h-4 w-64 sm:w-[460px] rounded-lg bg-slate-100" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-2">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-64 rounded-3xl bg-white border border-nutri-border p-5 space-y-3"
          >
            <div className="h-32 rounded-2xl bg-[#EAF4E3]/60" />
            <div className="h-4 w-2/3 rounded bg-slate-200/80" />
            <div className="h-3 w-full rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
