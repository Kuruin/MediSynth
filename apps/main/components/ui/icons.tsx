import type { SVGProps } from "react";
import { cn } from "@/lib/utils";

/*
 * The MediSynth icon set (docs/design/brief.md §6). One style: a 24px grid,
 * 1.75px stroke at every rendered size (non-scaling-stroke), round caps,
 * currentColor. Outline by default; pass `filled` for the active state.
 * Decorative by default (aria-hidden). Pass `label` when the icon carries
 * meaning on its own.
 */

export type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: 16 | 20 | 24;
  filled?: boolean;
  label?: string;
};

function makeIcon(
  name: string,
  outline: React.ReactNode,
  fill?: React.ReactNode,
  options: { directional?: boolean } = {},
) {
  function Icon({
    size = 20,
    filled = false,
    label,
    className,
    ...props
  }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        role={label ? "img" : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
        focusable="false"
        className={cn(
          "shrink-0 [stroke-width:var(--icon-stroke,1.5px)] [&_*]:[vector-effect:non-scaling-stroke]",
          options.directional && "rtl:-scale-x-100",
          className,
        )}
        {...props}
      >
        {filled && fill ? fill : outline}
      </svg>
    );
  }
  Icon.displayName = `Icon${name}`;
  return Icon;
}

const solid = { fill: "currentColor" } as const;

export const IconUpload = makeIcon(
  "Upload",
  <>
    <path d="M12 15V4" />
    <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </>,
  <>
    <path d="M12 15V4" />
    <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" {...solid} />
  </>,
);

export const IconReport = makeIcon(
  "Report",
  <>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
    <path d="M9 13h6M9 17h4" />
  </>,
  <>
    <path
      d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"
      {...solid}
    />
    <path d="M9 13h6M9 17h4" stroke="var(--canvas)" />
  </>,
);

export const IconTimeline = makeIcon(
  "Timeline",
  <>
    <path d="M3 17l5-5 4 3 8-8" />
    <path d="M15 7h5v5" />
  </>,
);

export const IconShare = makeIcon(
  "Share",
  <>
    <circle cx="17" cy="5.5" r="2.5" />
    <circle cx="7" cy="12" r="2.5" />
    <circle cx="17" cy="18.5" r="2.5" />
    <path d="m9.2 10.7 5.6-3.9M9.2 13.3l5.6 3.9" />
  </>,
  <>
    <circle cx="17" cy="5.5" r="2.5" {...solid} />
    <circle cx="7" cy="12" r="2.5" {...solid} />
    <circle cx="17" cy="18.5" r="2.5" {...solid} />
    <path d="m9.2 10.7 5.6-3.9M9.2 13.3l5.6 3.9" />
  </>,
);

export const IconEmergency = makeIcon(
  "Emergency",
  <>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </>,
  <>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" {...solid} />
    <path d="M12 8v8M8 12h8" stroke="var(--canvas)" />
  </>,
);

export const IconQr = makeIcon(
  "Qr",
  <>
    <rect x="4" y="4" width="6" height="6" rx="1" />
    <rect x="14" y="4" width="6" height="6" rx="1" />
    <rect x="4" y="14" width="6" height="6" rx="1" />
    <path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18v2M20 14v2" />
  </>,
);

export const IconUser = makeIcon(
  "User",
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
  </>,
);

export const IconUsers = makeIcon(
  "Users",
  <>
    <circle cx="9" cy="8.5" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <path d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 14.3a6.5 6.5 0 0 1 3.5 5.7" />
  </>,
);

export const IconShield = makeIcon(
  "Shield",
  <>
    <path d="M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6z" />
    <path d="m9 12 2 2 4-4" />
  </>,
);

export const IconLock = makeIcon(
  "Lock",
  <>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </>,
);

export const IconEye = makeIcon(
  "Eye",
  <>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </>,
);

export const IconMapPin = makeIcon(
  "MapPin",
  <>
    <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </>,
);

export const IconCheckCircle = makeIcon(
  "CheckCircle",
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="m8.5 12 2.5 2.5 4.5-5" />
  </>,
);

export const IconArrowUpCircle = makeIcon(
  "ArrowUpCircle",
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 16V8M8.5 11.5 12 8l3.5 3.5" />
  </>,
);

export const IconArrowDownCircle = makeIcon(
  "ArrowDownCircle",
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 8v8M8.5 12.5 12 16l3.5-3.5" />
  </>,
);

export const IconAlert = makeIcon(
  "Alert",
  <>
    <path d="M10.3 4.2 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
    <path d="M12 9.5v4M12 17h.01" />
  </>,
);

export const IconCopy = makeIcon(
  "Copy",
  <>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
  </>,
);

export const IconPhone = makeIcon(
  "Phone",
  <path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z" />,
);

export const IconInfo = makeIcon(
  "Info",
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5M12 8h.01" />
  </>,
);

export const IconChevronLeft = makeIcon(
  "ChevronLeft",
  <path d="m14.5 6-6 6 6 6" />,
  undefined,
  { directional: true },
);

export const IconChevronRight = makeIcon(
  "ChevronRight",
  <path d="m9.5 6 6 6-6 6" />,
  undefined,
  { directional: true },
);

export const IconChevronDown = makeIcon(
  "ChevronDown",
  <path d="m6 9.5 6 6 6-6" />,
);

export const IconArrowRight = makeIcon(
  "ArrowRight",
  <path d="M5 12h14M13 6l6 6-6 6" />,
  undefined,
  { directional: true },
);

export const IconPlus = makeIcon("Plus", <path d="M12 5v14M5 12h14" />);

export const IconMinus = makeIcon("Minus", <path d="M5 12h14" />);

export const IconClose = makeIcon("Close", <path d="M6 6l12 12M18 6 6 18" />);

export const IconMenu = makeIcon("Menu", <path d="M4 7h16M4 12h16M4 17h16" />);

export const IconCamera = makeIcon(
  "Camera",
  <>
    <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2.5h6L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
    <circle cx="12" cy="13" r="3.5" />
  </>,
);

export const IconDownload = makeIcon(
  "Download",
  <>
    <path d="M12 4v11" />
    <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </>,
);

export const IconTrash = makeIcon(
  "Trash",
  <>
    <path d="M4 7h16M9.5 7V4.5h5V7" />
    <path d="M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7" />
  </>,
);

export const IconExternal = makeIcon(
  "External",
  <>
    <path d="M14 4h6v6M20 4l-9 9" />
    <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
  </>,
  undefined,
  { directional: true },
);

export const IconSun = makeIcon(
  "Sun",
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
  </>,
);

export const IconMoon = makeIcon(
  "Moon",
  <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
);

export const IconMonitor = makeIcon(
  "Monitor",
  <>
    <rect x="3" y="4.5" width="18" height="12" rx="2" />
    <path d="M8.5 20h7M12 16.5V20" />
  </>,
);

export const IconCheck = makeIcon("Check", <path d="m5 12.5 4.5 4.5L19 7.5" />);

export const IconSpinner = makeIcon(
  "Spinner",
  <>
    <circle cx="12" cy="12" r="8.5" opacity="0.25" />
    <path d="M20.5 12A8.5 8.5 0 0 0 12 3.5" />
  </>,
);
