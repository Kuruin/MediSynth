import type { ReactNode } from "react";
import {
  IconAlert,
  IconArrowDownCircle,
  IconArrowUpCircle,
  IconCheckCircle,
  IconInfo,
  type IconProps,
} from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/*
 * Status tag (docs/design/brief.md §8): 6px radius, a 15px label, a 16px
 * icon and the words written out, in status-colour text on the status
 * background. Status is never colour alone: the icon and words carry it.
 */
export type Tone = "above" | "below" | "normal" | "flagged" | "info" | "neutral";

const TONES: Record<Tone, { className: string; Icon: (p: IconProps) => ReactNode }> = {
  above: { className: "bg-danger-bg text-danger", Icon: IconArrowUpCircle },
  below: { className: "bg-info-bg text-info", Icon: IconArrowDownCircle },
  normal: { className: "bg-success-bg text-success", Icon: IconCheckCircle },
  flagged: { className: "bg-warning-bg text-warning", Icon: IconAlert },
  info: { className: "bg-info-bg text-info", Icon: IconInfo },
  neutral: { className: "bg-subtle text-body", Icon: IconInfo },
};

export function StatusTag({
  tone,
  icon,
  children,
  className,
}: {
  tone: Tone;
  /** Replaces the tone's icon (e.g. a spinner while processing); `null` hides it. */
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const { className: look, Icon } = TONES[tone];
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1.5 rounded-tag px-2 py-1 text-label font-medium whitespace-nowrap",
        look,
        className,
      )}
    >
      {icon === undefined ? <Icon size={16} /> : icon}
      {children}
    </span>
  );
}
