/** Ends a signed-out visitor's list (lib/public-site/list-lock.ts): how many there are, and the free account that shows them. */
export function ListLock({ total, noun, returnTo, className = "" }: { total: number; noun: "jobs" | "creators"; returnTo: string; className?: string }) {
  const signIn = `/sign-in?callbackUrl=${encodeURIComponent(returnTo)}`;
  return <div data-list-lock={noun} className={`mx-auto w-full max-w-[420px] rounded-[14px] border border-field-line bg-surface p-6 text-center ${className}`}>
    <p className="mb-1.5 text-[20px] font-bold">See all <span className="tabular-nums">{total}</span> {noun}</p>
    <p className="mb-5 text-[13px] text-warm-gray-600">You’re seeing the latest. A free account shows the rest.</p>
    <a href={signIn} className="primary-action flex min-h-11 items-center justify-center rounded-[8px] px-4 py-2 text-center text-[15px] font-bold">Create free account</a>
    <a href={signIn} className="mt-2 inline-flex min-h-10 items-center text-[13px] text-warm-gray-600 underline underline-offset-4 hover:text-warm-gray-900">I already have an account</a>
  </div>;
}
