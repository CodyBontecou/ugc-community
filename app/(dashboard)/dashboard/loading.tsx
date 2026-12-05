const bar = "rounded-[6px] bg-peach-100 motion-safe:animate-pulse";
export default function Loading() {
  return <div role="status" aria-busy="true" aria-label="Loading your dashboard">
    <div className={`${bar} mb-2.5 h-9 w-56`} />
    <div className={`${bar} mb-8 h-4 w-80 max-w-full`} />
    <div className="rounded-[12px] border border-field-line bg-surface p-7">
      <div className={`${bar} mb-3 h-[18px] w-1/2`} />
      <div className={`${bar} mb-6 h-3 w-4/5`} />
      {[0, 1, 2].map(row => <div key={row} className={`${bar} mb-2.5 h-11 last:mb-0`} />)}
    </div>
  </div>;
}
