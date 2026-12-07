import { FAQ } from "../components/faq";
import { Footer } from "../components/footer";
import { Hero } from "../components/hero";
import { NavBar } from "../components/navbar";
import { Features } from "../components/landing/features";
import { FinalCta } from "../components/landing/final-cta";
import { ForDoctors } from "../components/landing/for-doctors";
import { HowItWorks } from "../components/landing/how-it-works";
import { Privacy } from "../components/landing/privacy";
import { Problem } from "../components/landing/problem";

/** The landing page, in the ten-section order of ADR 0009. */
export default function Home() {
  return (
    <>
      <NavBar />
      <main id="main">
        <Hero />
        <Problem />
        <HowItWorks />
        <Features />
        <ForDoctors />
        <Privacy />
        <FAQ />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
