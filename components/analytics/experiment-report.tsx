import type { ExperimentReport, MetricResult } from "@/lib/experiments/report";

const panel = "rounded-2xl border border-warm-gray-200 bg-surface p-4 sm:p-6";
const number = (value: number) => new Intl.NumberFormat("en-US").format(value);
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const points = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)} pts`;

const VERDICT: Record<MetricResult["verdict"], { label: string; className: string }> = {
  "not-enough-data": { label: "Not enough data yet", className: "bg-warm-gray-100 text-warm-gray-700" },
  "variant-likely-better": { label: "Variant likely better", className: "bg-success-soft text-success" },
  "control-likely-better": { label: "Current likely better", className: "bg-error-soft text-error" },
  "no-clear-difference": { label: "No clear difference", className: "bg-peach-100 text-warm-gray-700" },
};

export function ExperimentReportView({ report }: { report: ExperimentReport }) {
  const { control, variant } = report.arms;
  const totalSessions = control.sessions + variant.sessions;
  const progress = Math.min(1, Math.min(control.sessions, variant.sessions) / report.minimumSessions);
  const started = new Date(report.startedAt).toLocaleDateString("en-US", { dateStyle: "medium" });
  const planned = new Date(report.plannedEnd).toLocaleDateString("en-US", { dateStyle: "medium" });
  return <div className="space-y-8">
    <header>
      <h2 className="text-3xl font-semibold">{report.title}</h2>
      <p className="mt-2 max-w-3xl text-sm text-warm-gray-600">{report.description} Only visitors analytics may measure are assigned, half to each arm, and they keep it on later visits. Everyone else sees control. Only sessions that viewed <code>{report.exposurePath}</code> count.</p>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div><dt className="inline text-warm-gray-500">Experiment </dt><dd className="inline font-medium">{report.key}</dd></div>
        <div><dt className="inline text-warm-gray-500">Status </dt><dd className="inline font-medium">{report.status}</dd></div>
        <div><dt className="inline text-warm-gray-500">Since </dt><dd className="inline font-medium">{started}</dd></div>
        <div><dt className="inline text-warm-gray-500">Decide on </dt><dd className="inline font-medium">{planned}</dd></div>
        <div><dt className="inline text-warm-gray-500">Rule says </dt><dd className="inline font-medium">{report.recommendation.action}</dd></div>
      </dl>
      <p className="mt-2 text-sm text-warm-gray-600">{report.recommendation.reason} isobot acts on this rule (docs/experiments.md).</p>
      <p className="mt-3 text-sm text-warm-gray-600">Preview either arm without being counted: <a className="underline underline-offset-4" href="/?exp=variant">{report.labels.variant}</a> · <a className="underline underline-offset-4" href="/?exp=control">{report.labels.control}</a> · <a className="underline underline-offset-4" href="/?exp=off">end preview</a></p>
    </header>

    <section className={panel} aria-labelledby="sample-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 id="sample-heading" className="text-xl font-semibold">Sample</h3><p className="text-xs text-warm-gray-500">{number(totalSessions)} sessions so far</p></div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {([[`${report.labels.control} · control`, control], [`${report.labels.variant} · variant`, variant]] as const).map(([label, arm]) => <div key={label} className="rounded-xl border border-warm-gray-200 p-4">
          <p className="text-sm text-warm-gray-600">{label}</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{number(arm.sessions)}</p>
          <p className="mt-1 text-xs text-warm-gray-500">sessions · {arm.sessions ? (arm.pageviews / arm.sessions).toFixed(1) : "0"} pages and {arm.sessions ? Math.round(arm.seconds / arm.sessions) : 0}s focused per session</p>
        </div>)}
      </div>
      <div className="mt-5">
        <div className="flex justify-between text-xs text-warm-gray-600"><span>Toward the minimum for a verdict</span><span className="tabular-nums">{Math.round(progress * 100)}% of {report.minimumSessions} per arm</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-warm-gray-100" role="img" aria-label={`${Math.round(progress * 100)}% of the minimum sample`}><div className="h-full rounded-full bg-ink" style={{ width: `${progress * 100}%` }} /></div>
      </div>
    </section>

    <section className={panel} aria-labelledby="metrics-heading">
      <h3 id="metrics-heading" className="text-xl font-semibold">Results by session</h3>
      <p className="mt-2 max-w-3xl text-sm text-warm-gray-600">Share of sessions that did each thing. &ldquo;Chance variant is better&rdquo; is the probability that the variant&rsquo;s true rate is higher. A verdict needs at least {report.minimumSessions} sessions per arm and 10 sessions with the action, and a chance of 95% or more either way. The row marked &ldquo;decides&rdquo; is the one the experiment is judged on.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-xs text-warm-gray-500"><tr>
            <th scope="col" className="p-2 font-medium">Action</th><th scope="col" className="p-2 font-medium">Control</th><th scope="col" className="p-2 font-medium">Variant</th>
            <th scope="col" className="p-2 font-medium">Difference (95% range)</th><th scope="col" className="p-2 font-medium">Chance variant is better</th><th scope="col" className="p-2 font-medium">Verdict</th>
          </tr></thead>
          <tbody>{report.metrics.map(metric => <tr key={metric.key} className="border-t border-warm-gray-100 align-top">
            <th scope="row" className="p-2 font-medium">{metric.label}{metric.primary && <span className="ml-2 rounded-full border border-warm-gray-300 px-2 py-0.5 text-[11px] font-medium text-warm-gray-700">decides</span>}<span className="block text-xs font-normal text-warm-gray-500">{metric.description}</span></th>
            <td className="p-2 tabular-nums">{percent(metric.control.rate)}<span className="block text-xs text-warm-gray-500">{number(metric.control.count)} of {number(control.sessions)}</span></td>
            <td className="p-2 tabular-nums">{percent(metric.variant.rate)}<span className="block text-xs text-warm-gray-500">{number(metric.variant.count)} of {number(variant.sessions)}</span></td>
            <td className="p-2 tabular-nums">{metric.difference ? <>{points(metric.difference.mid)}<span className="block text-xs text-warm-gray-500">{points(metric.difference.low)} to {points(metric.difference.high)}</span></> : "—"}</td>
            <td className="p-2 tabular-nums">{metric.probabilityVariantBetter === null ? "—" : percent(metric.probabilityVariantBetter)}</td>
            <td className="p-2"><span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${VERDICT[metric.verdict].className}`}>{VERDICT[metric.verdict].label}</span></td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>

    <section className={panel}>
      <h3 className="text-xl font-semibold">Reading these results</h3>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-warm-gray-600">
        <li>Results cover only visitors who allow analytics, so they may not represent everyone.</li>
        <li>The unit is a 30-minute anonymous session. One visitor keeps their arm across sessions, so their sessions are related and the chances shown are a little optimistic. Prefer differences that hold up over several weeks.</li>
        <li>Engagement, scrolling and form starts fill up first. Apply clicks, applications and job submissions are rarer and will take much longer to say anything.</li>
        <li>Before deciding, check several actions together, and look for a difference that matters in size, not just a high chance.</li>
      </ul>
    </section>
  </div>;
}
