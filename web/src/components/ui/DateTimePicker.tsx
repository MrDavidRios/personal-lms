import { addDays, format, isValid, parse } from "date-fns";
import { CalendarDays, ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { useMemo, useState, type CSSProperties } from "react";
import { DayPicker, getDefaultClassNames } from "react-day-picker";
import "react-day-picker/style.css";
import { cn } from "cn";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

const INPUT_FORMAT = "yyyy-MM-dd'T'HH:mm";
const DATE_FORMATS = ["MM/dd/yyyy", "M/d/yyyy", "yyyy-MM-dd"];
const PRESETS = [
  { label: "Today", offset: 0 },
  { label: "Tomorrow", offset: 1 },
  { label: "Next week", offset: 7 },
];
const defaultClassNames = getDefaultClassNames();

function parseDate(value: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return isValid(date) ? date : undefined;
}

function parseDateText(value: string): Date | undefined {
  const input = value.trim();
  if (!input) return undefined;

  for (const dateFormat of DATE_FORMATS) {
    const date = parse(input, dateFormat, new Date());
    if (isValid(date)) return date;
  }
  return undefined;
}

function formatTime(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  return format(new Date(2000, 0, 1, hours, minutes), "h:mm a");
}

type DateTimePickerProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  defaultTime?: string;
  placeholder?: string;
};

export function DateTimePicker({
  id,
  value,
  onChange,
  defaultTime = "09:00",
  placeholder = "Pick a date & time",
}: DateTimePickerProps) {
  const selectedDate = parseDate(value);
  const [open, setOpen] = useState(false);
  const [today] = useState(() => new Date());
  const [month, setMonth] = useState(() => selectedDate ?? today);
  const [preferredTime, setPreferredTime] = useState(defaultTime);
  const [dateText, setDateText] = useState(selectedDate ? format(selectedDate, "MM/dd/yyyy") : "");
  const [dateError, setDateError] = useState(false);
  const selectedTime = selectedDate ? format(selectedDate, "HH:mm") : preferredTime;
  const currentYear = today.getFullYear();

  const timeOptions = useMemo(() => {
    const options = Array.from({ length: 48 }, (_, index) => {
      const hours = Math.floor(index / 2);
      const minutes = index % 2 === 0 ? "00" : "30";
      return `${String(hours).padStart(2, "0")}:${minutes}`;
    });
    if (!options.includes(selectedTime)) options.push(selectedTime);
    return options.sort();
  }, [selectedTime]);

  function applyDate(date: Date, time = selectedTime) {
    const [hours, minutes] = time.split(":").map(Number);
    const next = new Date(date);
    next.setHours(hours, minutes, 0, 0);
    onChange(format(next, INPUT_FORMAT));
    setDateText(format(next, "MM/dd/yyyy"));
    setMonth(next);
    setDateError(false);
  }

  function chooseDate(date: Date) {
    applyDate(date);
    setOpen(false);
  }

  function commitDateText() {
    if (!dateText.trim()) {
      onChange("");
      setDateError(false);
      return;
    }

    const date = parseDateText(dateText);
    if (!date) {
      setDateError(true);
      return;
    }
    applyDate(date);
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      setMonth(selectedDate ?? new Date());
      setDateText(selectedDate ? format(selectedDate, "MM/dd/yyyy") : "");
      setDateError(false);
    } else {
      setDateError(false);
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          className={cn("h-9 w-full justify-start px-3 font-normal", !selectedDate && "text-muted-foreground")}
        >
          <CalendarDays aria-hidden="true" className="text-muted-foreground" />
          <span className="truncate">
            {selectedDate ? format(selectedDate, "EEE, MMM d, yyyy '·' h:mm a") : placeholder}
          </span>
          <ChevronDown aria-hidden="true" className="ml-auto size-3.5 text-muted-foreground" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-80 max-w-[calc(100vw-1.5rem)] origin-(--radix-popover-content-transform-origin) rounded-xl border bg-popover text-popover-foreground shadow-lg outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 motion-reduce:animate-none"
        >
          <div className="grid grid-cols-3 gap-1.5 border-b p-3">
            {PRESETS.map((preset) => (
              <Button
                key={preset.label}
                type="button"
                variant="secondary"
                size="sm"
                className="px-2 text-xs"
                onClick={() => chooseDate(addDays(new Date(), preset.offset))}
              >
                {preset.label}
              </Button>
            ))}
          </div>

          <DayPicker
            mode="single"
            required
            selected={selectedDate}
            month={month}
            onMonthChange={setMonth}
            onSelect={chooseDate}
            captionLayout="dropdown"
            navLayout="around"
            startMonth={new Date(currentYear - 10, 0)}
            endMonth={new Date(currentYear + 10, 11)}
            showOutsideDays={false}
            style={
              {
                "--rdp-accent-color": "var(--primary)",
                "--rdp-accent-background-color": "var(--secondary)",
                "--rdp-selected-border": "2px solid var(--primary)",
              } as CSSProperties
            }
            classNames={{
              root: cn(
                defaultClassNames.root,
                "relative p-3 text-sm [--rdp-day-height:2.25rem] [--rdp-day-width:2.25rem] [--rdp-day_button-height:2rem] [--rdp-day_button-width:2rem] [--rdp-nav-height:2.25rem]",
              ),
              month_caption: cn(
                defaultClassNames.month_caption,
                "mb-1 flex h-9 items-center justify-center px-8 text-sm font-medium",
              ),
              caption_label: cn(defaultClassNames.caption_label, "gap-1 text-sm font-medium"),
              dropdowns: cn(defaultClassNames.dropdowns, "gap-2"),
              dropdown_root: cn(defaultClassNames.dropdown_root, "rounded-md text-sm font-medium hover:bg-muted"),
              dropdown: cn(defaultClassNames.dropdown, "cursor-pointer"),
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
              day: cn(defaultClassNames.day, "group/day size-9 p-0 text-center text-sm"),
              day_button: cn(
                defaultClassNames.day_button,
                "size-8 rounded-md border-0 text-sm font-normal transition-colors hover:bg-muted! focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 group-data-[today=true]/day:font-semibold group-data-[selected=true]/day:bg-primary! group-data-[selected=true]/day:font-medium group-data-[selected=true]/day:text-primary-foreground!",
              ),
              outside: cn(defaultClassNames.outside, "text-muted-foreground opacity-50"),
            }}
          />

          <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-start gap-3 border-t p-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-date`} className="text-xs text-muted-foreground">
                Date
              </Label>
              <Input
                id={`${id}-date`}
                value={dateText}
                inputMode="numeric"
                placeholder="MM/DD/YYYY"
                autoComplete="off"
                aria-invalid={dateError}
                aria-describedby={dateError ? `${id}-date-error` : undefined}
                onChange={(event) => {
                  setDateText(event.target.value);
                  setDateError(false);
                }}
                onBlur={commitDateText}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitDateText();
                  }
                }}
              />
              {dateError && (
                <p id={`${id}-date-error`} role="alert" className="text-xs text-destructive">
                  Enter a valid date, like 12/05/2026.
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-time`} className="text-xs text-muted-foreground">
                Time
              </Label>
              <select
                id={`${id}-time`}
                value={selectedTime}
                onChange={(event) => {
                  const time = event.target.value;
                  setPreferredTime(time);
                  if (selectedDate) applyDate(selectedDate, time);
                }}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              >
                {timeOptions.map((time) => (
                  <option key={time} value={time}>
                    {formatTime(time)}
                  </option>
                ))}
              </select>
            </div>
          </div>

        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
