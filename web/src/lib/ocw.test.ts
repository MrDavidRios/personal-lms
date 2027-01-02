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
      image_src: "./static_resources/057c5af7b1e9cccd3b069dfe3797a5c8_6-002s07.jpg",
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
      "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/057c5af7b1e9cccd3b069dfe3797a5c8_6-002s07.jpg",
    );
    // Section names are navigation, not subject units.
    expect(manifest.units).toEqual([]);
    expect(manifest.assignments.map((a) => [a.title, a.kind, a.unitIndex])).toEqual([
      ["Lecture 1: Introduction", "lecture", null],
      ["Lecture 2: Analysis", "lecture", null],
      ["Homework 1", "homework", null],
    ]);
    expect(manifest.assignments.every((a) => a.readingIndexes.length === 0)).toBe(true);
    expect(manifest.readings).toEqual([
      {
        title: "Chapter 1",
        description: null,
        resources: [
          {
            label: "Resource",
            url: "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/resources/read1/",
          },
        ],
      },
    ]);
    expect(manifest.assignments[0]?.resources).toEqual([
      {
        label: "Notes",
        url: "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/resources/6002_l1/",
      },
      {
        label: "Video",
        url: "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/resources/lecture-1/",
      },
    ]);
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
    expect(manifest.units).toEqual([]);
    expect(manifest.assignments.filter((a) => a.title === "Lecture 1: Introduction")).toHaveLength(1);
    expect(
      manifest.assignments[0]?.resources.some((resource) => resource.url.includes("/6002_l1/")),
    ).toBe(true);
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
    expect(manifest.units).toEqual([]);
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
    expect(manifest.readings.map((r) => [r.title, r.resources[0]?.url])).toEqual([
      ["Chapter 1", "https://example.com/foundations.pdf"],
      ["Chapter 2.1&2.2", "https://example.com/foundations.pdf"],
      ["Chapter 3.1–3.3", "https://example.com/foundations.pdf"],
    ]);
    expect(manifest.readings.every((r) => r.resources.length > 0)).toBe(true);
    const byTitle = manifest.assignments.map((a) => [a.title, a.kind, a.readingIndexes]);
    expect(byTitle).toEqual([
      // R1 is a supplementary reading for Lecture 1.
      ["Lecture 1: Introduction", "lecture", [0, 1]],
      ["Lecture 2: Analysis", "lecture", [2]],
      ["Homework 1", "homework", []],
    ]);
    // Reading-table lecture rows become one ordered unit when no quiz rows split them.
    expect(manifest.units).toEqual([{ title: "Introduction" }]);
    expect(manifest.assignments.map((a) => a.unitIndex)).toEqual([0, 0, null]);
  });

  test("links recitation readings to their lecture and leaves missing lectures unlinked", () => {
    const zip = courseZip({
      "pages/readings/data.json": {
        title: "Readings",
        content: `
          <table>
            <thead><tr><th>SES #</th><th>TOPICS</th><th>READINGS</th></tr></thead>
            <tbody>
              <tr><td>L2</td><td>Analysis</td><td>Chapter 3</td></tr>
              <tr><td>R2</td><td>Review</td><td>Chapter 3.5</td></tr>
              <tr><td>R2a</td><td>More review</td><td>Chapter 3.6</td></tr>
              <tr><td>R9</td><td>No lecture</td><td>Chapter 7.5</td></tr>
            </tbody>
          </table>
        `,
      },
    });
    const { manifest } = parseOcwZip(zip);
    expect(manifest.assignments.find((a) => a.title === "Lecture 2: Analysis")?.readingIndexes).toEqual([
      0, 1, 2,
    ]);
    expect(manifest.readings.map((r) => r.title)).toEqual([
      "Chapter 3",
      "Chapter 3.5",
      "Chapter 3.6",
      "Chapter 7.5",
    ]);
    const linked = new Set(
      manifest.assignments.flatMap((assignment) => assignment.readingIndexes),
    );
    expect(linked.has(3)).toBe(false);
  });

  test("derives units from a calendar table and prefers it over readings", () => {
    const zip = courseZip({
      "pages/calendar/data.json": {
        title: "Calendar",
        content: `
          <table>
            <thead><tr><th>LEC #</th><th>TOPICS</th><th>KEY DATES</th></tr></thead>
            <tbody>
              <tr><td>1</td><td>Introduction and lumped abstraction</td><td></td></tr>
              <tr><td>2</td><td>Basic circuit analysis</td><td>Problem set 1 due</td></tr>
            </tbody>
          </table>
        `,
      },
      "pages/readings/data.json": {
        title: "Readings",
        content: `
          <table>
            <thead><tr><th>SES #</th><th>TOPICS</th><th>READINGS</th></tr></thead>
            <tbody>
              <tr><td>L1</td><td>Introduction</td><td>Chapter 1</td></tr>
            </tbody>
          </table>
        `,
      },
    });
    const { manifest } = parseOcwZip(zip);
    expect(manifest.units).toEqual([
      { title: "Introduction and lumped abstraction" },
    ]);
    expect(manifest.assignments.map((a) => [a.title, a.unitIndex])).toEqual([
      ["Lecture 1: Introduction", 0],
      ["Lecture 2: Analysis", 0],
      // "Problem set 1 due" in the L2 row pulls Homework 1 into L2's unit.
      ["Homework 1", 0],
    ]);
    // Readings still link to their lecture through the session table.
    const lecture1 = manifest.assignments.find(
      (a) => a.title === "Lecture 1: Introduction" && a.readingIndexes.length > 0,
    );
    expect(lecture1?.readingIndexes).toEqual([0]);
  });

  test("splits units at calendar quiz rows", () => {
    const zip = courseZip({
      "pages/calendar/data.json": {
        title: "Calendar",
        content: `
          <table>
            <thead><tr><th>LEC #</th><th>TOPICS</th><th>KEY DATES</th></tr></thead>
            <tbody>
              <tr><td>L1</td><td>Introduction</td><td></td></tr>
              <tr><td>Q1</td><td>Quiz 1</td><td></td></tr>
              <tr><td>L2</td><td>Analysis</td><td></td></tr>
            </tbody>
          </table>
        `,
      },
    });
    const { manifest } = parseOcwZip(zip);
    expect(manifest.units).toEqual([
      { title: "Introduction" },
      { title: "Analysis" },
    ]);
    expect(manifest.assignments.map((a) => [a.title, a.unitIndex])).toEqual([
      ["Lecture 1: Introduction", 0],
      ["Lecture 2: Analysis", 1],
      ["Homework 1", null],
    ]);
  });

  test("chunks lectures into units of five when the calendar has no quiz boundaries", () => {
    const calendarRows = Array.from({ length: 6 }, (_, i) =>
      `<tr><td>L${i + 1}</td><td>Subject ${i + 1}</td><td></td></tr>`).join("");
    const overrides: Record<string, unknown> = {
      "pages/calendar/data.json": {
        title: "Calendar",
        content: `<table><thead><tr><th>SES #</th><th>TOPICS</th><th>KEY DATES</th></tr></thead><tbody>${calendarRows}</tbody></table>`,
      },
      "pages/lecture-notes/data.json": {
        title: "Lecture Notes",
        content: Array.from({ length: 6 }, (_, i) =>
          `<a href="../../resources/l${i + 1}/index.html">PDF</a>`).join(""),
      },
    };
    for (let i = 1; i <= 6; i++) {
      overrides[`resources/l${i}/data.json`] = {
        title: `Lecture ${i}: Subject ${i}`,
        description: "",
        learning_resource_types: ["Lecture Notes"],
      };
    }
    const { manifest } = parseOcwZip(courseZip(overrides));
    expect(manifest.units.map((unit) => unit.title)).toEqual([
      "Subject 1",
      "Subject 6",
    ]);
    expect(manifest.assignments
      .filter((assignment) => assignment.kind === "lecture")
      .map((assignment) => assignment.unitIndex)).toEqual([0, 0, 0, 0, 0, 1]);
  });

  test("skips session rows with no matching lecture resource", () => {
    const zip = courseZip({
      "pages/calendar/data.json": {
        title: "Calendar",
        content: `
          <table>
            <thead><tr><th>LEC #</th><th>TOPICS</th><th>KEY DATES</th></tr></thead>
            <tbody>
              <tr><td>1</td><td>Introduction</td><td></td></tr>
              <tr><td>3</td><td>Missing lecture</td><td></td></tr>
              <tr><td>R1</td><td>Recitation</td><td></td></tr>
            </tbody>
          </table>
        `,
      },
    });
    const { manifest } = parseOcwZip(zip);
    expect(manifest.units).toEqual([{ title: "Introduction" }]);
    expect(manifest.assignments.map((a) => a.unitIndex)).toEqual([0, null, null]);
  });

  test("assigns an assessment to the recitation's lecture when it is due there", () => {
    const zip = courseZip({
      "pages/calendar/data.json": {
        title: "Calendar",
        content: `
          <table>
            <thead><tr><th>LEC #</th><th>TOPICS</th><th>KEY DATES</th></tr></thead>
            <tbody>
              <tr><td>1</td><td>Introduction</td><td></td></tr>
              <tr><td>R1</td><td>Recitation</td><td>Homework 1 due</td></tr>
            </tbody>
          </table>
        `,
      },
    });
    const { manifest } = parseOcwZip(zip);
    expect(manifest.units).toEqual([{ title: "Introduction" }]);
    expect(manifest.assignments.find((a) => a.title.trim() === "Homework 1")?.unitIndex).toBe(0);
    expect(manifest.assignments.map((a) => a.title.trim())).toEqual([
      "Lecture 1: Introduction",
      "Homework 1",
      "Lecture 2: Analysis",
    ]);
  });

  test("interleaves assessments at their due lecture within each unit", () => {
    const calendarRows = [
      "<tr><td>L1</td><td>First</td><td></td></tr>",
      "<tr><td>R1</td><td>Recitation</td><td>Homework 1 due</td></tr>",
      "<tr><td>L2</td><td>Second</td><td></td></tr>",
      "<tr><td>Q1</td><td>Quiz 1</td><td></td></tr>",
      "<tr><td>L3</td><td>Third</td><td></td></tr>",
      "<tr><td>R3</td><td>Recitation</td><td>Homework 3 due</td></tr>",
      "<tr><td>L4</td><td>Fourth</td><td></td></tr>",
    ].join("");
    const overrides: Record<string, unknown> = {
      "pages/calendar/data.json": {
        title: "Calendar",
        content: `<table><thead><tr><th>SES #</th><th>TOPICS</th><th>KEY DATES</th></tr></thead><tbody>${calendarRows}</tbody></table>`,
      },
      "pages/lecture-notes/data.json": {
        title: "Lecture Notes",
        content: [1, 2, 3, 4]
          .map((i) => `<a href="../../resources/l${i}/index.html">PDF</a>`)
          .join(""),
      },
      "pages/assignments/data.json": {
        title: "Assignments",
        content: [1, 3]
          .map((i) => `<a href="../../resources/hw${i}/index.html">PDF</a>`)
          .join(""),
      },
      "video_galleries/video-lectures/data.json": { title: "Video Lectures", content: "<p></p>" },
    };
    for (const i of [1, 2, 3, 4]) {
      overrides[`resources/l${i}/data.json`] = {
        title: `Lecture ${i}: Subject ${i}`,
        description: "",
        learning_resource_types: ["Lecture Notes"],
      };
    }
    for (const i of [1, 3]) {
      overrides[`resources/hw${i}/data.json`] = {
        title: `Homework ${i}`,
        description: "",
        learning_resource_types: ["Problem Sets"],
      };
    }
    const { manifest } = parseOcwZip(courseZip(overrides));
    expect(manifest.units).toHaveLength(2);
    expect(manifest.assignments.map((a) => a.title.trim())).toEqual([
      "Lecture 1: Subject 1",
      "Homework 1",
      "Lecture 2: Subject 2",
      "Lecture 3: Subject 3",
      "Homework 3",
      "Lecture 4: Subject 4",
    ]);
  });

  test("ignores handout-only key dates and unrecognized assessments", () => {
    const zip = courseZip({
      "pages/calendar/data.json": {
        title: "Calendar",
        content: `
          <table>
            <thead><tr><th>LEC #</th><th>TOPICS</th><th>KEY DATES</th></tr></thead>
            <tbody>
              <tr><td>1</td><td>Introduction</td><td>Homework 1 out</td></tr>
              <tr><td>2</td><td>Analysis</td><td>Homework 2 due</td></tr>
            </tbody>
          </table>
        `,
      },
    });
    const { manifest } = parseOcwZip(zip);
    expect(manifest.assignments.find((a) => a.title.trim() === "Homework 1")?.unitIndex).toBeNull();
  });

  test("keeps an already-hosted course image URL", () => {
    const zip = courseZip({
      "data.json": {
        course_title: "Circuits and Electronics",
        primary_course_number: "6.002",
        course_description: "A first course in circuits.",
        site_url_path: "courses/6-002-circuits-and-electronics-spring-2007",
        image_src:
          "/courses/6-002-circuits-and-electronics-spring-2007/057c5af7b1e9cccd3b069dfe3797a5c8_6-002s07.jpg",
      },
    });
    const { manifest } = parseOcwZip(zip);
    expect(manifest.thumbnailUrl).toBe(
      "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/057c5af7b1e9cccd3b069dfe3797a5c8_6-002s07.jpg",
    );
  });

  test("imports structured exports from lists, content_map, and gallery videos", () => {
    const zip = makeZip({
      "data.json": {
        course_title: "Hands-On Deep Learning",
        primary_course_number: "15.773",
        course_description: "Practical deep learning.",
        site_url_path: "courses/15-773-hands-on-deep-learning-spring-2024",
        image_src: "./static_resources/course.jpg",
      },
      "content_map.json": {
        "note-1": "/resources/note-1/data.json",
        "note-2": "/resources/note-2/data.json",
        "ps-1": "/resources/ps-1/data.json",
        "video-1": "/resources/video-1/data.json",
      },
      "lists/lecture-notes/data.json": {
        title: "Lecture Notes",
        content_type: "resource-list",
        resources: { content: ["note-1", "note-2"] },
      },
      "lists/problem-sets/data.json": {
        title: "Problem Sets",
        content_type: "resource-list",
        resources: { content: ["ps-1"] },
      },
      "video_galleries/lecture-videos/data.json": {
        title: "Lecture Videos",
        content: "<p>No HTML cards in the new export.</p>",
        videos: [
          {
            uid: "video-1",
            title: "1: Different Video Title",
            learning_resource_types: ["Lecture Videos"],
          },
        ],
      },
      // Legacy pages still exist in some structured exports; lists must win.
      "pages/assignments/data.json": {
        title: "Assignments",
        content: '<a href="../../resources/ps-1/index.html">Problem Set 1</a>',
      },
      "pages/lecture-notes/stale-session/data.json": {
        title: "Stale Nested Page",
        content: '<a href="../../../resources/note-1/index.html">Stale</a>',
      },
      "pages/schedule/data.json": {
        title: "Schedule",
        content: `
          <table>
            <thead><tr><th>SES #</th><th>Topics</th><th>Key Dates</th></tr></thead>
            <tbody>
              <tr><td>1</td><td>Topic One</td><td></td></tr>
              <tr><td>2</td><td>Topic Two</td><td>Problem Set 1 due</td></tr>
            </tbody>
          </table>
        `,
      },
      "resources/note-1/data.json": {
        title: "15.773 (S24): Lecture 01: Intro",
        description: "First.",
        learning_resource_types: ["Lecture Notes"],
      },
      "resources/note-2/data.json": {
        title: "15.773 (S24): Lecture 02: Second",
        description: "",
        learning_resource_types: ["Lecture Notes"],
      },
      "resources/ps-1/data.json": {
        title: "Problem Set 1",
        description: "",
        learning_resource_types: ["Problem Sets"],
      },
      "resources/video-1/data.json": {
        title: "1: Different Video Title",
        description: "",
        learning_resource_types: ["Lecture Videos"],
      },
    });

    const { manifest } = parseOcwZip(zip);
    expect(manifest.sourceUrl).toBe(
      "https://ocw.mit.edu/courses/15-773-hands-on-deep-learning-spring-2024",
    );
    expect(manifest.units).toEqual([{ title: "Topic One" }]);
    expect(manifest.assignments.map((a) => [a.title, a.kind, a.unitIndex])).toEqual([
      ["Lecture 1: Intro", "lecture", 0],
      ["Lecture 2: Second", "lecture", 0],
      ["Problem Set 1", "homework", 0],
    ]);
    expect(manifest.assignments[0]?.resources.map((r) => r.label)).toEqual(["Notes", "Video"]);
    expect(manifest.assignments[0]?.description).toBe("First.");
    expect(manifest.assignments[0]?.resources[1]?.url).toBe(
      "https://ocw.mit.edu/courses/15-773-hands-on-deep-learning-spring-2024/resources/video-1/",
    );
  });

  test("reads session-prose calendars from structured exports", () => {
    const zip = makeZip({
      "data.json": {
        course_title: "Introduction to Phonology",
        primary_course_number: "24.901",
        course_description: "Phonology.",
        site_url_path: "courses/24-901-introduction-to-phonology-spring-2026",
      },
      "content_map.json": {
        "note-1": "/resources/note-1/data.json",
        "note-2": "/resources/note-2/data.json",
        "ps-1": "/resources/ps-1/data.json",
      },
      "lists/lecture-notes/data.json": {
        title: "Lecture Notes",
        resources: { content: ["note-1", "note-2"] },
      },
      "lists/problem-sets/data.json": {
        title: "Problem Sets",
        resources: { content: ["ps-1"] },
      },
      "pages/calendar/data.json": {
        title: "Calendar",
        content: `
          <p>Session 1: What Phonologists Do</p>
          <p>Session 2: Features and Processes; Problem Set 1 due</p>
          <p>Session 3: Midterm</p>
        `,
      },
      "resources/note-1/data.json": {
        title: "24.901 Introduction to Phonology - Lecture 1",
        learning_resource_types: ["Lecture Notes"],
      },
      "resources/note-2/data.json": {
        title: "24.901 Introduction to Phonology - Lecture 2",
        learning_resource_types: ["Lecture Notes"],
      },
      "resources/ps-1/data.json": {
        title: "24.901 Introduction to Phonology - Problem Set 1",
        learning_resource_types: ["Problem Sets"],
      },
    });

    const { manifest } = parseOcwZip(zip);
    expect(manifest.assignments.map((a) => a.title)).toEqual([
      "Lecture 1",
      "Lecture 2",
      "24.901 Introduction to Phonology - Problem Set 1",
    ]);
    expect(manifest.units).toEqual([{ title: "What Phonologists Do" }]);
    expect(manifest.assignments.map((a) => a.unitIndex)).toEqual([0, 0, 0]);
  });

  test("extracts external-link assignment cards from the assignments page", () => {
    const zip = makeZip({
      "data.json": {
        course_title: "Hands-On Deep Learning",
        primary_course_number: "15.773",
        course_description: "Practical deep learning.",
        site_url_path: "courses/15-773-hands-on-deep-learning-spring-2024",
      },
      "content_map.json": {
        "note-1": "/resources/note-1/data.json",
        "note-2": "/resources/note-2/data.json",
      },
      "lists/lecture-notes/data.json": {
        title: "Lecture Notes",
        resources: { content: ["note-1", "note-2"] },
      },
      "pages/assignments/data.json": {
        title: "Assignments",
        content: `
          <h3 id="colabs">Colabs</h3>
          <p>Colabs used in class are also linked in the lecture notes.</p>
          <p><a href="https://colab.research.google.com/drive/abc">Colab: In-class Notebook (Lecture 01)</a></p>
          <h3 id="homework">Homework Assignments</h3>
          <h4 id="homework-1">Homework 1</h4>
          <p>Complete the notebook and submit a link.</p>
          <p><a href="https://colab.research.google.com/drive/hw1">Homework 1 Colab</a></p>
          <p><a href="https://colab.research.google.com/drive/hw1-sol">Homework 1 Solutions</a></p>
          <h3 id="project">Project Assignment</h3>
          <h4 id="project-proposal">Project Proposal</h4>
          <p>Submit a one-page proposal.</p>
        `,
      },
      "pages/schedule/data.json": {
        title: "Schedule",
        content: `
          <table>
            <thead><tr><th>SES #</th><th>Topics</th><th>Key Dates</th></tr></thead>
            <tbody>
              <tr><td>1</td><td>Topic One</td><td>HW assignment #1 posted</td></tr>
              <tr><td>2</td><td>Topic Two</td><td>HW assignment #1 due</td></tr>
            </tbody>
          </table>
        `,
      },
      "resources/note-1/data.json": {
        title: "Lecture 1: Intro",
        learning_resource_types: ["Lecture Notes"],
      },
      "resources/note-2/data.json": {
        title: "Lecture 2: Second",
        learning_resource_types: ["Lecture Notes"],
      },
    });

    const { manifest } = parseOcwZip(zip);
    expect(manifest.assignments.map((a) => [a.title, a.kind, a.unitIndex])).toEqual([
      ["Lecture 1: Intro", "lecture", 0],
      ["Lecture 2: Second", "lecture", 0],
      ["Homework 1", "homework", 0],
      ["Project Proposal", "project", null],
    ]);
    expect(manifest.assignments[2]?.description).toBe(
      "Complete the notebook and submit a link.",
    );
    expect(manifest.assignments[2]?.resources).toEqual([
      {
        label: "Homework 1 Colab",
        url: "https://colab.research.google.com/drive/hw1",
      },
      {
        label: "Homework 1 Solutions",
        url: "https://colab.research.google.com/drive/hw1-sol",
      },
    ]);
    expect(manifest.assignments[3]?.description).toBe("Submit a one-page proposal.");
    expect(manifest.assignments.some((a) => a.title.includes("Colab"))).toBe(false);
  });

  test("imports nested section/session pages with parent units and page lectures", () => {
    const zip = makeZip({
      "data.json": {
        course_title: "Fundamentals of Biology",
        primary_course_number: "7.01SC",
        course_description: "Biology basics.",
        site_url_path: "courses/7-01sc-fundamentals-of-biology-fall-2011",
      },
      "pages/biochemistry/data.json": {
        title: "Biochemistry",
        content:
          '<p>« | <a href="../../pages/biochemistry/types-of-organisms-cell-composition/index.html">Next</a> »</p>',
      },
      "pages/biochemistry/types-of-organisms-cell-composition/data.json": {
        title: "Types of Organisms, Cell Composition",
        description: "Cells and organisms.",
        content: `
          <p>« <a href="../../../pages/biochemistry/index.html">Previous</a> |
          <a href="../../../pages/biochemistry/covalent-bonds-hydrogen-bonds/index.html">Next</a> »</p>
          <a href="../../../resources/video-b1-a/index.html">Excerpt 1</a>
          <a href="../../../resources/video-b1-b/index.html">Excerpt 2</a>
          <a href="../../../resources/notes-b1/index.html">Notes</a>
          <a href="../../../resources/ps-1/index.html">Problems</a>
          <a href="../../../resources/ps-1-sol/index.html">Solutions</a>
        `,
      },
      "pages/biochemistry/covalent-bonds-hydrogen-bonds/data.json": {
        title: "Covalent Bonds, Hydrogen Bonds",
        description: "Chemical bonds.",
        content: `
          <p>« <a href="../../../pages/biochemistry/types-of-organisms-cell-composition/index.html">Previous</a> |
          <a href="../../../pages/molecular-biology/index.html">Next</a> »</p>
          <a href="../../../resources/video-b2/index.html">Video</a>
          <a href="../../../resources/tutorial-b2/index.html">Tutorial</a>
        `,
      },
      "pages/molecular-biology/data.json": {
        title: "Molecular Biology",
        content:
          '<p>« <a href="../../pages/biochemistry/index.html">Previous</a> | <a href="../../pages/molecular-biology/gene-regulation/index.html">Next</a> »</p>',
      },
      "pages/molecular-biology/gene-regulation/data.json": {
        title: "Gene Regulation and the Lac Operon",
        description: "How genes are regulated.",
        content: `
          <p>« <a href="../../../pages/molecular-biology/index.html">Previous</a> |
          <a href="../../../pages/genetics/index.html">Next</a> »</p>
          <a href="../../../resources/gene-regulation/index.html">Lecture</a>
          <a href="../../../resources/tutorial-gr/index.html">Tutorial</a>
          <a href="../../../resources/ps-3/index.html">Problems</a>
        `,
      },
      "pages/genetics/data.json": {
        title: "Genetics",
        content:
          '<p>« <a href="../../pages/molecular-biology/index.html">Previous</a> | <a href="../../pages/genetics/mendels-laws/index.html">Next</a> »</p>',
      },
      "pages/genetics/mendels-laws/data.json": {
        title: "Mendel's Laws",
        content: `
          <p>« <a href="../../../pages/genetics/index.html">Previous</a> | »</p>
          <a href="../../../resources/video-g1/index.html">Video</a>
          <a href="../../../resources/exam-1/index.html">Exam</a>
          <a href="../../../resources/exam-1-sol/index.html">Solutions</a>
        `,
      },
      "resources/video-b1-a/data.json": {
        title: "Types of Organisms, Excerpt 1",
        description: "",
        learning_resource_types: ["Lecture Videos"],
      },
      "resources/video-b1-b/data.json": {
        title: "Types of Organisms, Excerpt 2",
        description: "",
        learning_resource_types: ["Lecture Videos"],
      },
      "resources/notes-b1/data.json": {
        title: "Cell Notes",
        description: "",
        learning_resource_types: ["Lecture Notes"],
      },
      "resources/ps-1/data.json": {
        title: "Problem Set 1",
        description: "Problems.",
        learning_resource_types: ["Problem Sets"],
      },
      "resources/ps-1-sol/data.json": {
        title: "Problem Set 1 Solutions",
        description: "",
        learning_resource_types: ["Problem Sets", "Problem Set Solutions"],
      },
      "resources/video-b2/data.json": {
        title: "Covalent Bonds",
        description: "",
        learning_resource_types: ["Lecture Videos"],
      },
      "resources/tutorial-b2/data.json": {
        title: "Bond Tutorial",
        description: "",
        learning_resource_types: ["Tutorial Videos"],
      },
      "resources/gene-regulation/data.json": {
        title: "Gene Regulation",
        description: "Regulation video.",
        learning_resource_types: [],
        resourcetype: "Video",
      },
      "resources/tutorial-gr/data.json": {
        title: "The lac operon",
        description: "",
        learning_resource_types: ["Tutorial Videos"],
      },
      "resources/ps-3/data.json": {
        title: "Problem Set 3",
        description: "",
        learning_resource_types: ["Problem Sets"],
      },
      "resources/video-g1/data.json": {
        title: "Mendel's Laws",
        description: "",
        learning_resource_types: ["Lecture Videos"],
      },
      "resources/exam-1/data.json": {
        title: "Exam 1",
        description: "",
        learning_resource_types: ["Exams"],
      },
      "resources/exam-1-sol/data.json": {
        title: "Exam 1 Solutions",
        description: "",
        learning_resource_types: ["Exams", "Exam Solutions"],
      },
    });

    const { manifest, warnings } = parseOcwZip(zip);
    expect(warnings).toEqual([]);
    expect(manifest.units).toEqual([
      { title: "Biochemistry" },
      { title: "Molecular Biology" },
      { title: "Genetics" },
    ]);
    expect(manifest.readings).toEqual([]);
    expect(manifest.assignments.map((a) => [a.title, a.kind, a.unitIndex])).toEqual([
      ["Types of Organisms, Cell Composition", "lecture", 0],
      ["Problem Set 1", "homework", 0],
      ["Problem Set 1 Solutions", "homework", 0],
      ["Covalent Bonds, Hydrogen Bonds", "lecture", 0],
      ["Gene Regulation and the Lac Operon", "lecture", 1],
      ["Problem Set 3", "homework", 1],
      ["Mendel's Laws", "lecture", 2],
      ["Exam 1", "exam", 2],
      ["Exam 1 Solutions", "exam", 2],
    ]);
    const base = "https://ocw.mit.edu/courses/7-01sc-fundamentals-of-biology-fall-2011/resources";
    expect(manifest.assignments[0]?.description).toBe("Cells and organisms.");
    expect(manifest.assignments[0]?.resources).toEqual([
      { label: "Video", url: `${base}/video-b1-a/` },
      { label: "Video", url: `${base}/video-b1-b/` },
      { label: "Notes", url: `${base}/notes-b1/` },
    ]);
    expect(manifest.assignments[3]?.resources.map((r) => r.label)).toEqual(["Video", "Video"]);
    expect(manifest.assignments[4]?.description).toBe("How genes are regulated.");
    expect(manifest.assignments[4]?.resources).toEqual([
      { label: "Video", url: `${base}/gene-regulation/` },
      { label: "Video", url: `${base}/tutorial-gr/` },
    ]);
  });

  test("rejects a file that is not an OCW course ZIP", () => {
    expect(() => parseOcwZip(strToU8("not a zip"))).toThrow("Could not read that file");
    expect(() => parseOcwZip(makeZip({ "data.json": { course_title: "X" } }))).toThrow(
      "MIT OpenCourseWare",
    );
  });
});
