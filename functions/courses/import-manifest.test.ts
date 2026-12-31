import { describe, expect, test } from "bun:test";
import { parseImportManifest } from "./import-manifest";

const valid = {
    title: "6.002 Circuits and Electronics",
    description: "An introduction to circuits.",
    sourceUrl: "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007",
    topics: [{ title: "Lecture Notes" }, { title: "Assignments" }],
    readings: [
        {
            title: "Chapter 1",
            description: null,
            resources: [],
        },
    ],
    assignments: [
        {
            title: "Lecture 1: Introduction",
            kind: "lecture",
            description: null,
            resources: [{ label: "Notes", url: "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/resources/6002_l1/" }],
            topicIndex: 0,
            readingIndexes: [0],
        },
        {
            title: "Homework 1",
            kind: "homework",
            description: "Problem set.",
            resources: [{ label: "Resource", url: "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/resources/hw1/" }],
            topicIndex: 1,
            readingIndexes: [],
        },
    ],
};

describe("parseImportManifest", () => {
    test("accepts a well-formed manifest", () => {
        const parsed = parseImportManifest(valid);
        expect("error" in parsed).toBe(false);
        if ("error" in parsed) return;
        expect(parsed.title).toBe("6.002 Circuits and Electronics");
        expect(parsed.topics).toEqual([{ title: "Lecture Notes" }, { title: "Assignments" }]);
        expect(parsed.readings).toEqual([{ title: "Chapter 1", description: null, resources: [] }]);
        expect(parsed.assignments).toHaveLength(2);
        expect(parsed.assignments[0]?.kind).toBe("lecture");
        expect(parsed.assignments[0]?.readingIndexes).toEqual([0]);
        expect(parsed.assignments[1]?.topicIndex).toBe(1);
    });

    test("rejects non-objects and a missing title", () => {
        expect(parseImportManifest(null)).toEqual({ error: "bad manifest" });
        expect(parseImportManifest({ ...valid, title: "  " })).toEqual({ error: "bad title" });
        expect(parseImportManifest({ ...valid, title: "x".repeat(301) })).toEqual({ error: "bad title" });
    });

    test("validates the thumbnail URL", () => {
        expect(parseImportManifest({ ...valid, thumbnailUrl: "javascript:alert(1)" })).toEqual({
            error: "bad thumbnailUrl",
        });
        expect(parseImportManifest({ ...valid, thumbnailUrl: 42 })).toEqual({
            error: "bad thumbnailUrl",
        });
        const parsed = parseImportManifest({
            ...valid,
            thumbnailUrl: "https://ocw.mit.edu/course.jpg",
        });
        if ("error" in parsed) throw new Error(parsed.error);
        expect(parsed.thumbnailUrl).toBe("https://ocw.mit.edu/course.jpg");
    });

    test("rejects non-http source URLs", () => {
        expect(parseImportManifest({ ...valid, sourceUrl: "javascript:alert(1)" })).toEqual({
            error: "bad sourceUrl",
        });
    });

    test("validates resource links on assignments", () => {
        expect(
            parseImportManifest({
                ...valid,
                assignments: [{
                    ...valid.assignments[0],
                    resources: [{ label: "Notes", url: "javascript:alert(1)" }],
                }],
            }),
        ).toEqual({ error: "bad resources" });
        expect(
            parseImportManifest({
                ...valid,
                assignments: [{
                    ...valid.assignments[0],
                    resources: [{ label: " ", url: "https://example.com/notes" }],
                }],
            }),
        ).toEqual({ error: "bad resources" });
        const parsed = parseImportManifest({
            ...valid,
            assignments: [{
                ...valid.assignments[0],
                resources: [{ label: "Notes", url: "https://example.com/notes" }],
            }],
        });
        if ("error" in parsed) throw new Error(parsed.error);
        expect(parsed.assignments[0]?.resources).toEqual([
            { label: "Notes", url: "https://example.com/notes" },
        ]);
    });

    test("rejects unknown kinds and standalone readings", () => {
        expect(
            parseImportManifest({
                ...valid,
                assignments: [{ ...valid.assignments[0], kind: "video" }],
            }),
        ).toEqual({ error: "bad kind" });
        expect(
            parseImportManifest({
                ...valid,
                assignments: [{ ...valid.assignments[0], kind: "reading" }],
            }),
        ).toEqual({ error: "bad kind" });
    });

    test("validates readings and their parent indexes", () => {
        expect(parseImportManifest({ ...valid, readings: "nope" })).toEqual({ error: "bad readings" });
        expect(
            parseImportManifest({
                ...valid,
                readings: [{
                    title: "Chapter 1",
                    description: null,
                    resources: [{ label: "Resource", url: "not a url" }],
                }],
            }),
        ).toEqual({ error: "bad reading resources" });
        expect(
            parseImportManifest({
                ...valid,
                assignments: [{ ...valid.assignments[0], readingIndexes: [1] }],
            }),
        ).toEqual({ error: "bad readingIndexes" });
        const parsed = parseImportManifest({
            ...valid,
            assignments: [{ ...valid.assignments[0], readingIndexes: [0, 0] }],
        });
        expect("error" in parsed).toBe(false);
        if ("error" in parsed) return;
        expect(parsed.assignments[0]?.readingIndexes).toEqual([0]);
    });

    test("rejects topic indexes outside the topics list", () => {
        expect(
            parseImportManifest({
                ...valid,
                assignments: [{ ...valid.assignments[0], topicIndex: 2 }],
            }),
        ).toEqual({ error: "bad topicIndex" });
        expect(
            parseImportManifest({
                ...valid,
                assignments: [{ ...valid.assignments[0], topicIndex: -1 }],
            }),
        ).toEqual({ error: "bad topicIndex" });
    });

    test("rejects duplicate topic titles case-insensitively", () => {
        expect(
            parseImportManifest({
                ...valid,
                topics: [{ title: "Labs" }, { title: "labs" }],
            }),
        ).toEqual({ error: "duplicate topic title" });
    });

    test("caps the manifest size", () => {
        const assignments = Array.from({ length: 2001 }, () => valid.assignments[0]);
        expect(parseImportManifest({ ...valid, assignments })).toEqual({ error: "bad assignments" });
    });
});
