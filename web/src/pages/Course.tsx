import { LoaderCircle } from "lucide-react";
import { Page } from "@/components/Page";
import CourseEditor from "@/components/CourseEditor";
import CourseView from "@/components/CourseView";
import JoinPreview from "@/components/JoinPreview";
import { useCourse } from "@/hooks/useCourse";

export default function CoursePage({ id }: { id: string }) {
  const { state, refresh } = useCourse(id);

  switch (state.status) {
    case "loading":
      return (
        <Page className="grid place-items-center">
          <div role="status">
            <LoaderCircle aria-hidden="true" className="size-12 motion-safe:animate-spin text-muted-foreground" />
            <span className="sr-only">Loading course…</span>
          </div>
        </Page>
      );
    case "missing":
      return (
        <Page>
          <p className="text-muted-foreground">Course not found.</p>
        </Page>
      );
    case "error":
      return (
        <Page>
          <p className="text-destructive">{state.message}</p>
        </Page>
      );
    case "preview":
      return (
        <Page>
          <JoinPreview preview={state.preview} onJoined={refresh} />
        </Page>
      );
    case "member":
      return (
        <div className="flex h-full min-h-0 flex-col">
          {state.assignmentsError && (
            <p className="shrink-0 px-4 pt-4 text-sm text-destructive sm:px-6 lg:px-8">
              {state.assignmentsError}
            </p>
          )}
          <div className="min-h-0 flex-1">
            {state.course.role === "teacher" ? (
              <CourseEditor
                key={state.version}
                course={state.course}
                assignments={state.assignments}
                onSaved={refresh}
              />
            ) : (
              <CourseView course={state.course} assignments={state.assignments} />
            )}
          </div>
        </div>
      );
  }
}
