"use client";

import Image from "next/image";
import { motion, useReducedMotion } from "motion/react";
import { heroEntrance } from "@/lib/motion";
import { ButtonLink, Devanagari, Eyebrow } from "./landing/ui";

export const Hero = () => {
  const reducedMotion = useReducedMotion() ?? false;
  const { container, item } = heroEntrance(reducedMotion);

  return (
    <section
      data-section="hero"
      aria-labelledby="hero-title"
      className="relative w-full overflow-hidden bg-surface px-5 pt-32 pb-16 sm:px-6 md:pt-40 md:pb-section lg:px-8"
    >
      <motion.div
        variants={container}
        initial="hidden"
        animate="visible"
        className="mx-auto flex w-full max-w-6xl flex-col items-center gap-12 lg:flex-row lg:gap-16"
      >
        <div className="flex w-full flex-col items-start lg:w-1/2">
          <motion.div variants={item}>
            <Eyebrow>For patients and the doctors they trust</Eyebrow>
          </motion.div>

          <motion.h1
            id="hero-title"
            variants={item}
            className="mt-4 font-heading text-4xl leading-[1.1] font-semibold tracking-tight text-balance text-ink sm:text-5xl lg:text-6xl"
          >
            Organize and understand your medical{" "}
            <span className="text-accent-text">journey</span>
          </motion.h1>

          <motion.p
            variants={item}
            className="mt-5 max-w-lg font-body text-base leading-relaxed text-pretty text-ink-body sm:text-lg"
          >
            Upload your lab reports and prescriptions. MediSynth reads them,
            puts every result on one timeline, and points out the values that
            need attention, so you and your doctor see the whole picture.
          </motion.p>

          <motion.p
            variants={item}
            className="mt-3 font-body text-base text-ink-muted"
          >
            Explained in English,{" "}
            <Devanagari lang="hi" className="text-ink">
              हिन्दी
            </Devanagari>{" "}
            and{" "}
            <Devanagari lang="mr" className="text-ink">
              मराठी
            </Devanagari>
            .
          </motion.p>

          <motion.div
            variants={item}
            className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row"
          >
            <ButtonLink href="/sign-in">Get started</ButtonLink>
            <ButtonLink href="#how-it-works" variant="secondary">
              See how it works
            </ButtonLink>
          </motion.div>
        </div>

        <motion.div
          variants={item}
          className="flex w-full items-center justify-center lg:w-1/2 lg:justify-end"
        >
          <Image
            src="/assets/hero.svg"
            alt=""
            priority
            width={934}
            height={504}
            className="pointer-events-none h-auto w-full object-contain select-none"
          />
        </motion.div>
      </motion.div>
    </section>
  );
};
