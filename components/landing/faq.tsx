import { Plus } from "lucide-react";

const questions = [
  { question: "Is the job board free?", answer: "Yes. Creators can browse for free, and brands can submit jobs for free during launch. Every submitted listing is reviewed before publication." },
  { question: "What is an external opportunity?", answer: "A hiring opportunity collected from a public source. The listing includes its source and sends you to the original application destination. It is not a job posted directly to ugc.community by that employer." },
  { question: "What does Posted directly mean?", answer: "The listing was submitted to ugc.community and manually reviewed. Direct submissions require compensation, deliverables, eligibility, usage rights, and a closing date." },
  { question: "Are all opportunities paid?", answer: "Compensation labels distinguish guaranteed cash, base plus variable pay, performance-only pay, affiliate work, and gifted or unpaid opportunities. Missing terms in external sources are marked as not stated." },
  { question: "How do you keep listings current?", answer: "Listings disappear after their closing date. External opportunities also expire from the feed seven days after the last manual freshness review unless checked again. A scrape date alone does not confirm that applications are still open." },
  { question: "How can I report an expired or incorrect job?", answer: "Email cody@isolated.tech with the listing or source link. We can correct or close the listing after review." },
];

export function FAQ() {
  return (
    <section id="faq" className="relative z-[1] scroll-mt-28 py-16 sm:py-24">
      <div className="container max-w-6xl">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-14">
          <div>
            <span className="mb-4 inline-block rounded-full bg-butter-soft px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-amber-deep">FAQ</span>
            <h2 className="text-[clamp(2.4rem,5vw,3.4rem)] leading-none">A few things <em className="gradient-text">to know.</em></h2>
          </div>
          <div className="border-b border-peach-300/60">
            {questions.map((item, index) => (
              <details key={item.question} name="faq" open={index === 0} className="group border-t border-peach-300/60 py-5">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-semibold text-warm-gray-900 [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <Plus size={18} aria-hidden="true" className="shrink-0 text-clay transition-transform group-open:rotate-45" />
                </summary>
                <p className="mt-2 max-w-2xl leading-relaxed text-warm-gray-600">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
