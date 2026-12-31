import { DropdownMenu } from "radix-ui";
import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type MenuPickerOption = {
  value: string;
  label: ReactNode;
  /** Optional leading glyph, e.g. the theme picker's Sun/Moon/Monitor. */
  icon?: ElementType<{ "aria-hidden"?: "true"; className?: string }>;
};

type Props = {
  trigger: ReactNode;
  options: readonly MenuPickerOption[];
  value: string;
  onValueChange: (value: string) => void;
  /** Section heading rendered above the options. */
  label?: ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
  sideOffset?: number;
  contentClassName?: string;
};

// Single-choice menu shared by the theme picker and the assignment topic picker,
// so both panels use the same radius, hover and checked styling.
export function MenuPicker({
  trigger,
  options,
  value,
  onValueChange,
  label,
  align = "center",
  side = "bottom",
  sideOffset = 4,
  contentClassName,
}: Props) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={8}
          className={cn(
            "z-50 max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto origin-(--radix-dropdown-menu-content-transform-origin) rounded-xl border bg-popover p-1 text-popover-foreground shadow-md duration-150 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 motion-reduce:animate-none",
            contentClassName ?? "w-44",
          )}
        >
          {label && (
            <DropdownMenu.Label className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
              {label}
            </DropdownMenu.Label>
          )}
          <DropdownMenu.RadioGroup value={value} onValueChange={onValueChange}>
            {options.map(({ value: optionValue, label: optionLabel, icon: Icon }) => (
              <DropdownMenu.RadioItem
                key={optionValue}
                value={optionValue}
                className="relative flex cursor-default items-center gap-2 rounded-lg px-2 py-2 text-sm whitespace-nowrap outline-none select-none focus:bg-accent focus:text-accent-foreground data-[state=checked]:bg-accent-soft data-[state=checked]:text-accent-foreground"
              >
                {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
                {optionLabel}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
