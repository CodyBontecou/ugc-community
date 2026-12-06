import { Plus } from "lucide-react";

const questions = [
  { question: "Is the job board free?", answer: "Yes. Creators can browse for free, and brands can submit jobs for free during launch. Every submitted listing is reviewed before publication." },
  { question: "Who posts the jobs?", answer: "Brands and agencies submit them to ugc.community. Every submission must state compensation, deliverables, eligibility, usage rights, and a closing date, and is reviewed before it is published." },
  { question: "Are all opportunities paid?", answer: "Compensation labels distinguish guaranteed cash, base plus variable pay, performance-only pay, affiliate work, and gifted or unpaid opportunities." },
  { question: "How do you keep listings current?", answer: "Listings disappear after their closing date, and we close any listing we learn is no longer hiring." },
  { question: "How can I report an expired or incorrect job?", answer: "Email cody@isolated.tech with the listing link. We can correct or close the listing after review." },
];

export function FAQ() {
  return (
    <section id="faq" className="relative z-[1] mx-auto flex max-w-[1200px] scroll-mt-20 flex-wrap gap-10 px-4 pb-20 pt-6 sm:px-6 sm:pb-[88px]">
      <h2 className="flex-[1_1_280px] text-[32px]">A few things to know</h2>
      <div className="min-w-0 flex-[999_1_560px] border-t border-field-line">
        {questions.map((item, index) => (
          <details key={item.question} name="faq" open={index === 0} className="group border-b border-field-line py-[18px]">
            <summary className="flex min-h-6 cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-warm-gray-900 [&::-webkit-details-marker]:hidden">
              {item.question}
              <Plus size={16} aria-hidden="true" className="shrink-0 text-warm-gray-500 transition-transform group-open:rotate-45" />
            </summary>
            <p className="mt-3 max-w-[620px] text-[15px] leading-[1.6] text-warm-gray-600">{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
