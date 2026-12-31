import { Check, ChevronRight, ExternalLink, Pencil } from "lucide-react";
import { useId, useState } from "react";
import { Page } from "@/components/Page";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardDescription, CardTitle } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { formatDateTime } from "@/lib/format";
import { unitLabel } from "@/lib/units";
import { cn } from "@/lib/utils";
import type { AssignmentDto, CourseDto, ProgressState, UnitDto } from "@shared/model";

type ProgressHandler = (assignmentId: string, state: ProgressState) => void;

type Props = {
  course: CourseDto;
  assignments: AssignmentDto[];
  units: UnitDto[];
  /** Offered only to a person who also teaches this course. */
  onSwitchView?: (() => void) | undefined;
  onSetProgress?: ProgressHandler | undefined;
};

type Section = {
  id: string;
  /** Null when there is nowhere to put a heading (no units and only uncategorized items). */
  title: string | null;
  assignments: AssignmentDto[];
};

const UNCATEGORIZED_ID = "__uncategorized__";

function ProgressBar({
  value,
  max,
  label,
  className,
}: {
  value: number;
  max: number;
  label: string;
  className?: string | undefined;
}) {
  const percent = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function AssignmentRow({
  assignment,
  readings,
  linkedUnits,
  linkedLectures,
  onSetProgress,
}: {
  assignment: AssignmentDto;
  readings: AssignmentDto[];
  linkedUnits: string[];
  linkedLectures: AssignmentDto[];
  onSetProgress?: ProgressHandler | undefined;
}) {
  const complete = assignment.state === "complete";
  return (
    <Card size="sm" className={cn("gap-0 py-0 transition-colors", complete && "bg-muted/40")}>
      <div className="flex items-start gap-3 px-3 py-2.5 sm:px-4">
        {onSetProgress && (
          <Checkbox
            checked={complete}
            onCheckedChange={(checked) =>
              onSetProgress(assignment.id, checked === true ? "complete" : "incomplete")
            }
            aria-label={`Mark “${assignment.title}” as ${complete ? "not complete" : "complete"}`}
            className="mt-0.5"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <CardTitle
              className={cn("text-sm leading-snug", complete && "text-muted-foreground")}
            >
              {assignment.title}
            </CardTitle>
            <Badge variant="secondary">{assignment.kind}</Badge>
          </div>
          <CardDescription className="flex flex-col gap-1">
            {assignment.description && <span>{assignment.description}</span>}
            {(assignment.startDate || assignment.dueDate) && (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                {assignment.startDate && (
                  <span className="rounded bg-muted px-1.5 py-0.5">
                    Starts {formatDateTime(assignment.startDate)}
                  </span>
                )}
                {assignment.dueDate && (
                  <span className="rounded bg-muted px-1.5 py-0.5">
                    Due {formatDateTime(assignment.dueDate)}
                  </span>
                )}
              </span>
            )}
            {readings.length > 0 && (
              <div className="mt-1 flex flex-col gap-1" aria-label="Readings">
                {readings.map((reading) => (
                  <div
                    key={reading.id}
                    className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-sm text-foreground"
                  >
                    <div className="min-w-0">
                      <span className="font-medium">{reading.title}</span>
                      {reading.description && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {reading.description}
                        </span>
                      )}
                    </div>
                    {reading.resources.map((resource, index) => (
                      <a
                        key={`${resource.url}-${index}`}
                        href={resource.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground underline hover:text-foreground"
                      >
                        Open <ExternalLink aria-hidden="true" className="size-3" />
                      </a>
                    ))}
                  </div>
                ))}
              </div>
            )}
            {(linkedUnits.length > 0 || linkedLectures.length > 0) && (
              <div className="mt-0.5 flex flex-col gap-1 text-xs text-muted-foreground">
                {linkedUnits.length > 0 && (
                  <p>
                    Covers units: {linkedUnits.join(", ")}
                  </p>
                )}
                {linkedLectures.length > 0 && (
                  <p>
                    Covers lectures: {linkedLectures.map((lecture) => lecture.title).join(", ")}
                  </p>
                )}
              </div>
            )}
            {assignment.resources.length > 0 && (
              <div className="mt-0.5 flex flex-wrap gap-1.5">
                {assignment.resources.map((resource, index) => (
                  <a
                    key={`${resource.url}-${index}`}
                    href={resource.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                  >
                    {resource.label} <ExternalLink aria-hidden="true" className="size-3" />
                  </a>
                ))}
              </div>
            )}
          </CardDescription>
        </div>
      </div>
    </Card>
  );
}

function SectionBlock({
  section,
  open,
  onToggle,
  readingsById,
  unitLabelsById,
  assignmentsById,
  onSetProgress,
}: {
  section: Section;
  open: boolean;
  onToggle: () => void;
  readingsById: Map<string, AssignmentDto>;
  unitLabelsById: Map<string, string>;
  assignmentsById: Map<string, AssignmentDto>;
  onSetProgress?: ProgressHandler | undefined;
}) {
  const contentId = useId();
  const done = doneCount(section.assignments);
  const total = section.assignments.length;
  const complete = total > 0 && done === total;

  const list = (
    <ul id={contentId} className="flex flex-col gap-2">
      {section.assignments.map((assignment) => (
        <li key={assignment.id}>
          <AssignmentRow
            assignment={assignment}
            readings={assignment.readingIds
              .map((id) => readingsById.get(id))
              .filter((reading): reading is AssignmentDto => Boolean(reading))}
            linkedUnits={assignment.unitIds
              .map((id) => unitLabelsById.get(id))
              .filter((label): label is string => Boolean(label))}
            linkedLectures={assignment.lectureIds
              .map((id) => assignmentsById.get(id))
              .filter((lecture): lecture is AssignmentDto => Boolean(lecture))}
            onSetProgress={onSetProgress}
          />
        </li>
      ))}
    </ul>
  );

  // Without units there is no heading to collapse, so show the items directly.
  if (section.title === null) return list;

  return (
    <section className="flex flex-col gap-2">
      <div className="sticky top-0 z-10 -mx-2 flex items-center gap-3 rounded-lg bg-background/90 px-2 py-2 backdrop-blur">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? contentId : undefined}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none",
              open && "rotate-90",
            )}
          />
          <h2 className="truncate text-base font-semibold">{section.title}</h2>
          {complete && (
            <span className="grid size-4 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <Check aria-hidden="true" className="size-3" strokeWidth={3} />
            </span>
          )}
        </button>
        <div className="flex shrink-0 items-center gap-2">
          <ProgressBar
            value={done}
            max={total}
            label={`${section.title} progress`}
            className="hidden h-1.5 w-24 sm:block"
          />
          <span className="text-sm text-muted-foreground tabular-nums">
            {done}/{total}
          </span>
        </div>
      </div>
      {open && list}
    </section>
  );
}

const doneCount = (items: AssignmentDto[]) => items.filter((item) => item.state === "complete").length;

// Read-only view for students, with per-assignment progress tracking.
export default function CourseView({ course, assignments, units, onSwitchView, onSetProgress }: Props) {
  // Hidden assignments stay in the teacher editor; the student view drops them.
  const visibleAssignments = assignments.filter((assignment) => !assignment.hidden);
  // Readings are informational children: they render inside their parents and
  // never count as separate items or get their own progress checkbox.
  const items = visibleAssignments.filter((assignment) => assignment.kind !== "reading");
  const completed = doneCount(items);
  const percent = items.length > 0 ? Math.round((completed / items.length) * 100) : 0;
  const readingsById = new Map(
    visibleAssignments
      .filter((assignment) => assignment.kind === "reading")
      .map((assignment) => [assignment.id, assignment]),
  );
  const unitIds = new Set(units.map((unit) => unit.id));
  const unitLabelsById = new Map(
    units.map((unit, index) => [unit.id, unitLabel(index, unit.title)]),
  );
  const assignmentsById = new Map(
    visibleAssignments.map((assignment) => [assignment.id, assignment]),
  );
  const groups = units
    .map((unit) => ({
      unit,
      assignments: items.filter((assignment) => assignment.unitId === unit.id),
    }))
    .filter((group) => group.assignments.length > 0);
  const uncategorized = items.filter(
    (assignment) => !assignment.unitId || !unitIds.has(assignment.unitId),
  );
  const sections: Section[] = [
    ...groups.map(({ unit, assignments: unitAssignments }) => ({
      id: unit.id,
      title: unitLabelsById.get(unit.id) ?? unit.title,
      assignments: unitAssignments,
    })),
    ...(uncategorized.length > 0
      ? [
          {
            id: UNCATEGORIZED_ID,
            title: units.length > 0 ? "Uncategorized" : null,
            assignments: uncategorized,
          },
        ]
      : []),
  ];

  // The current section is the first one with something left to do. It starts
  // open while finished and future sections stay collapsed out of the way.
  const currentSectionId =
    sections.find((section) => doneCount(section.assignments) < section.assignments.length)?.id ?? null;
  // Only sections the student has explicitly toggled get an entry; the rest
  // follow the current section, so it opens automatically as progress moves on.
  const [openOverrides, setOpenOverrides] = useState<Record<string, boolean>>({});

  function toggleSection(section: Section) {
    const defaultOpen = section.id === currentSectionId;
    const nextOpen = !(openOverrides[section.id] ?? defaultOpen);
    setOpenOverrides((prev) => {
      const next = { ...prev };
      if (nextOpen === defaultOpen) delete next[section.id];
      else next[section.id] = nextOpen;
      return next;
    });
  }

  // First incomplete item in course order, used for the "Up next" callout.
  const nextAssignment = sections
    .flatMap((section) => section.assignments)
    .find((assignment) => assignment.state !== "complete");
  const allDone = items.length > 0 && completed === items.length;

  return (
    <Page className="lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <header className="lg:sticky lg:top-0">
        <h1 className="text-2xl font-semibold">{course.title}</h1>
        {course.description && <p className="mt-1 text-muted-foreground">{course.description}</p>}
        {course.sourceUrl && (
          <a
            href={course.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-sm text-muted-foreground underline"
          >
            Course materials on MIT OpenCourseWare <ExternalLink aria-hidden="true" className="size-3.5" />
          </a>
        )}
        {items.length > 0 && (
          <div className="mt-4 flex flex-col gap-1.5">
            <ProgressBar value={completed} max={items.length} label="Course progress" />
            <div className="flex items-baseline justify-between gap-2 text-sm text-muted-foreground">
              <p aria-live="polite" className="tabular-nums">
                {completed} of {items.length} completed
              </p>
              <span className="tabular-nums">{percent}%</span>
            </div>
          </div>
        )}
        {onSwitchView && (
          <Button variant="outline" size="sm" className="mt-3" onClick={onSwitchView}>
            <Pencil aria-hidden="true" /> Teacher view
          </Button>
        )}
      </header>
      <section className="flex min-w-0 flex-col gap-6">
        {items.length === 0 && <p className="text-muted-foreground">No assignments yet.</p>}
        {allDone && (
          <div className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
            <p className="font-medium">All caught up</p>
            <p className="text-muted-foreground">You’ve completed every item in this course.</p>
          </div>
        )}
        {nextAssignment && (
          <div className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-card px-4 py-3 ring-1 ring-foreground/5">
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Up next
            </span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <p className="font-heading text-base font-medium">{nextAssignment.title}</p>
                <Badge variant="secondary">{nextAssignment.kind}</Badge>
              </div>
              {nextAssignment.resources.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {nextAssignment.resources.map((resource, index) => (
                    <Button key={`${resource.url}-${index}`} asChild variant="outline" size="sm">
                      <a href={resource.url} target="_blank" rel="noreferrer">
                        {resource.label} <ExternalLink aria-hidden="true" />
                      </a>
                    </Button>
                  ))}
                </div>
              )}
            </div>
            {nextAssignment.dueDate && (
              <p className="text-xs text-muted-foreground">
                Due {formatDateTime(nextAssignment.dueDate)}
              </p>
            )}
          </div>
        )}
        {sections.map((section) => (
          <SectionBlock
            key={section.id}
            section={section}
            open={openOverrides[section.id] ?? section.id === currentSectionId}
            onToggle={() => toggleSection(section)}
            readingsById={readingsById}
            unitLabelsById={unitLabelsById}
            assignmentsById={assignmentsById}
            onSetProgress={onSetProgress}
          />
        ))}
      </section>
    </Page>
  );
}
