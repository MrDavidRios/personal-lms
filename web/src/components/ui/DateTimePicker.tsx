import { format, isValid } from "date-fns";
import { DatePicker } from "@/components/ui/DatePicker";
import { TimePicker } from "@/components/ui/TimePicker";

const INPUT_FORMAT = "yyyy-MM-dd'T'HH:mm";

function parseDate(value: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return isValid(date) ? date : undefined;
}

type DateTimePickerProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Time applied when a date is first picked, before any time has been chosen. */
  defaultTime?: string;
  placeholder?: string | undefined;
};

/**
 * Composes an independent date picker and time picker into the single
 * `yyyy-MM-ddTHH:mm` string the draft stores.
 */
export function DateTimePicker({
  id,
  value,
  onChange,
  defaultTime = "09:00",
  placeholder,
}: DateTimePickerProps) {
  const selectedDate = parseDate(value);
  const time = selectedDate ? format(selectedDate, "HH:mm") : defaultTime;

  function apply(date: Date, nextTime: string) {
    const [hours = 0, minutes = 0] = nextTime.split(":").map(Number);
    const next = new Date(date);
    next.setHours(hours, minutes, 0, 0);
    onChange(format(next, INPUT_FORMAT));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-56 max-w-full min-w-0 shrink-0">
        <DatePicker
          id={id}
          value={selectedDate}
          placeholder={placeholder}
          onChange={(date) => apply(date, time)}
        />
      </div>
      <TimePicker
        id={`${id}-time`}
        value={time}
        disabled={!selectedDate}
        className="w-28 shrink-0"
        onChange={(nextTime) => {
          if (selectedDate) apply(selectedDate, nextTime);
        }}
      />
    </div>
  );
}
