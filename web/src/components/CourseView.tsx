import { ExternalLink, Pencil } from "lucide-react";
import { Page } from "@/components/Page";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { formatDateTime } from "@/lib/format";
import type { AssignmentDto, CourseDto, ProgressState, TopicDto } from "@shared/model";

type ProgressHandler = (assignmentId: string, state: ProgressState) => void;

type Props = {
  course: CourseDto;
  assignments: AssignmentDto[];
  topics: TopicDto[];
  /** Offered only to a person who also teaches this course. */
  onSwitchView?: (() => void) | undefined;
  onSetProgress?: ProgressHandler | undefined;
};

function AssignmentCardItem({
  assignment,
  readingsById,
  onSetProgress,
}: {
  assignment: AssignmentDto;
  readingsById: Map<string, AssignmentDto>;
  onSetProgress?: ProgressHandler | undefined;
}) {
  const complete = assignment.state === "complete";
  const readings = assignment.readingIds
    .map((id) => readingsById.get(id))
    .filter((reading): reading is AssignmentDto => Boolean(reading));
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            {onSetProgress && (
              <Checkbox
                checked={complete}
                onCheckedChange={(checked) =>
                  onSetProgress(assignment.id, checked === true ? "complete" : "incomplete")
                }
                aria-label={`Mark “${assignment.title}” as ${complete ? "not complete" : "complete"}`}
                className="mt-1"
              />
            )}
            <CardTitle className={complete ? "text-muted-foreground" : undefined}>
              {assignment.title}
            </CardTitle>
          </div>
          <Badge variant="secondary">{assignment.kind}</Badge>
        </div>
        <CardDescription className="flex flex-col gap-1">
          {assignment.description && <span>{assignment.description}</span>}
          {assignment.startDate && <span>Starts {formatDateTime(assignment.startDate)}</span>}
          {assignment.dueDate && <span>Due {formatDateTime(assignment.dueDate)}</span>}
          {readings.length > 0 && (
            <div className="mt-1 flex flex-col gap-1.5" aria-label="Readings">
              {readings.map((reading) => (
                <div
                  key={reading.id}
                  className="rounded-md border bg-muted/30 px-2.5 py-2 text-sm text-foreground"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 font-medium">{reading.title}</span>
                    {reading.link && (
                      <a
                        href={reading.link}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground underline"
                      >
                        Open <ExternalLink aria-hidden="true" className="size-3" />
                      </a>
                    )}
                  </div>
                  {reading.description && (
                    <p className="mt-0.5 text-xs text-muted-foreground">{reading.description}</p>
                  )}
                </div>
              ))}
            </div>
          )}
          {assignment.link && (
            <a href={assignment.link} target="_blank" rel="noreferrer" className="underline">
              {assignment.link}
            </a>
          )}
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

function AssignmentGrid({
  assignments,
  readingsById,
  onSetProgress,
}: {
  assignments: AssignmentDto[];
  readingsById: Map<string, AssignmentDto>;
  onSetProgress?: ProgressHandler | undefined;
}) {
  return (
    <div className="grid items-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">
      {assignments.map((assignment) => (
        <AssignmentCardItem
          key={assignment.id}
          assignment={assignment}
          readingsById={readingsById}
          onSetProgress={onSetProgress}
        />
      ))}
    </div>
  );
}

const doneCount = (items: AssignmentDto[]) => items.filter((item) => item.state === "complete").length;

// Read-only view for students, with per-assignment progress tracking.
export default function CourseView({ course, assignments, topics, onSwitchView, onSetProgress }: Props) {
  // Readings are informational children: they render inside their parents and
  // never count as separate items or get their own progress checkbox.
  const items = assignments.filter((assignment) => assignment.kind !== "reading");
  const completed = doneCount(items);
  const readingsById = new Map(
    assignments.filter((assignment) => assignment.kind === "reading").map((assignment) => [assignment.id, assignment]),
  );
  const topicIds = new Set(topics.map((topic) => topic.id));
  const groups = topics
    .map((topic) => ({
      topic,
      assignments: items.filter((assignment) => assignment.topicId === topic.id),
    }))
    .filter((group) => group.assignments.length > 0);
  const uncategorized = items.filter(
    (assignment) => !assignment.topicId || !topicIds.has(assignment.topicId),
  );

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
          <p aria-live="polite" className="mt-3 text-sm text-muted-foreground tabular-nums">
            {completed} of {items.length} completed
          </p>
        )}
        {onSwitchView && (
          <Button variant="outline" size="sm" className="mt-3" onClick={onSwitchView}>
            <Pencil aria-hidden="true" /> Teacher view
          </Button>
        )}
      </header>
      <section className="flex min-w-0 flex-col gap-6">
        {items.length === 0 && <p className="text-muted-foreground">No assignments yet.</p>}
        {groups.map(({ topic, assignments: topicAssignments }) => (
          <section key={topic.id} className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">{topic.title}</h2>
              <span className="text-sm text-muted-foreground tabular-nums">
                {doneCount(topicAssignments)}/{topicAssignments.length}
              </span>
            </div>
            <AssignmentGrid
              assignments={topicAssignments}
              readingsById={readingsById}
              onSetProgress={onSetProgress}
            />
          </section>
        ))}
        {uncategorized.length > 0 && (
          <section className="flex flex-col gap-3">
            {topics.length > 0 && (
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">Uncategorized</h2>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {doneCount(uncategorized)}/{uncategorized.length}
                </span>
              </div>
            )}
            <AssignmentGrid
              assignments={uncategorized}
              readingsById={readingsById}
              onSetProgress={onSetProgress}
            />
          </section>
        )}
      </section>
    </Page>
  );
}
