import { ButtonLink, Section } from "./ui";

export function FinalCta() {
  return (
    <Section
      name="final-cta"
      id="get-started"
      aria-labelledby="final-cta-title"
    >
      <div className="flex flex-col items-center rounded-panel bg-ink px-6 py-14 text-center sm:px-12 sm:py-20">
        <h2
          id="final-cta-title"
          className="max-w-2xl font-heading text-3xl font-semibold tracking-tight text-balance text-white sm:text-4xl"
        >
          Bring your reports together
        </h2>
        <p className="mt-4 max-w-xl font-body text-base leading-relaxed text-neutral-300 sm:text-lg">
          Sign in with your email. No password to remember.
        </p>
        <ButtonLink
          href="/sign-in"
          className="mt-8 bg-surface text-ink hover:bg-surface-soft"
        >
          Get started
        </ButtonLink>
      </div>
    </Section>
  );
}
