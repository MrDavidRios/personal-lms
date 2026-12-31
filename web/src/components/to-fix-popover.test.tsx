import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ToFixPopover } from "@/components/ToFixPopover";
import { newDraft } from "@/lib/drafts";

test("shows a warning trigger with the unlinked reading count", () => {
  const readings = [
    { ...newDraft("reading", null), key: "reading-1", title: "Chapter 11.1–11.3" },
    { ...newDraft("reading", null), key: "reading-2", title: "Chapter 11.5" },
  ];
  const parents = [{ ...newDraft("lecture", null), key: "lecture-1", id: "l1", title: "Lecture 23" }];

  const html = renderToStaticMarkup(
    createElement(ToFixPopover, {
      readings,
      parents,
      onLink: () => {},
      onRemove: () => {},
    }),
  );

  expect(html).toContain("To fix");
  expect(html).toContain('aria-label="To fix: 2 issues"');
  expect(html).toContain(">2</span>");
});

test("renders nothing when there is nothing to fix", () => {
  const html = renderToStaticMarkup(
    createElement(ToFixPopover, {
      readings: [],
      parents: [],
      onLink: () => {},
      onRemove: () => {},
    }),
  );

  expect(html).toBe("");
});
