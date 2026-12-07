"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * Dropdown menus on Base UI (docs/design/brief.md §8). Menus float, so they
 * get the small float shadow (a light ring in dark mode) over a transparent
 * border that forced-colours mode still draws. Opens at 250ms, closes at
 * 150ms; reduced motion keeps only the fade.
 */

export const menuItemClass =
  "flex min-h-9 cursor-default items-center gap-3 rounded-[7px] px-3 text-base pointer-coarse:min-h-11 [&_svg]:size-4 text-ink outline-none select-none data-highlighted:bg-subtle";

export function DropdownMenu({
  trigger,
  triggerClassName,
  triggerLabel,
  align = "end",
  children,
}: {
  trigger: ReactNode;
  triggerClassName?: string;
  /** For an icon-only trigger. */
  triggerLabel?: string;
  align?: "start" | "end";
  children: ReactNode;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={triggerLabel} className={triggerClassName}>
        {trigger}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          className="z-50 outline-none"
          sideOffset={8}
          align={align}
        >
          <Menu.Popup
            className={cn(
              "min-w-56 origin-(--transform-origin) rounded-tile border border-transparent bg-canvas p-1 shadow-float-sm outline-none overscroll-contain",
              "transition-[opacity,scale] duration-250 ease-smooth data-ending-style:duration-150",
              "data-starting-style:opacity-0 data-ending-style:opacity-0",
              "motion-safe:data-starting-style:scale-[0.98] motion-safe:data-ending-style:scale-[0.98]",
            )}
          >
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function MenuLink({
  href,
  children,
  ...props
}: { href: string; children: ReactNode } & Omit<
  ComponentProps<typeof Menu.LinkItem>,
  "render" | "href"
>) {
  return (
    <Menu.LinkItem
      closeOnClick
      className={menuItemClass}
      render={<Link href={href} />}
      {...props}
    >
      {children}
    </Menu.LinkItem>
  );
}

export function MenuItem(props: ComponentProps<typeof Menu.Item>) {
  return <Menu.Item className={menuItemClass} {...props} />;
}

export function MenuSeparator() {
  return <Menu.Separator className="my-1 h-px bg-border" />;
}

export function MenuGroupLabel({ children }: { children: ReactNode }) {
  return (
    <Menu.GroupLabel className="px-3 pt-2 pb-1 text-label text-muted">
      {children}
    </Menu.GroupLabel>
  );
}

export { Menu };
