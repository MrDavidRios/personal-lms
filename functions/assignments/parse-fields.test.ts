import { describe, expect, test } from "bun:test";
import { parseDate, parseFields } from "./parse-fields";

const TOPIC_ID = "11111111-1111-4111-8111-111111111111";
const READING_ID = "22222222-2222-4222-8222-222222222222";

describe("parseFields", () => {
  test("accepts a topic and collapses duplicate reading links", () => {
    const parsed = parseFields({ topicId: TOPIC_ID, readingIds: [READING_ID, READING_ID] });
    expect(parsed).toEqual({ fields: {}, topicId: TOPIC_ID, readingIds: [READING_ID] });
  });

  test("passes an explicit null topic through", () => {
    expect(parseFields({ topicId: null })).toEqual({ fields: {}, topicId: null });
  });

  test("accepts exam links and collapses duplicates", () => {
    const parsed = parseFields({
      kind: "exam",
      topicId: TOPIC_ID,
      topicIds: [TOPIC_ID, TOPIC_ID],
      lectureIds: [READING_ID],
    });
    expect(parsed).toEqual({
      fields: { kind: "exam" },
      topicId: TOPIC_ID,
      topicIds: [TOPIC_ID],
      lectureIds: [READING_ID],
    });
  });

  test("rejects malformed topic and reading ids", () => {
    expect(parseFields({ topicId: "nope" })).toEqual({ error: "bad topicId" });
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
