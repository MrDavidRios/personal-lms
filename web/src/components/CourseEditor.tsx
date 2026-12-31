import {
  ArrowLeft,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  Eye,
  EyeOff,
  FolderKanban,
  GraduationCap,
  PlayCircle,
  Plus,
  Trash2,
} from "lucide-react";
import { DropdownMenu, Tabs } from "radix-ui";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Link } from "react-router";
import AssignmentCard from "@/components/AssignmentCard";
import CourseSharing from "@/components/CourseSharing";
import CourseUnits from "@/components/CourseUnits";
import DeleteCourse from "@/components/DeleteCourse";
import { EditorSettingsCard } from "@/components/EditorSettingsCard";
import { ReadingEditor } from "@/components/ReadingEditor";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { useCourseEditor } from "@/hooks/useCourseEditor";
import { unitLabel } from "@/lib/units";
import { IDLE_SELECTION, selectedKeys, selectionReducer } from "@/lib/selection";
import type { Draft } from "@/lib/drafts";
import type { AssignmentDto, AssignmentKind, CourseDto, UnitDto } from "@shared/model";
import { assignmentKindSchema } from "@shared/schemas";

const TABS = [
  {
    kind: "lecture",
    label: "Lectures",
    icon: PlayCircle,
    addLabel: "Add lecture",
    empty: "Add a lecture with optional dates and student reminders.",
  },
  {
    kind: "homework",
    label: "Assignments",
    icon: ClipboardList,
    addLabel: "Add assignment",
    empty: "Add an assignment with optional dates and student reminders.",
  },
  {
    kind: "project",
    label: "Projects",
    icon: FolderKanban,
    addLabel: "Add project",
    empty: "Add a project with optional dates and student reminders.",
  },
  {
    kind: "exam",
    label: "Exams",
    icon: GraduationCap,
    addLabel: "Add exam",
    empty: "Add a quiz or exam and link the units and lectures it covers.",
  },
] as const;

const MENU_ITEM =
  "flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm whitespace-nowrap outline-none select-none focus:bg-accent focus:text-accent-foreground";

type Props = {
  course: CourseDto;
  assignments: AssignmentDto[];
  units: UnitDto[];
  onSaved: () => Promise<void>;
  /** Offered only to a person who also holds the student role in this course. */
  onSwitchView?: (() => void) | undefined;
};

// Teacher view. State and persistence are handled by useCourseEditor.
export default function CourseEditor({ course, assignments, units, onSaved, onSwitchView }: Props) {
  const editor = useCourseEditor({ course, assignments, units, onSaved });
  const [activeKind, setActiveKind] = useState<AssignmentKind>(
    () => TABS.find((tab) => assignments.some((assignment) => assignment.kind === tab.kind))?.kind ?? "homework",
  );
  const activeIndex = Math.max(0, TABS.findIndex((tab) => tab.kind === activeKind));

  const readings = editor.drafts.filter((draft) => draft.kind === "reading");
  const lectures = editor.drafts.filter((draft) => draft.kind === "lecture");
  // The link-existing menus read the latest list when they open, so they don't
  // need to re-render every card whenever a reading draft changes.
  const readingsRef = useRef(readings);
  useEffect(() => {
    readingsRef.current = readings;
  }, [readings]);
  const getReadings = useCallback(() => readingsRef.current, []);
  const linkedReadingKeys = new Set(
    editor.drafts
      .filter((draft) => draft.kind !== "reading")
      .flatMap((draft) => draft.readingIds),
  );
  const unlinkedReadings = readings.filter((reading) => !linkedReadingKeys.has(reading.key));

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const isOpen = (key: string) => !collapsed.has(key);

  const setDraftOpen = useCallback((key: string, open: boolean) => {
    setCollapsed((current) => {
      if (current.has(key) === !open) return current;
      const next = new Set(current);
      if (open) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const setAllOpen = useCallback((keys: string[], open: boolean) => {
    setCollapsed((current) => {
      const next = new Set(current);
      for (const key of keys) {
        if (open) next.delete(key);
        else next.add(key);
      }
      return next;
    });
  }, []);

  // Bulk selection is scoped to the visible tab: switching tabs clears it so a
  // hidden card can never be edited by surprise. The reducer owns mode selection,
  // selected keys, and the anchor last clicked without Shift.
  const [selection, dispatchSelection] = useReducer(selectionReducer, IDLE_SELECTION);
  const selecting = selection.mode === "selecting";

  const clearSelection = useCallback(() => {
    dispatchSelection({ type: "clear" });
  }, []);

  const selectGroup = useCallback((keys: string[]) => {
    dispatchSelection({ type: "selectGroup", keys });
  }, []);

  const toggleGroup = useCallback((keys: string[], select: boolean) => {
    dispatchSelection({ type: "toggleGroup", keys, select });
  }, []);

  // Every card of the visible tab, in the order the groups render them, so a
  // Shift+click can select the run between two cards.
  const orderedKeys = useMemo(() => {
    const drafts = editor.drafts.filter((draft) => draft.kind === activeKind);
    const knownUnits = new Set(editor.unitDrafts.map((unit) => unit.key));
    return [
      ...editor.unitDrafts.flatMap((unit) =>
        drafts.filter((draft) => draft.unitKey === unit.key).map((draft) => draft.key),
      ),
      ...drafts
        .filter((draft) => !draft.unitKey || !knownUnits.has(draft.unitKey))
        .map((draft) => draft.key),
    ];
  }, [editor.drafts, editor.unitDrafts, activeKind]);

  // The click handler stays stable so memoized cards are untouched by typing.
  const orderRef = useRef(orderedKeys);
  useEffect(() => {
    orderRef.current = orderedKeys;
  }, [orderedKeys]);

  const selectDraft = useCallback((key: string, select: boolean, range: boolean) => {
    // Shift extends an existing run; a plain click — or a Shift+click whose
    // anchor no longer exists — starts a new one at this card.
    dispatchSelection({ type: "select", order: orderRef.current, key, select, range });
  }, []);

  // Cmd/Ctrl+A selects every card of the visible tab. Text fields keep their
  // own select-all, and an open menu keeps the key for itself.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "a" || !(event.metaKey || event.ctrlKey)) return;
      if (event.altKey || event.shiftKey) return;

      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
          return;
        }
        if (target.closest('[role="menu"], [role="listbox"], [role="dialog"]')) return;
      }
      if (!orderRef.current.length) return;

      event.preventDefault();
      dispatchSelection({ type: "selectAll", order: orderRef.current });
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Drafts can vanish under the selection: removed one by one, discarded, or
  // replaced by a reload. Only keys that still exist count as selected.
  const draftKeys = useMemo(() => new Set(editor.drafts.map((draft) => draft.key)), [editor.drafts]);
  const activeSelection = useMemo(() => selectedKeys(selection, draftKeys), [selection, draftKeys]);

  function renderGroup(id: string, title: string | null, groupDrafts: Draft[]) {
    const allCollapsed = groupDrafts.every((draft) => !isOpen(draft.key));
    const allSelected = groupDrafts.every((draft) => activeSelection.has(draft.key));
    const toggleLabel = allCollapsed ? "Expand all" : "Collapse all";
    const groupKeys = groupDrafts.map((draft) => draft.key);
    const groupTitle = title ?? "uncategorized";
    return (
      <section key={id} className="flex flex-col">
        <div className="sticky top-0 z-10 -mx-4 flex min-h-9 items-center justify-between gap-2 bg-background px-4 pt-1 pb-1 sm:-mx-6 sm:px-6 lg:-mx-6 lg:px-6">
          {title && <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>}
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              aria-label={`${selecting && allSelected ? "Deselect" : "Select"} all ${groupTitle}`}
              onClick={() =>
                selecting ? toggleGroup(groupKeys, !allSelected) : selectGroup(groupKeys)
              }
            >
              {selecting && allSelected ? "Deselect all" : "Select all"}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground active:translate-y-0! active:bg-border"
              onClick={() => setAllOpen(groupKeys, allCollapsed)}
              aria-label={toggleLabel}
              title={toggleLabel}
            >
              {allCollapsed ? <ChevronsUpDown aria-hidden="true" /> : <ChevronsDownUp aria-hidden="true" />}
            </Button>
          </div>
        </div>
        <div className="mt-2 flex flex-col gap-2 pb-4">
          {groupDrafts.map((draft) => (
            <AssignmentCard
              key={draft.key}
              draft={draft}
              units={editor.unitDrafts}
              readings={readings}
              getReadings={getReadings}
              lectures={draft.kind === "exam" ? lectures : undefined}
              open={isOpen(draft.key)}
              status={editor.draftStatusByKey.get(draft.key)}
              selecting={selecting}
              selected={activeSelection.has(draft.key)}
              onSelect={selectDraft}
              onOpenChange={setDraftOpen}
              onChange={editor.updateDraft}
              onRemove={editor.removeDraft}
              onAddReading={editor.addReadingTo}
              onLinkReading={editor.linkReading}
              onUnlinkReading={editor.unlinkReading}
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    // Only the form area scrolls; course context and save actions stay visible.
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b bg-background px-4 py-3 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full items-center gap-4">
          <Link
            to="/"
            className="inline-flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft aria-hidden="true" className="size-4" /> Courses
          </Link>
          <h1
            className="min-w-0 truncate border-l pl-4 text-lg font-semibold"
            title={`Edit “${editor.title.trim() || "Untitled course"}”`}
          >
            Edit “{editor.title.trim() || "Untitled course"}”
          </h1>
          {onSwitchView && (
            <Button
              variant="outline"
              size="sm"
              className="ml-auto shrink-0"
              onClick={onSwitchView}
              disabled={editor.dirty || editor.saving}
              title={
                editor.dirty
                  ? "Save or discard your changes to see the student view"
                  : "See the course the way a student does"
              }
            >
              <Eye aria-hidden="true" /> Student view
            </Button>
          )}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
        <fieldset
          disabled={editor.saving}
          className="m-0 w-full min-w-0 border-0 p-0 lg:h-full lg:min-h-0"
          aria-label="Course editor"
        >
          <div className="w-full lg:h-full lg:min-h-0">
          {/* From lg up the sidebar is a full-height panel with its own scroll,
              pinned beside the assignment column. Below lg the whole page scrolls. */}
          <div className="flex flex-col gap-6 px-4 py-6 sm:px-6 lg:grid lg:h-full lg:min-h-0 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-0 lg:px-0 lg:py-0 2xl:grid-cols-[24rem_minmax(0,1fr)]">
            <aside className="flex flex-col gap-4 divide-y divide-border/70 lg:min-h-0 lg:gap-0 lg:overflow-y-auto lg:border-r lg:border-border lg:bg-muted/30 [&>*]:shrink-0">
              <EditorSettingsCard title="Course details" description="This information is visible to course members.">
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="title">Title</Label>
                    <Input id="title" value={editor.title} onChange={(e) => editor.setTitle(e.target.value)} />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="description">Description</Label>
                    <Textarea
                      id="description"
                      className="max-h-[180px] resize-none overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                      value={editor.description}
                      onChange={(e) => editor.setDescription(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="thumbnail-url">Thumbnail URL</Label>
                    <Input
                      id="thumbnail-url"
                      type="url"
                      placeholder="https://…"
                      value={editor.thumbnailUrl}
                      onChange={(e) => editor.setThumbnailUrl(e.target.value)}
                    />
                    {editor.thumbnailUrl.trim() && (
                      <img
                        src={editor.thumbnailUrl.trim()}
                        alt=""
                        className="aspect-video w-full rounded-lg object-cover ring-1 ring-foreground/10"
                      />
                    )}
                  </div>
                  {course.sourceUrl && (
                    <a
                      href={course.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm text-muted-foreground underline"
                    >
                      View on MIT OpenCourseWare
                    </a>
                  )}
                </div>
              </EditorSettingsCard>

              <CourseUnits
                units={editor.unitDrafts}
                onAdd={editor.addUnit}
                onUpdate={editor.updateUnit}
                onRemove={editor.removeUnit}
                onMove={editor.moveUnit}
              />

              <CourseSharing
                courseId={course.id}
                roles={course.roles}
                onChanged={onSaved}
                disabled={editor.dirty || editor.saving}
              />

              <DeleteCourse courseId={course.id} title={editor.title} />
            </aside>

            <section
              aria-labelledby="assignments-heading"
              className="flex w-full min-w-0 flex-col lg:min-h-0 lg:overflow-y-auto lg:px-6"
            >
              {/* Vertical padding lives inside the scrollport: padding on the
                  scroll container itself offsets sticky group headers from the
                  top edge, leaving a gap above them while scrolling. */}
              <div className="flex flex-col gap-4 lg:py-5">
              <h2 id="assignments-heading" className="sr-only">
                Assignments
              </h2>

              <Tabs.Root
                value={activeKind}
                onValueChange={(value) => {
                  const parsed = assignmentKindSchema.safeParse(value);
                  if (parsed.success) setActiveKind(parsed.data);
                  clearSelection();
                }}
              >
                <Tabs.List
                  aria-label="Assignment type"
                  className="relative flex items-center gap-1 rounded-lg bg-muted p-1"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-1rem)/4)] rounded-md bg-card shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
                    style={{ transform: `translateX(${activeIndex * 100}%) translateX(${activeIndex * 4}px)` }}
                  />
                  {TABS.map((tab) => {
                    const count = editor.drafts.filter((draft) => draft.kind === tab.kind).length;
                    return (
                      <Tabs.Trigger
                        key={tab.kind}
                        value={tab.kind}
                        className="relative z-10 inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground data-[state=active]:text-foreground sm:gap-1.5 sm:px-3 sm:text-sm"
                      >
                        {tab.label}
                        <span className="hidden tabular-nums sm:inline">({count})</span>
                      </Tabs.Trigger>
                    );
                    })}
                </Tabs.List>

                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const drafts = editor.drafts.filter((draft) => draft.kind === tab.kind);
                  return (
                    <Tabs.Content
                      key={tab.kind}
                      value={tab.kind}
                      className="mt-4 flex flex-col data-[state=inactive]:hidden"
                    >
                      {drafts.length === 0 ? (
                        <div className="flex flex-col items-center rounded-xl border bg-card px-6 py-12 text-center">
                          <div className="rounded-full bg-secondary p-3 text-primary">
                            <Icon aria-hidden="true" className="size-6" />
                          </div>
                          <h3 className="mt-4 font-medium">No {tab.label.toLowerCase()} yet</h3>
                          <p className="mt-1 max-w-sm text-sm text-muted-foreground">{tab.empty}</p>
                          <Button className="mt-5" onClick={() => editor.addDraft(tab.kind)}>
                            <Plus /> {tab.addLabel}
                          </Button>
                        </div>
                      ) : (
                        <>
                          {editor.unitDrafts.map((unit, index) => {
                            const unitAssignments = drafts.filter((draft) => draft.unitKey === unit.key);
                            if (!unitAssignments.length) return null;
                            return renderGroup(
                              `unit-${unit.key}`,
                              unitLabel(index, unit.title),
                              unitAssignments,
                            );
                          })}
                          {(() => {
                            const knownKeys = new Set(editor.unitDrafts.map((unit) => unit.key));
                            const uncategorized = drafts.filter(
                              (draft) => !draft.unitKey || !knownKeys.has(draft.unitKey),
                            );
                            if (!uncategorized.length) return null;
                            return renderGroup(
                              "uncategorized",
                              editor.unitDrafts.length > 0 ? "Uncategorized" : null,
                              uncategorized,
                            );
                          })()}
                          <Button
                            variant="outline"
                            onClick={() => editor.addDraft(tab.kind)}
                            aria-label={tab.addLabel}
                            className="h-10 w-full text-muted-foreground hover:text-foreground"
                          >
                            <Plus /> {tab.addLabel}
                          </Button>
                        </>
                      )}
                    </Tabs.Content>
                  );
                })}
              </Tabs.Root>

              {unlinkedReadings.length > 0 && (
                <section aria-labelledby="unlinked-readings-heading" className="flex flex-col gap-2">
                  <div>
                    <h3 id="unlinked-readings-heading" className="text-sm font-medium text-muted-foreground">
                      Unlinked readings
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Not attached to a lecture or assignment yet. Link them from a parent item, or remove them.
                    </p>
                  </div>
                  {unlinkedReadings.map((reading) => (
                    <ReadingEditor
                      key={reading.key}
                      reading={reading}
                      onChange={editor.updateDraft}
                      action={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => editor.removeDraft(reading.key)}
                          aria-label={`Remove ${reading.title.trim() || "untitled reading"}`}
                          title="Remove reading"
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      }
                    />
                  ))}
                </section>
              )}
              </div>
            </section>
            </div>
          </div>
        </fieldset>
      </div>

      <footer className="flex shrink-0 flex-col border-t bg-background px-4 py-3 sm:px-6 lg:px-8">
        {selecting && (
          <div
            role="region"
            aria-label="Bulk edit"
            aria-keyshortcuts="Meta+A Control+A"
            className="flex flex-wrap items-center gap-2 pb-3"
          >
            <p className="text-sm font-medium" aria-live="polite">
              {activeSelection.size} selected
            </p>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <Button variant="outline" size="sm" disabled={editor.saving || activeSelection.size === 0}>
                  Move to unit <ChevronDown aria-hidden="true" />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  side="top"
                  align="start"
                  sideOffset={4}
                  className="z-50 max-h-72 w-52 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
                >
                  <DropdownMenu.Label className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                    Move selected to
                  </DropdownMenu.Label>
                  <DropdownMenu.Item
                    onSelect={() => editor.moveToUnit(activeSelection, null)}
                    className={MENU_ITEM}
                  >
                    No unit
                  </DropdownMenu.Item>
                  {editor.unitDrafts.map((unit, index) => (
                    <DropdownMenu.Item
                      key={unit.key}
                      onSelect={() => editor.moveToUnit(activeSelection, unit.key)}
                      className={MENU_ITEM}
                    >
                      {unitLabel(index, unit.title)}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <Button variant="outline" size="sm" disabled={editor.saving || activeSelection.size === 0}>
                  Visibility <ChevronDown aria-hidden="true" />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  side="top"
                  align="start"
                  sideOffset={4}
                  className="z-50 w-56 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
                >
                  <DropdownMenu.Label className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                    Change visibility of selected
                  </DropdownMenu.Label>
                  <DropdownMenu.Item
                    onSelect={() => editor.setHiddenMany(activeSelection, true)}
                    className={MENU_ITEM}
                  >
                    <EyeOff aria-hidden="true" /> Hide from students
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    onSelect={() => editor.setHiddenMany(activeSelection, false)}
                    className={MENU_ITEM}
                  >
                    <Eye aria-hidden="true" /> Show to students
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            <Button
              variant="destructive"
              size="sm"
              disabled={editor.saving || activeSelection.size === 0}
              onClick={() => {
                editor.removeMany(activeSelection);
                clearSelection();
              }}
            >
              <Trash2 aria-hidden="true" /> Remove
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={clearSelection}
              disabled={editor.saving}
            >
              Done
            </Button>
          </div>
        )}
        <div
          className={
            selecting
              ? "flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between"
              : "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          }
        >
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {editor.saving ? "Saving changes…" : editor.dirty ? editor.changeSummary : "All changes saved"}
          </p>
          <div className="flex items-center justify-end gap-2">
            {editor.dirty && (
              <Button variant="ghost" onClick={editor.discard} disabled={editor.saving}>
                Discard
              </Button>
            )}
            <Button onClick={() => { void editor.save(); }} disabled={!editor.dirty || editor.saving}>
              {editor.saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}
