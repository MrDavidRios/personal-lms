import { describe, expect, test } from "bun:test";
import { parseDate } from "./parse-fields";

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
