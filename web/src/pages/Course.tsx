import { useCallback, useEffect, useState } from "react";
import { Page } from "@/components/Page";
import CourseEditor from "@/components/CourseEditor";
import CourseView from "@/components/CourseView";
import JoinPreview from "@/components/JoinPreview";
import { ApiError, api } from "@/lib/api";
import type { Assignment, Course, CoursePreview } from "@/lib/types";
import { useSession, useUsername } from "@/Session";

type State =
  | { status: "loading" }
  | {
      status: "member";
      course: Course;
      assignments: Assignment[];
      // Set when the course loaded but its assignments didn't; the page still
      // renders, it just can't show the assignment list.
      assignmentsError: string | null;
      version: number;
    }
  | { status: "preview"; preview: CoursePreview }
  | { status: "missing" }
  | { status: "error"; message: string };

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export default function CoursePage({ id }: { id: string }) {
  const username = useUsername();
  const { signOut } = useSession();
  const [state, setState] = useState<State>({ status: "loading" });

  // Members see the course; anyone else with the link sees the join preview.
  // Membership is decided by getCourse alone: a failing assignments call must
  // not turn a member back into a visitor.
  const load = useCallback(async (): Promise<State> => {
    const preview = async (err: unknown): Promise<State> => {
      if (err instanceof ApiError && err.message === "unknown user") {
        signOut();
        return { status: "missing" };
      }
      // 404/403 means "not enrolled"; anything else is a real failure.
      if (!(err instanceof ApiError) || err.status >= 500) {
        return { status: "error", message: message(err, "Could not load course") };
      }
      try {
        return { status: "preview", preview: await api.previewCourse(username, id) };
      } catch (previewErr) {
        if (previewErr instanceof ApiError && previewErr.message === "unknown user") signOut();
        if (previewErr instanceof ApiError && previewErr.status < 500) return { status: "missing" };
        return { status: "error", message: message(previewErr, "Could not load course") };
      }
    };

    let course: Course;
    try {
      course = await api.getCourse(username, id);
    } catch (err) {
      return preview(err);
    }

    try {
      const assignments = await api.listAssignments(username, id);
      return { status: "member", course, assignments, assignmentsError: null, version: Date.now() };
    } catch (err) {
      return {
        status: "member",
        course,
        assignments: [],
        assignmentsError: message(err, "Could not load assignments"),
        version: Date.now(),
      };
    }
  }, [id, username, signOut]);

  useEffect(() => {
    let cancelled = false;
    load().then((next) => !cancelled && setState(next));
    return () => {
      cancelled = true;
    };
  }, [load]);

  // Reload in place, so the page doesn't flash back to "Loading…".
  const refresh = useCallback(() => load().then(setState), [load]);

  switch (state.status) {
    case "loading":
      return (
        <Page>
          <p className="text-muted-foreground">Loading…</p>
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
