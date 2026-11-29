import { describe, expect, test } from "bun:test";
import {
    computeFireTimes,
    optionsEqual,
    parseDate,
    parseRemindBefore,
    validateOptions,
    type ReminderOptions,
} from "./reminders";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = new Date("2026-12-01T00:00:00Z");
const inMs = (ms: number) => new Date(now.getTime() + ms);

const opts = (o: Partial<ReminderOptions>): ReminderOptions => ({
    startDate: null,
    dueDate: null,
    remindAtStart: false,
    remindBefore: [],
    ...o,
});

describe("computeFireTimes", () => {
    test("returns a time for every selected offset before the due date", () => {
        const due = inMs(10 * DAY);
        const times = computeFireTimes(
            opts({ dueDate: due, remindBefore: ["1w", "3d", "24h", "1h"] }),
            now,
        );
        expect(times.map((t) => due.getTime() - t.getTime())).toEqual([
            7 * DAY, 3 * DAY, DAY, HOUR,
        ]);
    });

    test("drops fire times that are already in the past", () => {
        const due = inMs(2 * DAY);
        const times = computeFireTimes(
            opts({ dueDate: due, remindBefore: ["1w", "3d", "24h"] }),
            now,
        );
        expect(times).toEqual([new Date(due.getTime() - DAY)]);
    });

    test("adds the start date when remindAtStart is set and it is in the future", () => {
        const start = inMs(DAY);
        expect(computeFireTimes(opts({ startDate: start, remindAtStart: true }), now)).toEqual([start]);
    });

    test("adds nothing for a start date in the past", () => {
        const start = inMs(-DAY);
        expect(computeFireTimes(opts({ startDate: start, remindAtStart: true }), now)).toEqual([]);
    });

    test("de-duplicates when start and an offset land on the same instant", () => {
        const due = inMs(5 * DAY);
        const start = new Date(due.getTime() - DAY);
        const times = computeFireTimes(
            opts({ startDate: start, dueDate: due, remindAtStart: true, remindBefore: ["24h"] }),
            now,
        );
        expect(times).toEqual([start]);
    });
});

describe("parseRemindBefore", () => {
    test("collapses duplicates", () => {
        expect(parseRemindBefore(["24h", "24h"])).toEqual(["24h"]);
    });
    test("rejects unknown values", () => {
        expect(parseRemindBefore(["2d"])).toBeUndefined();
    });
    test("rejects non-arrays", () => {
        expect(parseRemindBefore("24h")).toBeUndefined();
    });
});

describe("parseDate", () => {
    test("rejects unparseable strings", () => {
        expect(parseDate("tomorrow")).toBeUndefined();
    });
    test("passes explicit null through", () => {
        expect(parseDate(null)).toBeNull();
    });
    test("rejects year 0000", () => {
        expect(parseDate("0000-01-01T00:00:00Z")).toBeUndefined();
    });
    test("rejects an offset that pushes the UTC year past 9999", () => {
        expect(parseDate("9999-12-31T23:59:59-05:00")).toBeUndefined();
    });
    test("parses ISO-8601", () => {
        expect(parseDate("2026-12-01T10:00:00Z")).toEqual(new Date("2026-12-01T10:00:00Z"));
    });
});

describe("validateOptions", () => {
    test("remindAtStart requires startDate", () => {
        expect(validateOptions(opts({ remindAtStart: true }))).toBe("remindAtStart requires startDate");
    });
    test("remindBefore requires dueDate", () => {
        expect(validateOptions(opts({ remindBefore: ["24h"] }))).toBe("remindBefore requires dueDate");
    });
    test("empty remindBefore needs no dueDate", () => {
        expect(validateOptions(opts({ remindBefore: [] }))).toBeNull();
    });
});

describe("optionsEqual", () => {
    const base = opts({
        startDate: new Date("2026-12-01T00:00:00Z"),
        dueDate: new Date("2026-12-05T00:00:00Z"),
        remindAtStart: true,
        remindBefore: ["24h", "1h"],
    });
    test("is true for equal values built from new Date objects, ignoring order", () => {
        expect(optionsEqual(base, {
            ...base,
            startDate: new Date("2026-12-01T00:00:00Z"),
            dueDate: new Date("2026-12-05T00:00:00Z"),
            remindBefore: ["1h", "24h"],
        })).toBe(true);
    });
    test("is false when a date differs", () => {
        expect(optionsEqual(base, { ...base, dueDate: new Date("2026-12-06T00:00:00Z") })).toBe(false);
    });
    test("is false when one date is cleared", () => {
        expect(optionsEqual(base, { ...base, startDate: null })).toBe(false);
    });
    test("is false when remindBefore differs", () => {
        expect(optionsEqual(base, { ...base, remindBefore: ["24h"] })).toBe(false);
    });
});
