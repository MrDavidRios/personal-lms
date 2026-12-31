import { format } from "date-fns";
import { CalendarDays, ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { useState, type CSSProperties } from "react";
import { DayPicker, getDefaultClassNames } from "react-day-picker";
import "react-day-picker/style.css";
import { cn } from "cn";
import { Button } from "@/components/ui/Button";

const defaultClassNames = getDefaultClassNames();

type DatePickerProps = {
  id: string;
  value: Date | undefined;
  onChange: (date: Date) => void;
  placeholder?: string | undefined;
};

export function DatePicker({ id, value, onChange, placeholder = "Pick a date" }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [today] = useState(() => new Date());
  const [month, setMonth] = useState(() => value ?? today);
  const currentYear = today.getFullYear();
  const calendarStyle: CSSProperties & Record<`--${string}`, string> = {
    "--rdp-accent-color": "var(--primary)",
    "--rdp-accent-background-color": "var(--secondary)",
    "--rdp-selected-border": "2px solid var(--primary)",
  };

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) setMonth(value ?? new Date());
  }

  function chooseDate(date: Date) {
    onChange(date);
    setOpen(false);
  }

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          className={cn(
            // Same box as TimePicker: h-9, rounded-lg, border-input, bg-transparent,
            // 12px insets and a size-3.5 chevron on the right.
            "group/date h-9 w-full justify-start gap-2 rounded-lg border-input bg-transparent px-3 font-normal hover:bg-muted",
            !value && "text-muted-foreground",
          )}
        >
          <CalendarDays aria-hidden="true" className="text-muted-foreground" />
          <span className="truncate">{value ? format(value, "EEE, MMM d, yyyy") : placeholder}</span>
          <ChevronDown
            aria-hidden="true"
            className="ml-auto size-3.5 text-muted-foreground transition-transform duration-200 group-data-[state=open]/date:rotate-180"
          />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-80 max-w-[calc(100vw-1.5rem)] origin-(--radix-popover-content-transform-origin) rounded-xl border bg-popover text-popover-foreground shadow-lg outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 motion-reduce:animate-none"
        >
          <DayPicker
            mode="single"
            required
            selected={value}
            month={month}
            onMonthChange={setMonth}
            onSelect={chooseDate}
            captionLayout="label"
            navLayout="around"
            startMonth={new Date(currentYear - 10, 0)}
            endMonth={new Date(currentYear + 10, 11)}
            showOutsideDays={false}
            style={calendarStyle}
            classNames={{
              root: cn(
                defaultClassNames.root,
                "relative p-3 text-sm [--rdp-day-height:2.25rem] [--rdp-day-width:2.25rem] [--rdp-day_button-height:2rem] [--rdp-day_button-width:2rem] [--rdp-nav-height:2.25rem]",
              ),
              month_caption: cn(
                defaultClassNames.month_caption,
                "mb-1 flex h-9 items-center justify-center px-8 text-sm font-medium",
              ),
              caption_label: cn(defaultClassNames.caption_label, "text-sm font-medium"),
              chevron: cn(defaultClassNames.chevron, "size-3.5 fill-current text-muted-foreground"),
              button_previous: cn(
                defaultClassNames.button_previous,
                "size-8 rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              ),
              button_next: cn(
                defaultClassNames.button_next,
                "size-8 rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              ),
              weekday: cn(
                defaultClassNames.weekday,
                "size-9 p-0 text-xs font-normal text-muted-foreground opacity-100",
              ),
              day: cn(
                defaultClassNames.day,
                // react-day-picker's unlayered `.rdp-selected` sets `font-size: large` and
                // `font-weight: bold`; important utilities keep the number's size and weight
                // identical to unselected days (only the background changes).
                "group/day size-9 p-0 text-center text-sm! font-normal!",
              ),
              day_button: cn(
                defaultClassNames.day_button,
                "size-8 rounded-md border-0 text-sm font-normal transition-colors hover:bg-muted! focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 group-data-[today=true]/day:font-semibold group-data-[selected=true]/day:bg-primary! group-data-[selected=true]/day:text-primary-foreground!",
              ),
              outside: cn(defaultClassNames.outside, "text-muted-foreground opacity-50"),
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
