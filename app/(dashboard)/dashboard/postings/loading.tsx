const bar = "rounded-[6px] bg-peach-100 motion-safe:animate-pulse";
export default function Loading() {
  return <div role="status" aria-busy="true" aria-label="Loading your posting analytics">
    <div className={`${bar} mb-2.5 h-9 w-72 max-w-full`} />
    <div className={`${bar} mb-6 h-4 w-96 max-w-full`} />
    <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
      {[0, 1, 2, 3].map(i => <div key={i} className="rounded-[12px] border border-field-line bg-surface px-5 py-[18px]"><div className={`${bar} h-3 w-3/4`} /><div className={`${bar} mt-2.5 h-7 w-1/2`} /></div>)}
    </div>
    <div className="rounded-[12px] border border-field-line bg-surface p-[22px]"><div className={`${bar} h-[200px]`} /></div>
  </div>;
}
