import { Pencil } from "lucide-react";
import { Page } from "@/components/Page";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { formatDateTime } from "@/lib/format";
import type { AssignmentDto, CourseDto, TopicDto } from "@shared/model";

type Props = {
  course: CourseDto;
  assignments: AssignmentDto[];
  topics: TopicDto[];
  /** Offered only to a person who also teaches this course. */
  onSwitchView?: () => void;
};

function AssignmentCardItem({
  assignment,
  readingsById,
}: {
  assignment: AssignmentDto;
  readingsById: Map<string, AssignmentDto>;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>{assignment.title}</CardTitle>
          <Badge variant="secondary">{assignment.kind}</Badge>
        </div>
        <CardDescription className="flex flex-col gap-1">
          {assignment.description && <span>{assignment.description}</span>}
          {assignment.startDate && <span>Starts {formatDateTime(assignment.startDate)}</span>}
          {assignment.dueDate && <span>Due {formatDateTime(assignment.dueDate)}</span>}
          {assignment.readingIds.length > 0 && (
            <span>
              Readings:{" "}
              {assignment.readingIds
                .map((id) => readingsById.get(id)?.title ?? "Unknown reading")
                .join(", ")}
            </span>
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
}: {
  assignments: AssignmentDto[];
  readingsById: Map<string, AssignmentDto>;
}) {
  return (
    <div className="grid items-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">
      {assignments.map((assignment) => (
        <AssignmentCardItem key={assignment.id} assignment={assignment} readingsById={readingsById} />
      ))}
    </div>
  );
}

// Read-only view for students.
export default function CourseView({ course, assignments, topics, onSwitchView }: Props) {
  const readingsById = new Map(
    assignments.filter((assignment) => assignment.kind === "reading").map((assignment) => [assignment.id, assignment]),
  );
  const topicIds = new Set(topics.map((topic) => topic.id));
  const groups = topics
    .map((topic) => ({
      topic,
      assignments: assignments.filter((assignment) => assignment.topicId === topic.id),
    }))
    .filter((group) => group.assignments.length > 0);
  const uncategorized = assignments.filter(
    (assignment) => !assignment.topicId || !topicIds.has(assignment.topicId),
  );

  return (
    <Page className="lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <header className="lg:sticky lg:top-0">
        <h1 className="text-2xl font-semibold">{course.title}</h1>
        {course.description && <p className="mt-1 text-muted-foreground">{course.description}</p>}
        {onSwitchView && (
          <Button variant="outline" size="sm" className="mt-3" onClick={onSwitchView}>
            <Pencil aria-hidden="true" /> Teacher view
          </Button>
        )}
      </header>
      <section className="flex min-w-0 flex-col gap-6">
        {assignments.length === 0 && <p className="text-muted-foreground">No assignments yet.</p>}
        {groups.map(({ topic, assignments: topicAssignments }) => (
          <section key={topic.id} className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{topic.title}</h2>
            <AssignmentGrid assignments={topicAssignments} readingsById={readingsById} />
          </section>
        ))}
        {uncategorized.length > 0 && (
          <section className="flex flex-col gap-3">
            {topics.length > 0 && <h2 className="text-lg font-semibold">Uncategorized</h2>}
            <AssignmentGrid assignments={uncategorized} readingsById={readingsById} />
          </section>
        )}
      </section>
    </Page>
  );
}
