import { ButtonLink, Section } from "./ui";

export function FinalCta() {
  return (
    <Section name="final-cta" id="get-started" tone="subtle" aria-labelledby="final-cta-title">
      <div className="flex flex-col items-center gap-6 text-center">
        <h2 id="final-cta-title" className="max-w-[20ch] text-title text-ink">
          Bring your reports together, starting with one
        </h2>
        <p className="max-w-reading text-body-lg text-body">
          Sign in with your email. There’s no password to remember.
        </p>
        <ButtonLink href="/sign-in">Get started</ButtonLink>
      </div>
    </Section>
  );
}
