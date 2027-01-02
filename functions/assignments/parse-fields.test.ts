import { describe, expect, test } from "bun:test";
import { parseDate, parseFields } from "./parse-fields";

const UNIT_ID = "11111111-1111-4111-8111-111111111111";
const READING_ID = "22222222-2222-4222-8222-222222222222";

describe("parseFields", () => {
  test("accepts a unit and collapses duplicate reading links", () => {
    const parsed = parseFields({ unitId: UNIT_ID, readingIds: [READING_ID, READING_ID] });
    expect(parsed).toEqual({ fields: {}, unitId: UNIT_ID, readingIds: [READING_ID] });
  });

  test("passes an explicit null unit through", () => {
    expect(parseFields({ unitId: null })).toEqual({ fields: {}, unitId: null });
  });

  test("accepts exam links and collapses duplicates", () => {
    const parsed = parseFields({
      kind: "exam",
      unitId: UNIT_ID,
      unitIds: [UNIT_ID, UNIT_ID],
      lectureIds: [READING_ID],
    });
    expect(parsed).toEqual({
      fields: { kind: "exam" },
      unitId: UNIT_ID,
      unitIds: [UNIT_ID],
      lectureIds: [READING_ID],
    });
  });

  test("accepts a non-negative integer position and rejects invalid ones", () => {
    expect(parseFields({ position: 3 })).toEqual({ fields: { position: 3 } });
    expect(parseFields({ position: -1 })).toEqual({ error: "bad position" });
    expect(parseFields({ position: 1.5 })).toEqual({ error: "bad position" });
  });

  test("accepts a boolean extra flag and rejects other values", () => {
    expect(parseFields({ extra: true })).toEqual({ fields: { extra: true } });
    expect(parseFields({ extra: false })).toEqual({ fields: { extra: false } });
    expect(parseFields({ extra: "yes" })).toEqual({ error: "bad extra" });
  });

  test("rejects malformed unit and reading ids", () => {
    expect(parseFields({ unitId: "nope" })).toEqual({ error: "bad unitId" });
    expect(parseFields({ readingIds: ["nope"] })).toEqual({ error: "bad readingIds" });
    expect(parseFields({ readingIds: "nope" })).toEqual({ error: "bad readingIds" });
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
