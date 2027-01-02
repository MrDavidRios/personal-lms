import {
  BookOpen,
  Check,
  ClipboardCheck,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderKanban,
  Pencil,
  PlayCircle,
} from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/Page";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { Tooltip } from "@/components/ui/Tooltip";
import { formatDateTime } from "@/lib/format";
import { unitLabel } from "@/lib/units";
import { cn } from "@/lib/utils";
import type { AssignmentDto, AssignmentKind, CourseDto, ProgressState, UnitDto } from "@shared/model";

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
  /** What the sidebar calls this section, e.g. "Unit 1" or "Other". */
  shortLabel: string | null;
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

function kindLabel(kind: AssignmentKind) {
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

function KindIcon({ kind, className }: { kind: AssignmentKind; className?: string }) {
  const Icon =
    kind === "lecture"
      ? PlayCircle
      : kind === "homework"
        ? ClipboardList
        : kind === "project"
          ? FolderKanban
          : kind === "exam"
            ? ClipboardCheck
            : FileText;
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-4 shrink-0 text-muted-foreground", className)}
    />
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
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-lg px-2.5 py-2 transition-colors hover:bg-muted/40",
        complete && "bg-muted/30",
      )}
    >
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
      <KindIcon kind={assignment.kind} className="mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3
          className={cn(
            "text-sm leading-snug font-medium",
            complete && "text-muted-foreground line-through",
          )}
        >
          <span className="sr-only">{assignment.kind}: </span>
          {assignment.title}
          {assignment.extra && (
            <Badge variant="outline" className="ml-1.5 align-middle">
              Extra
            </Badge>
          )}
        </h3>
        {assignment.description && (
          <p className="text-xs text-muted-foreground">{assignment.description}</p>
        )}
        {(assignment.startDate || assignment.dueDate) && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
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
          </p>
        )}
        {readings.length > 0 && (
          <ul className="mt-0.5 flex flex-col gap-1" aria-label="Readings">
            {readings.map((reading) => (
              <li
                key={reading.id}
                className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 px-2 py-1 text-xs text-foreground"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <FileText aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="font-medium">{reading.title}</span>
                  {reading.description && (
                    <span className="truncate text-muted-foreground">{reading.description}</span>
                  )}
                </div>
                {reading.resources.map((resource, index) => (
                  <a
                    key={`${resource.url}-${index}`}
                    href={resource.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 text-muted-foreground underline hover:text-foreground"
                  >
                    Open <ExternalLink aria-hidden="true" className="size-3" />
                  </a>
                ))}
              </li>
            ))}
          </ul>
        )}
        {(linkedUnits.length > 0 || linkedLectures.length > 0) && (
          <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            {linkedUnits.length > 0 && <p>Covers units: {linkedUnits.join(", ")}</p>}
            {linkedLectures.length > 0 && (
              <p>Covers lectures: {linkedLectures.map((lecture) => lecture.title).join(", ")}</p>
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
      </div>
    </div>
  );
}

function AssignmentItems({
  assignments,
  listId,
  className,
  readingsById,
  unitLabelsById,
  assignmentsById,
  onSetProgress,
}: {
  assignments: AssignmentDto[];
  listId?: string | undefined;
  className?: string | undefined;
  readingsById: Map<string, AssignmentDto>;
  unitLabelsById: Map<string, string>;
  assignmentsById: Map<string, AssignmentDto>;
  onSetProgress?: ProgressHandler | undefined;
}) {
  return (
    <ul id={listId} className={cn("flex flex-col gap-0.5 p-2 sm:p-3", className)}>
      {assignments.map((assignment) => (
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
}

function ProgressSummary({
  title,
  items,
}: {
  title: string;
  items: AssignmentDto[];
}) {
  if (items.length === 0) return null;
  const done = doneCount(items);
  const total = items.length;
  const complete = total > 0 && done === total;
  return (
    <div className="flex shrink-0 items-center gap-2">
      {complete && (
        <span className="grid size-4 place-items-center rounded-full bg-primary text-primary-foreground">
          <Check aria-hidden="true" className="size-3" strokeWidth={3} />
        </span>
      )}
      <ProgressBar
        value={done}
        max={total}
        label={`${title} progress`}
        className="hidden h-1.5 w-24 sm:block"
      />
      <span className="text-sm text-muted-foreground tabular-nums">
        {done}/{total}
      </span>
    </div>
  );
}

function UnitCard({
  section,
  readingsById,
  unitLabelsById,
  assignmentsById,
  onSetProgress,
}: {
  section: Section;
  readingsById: Map<string, AssignmentDto>;
  unitLabelsById: Map<string, string>;
  assignmentsById: Map<string, AssignmentDto>;
  onSetProgress?: ProgressHandler | undefined;
}) {
  const contentId = `unit-${section.id}`;

  const list = (
    <AssignmentItems
      assignments={section.assignments}
      listId={contentId}
      className={cn(section.title === null && "scroll-mt-4")}
      readingsById={readingsById}
      unitLabelsById={unitLabelsById}
      assignmentsById={assignmentsById}
      onSetProgress={onSetProgress}
    />
  );

  // Without units there is no heading to frame, so show the items directly.
  if (section.title === null) return list;

  return (
    <Card className="scroll-mt-6 gap-0 py-0">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <h2 className="min-w-0 text-base font-semibold">{section.title}</h2>
        <ProgressSummary title={section.title} items={progressItemsOf(section.assignments)} />
      </div>
      {list}
    </Card>
  );
}

function ExamsCard({
  exams,
  readingsById,
  unitLabelsById,
  assignmentsById,
  onSetProgress,
}: {
  exams: AssignmentDto[];
  readingsById: Map<string, AssignmentDto>;
  unitLabelsById: Map<string, string>;
  assignmentsById: Map<string, AssignmentDto>;
  onSetProgress?: ProgressHandler | undefined;
}) {
  if (exams.length === 0) {
    return <p className="text-muted-foreground">No exams yet.</p>;
  }
  return (
    <Card className="gap-0 py-0">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <h2 className="min-w-0 text-base font-semibold">Exams</h2>
        <ProgressSummary title="Exams" items={progressItemsOf(exams)} />
      </div>
      <AssignmentItems
        assignments={exams}
        readingsById={readingsById}
        unitLabelsById={unitLabelsById}
        assignmentsById={assignmentsById}
        onSetProgress={onSetProgress}
      />
    </Card>
  );
}

function CourseSummary({
  course,
  items,
  completed,
  percent,
}: {
  course: CourseDto;
  items: AssignmentDto[];
  completed: number;
  percent: number;
}) {
  return (
    <>
      {course.description && <p className="mt-1 text-muted-foreground">{course.description}</p>}
      {course.sourceUrl && (
        <a
          href={course.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-1 text-sm text-muted-foreground underline"
        >
          Course materials on MIT OpenCourseWare{" "}
          <ExternalLink aria-hidden="true" className="size-3.5" />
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
    </>
  );
}

const doneCount = (items: AssignmentDto[]) =>
  items.filter((item) => item.state === "complete").length;

// Extra items stay visible and can be completed, but never count toward progress.
const progressItemsOf = (items: AssignmentDto[]) => items.filter((item) => !item.extra);

// Read-only view for students, with per-assignment progress tracking.
export default function CourseView({
  course,
  assignments,
  units,
  onSwitchView,
  onSetProgress,
}: Props) {
  // Hidden assignments stay in the teacher editor; the student view drops them.
  const visibleAssignments = assignments.filter((assignment) => !assignment.hidden);
  // Readings are informational children: they render inside their parents and
  // never count as separate items or get their own progress checkbox.
  const items = visibleAssignments.filter((assignment) => assignment.kind !== "reading");
  const progressItems = progressItemsOf(items);
  const completed = doneCount(progressItems);
  const percent = progressItems.length > 0 ? Math.round((completed / progressItems.length) * 100) : 0;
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
  const unitItems = items.filter((assignment) => assignment.kind !== "exam");
  const exams = items.filter((assignment) => assignment.kind === "exam");
  const groups = units
    .map((unit, index) => ({
      unit,
      index,
      assignments: unitItems.filter((assignment) => assignment.unitId === unit.id),
    }))
    .filter((group) => group.assignments.length > 0);
  const uncategorized = unitItems.filter(
    (assignment) => !assignment.unitId || !unitIds.has(assignment.unitId),
  );
  const sections: Section[] = [
    ...groups.map(({ unit, index, assignments: unitAssignments }) => ({
      id: unit.id,
      shortLabel: `Unit ${index + 1}`,
      title: unitLabelsById.get(unit.id) ?? unit.title,
      assignments: unitAssignments,
    })),
    ...(uncategorized.length > 0
      ? [
          {
            id: UNCATEGORIZED_ID,
            shortLabel: units.length > 0 ? "Other" : null,
            title: units.length > 0 ? "Uncategorized" : null,
            assignments: uncategorized,
          },
        ]
      : []),
  ];

  // The current section is the first one with something left to do; the sidebar
  // highlights it until the student picks another section to jump to.
  const currentSectionId =
    sections.find((section) => {
      const sectionProgress = progressItemsOf(section.assignments);
      return doneCount(sectionProgress) < sectionProgress.length;
    })?.id ??
    sections[0]?.id ??
    null;
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const activeSectionId = selectedSectionId ?? currentSectionId;
  const [tab, setTab] = useState<"units" | "exams">("units");
  const tabs = [
    {
      id: "units" as const,
      label: "Coursework",
      count: sections.reduce((sum, section) => sum + progressItemsOf(section.assignments).length, 0),
    },
    { id: "exams" as const, label: "Exams", count: progressItemsOf(exams).length },
  ];

  function goToSection(id: string) {
    setTab("units");
    setSelectedSectionId(id);
    requestAnimationFrame(() => {
      document.getElementById(`unit-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  // First incomplete required item in course order, used for the "Up next" callout.
  const nextAssignment = [
    ...sections.flatMap((section) => progressItemsOf(section.assignments)),
    ...progressItemsOf(exams),
  ].find((assignment) => assignment.state !== "complete");
  const allDone = progressItems.length > 0 && completed === progressItems.length;

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <aside className="hidden w-72 shrink-0 flex-col overflow-y-auto border-r border-border bg-card lg:flex">
        <div className="border-b p-4">
          <div className="flex flex-col gap-2">
            <p className="text-base leading-snug font-semibold text-foreground">{course.title}</p>
            {course.thumbnailUrl ? (
              <img
                src={course.thumbnailUrl}
                alt=""
                className="aspect-video w-full rounded-md object-cover"
              />
            ) : (
              <span className="grid aspect-video w-full place-items-center rounded-md bg-primary/15 text-primary">
                <BookOpen aria-hidden="true" className="size-8" />
              </span>
            )}
          </div>
          <div className="px-1 text-sm">
            <CourseSummary
              course={course}
              items={progressItems}
              completed={completed}
              percent={percent}
            />
          </div>
          {onSwitchView && (
            <Button variant="outline" size="sm" className="mt-3 w-full" onClick={onSwitchView}>
              <Pencil aria-hidden="true" /> Teacher view
            </Button>
          )}
        </div>
        {sections.some((section) => section.shortLabel) && (
          <nav aria-label="Course units" className="flex flex-col divide-y divide-border/60">
            {sections.map((section) => {
              if (!section.shortLabel) return null;
              const active = section.id === activeSectionId;
              const sectionProgress = progressItemsOf(section.assignments);
              const done = doneCount(sectionProgress);
              const complete = sectionProgress.length > 0 && done === sectionProgress.length;
              return (
                <a
                  key={section.id}
                  href={`#unit-${section.id}`}
                  aria-current={active ? "true" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    goToSection(section.id);
                  }}
                  className={cn(
                    "flex flex-col gap-0.5 border-l-4 px-4 py-3 transition-colors",
                    active
                      ? "border-l-primary bg-accent/50"
                      : "border-l-transparent hover:bg-muted/50",
                  )}
                >
                  <span className="text-[0.68rem] font-medium tracking-wide text-muted-foreground uppercase">
                    {section.shortLabel}
                  </span>
                  <span className="flex items-center gap-1.5 text-sm leading-snug font-medium">
                    <span className="min-w-0">{section.title}</span>
                    {complete && (
                      <Check
                        aria-label="Complete"
                        className="size-3.5 shrink-0 text-primary"
                        strokeWidth={3}
                      />
                    )}
                  </span>
                </a>
              );
            })}
          </nav>
        )}
      </aside>

      <Page className="min-w-0 flex-1">
        <div className="mx-auto flex max-w-5xl flex-col gap-6">
          <header>
            <h1 className="text-2xl font-semibold sm:text-3xl">{course.title}</h1>
            <div className="lg:hidden">
              <CourseSummary
                course={course}
                items={progressItems}
                completed={completed}
                percent={percent}
              />
              {onSwitchView && (
                <Button variant="outline" size="sm" className="mt-3" onClick={onSwitchView}>
                  <Pencil aria-hidden="true" /> Teacher view
                </Button>
              )}
            </div>
          </header>
          {items.length === 0 && <p className="text-muted-foreground">No assignments yet.</p>}
          {allDone && (
            <div className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
              <p className="font-medium">All caught up</p>
              <p className="text-muted-foreground">You’ve completed every required item in this course.</p>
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
                  <Tooltip content={kindLabel(nextAssignment.kind)}>
                    <span
                      tabIndex={0}
                      className="inline-flex shrink-0 items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <KindIcon kind={nextAssignment.kind} />
                    </span>
                  </Tooltip>
                </div>
                {nextAssignment.resources.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {nextAssignment.resources.map((resource, index) => (
                      <Button
                        key={`${resource.url}-${index}`}
                        asChild
                        variant="outline"
                        size="sm"
                      >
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
          <div role="tablist" aria-label="Course content" className="flex w-fit items-center gap-1 rounded-lg bg-muted p-1">
            {tabs.map((item) => {
              const selected = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`course-tab-${item.id}`}
                  aria-selected={selected}
                  aria-controls={`course-panel-${item.id}`}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    selected
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                  <span className="text-xs tabular-nums">{item.count}</span>
                </button>
              );
            })}
          </div>
          <div
            role="tabpanel"
            id="course-panel-units"
            aria-labelledby="course-tab-units"
            hidden={tab !== "units"}
            className="flex flex-col gap-6"
          >
            {sections.map((section) => (
              <UnitCard
                key={section.id}
                section={section}
                readingsById={readingsById}
                unitLabelsById={unitLabelsById}
                assignmentsById={assignmentsById}
                onSetProgress={onSetProgress}
              />
            ))}
          </div>
          <div
            role="tabpanel"
            id="course-panel-exams"
            aria-labelledby="course-tab-exams"
            hidden={tab !== "exams"}
            className="flex flex-col gap-6"
          >
            <ExamsCard
              exams={exams}
              readingsById={readingsById}
              unitLabelsById={unitLabelsById}
              assignmentsById={assignmentsById}
              onSetProgress={onSetProgress}
            />
          </div>
        </div>
      </Page>
    </div>
  );
}
