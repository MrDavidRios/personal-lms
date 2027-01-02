import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CourseView from "@/components/CourseView";
import type { AssignmentDto, CourseDto, UnitDto } from "@shared/model";

const base = {
  description: null,
  resources: [],
  startDate: null,
  dueDate: null,
  remindAtStart: false,
  remindBefore: [],
  hidden: false,
  extra: false,
  position: 0,
  unitId: null,
  unitIds: [],
  lectureIds: [],
  readingIds: [],
  state: null,
} satisfies Omit<AssignmentDto, "id" | "title" | "kind">;

const course: CourseDto = {
  id: "c1",
  title: "6.002 Circuits",
  description: null,
  sourceUrl: null,
  thumbnailUrl: null,
  roles: ["student"],
};

const lecture: AssignmentDto = {
  ...base,
  id: "l1",
  title: "Lecture 1",
  kind: "lecture",
  readingIds: ["r1"],
};

const reading: AssignmentDto = {
  ...base,
  id: "r1",
  title: "Chapter 1",
  kind: "reading",
  description: "Read before class",
};

const units: UnitDto[] = [];

test("readings render inside their parent and do not add to completion counts", () => {
  const html = renderToStaticMarkup(
    createElement(CourseView, {
      course,
      assignments: [lecture, reading],
      units,
    }),
  );

  expect(html).toContain("0 of 1 completed");
  expect(html).toContain("Chapter 1");
  expect(html).toContain("Read before class");
  // No standalone reading row or kind label.
  expect(html).not.toContain(">reading</");
  expect(html.match(/<h3/g)).toHaveLength(1);
});

test("lists every unit in the sidebar tree and renders all units in the content", () => {
  const html = renderToStaticMarkup(
    createElement(CourseView, {
      course,
      assignments: [
        { ...lecture, id: "a1", title: "Lecture 1", unitId: "t1", state: "complete", readingIds: [] },
        { ...lecture, id: "a2", title: "Lecture 2", unitId: "t1", readingIds: [] },
        { ...lecture, id: "a3", title: "Lecture 3", unitId: "t2", readingIds: [] },
      ],
      units: [
        { id: "t1", title: "Week 1", position: 0 },
        { id: "t2", title: "Week 2", position: 1 },
      ],
    }),
  );

  expect(html).toContain("Up next");
  expect(html).toContain("Lecture 2");
  expect(html).toContain("1 of 3 completed");
  expect(html).toContain("33%");
  expect(html).toContain("1/2");
  expect(html).toContain("0/1");
  // Every unit renders openly; navigation lives in the sidebar tree.
  expect(html).toContain("Lecture 3");
  expect(html).toContain('href="#unit-t1"');
  expect(html).toContain('href="#unit-t2"');
  expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Course units"');
});

test("renders combined lecture modalities as labeled resource links", () => {
  const html = renderToStaticMarkup(
    createElement(CourseView, {
      course,
      assignments: [
        {
          ...lecture,
          readingIds: [],
          resources: [
            { label: "Notes", url: "https://example.com/notes" },
            { label: "Video", url: "https://example.com/video" },
          ],
        },
      ],
      units,
    }),
  );

  expect(html).toContain("Notes");
  expect(html).toContain("Video");
  expect(html).toContain("https://example.com/notes");
  expect(html).toContain("https://example.com/video");
  expect(html).not.toContain("Open resource");
});

test("shows an all-caught-up state instead of an up-next item", () => {
  const html = renderToStaticMarkup(
    createElement(CourseView, {
      course,
      assignments: [{ ...lecture, state: "complete" }],
      units,
    }),
  );

  expect(html).toContain("All caught up");
  expect(html).not.toContain("Up next");
  expect(html).toContain("100%");
});

test("exams list the units and lectures they cover", () => {
  const html = renderToStaticMarkup(
    createElement(CourseView, {
      course,
      assignments: [
        { ...lecture, id: "l1", title: "Lecture 1", unitId: "t1", readingIds: [] },
        {
          ...base,
          id: "e1",
          title: "Midterm",
          kind: "exam",
          unitId: "t1",
          unitIds: ["t1", "t2"],
          lectureIds: ["l1"],
        },
      ],
      units: [
        { id: "t1", title: "Circuits", position: 0 },
        { id: "t2", title: "Signals", position: 1 },
      ],
    }),
  );

  expect(html).toContain("Covers units: Unit 1: Circuits, Unit 2: Signals");
  expect(html).toContain("Covers lectures: Lecture 1");
  // Exams live in their own tab and are counted separately from unit progress.
  expect(html).toContain('role="tablist"');
  expect(html).toContain('id="course-panel-exams"');
  expect(html).toContain("0/1");
});

test("hidden assignments are omitted from the student view", () => {
  const html = renderToStaticMarkup(
    createElement(CourseView, {
      course,
      assignments: [
        { ...lecture, id: "l1", title: "Visible lecture", unitId: "t1", readingIds: [] },
        { ...lecture, id: "l2", title: "Hidden lecture", unitId: "t1", readingIds: [], hidden: true },
        {
          ...lecture,
          id: "e1",
          title: "Hidden exam",
          kind: "exam",
          unitId: "t1",
          readingIds: [],
          hidden: true,
        },
      ],
      units: [{ id: "t1", title: "Unit", position: 0 }],
    }),
  );

  expect(html).toContain("Visible lecture");
  expect(html).not.toContain("Hidden lecture");
  expect(html).not.toContain("Hidden exam");
  expect(html).toContain("0 of 1 completed");
});

test("extra assignments stay visible but do not count toward progress", () => {
  const html = renderToStaticMarkup(
    createElement(CourseView, {
      course,
      assignments: [
        { ...lecture, id: "l1", title: "Required lecture", unitId: "t1", readingIds: [], state: "complete" },
        {
          ...lecture,
          id: "l2",
          title: "Optional lecture",
          unitId: "t1",
          readingIds: [],
          extra: true,
        },
      ],
      units: [{ id: "t1", title: "Unit", position: 0 }],
      onSetProgress: () => {},
    }),
  );

  expect(html).toContain("Required lecture");
  expect(html).toContain("Optional lecture");
  expect(html).toContain("Extra");
  expect(html).toContain("1 of 1 completed");
  expect(html).toContain("100%");
  expect(html).toContain("1/1");
  expect(html).toContain("All caught up");
  expect(html).not.toContain("Up next");
  expect(html).toContain("Mark “Optional lecture” as complete");
});
