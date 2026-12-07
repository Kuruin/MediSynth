"use client";

import { TextMorph } from "torph/react";

/*
 * Text that changes in place (Saving… → Save correction, Copy link → Link
 * copied, Processing → Processed) morphs letter by letter instead of jumping,
 * with torph. One duration and curve everywhere: Emil Kowalski's strong
 * ease-out, under 300ms. torph keeps the whole value readable to screen readers
 * and turns the motion off when the system asks for reduced motion.
 */
export function Morph({
  children,
  className,
}: {
  children: string | number;
  className?: string;
}) {
  return (
    <TextMorph duration={260} ease="cubic-bezier(0.23, 1, 0.32, 1)" className={className}>
      {children}
    </TextMorph>
  );
}
