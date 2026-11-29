import { LoadingState } from "@/components/LoadingState";
import { Page } from "@/components/Page";
import CourseEditor from "@/components/CourseEditor";
import CourseView from "@/components/CourseView";
import JoinPreview from "@/components/JoinPreview";
import { useCourse, type CourseState } from "@/hooks/useCourse";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

function pageTitle(state: CourseState): string | null {
  switch (state.status) {
    case "member":
      return state.course.title;
    case "preview":
      return state.preview.title;
    case "missing":
      return "Course not found";
    case "error":
      return "Course";
    case "loading":
      return null;
  }
}

export default function CoursePage({ id }: { id: string }) {
  const { state, refresh } = useCourse(id);
  useDocumentTitle(pageTitle(state));

  switch (state.status) {
    case "loading":
      return (
        <Page className="grid place-items-center">
          <LoadingState label="Loading course…" />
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
          {[state.assignmentsError, state.topicsError].filter(Boolean).map((error) => (
            <p key={error} className="shrink-0 px-4 pt-4 text-sm text-destructive sm:px-6 lg:px-8">
              {error}
            </p>
          ))}
          <div className="min-h-0 flex-1">
            {state.course.role === "teacher" ? (
              <CourseEditor
                course={state.course}
                assignments={state.assignments}
                topics={state.topics}
                onSaved={refresh}
              />
            ) : (
              <CourseView course={state.course} assignments={state.assignments} topics={state.topics} />
            )}
          </div>
        </div>
      );
  }
}
