import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CourseView from "@/components/CourseView";
import type { AssignmentDto, CourseDto, TopicDto } from "@shared/model";

const base = {
  description: null,
  link: null,
  startDate: null,
  dueDate: null,
  remindAtStart: false,
  remindBefore: [],
  topicId: null,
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

const topics: TopicDto[] = [];

test("readings render inside their parent and do not add to completion counts", () => {
  const html = renderToStaticMarkup(
    createElement(CourseView, {
      course,
      assignments: [lecture, reading],
      topics,
    }),
  );

  expect(html).toContain("0 of 1 completed");
  expect(html).toContain("Chapter 1");
  expect(html).toContain("Read before class");
  // No standalone reading card or kind badge.
  expect(html).not.toContain(">reading</");
  expect(html.match(/data-slot="card"/g)).toHaveLength(1);
});
