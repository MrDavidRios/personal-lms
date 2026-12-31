import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AssignmentCard from "@/components/AssignmentCard";
import { CollapsibleCard } from "@/components/CollapsibleCard";
import { newDraft } from "@/lib/drafts";

test("a closed card renders no body", () => {
  const child = createElement("input", { id: "x" });
  const closed = renderToStaticMarkup(
    <CollapsibleCard title="Closed" defaultOpen={false}>{child}</CollapsibleCard>,
  );
  const open = renderToStaticMarkup(
    <CollapsibleCard title="Open" defaultOpen={true}>{child}</CollapsibleCard>,
  );

  expect(closed).toContain("Closed");
  expect(closed).not.toContain("<input");
  expect(open).toContain('<input id="x"');
});

test("a collapsed assignment card renders no body controls", () => {
  const reading = { ...newDraft("reading", null), key: "reading-1", id: "reading-1", title: "Processes" };
  const props = {
    draft: { ...newDraft("homework", null), title: "Essay", readingIds: [reading.key] },
    topics: [{ key: "t1", id: "topic-1", title: "Virtualization", position: 0 }],
    readings: [reading],
    onOpenChange: () => {},
    onChange: () => {},
    onRemove: () => {},
  };

  const closed = renderToStaticMarkup(createElement(AssignmentCard, { ...props, open: false }));
  const open = renderToStaticMarkup(createElement(AssignmentCard, { ...props, open: true }));

  // The title is edited in the header, so it is present either way; everything
  // else in the body must stay unmounted while the card is closed.
  const bodyControls = /<(select|textarea)\b/;
  expect(closed).toContain('aria-label="Assignment title"');
  expect(closed).not.toMatch(bodyControls);
  expect(open).toMatch(bodyControls);
});

test("an empty title shows the kind-specific placeholder", () => {
  const props = {
    draft: { ...newDraft("project", null), title: "   " },
    topics: [],
    readings: [],
    onOpenChange: () => {},
    onChange: () => {},
    onRemove: () => {},
  };

  const html = renderToStaticMarkup(createElement(AssignmentCard, { ...props, open: false }));

  expect(html).toContain('placeholder="Untitled project"');
  expect(html).toContain('aria-label="Project title"');
  expect(html).toContain('aria-label="Expand Untitled project"');
});

test("a card states whether it is new, edited, or unchanged", () => {
  const props = {
    draft: { ...newDraft("homework", null), title: "Essay" },
    topics: [],
    readings: [],
    onOpenChange: () => {},
    onChange: () => {},
    onRemove: () => {},
  };

  const clean = renderToStaticMarkup(createElement(AssignmentCard, { ...props, open: false }));
  const fresh = renderToStaticMarkup(
    createElement(AssignmentCard, { ...props, open: false, status: "new" }),
  );
  const edited = renderToStaticMarkup(
    createElement(AssignmentCard, { ...props, open: false, status: "edited" }),
  );

  expect(clean).not.toContain("New");
  expect(clean).not.toContain("Edited");
  expect(fresh).toContain("New");
  expect(fresh).not.toContain("Edited");
  expect(edited).toContain("Edited");
  expect(edited).not.toContain("New");
});

test("the status chip follows the title in the header", () => {
  const props = {
    draft: { ...newDraft("homework", null), title: "A very long assignment title that overflows" },
    topics: [],
    readings: [],
    onOpenChange: () => {},
    onChange: () => {},
    onRemove: () => {},
  };

  const html = renderToStaticMarkup(
    createElement(AssignmentCard, { ...props, open: false, status: "new" }),
  );

  const title = html.indexOf('aria-label="Assignment title"');
  const chip = html.indexOf(">New<");

  expect(title).toBeGreaterThan(-1);
  expect(chip).toBeGreaterThan(title);
  // The chip follows the title field, inside the bar, so a long title can
  // neither hide it nor swallow its clicks.
  expect(html).toMatch(/aria-label="Assignment title"[^>]*\/><\/div><\/div><div[^>]*><span data-slot="badge"/);
  // The bar is the only expand/collapse control; the chevron is decoration.
  expect(html.match(/aria-label="Expand /g)).toHaveLength(1);
});

test("an editable title drops out of the body, leaving one title control", () => {
  const props = {
    draft: { ...newDraft("homework", null), title: "Essay" },
    topics: [],
    readings: [],
    onOpenChange: () => {},
    onChange: () => {},
    onRemove: () => {},
  };

  const open = renderToStaticMarkup(createElement(AssignmentCard, { ...props, open: true }));

  expect(open.match(/aria-label="Assignment title"/g)).toHaveLength(1);
  expect(open).not.toContain(">Title</");
});

test("a static card shows its body without a toggle", () => {
  const html = renderToStaticMarkup(
    <CollapsibleCard title="Course details" defaultOpen={false} collapsible={false}>
      <input id="y" />
    </CollapsibleCard>,
  );

  expect(html).toContain("Course details");
  expect(html).toContain('<input id="y"');
  expect(html).not.toContain("aria-expanded");
  expect(html).not.toContain("Expand section");
  // Without a chevron there is no chevron-sized spacer pushing the title right.
  expect(html).not.toContain('aria-hidden="true"');
});

test("only a newly added card focuses its title", () => {
  const props = {
    draft: { ...newDraft("homework", null), title: "" },
    topics: [],
    readings: [],
    onOpenChange: () => {},
    onChange: () => {},
    onRemove: () => {},
  };

  const saved = renderToStaticMarkup(createElement(AssignmentCard, { ...props, open: true }));
  const fresh = renderToStaticMarkup(
    createElement(AssignmentCard, { ...props, open: true, status: "new" }),
  );

  // Adding an assignment should put the caret in its title; a reopened saved
  // card must not steal focus from whatever the person is doing.
  expect(saved).not.toContain("autofocus");
  expect(fresh).toContain("autofocus");
});

test("a select checkbox appears only in bulk-selection mode", () => {
  const props = {
    draft: { ...newDraft("homework", null), title: "Essay" },
    topics: [],
    readings: [],
    onOpenChange: () => {},
    onChange: () => {},
    onRemove: () => {},
  };

  const normal = renderToStaticMarkup(
    createElement(AssignmentCard, { ...props, open: false }),
  );
  const selecting = renderToStaticMarkup(
    createElement(AssignmentCard, {
      ...props,
      open: false,
      selecting: true,
      selected: true,
    }),
  );

  expect(normal).not.toContain('aria-label="Select Essay"');
  expect(selecting).toContain('aria-label="Select Essay"');
  expect(selecting).toContain('aria-checked="true"');
});

test("a lecture card nests its linked reading as editable child content", () => {
  const reading = {
    ...newDraft("reading", null),
    key: "r1",
    id: "r1",
    title: "Chapter 1",
    resources: [{ label: "Resource", url: "https://example.com/chapter-1" }],
    description: "Read before class",
  };
  const props = {
    draft: { ...newDraft("lecture", null), title: "Lecture 1", readingIds: [reading.key] },
    topics: [],
    readings: [reading],
    open: true,
    onOpenChange: () => {},
    onChange: () => {},
    onRemove: () => {},
  };

  const html = renderToStaticMarkup(createElement(AssignmentCard, props));

  expect(html).toContain('value="Chapter 1"');
  expect(html).toContain('value="https://example.com/chapter-1"');
  expect(html).toContain('value="Read before class"');
  expect(html).toContain('aria-label="Unlink Chapter 1 from this item"');
  expect(html).toContain("New reading");
});
