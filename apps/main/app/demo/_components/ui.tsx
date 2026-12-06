import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Patient, Status } from "../_lib/corpus";

export const Card = ({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) => (
  <div className={cn("rounded-2xl border border-zinc-200 bg-white p-6", className)}>
    {children}
  </div>
);

export const Eyebrow = ({ children }: { children: ReactNode }) => (
  <p className={cn("mb-3 font-secondary text-sm text-[#F17463]")}>{children}</p>
);

export const PageHead = ({
  eyebrow,
  title,
  right,
}: {
  eyebrow: string;
  title: ReactNode;
  right?: ReactNode;
}) => (
  <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-4")}>
    <div>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className={cn("text-3xl font-medium tracking-tight")}>{title}</h2>
    </div>
    {right}
  </div>
);

export const PatientLine = ({ p }: { p: Patient }) => (
  <div className={cn("flex items-center gap-4")}>
    <div
      className={cn(
        "grid h-12 w-12 place-items-center rounded-full bg-[#FDECE9] text-lg font-semibold text-[#F17463]",
      )}
    >
      {p.name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)}
    </div>
    <div>
      <div className={cn("text-lg font-semibold")}>{p.name}</div>
      <div className={cn("font-secondary text-sm text-zinc-500")}>
        {p.age} yrs · {p.sex === "F" ? "Female" : "Male"} · synthetic patient
      </div>
    </div>
  </div>
);

export const StatusBadge = ({ status }: { status: Status }) => (
  <span
    className={cn(
      "inline-block rounded-full px-2 py-0.5 text-[11px] font-bold tracking-wide",
      status === "high" && "bg-[#FDECE9] text-orange-700",
      status === "low" && "bg-blue-50 text-blue-600",
      status === "normal" && "bg-green-50 text-green-700",
    )}
  >
    {status === "high" ? "↑ HIGH" : status === "low" ? "↓ LOW" : "NORMAL"}
  </span>
);

export const Pill = ({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    onClick={onClick}
    className={cn(
      "cursor-pointer rounded-full border px-3.5 py-1.5 font-secondary text-[13px] transition-colors duration-150",
      active
        ? "border-charcoal-900 bg-charcoal-900 text-white"
        : "border-zinc-200 bg-white hover:bg-neutral-100",
    )}
  >
    {children}
  </button>
);

export const buttonDark =
  "rounded-xl bg-charcoal-900 px-6 py-2.5 text-base font-medium text-white shadow-sm transition-all duration-150 active:scale-[0.96] cursor-pointer";
export const buttonLight =
  "rounded-xl border border-zinc-200 bg-white px-6 py-2.5 text-base font-medium text-black transition-all duration-150 hover:border-transparent hover:bg-[#eaedf1] active:scale-[0.96] cursor-pointer";
