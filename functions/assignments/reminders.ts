import type { ReminderBefore } from "../../src/db/schema";

const HOUR_MS = 60 * 60 * 1000;

export const REMINDER_OFFSETS_MS: Record<ReminderBefore, number> = {
    "1w": 7 * 24 * HOUR_MS,
    "3d": 3 * 24 * HOUR_MS,
    "24h": 24 * HOUR_MS,
    "1h": HOUR_MS,
};

export type ReminderOptions = {
    startDate: Date | null;
    dueDate: Date | null;
    remindAtStart: boolean;
    remindBefore: ReminderBefore[];
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T|$)/;

// undefined = invalid, null = explicit null, Date = parsed ISO-8601 string.
export function parseDate(value: unknown): Date | null | undefined {
    if (value === null) return null;
    if (typeof value !== "string" || !ISO_DATE.test(value)) return undefined;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return undefined;
    // Postgres timestamptz rejects what falls outside this range.
    const year = date.getUTCFullYear();
    return year < 1970 || year > 9999 ? undefined : date;
}

// undefined = not an array of known offsets; duplicates collapse.
export function parseRemindBefore(value: unknown): ReminderBefore[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const known = Object.keys(REMINDER_OFFSETS_MS);
    if (!value.every((v) => typeof v === "string" && known.includes(v))) return undefined;
    return [...new Set(value as ReminderBefore[])];
}

export function validateOptions(o: ReminderOptions): string | null {
    if (o.remindAtStart && !o.startDate) return "remindAtStart requires startDate";
    if (o.remindBefore.length > 0 && !o.dueDate) return "remindBefore requires dueDate";
    return null;
}

// Future fire times only, ascending, one per instant.
export function computeFireTimes(o: ReminderOptions, now: Date): Date[] {
    const times: number[] = [];
    if (o.remindAtStart && o.startDate) times.push(o.startDate.getTime());
    if (o.dueDate) {
        for (const offset of o.remindBefore) {
            times.push(o.dueDate.getTime() - REMINDER_OFFSETS_MS[offset]);
        }
    }
    return [...new Set(times)]
        .filter((t) => t > now.getTime())
        .sort((a, b) => a - b)
        .map((t) => new Date(t));
}

const sameInstant = (a: Date | null, b: Date | null) => a?.getTime() === b?.getTime();

export function optionsEqual(a: ReminderOptions, b: ReminderOptions): boolean {
    return (
        sameInstant(a.startDate, b.startDate) &&
        sameInstant(a.dueDate, b.dueDate) &&
        a.remindAtStart === b.remindAtStart &&
        a.remindBefore.length === b.remindBefore.length &&
        a.remindBefore.every((o) => b.remindBefore.includes(o))
    );
}
