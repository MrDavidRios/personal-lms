import { format } from "date-fns";
import { ChevronDown } from "lucide-react";
import { useMemo } from "react";
import { cn } from "cn";

const TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const hours = Math.floor(index / 2);
  const minutes = index % 2 === 0 ? "00" : "30";
  return `${String(hours).padStart(2, "0")}:${minutes}`;
});

function formatTime(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  return format(new Date(2000, 0, 1, hours, minutes), "h:mm a");
}

type TimePickerProps = {
  id: string;
  value: string;
  onChange: (time: string) => void;
  disabled?: boolean;
  className?: string;
};

/**
 * Matches the date picker's box metrics exactly: h-9, rounded-lg, border-input,
 * 12px left inset, and the same size-3.5 chevron inset 12px from the right.
 */
export function TimePicker({ id, value, onChange, disabled, className }: TimePickerProps) {
  const options = useMemo(() => (TIME_OPTIONS.includes(value) ? TIME_OPTIONS : [...TIME_OPTIONS, value].sort()), [value]);

  return (
    <div className={cn("relative", className)}>
      <select
        id={id}
        aria-label="Time"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full appearance-none rounded-lg border border-input bg-transparent pr-8 pl-3 text-sm outline-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:hover:bg-input/50 [&::-ms-expand]:hidden"
      >
        {options.map((time) => (
          <option key={time} value={time}>
            {formatTime(time)}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}
