import { useState } from "react";
import { LoadingState } from "@/components/LoadingState";
import { Page } from "@/components/Page";
import CourseEditor from "@/components/CourseEditor";
import CourseView from "@/components/CourseView";
import JoinPreview from "@/components/JoinPreview";
import { useCourse, type CourseState } from "@/hooks/useCourse";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import type { AssignmentDto, CourseDto, ProgressState, Role, TopicDto } from "@shared/model";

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
    default:
      return null;
  }
}

type MemberProps = {
  course: CourseDto;
  assignments: AssignmentDto[];
  topics: TopicDto[];
  onSaved: () => Promise<void>;
  onSetProgress: (assignmentId: string, state: ProgressState) => void;
};

// One person can teach a course and take it. The editor keeps unsaved drafts in
// local state, so it only hands over to the member view while it is clean.
function CourseMember({ course, assignments, topics, onSaved, onSetProgress }: MemberProps) {
  const [view, setView] = useState<Role>(() => (course.roles.includes("teacher") ? "teacher" : "student"));

  if (view === "teacher") {
    return (
      <CourseEditor
        course={course}
        assignments={assignments}
        topics={topics}
        onSaved={onSaved}
        onSwitchView={course.roles.includes("student") ? () => setView("student") : undefined}
      />
    );
  }

  return (
    <CourseView
      course={course}
      assignments={assignments}
      topics={topics}
      onSwitchView={course.roles.includes("teacher") ? () => setView("teacher") : undefined}
      onSetProgress={onSetProgress}
    />
  );
}

export default function CoursePage({ id }: { id: string }) {
  const { state, refresh, setProgress } = useCourse(id);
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
          <JoinPreview preview={state.preview} onJoined={() => { void refresh(); }} />
        </Page>
      );
    case "member": {
      const assignments = state.assignments.status === "ok" ? state.assignments.data : [];
      const topics = state.topics.status === "ok" ? state.topics.data : [];
      const errors = [state.assignments, state.topics].flatMap((section) =>
        section.status === "error" ? [section.message] : [],
      );
      return (
        <div className="flex h-full min-h-0 flex-col">
          {errors.map((error) => (
            <p key={error} className="shrink-0 px-4 pt-4 text-sm text-destructive sm:px-6 lg:px-8">
              {error}
            </p>
          ))}
          <div className="min-h-0 flex-1">
            <CourseMember
              course={state.course}
              assignments={assignments}
              topics={topics}
              onSaved={refresh}
              onSetProgress={(assignmentId, nextState) => {
                void setProgress(assignmentId, nextState);
              }}
            />
          </div>
        </div>
      );
    }
  }
}
