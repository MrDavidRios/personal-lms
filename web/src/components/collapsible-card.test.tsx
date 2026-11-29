import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AssignmentCard from "@/components/AssignmentCard";
import { CollapsibleCard } from "@/components/CollapsibleCard";
import { newDraft } from "@/lib/drafts";

test("a closed card renders no body", () => {
  const child = createElement("input", { id: "x" });
  const closed = renderToStaticMarkup(
    createElement(CollapsibleCard, { title: "Closed", defaultOpen: false, children: child }),
  );
  const open = renderToStaticMarkup(
    createElement(CollapsibleCard, { title: "Open", defaultOpen: true, children: child }),
  );

  expect(closed).toContain("Closed");
  expect(closed).not.toContain("<input");
  expect(open).toContain('<input id="x"');
});

test("a collapsed assignment card renders no form controls", () => {
  const props = {
    draft: { ...newDraft("homework", null), title: "Essay" },
    topics: [{ key: "t1", id: "topic-1", title: "Virtualization", position: 0 }],
    readings: [{ id: "reading-1", title: "Processes" }],
    onOpenChange: () => {},
    onChange: () => {},
    onRemove: () => {},
  };

  const closed = renderToStaticMarkup(createElement(AssignmentCard, { ...props, open: false }));
  const open = renderToStaticMarkup(createElement(AssignmentCard, { ...props, open: true }));

  const controls = /<(input|select|textarea)\b/;
  expect(closed).toContain("Essay");
  expect(closed).not.toMatch(controls);
  expect(open).toMatch(controls);
});
