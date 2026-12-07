import { FormPage } from "@/components/showcase/form-page";

/** Sign-in and sign-up: the no-rails frame, the form centered. */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <FormPage>
      <main className="flex flex-col items-center justify-center gap-6 px-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-6 sm:gap-8 sm:pt-10">
        {children}
      </main>
    </FormPage>
  );
}
