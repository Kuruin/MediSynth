"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import {
  IconCheck,
  IconMonitor,
  IconMoon,
  IconSun,
} from "@/components/ui/icons";
import { DropdownMenu, Menu, menuItemClass } from "@/components/ui/menu";
import { cn } from "@/lib/utils";

/*
 * Theme control: a small dropdown with Light, Dark and Match device, not a
 * sun/moon switch (redesign-existing-projects). next-themes stores the choice
 * and sets the class on <html> before paint, so there is no flash.
 */

const OPTIONS = [
  { value: "light", label: "Light", Icon: IconSun },
  { value: "dark", label: "Dark", Icon: IconMoon },
  { value: "system", label: "Match device", Icon: IconMonitor },
] as const;

const subscribe = () => () => {};

/** Radio items for the theme, to drop into any menu. */
export function ThemeOptions() {
  const { theme, setTheme } = useTheme();
  return (
    <Menu.RadioGroup value={theme ?? "system"} onValueChange={(v) => setTheme(String(v))}>
      {OPTIONS.map(({ value, label, Icon }) => (
        <Menu.RadioItem
          key={value}
          value={value}
          closeOnClick
          className={cn(menuItemClass, "pe-10")}
        >
          <Icon size={20} className="text-muted" />
          {label}
          <Menu.RadioItemIndicator className="ms-auto -me-7">
            <IconCheck size={20} />
          </Menu.RadioItemIndicator>
        </Menu.RadioItem>
      ))}
    </Menu.RadioGroup>
  );
}

export function ThemeMenu({ className }: { className?: string }) {
  const { theme } = useTheme();
  // The stored theme is only known in the browser.
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const current = OPTIONS.find((o) => o.value === (mounted ? theme : undefined));
  const Icon = current?.Icon ?? IconMonitor;
  return (
    <DropdownMenu
      triggerLabel={`Theme: ${current?.label ?? "Match device"}`}
      triggerClassName={cn(
        "inline-flex size-11 items-center justify-center rounded-control text-ink transition-colors duration-150 hover:bg-subtle data-popup-open:bg-subtle",
        className,
      )}
      trigger={<Icon size={20} />}
    >
      <ThemeOptions />
    </DropdownMenu>
  );
}
