import { describe, expect, test } from "bun:test";
import { strToU8, zipSync } from "fflate";
import { parseOcwZip } from "./ocw";

const json = (value: unknown) => strToU8(JSON.stringify(value));

function makeZip(files: Record<string, unknown>): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(files)) {
    entries[path] = typeof content === "string" ? strToU8(content) : json(content);
  }
  return zipSync(entries);
}

function courseZip(overrides: Record<string, unknown> = {}) {
  return makeZip({
    "data.json": {
      course_title: "Circuits and Electronics",
      primary_course_number: "6.002",
      course_description: "A first course in circuits.",
      site_url_path: "courses/6-002-circuits-and-electronics-spring-2007",
      image_src: "/courses/6-002-circuits-and-electronics-spring-2007/6-002s07.jpg",
    },
    "pages/syllabus/data.json": { title: "Syllabus", content: "<p>No resources.</p>" },
    "pages/lecture-notes/data.json": {
      title: "Lecture Notes",
      content:
        '<p><a href="../../resources/6002_l1/index.html">PDF</a></p><p><a href="../../resources/6002_l2/index.html">PDF</a></p>',
    },
    "pages/assignments/data.json": {
      title: "Assignments",
      content: '<p><a href="../../resources/hw1/index.html">PDF</a></p>',
    },
    "pages/readings/data.json": {
      title: "Readings",
      content: '<p><a href="../../resources/read1/index.html">Chapter</a></p>',
    },
    "video_galleries/video-lectures/data.json": {
      title: "Video Lectures",
      content:
        '<p>See <a href="../../resources/lecture-2/index.html">Lecture 2</a>.</p>' +
        '<a class="video-link" href="../../resources/lecture-1/index.html">' +
        '<h5 class="video-title">Lecture 1</h5></a>' +
        '<a class="video-link" href="../../resources/lecture-2/index.html">' +
        '<h5 class="video-title">Lecture 2</h5></a>',
    },
    "resources/6002_l1/data.json": {
      title: "Lecture 1: Introduction",
      description: "Topics.",
      learning_resource_types: ["Lecture Notes"],
    },
    "resources/6002_l2/data.json": {
      title: "Lecture 2: Analysis",
      description: "",
      learning_resource_types: ["Lecture Notes"],
    },
    "resources/hw1/data.json": {
      title: "Homework 1",
      description: "Problem set.",
      learning_resource_types: ["Problem Sets"],
    },
    "resources/read1/data.json": {
      title: "Chapter 1",
      description: "",
      learning_resource_types: ["Readings"],
    },
    "resources/lecture-1/data.json": {
      title: "Lecture 1: Introduction",
      description: "",
      learning_resource_types: ["Lecture Videos"],
    },
    "resources/lecture-2/data.json": {
      title: "Lecture 2: Analysis",
      description: "",
      learning_resource_types: ["Lecture Videos"],
    },
    ...overrides,
  });
}

describe("parseOcwZip", () => {
  test("builds ordered uncategorized assignments with mapped kinds", () => {
    const { manifest, warnings } = parseOcwZip(courseZip());
    expect(warnings).toEqual([]);
    expect(manifest.title).toBe("6.002 Circuits and Electronics");
    expect(manifest.description).toBe("A first course in circuits.");
    expect(manifest.sourceUrl).toBe(
      "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007",
    );
    expect(manifest.thumbnailUrl).toBe(
      "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/6-002s07.jpg",
    );
    // Section names are navigation, not subject topics.
    expect(manifest.topics).toEqual([]);
    expect(manifest.assignments.map((a) => [a.title, a.kind, a.topicIndex])).toEqual([
      ["Lecture 1: Introduction", "lecture", null],
      ["Lecture 2: Analysis", "lecture", null],
      ["Lecture 1: Introduction", "lecture", null],
      ["Lecture 2: Analysis", "lecture", null],
      ["Homework 1", "homework", null],
    ]);
    expect(manifest.assignments.every((a) => a.readingIndexes.length === 0)).toBe(true);
    expect(manifest.readings).toEqual([
      {
        title: "Chapter 1",
        description: null,
        link: "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/resources/read1/",
      },
    ]);
    expect(manifest.assignments[0]?.link).toBe(
      "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/resources/6002_l1/",
    );
    expect(manifest.assignments[0]?.description).toBe("Topics.");
    expect(manifest.assignments[1]?.description).toBeNull();
  });

  test("deduplicates a resource linked from two sections", () => {
    const zip = courseZip({
      "pages/readings/data.json": {
        title: "Readings",
        content: '<a href="../../resources/6002_l1/index.html">PDF</a>',
      },
    });
    const { manifest } = parseOcwZip(zip);
    expect(manifest.topics).toEqual([]);
    expect(manifest.assignments.filter((a) => a.link?.includes("/6002_l1/"))).toHaveLength(1);
  });

  test("warns about unknown types and missing resources", () => {
    const zip = courseZip({
      "resources/hw1/data.json": {
        title: "Homework 1",
        description: "",
        learning_resource_types: ["Something New"],
      },
      "pages/labs/data.json": {
        title: "Labs",
        content: '<a href="../../resources/missing/index.html">Missing</a>',
      },
    });
    const { manifest, warnings } = parseOcwZip(zip);
    expect(manifest.assignments.find((a) => a.title === "Homework 1")).toBeUndefined();
    expect(manifest.readings.some((r) => r.title === "Homework 1")).toBe(true);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain("unrecognized type");
    expect(warnings[1]).toContain("missing from the ZIP");
    expect(manifest.topics).toEqual([]);
  });

  test("links session-table readings to lecture resources by number", () => {
    const zip = courseZip({
      "pages/readings/data.json": {
        title: "Readings",
        content: `
          <p>Textbook: <a href="https://example.com/foundations.pdf">PDF</a></p>
          <table>
            <thead><tr><th>SES #</th><th>TOPICS</th><th>READINGS</th></tr></thead>
            <tbody>
              <tr><td>L1</td><td>Introduction</td><td>Chapter 1</td></tr>
              <tr><td>R1</td><td>Review</td><td>Chapter 2.1&amp;2.2</td></tr>
              <tr><td>L2</td><td>Analysis</td><td>Chapter 3.1–3.3</td></tr>
              <tr><td>L2</td><td>More</td><td>Chapter 3.1–3.3</td></tr>
            </tbody>
          </table>
        `,
      },
    });
    const { manifest } = parseOcwZip(zip);
    expect(manifest.readings.map((r) => [r.title, r.link])).toEqual([
      ["Chapter 1", "https://example.com/foundations.pdf"],
      ["Chapter 2.1&2.2", "https://example.com/foundations.pdf"],
      ["Chapter 3.1–3.3", "https://example.com/foundations.pdf"],
    ]);
    expect(manifest.readings.every((r) => r.link)).toBe(true);
    const byTitle = manifest.assignments.map((a) => [a.title, a.kind, a.readingIndexes]);
    expect(byTitle).toEqual([
      ["Lecture 1: Introduction", "lecture", [0]],
      ["Lecture 2: Analysis", "lecture", [2]],
      ["Lecture 1: Introduction", "lecture", [0]],
      ["Lecture 2: Analysis", "lecture", [2]],
      ["Homework 1", "homework", []],
    ]);
    expect(manifest.topics).toEqual([]);
  });

  test("rejects a file that is not an OCW course ZIP", () => {
    expect(() => parseOcwZip(strToU8("not a zip"))).toThrow("Could not read that file");
    expect(() => parseOcwZip(makeZip({ "data.json": { course_title: "X" } }))).toThrow(
      "MIT OpenCourseWare",
    );
  });
});
