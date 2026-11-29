import { Page } from "@/components/Page";
import { Badge } from "@/components/ui/Badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { formatDateTime } from "@/lib/format";
import type { AssignmentDto, CourseDto } from "@shared/model";

// Read-only view for students.
export default function CourseView({
  course,
  assignments,
}: {
  course: CourseDto;
  assignments: AssignmentDto[];
}) {
  return (
    <Page className="lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <header className="lg:sticky lg:top-0">
        <h1 className="text-2xl font-semibold">{course.title}</h1>
        {course.description && <p className="mt-1 text-muted-foreground">{course.description}</p>}
      </header>
      <section className="flex min-w-0 flex-col gap-3">
        <h2 className="text-lg font-semibold">Assignments</h2>
        {assignments.length === 0 && <p className="text-muted-foreground">No assignments yet.</p>}
        {assignments.length > 0 && (
          <div className="grid items-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {assignments.map((a) => (
              <Card key={a.id}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{a.title}</CardTitle>
                    <Badge variant="secondary">{a.kind}</Badge>
                  </div>
                  <CardDescription className="flex flex-col gap-1">
                    {a.description && <span>{a.description}</span>}
                    {a.startDate && <span>Starts {formatDateTime(a.startDate)}</span>}
                    {a.dueDate && <span>Due {formatDateTime(a.dueDate)}</span>}
                    {a.link && (
                      <a href={a.link} target="_blank" rel="noreferrer" className="underline">
                        {a.link}
                      </a>
                    )}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        )}
      </section>
    </Page>
  );
}
