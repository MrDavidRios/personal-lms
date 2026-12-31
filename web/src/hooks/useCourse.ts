import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ApiError, api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useSession, useUsername } from "@/session";
import type { AssignmentDto, CourseDto, CoursePreviewDto, ProgressState, TopicDto } from "@shared/model";

export type CourseState =
  | { status: "loading" }
  | {
      status: "member";
      course: CourseDto;
      assignments: AssignmentDto[];
      topics: TopicDto[];
      // The course can render even when one of these requests fails.
      assignmentsError: string | null;
      topicsError: string | null;
    }
  | { status: "preview"; preview: CoursePreviewDto }
  | { status: "missing" }
  | { status: "error"; message: string };

export function useCourse(id: string) {
  const username = useUsername();
  const { signOut } = useSession();
  const [state, setState] = useState<CourseState>({ status: "loading" });

  // Membership is decided by getCourse alone: a failing assignments call must
  // not turn a member back into a visitor.
  const load = useCallback(async (): Promise<CourseState> => {
    const preview = async (err: unknown): Promise<CourseState> => {
      if (err instanceof ApiError && err.message === "unknown user") {
        signOut();
        return { status: "missing" };
      }
      // 404/403 means "not enrolled"; anything else is a real failure.
      if (!(err instanceof ApiError) || err.status >= 500) {
        return { status: "error", message: errorMessage(err, "Could not load course") };
      }
      try {
        return { status: "preview", preview: await api.previewCourse(username, id) };
      } catch (previewErr) {
        if (previewErr instanceof ApiError && previewErr.message === "unknown user") signOut();
        if (previewErr instanceof ApiError && previewErr.status < 500) return { status: "missing" };
        return { status: "error", message: errorMessage(previewErr, "Could not load course") };
      }
    };

    let course: CourseDto;
    try {
      course = await api.getCourse(username, id);
    } catch (err) {
      return preview(err);
    }

    let assignments: AssignmentDto[] = [];
    let assignmentsError: string | null = null;
    try {
      assignments = await api.listAssignments(username, id);
    } catch (err) {
      assignmentsError = errorMessage(err, "Could not load assignments");
    }

    let topics: TopicDto[] = [];
    let topicsError: string | null = null;
    try {
      topics = await api.listTopics(username, id);
    } catch (err) {
      topicsError = errorMessage(err, "Could not load topics");
    }

    return {
      status: "member",
      course,
      assignments,
      topics,
      assignmentsError,
      topicsError,
    };
  }, [id, username, signOut]);

  useEffect(() => {
    let cancelled = false;
    void load().then((next) => !cancelled && setState(next));
    return () => {
      cancelled = true;
    };
  }, [load]);

  // Reload in place, so the page doesn't flash back to "Loading…".
  const refresh = useCallback(() => load().then(setState), [load]);

  // Marking an assignment complete is optimistic; a failed request reloads the
  // course so the checkbox never lies about what was stored.
  const setProgress = useCallback(
    async (assignmentId: string, state: ProgressState) => {
      setState((prev) =>
        prev.status === "member"
          ? {
              ...prev,
              assignments: prev.assignments.map((assignment) =>
                assignment.id === assignmentId ? { ...assignment, state } : assignment,
              ),
            }
          : prev,
      );
      try {
        await api.setProgress(username, assignmentId, state);
      } catch (err) {
        toast.error(errorMessage(err, "Could not update progress"));
        await refresh();
      }
    },
    [username, refresh],
  );

  return { state, refresh, setProgress };
}
