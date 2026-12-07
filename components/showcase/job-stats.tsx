import type { JobStats } from "@/lib/job-board/showcase";

/**
 * 30 days of interest in one listing (v3 "Job", after TrustMRR's revenue chart): views as bars, apply clicks as a line.
 * Server-rendered SVG with a text summary for screen readers; no script.
 */
export function JobStatsChart({ stats }: { stats: JobStats }) {
  const W = 640, H = 180, pad = { l: 28, r: 8, t: 10, b: 22 };
  const max = Math.max(4, ...stats.daily.map(d => Math.max(d.views, d.applies)));
  const step = (W - pad.l - pad.r) / stats.daily.length, bar = Math.max(4, step - 4);
  const y = (n: number) => pad.t + (H - pad.t - pad.b) * (1 - n / max);
  const line = stats.daily.map((d, i) => `${i ? "L" : "M"}${(pad.l + i * step + step / 2).toFixed(1)},${y(d.applies).toFixed(1)}`).join("");
  const label = (day: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
  const views30 = stats.daily.reduce((sum, d) => sum + d.views, 0), applies30 = stats.daily.reduce((sum, d) => sum + d.applies, 0);
  return <figure className="rounded-[14px] border border-field-line bg-surface p-4 sm:p-5">
    <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <span className="text-[15px] font-semibold">Last 30 days</span>
      <span className="flex gap-4 text-[13px] text-warm-gray-600">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-[3px] bg-[#FFB27A] dark:bg-[#8A5A3A]" />Views <span className="font-mono tabular-nums text-warm-gray-900">{views30}</span></span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-3 rounded bg-warm-gray-900" />Apply clicks <span className="font-mono tabular-nums text-warm-gray-900">{applies30}</span></span>
      </span>
    </figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${views30} views and ${applies30} apply clicks in the last 30 days`} className="h-auto w-full">
      {[0, 0.5, 1].map(f => <g key={f}>
        <line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} className="stroke-field-line" strokeDasharray={f ? "3 4" : undefined} />
        <text x={pad.l - 6} y={y(max * f) + 4} textAnchor="end" className="fill-warm-gray-500 font-mono text-[10px]">{Math.round(max * f)}</text>
      </g>)}
      {stats.daily.map((d, i) => d.views ? <rect key={d.day} x={pad.l + i * step + (step - bar) / 2} y={y(d.views)} width={bar} height={H - pad.b - y(d.views)} rx={2} className="fill-[#FFB27A] dark:fill-[#8A5A3A]"><title>{`${label(d.day)}: ${d.views} views, ${d.applies} apply clicks`}</title></rect> : null)}
      <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-warm-gray-900" />
      {[0, 14, 29].map(i => <text key={i} x={pad.l + i * step + step / 2} y={H - 6} textAnchor={i ? i === 29 ? "end" : "middle" : "start"} className="fill-warm-gray-500 font-mono text-[10px]">{label(stats.daily[i].day)}</text>)}
    </svg>
    <p className="mt-2 text-xs text-warm-gray-500">Views count visitors who allowed analytics; apply clicks are counted on our server.</p>
  </figure>;
}
