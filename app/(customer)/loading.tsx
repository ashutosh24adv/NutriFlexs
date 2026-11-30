export default function CustomerLoading() {
  return (
    <div className="space-y-6 py-4 animate-pulse">
      <div className="h-36 rounded-3xl bg-[#F3F7EE] border border-[#E5E7E2]" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="h-52 rounded-3xl bg-white border border-[#E5E7E2]" />
        <div className="h-52 rounded-3xl bg-white border border-[#E5E7E2]" />
      </div>
    </div>
  );
}
