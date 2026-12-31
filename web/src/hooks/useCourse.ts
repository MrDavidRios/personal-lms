import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError, api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useSession, useUsername } from "@/session";
import type { AssignmentDto, CourseDto, CoursePreviewDto, ProgressState, TopicDto } from "@shared/model";

export type Loadable<T> =
  | { status: "ok"; data: T }
  | { status: "error"; message: string };

export type CourseState =
  | { status: "loading" }
  | {
      status: "member";
      course: CourseDto;
      // The course can render even when one of these requests fails.
      assignments: Loadable<AssignmentDto[]>;
      topics: Loadable<TopicDto[]>;
    }
  | { status: "preview"; preview: CoursePreviewDto }
  | { status: "missing" }
  | { status: "error"; message: string };

export function useCourse(id: string) {
  const username = useUsername();
  const { signOut } = useSession();
  const [state, setState] = useState<CourseState>({ status: "loading" });
  // Only the latest load may write state, so overlapping refreshes cannot race.
  const requestId = useRef(0);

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

    let assignments: Loadable<AssignmentDto[]>;
    try {
      assignments = { status: "ok", data: await api.listAssignments(username, id) };
    } catch (err) {
      assignments = { status: "error", message: errorMessage(err, "Could not load assignments") };
    }

    let topics: Loadable<TopicDto[]>;
    try {
      topics = { status: "ok", data: await api.listTopics(username, id) };
    } catch (err) {
      topics = { status: "error", message: errorMessage(err, "Could not load topics") };
    }

    return { status: "member", course, assignments, topics };
  }, [id, username, signOut]);

  useEffect(() => {
    const request = ++requestId.current;
    void load().then((next) => {
      if (request === requestId.current) setState(next);
    });
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  // Reload in place, so the page doesn't flash back to "Loading…".
  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    const next = await load();
    if (request === requestId.current) setState(next);
  }, [load]);

  // Marking an assignment complete is optimistic; a failed request reloads the
  // course so the checkbox never lies about what was stored.
  const setProgress = useCallback(
    async (assignmentId: string, state: ProgressState) => {
      setState((current) =>
        current.status === "member" && current.assignments.status === "ok"
          ? {
              ...current,
              assignments: {
                status: "ok",
                data: current.assignments.data.map((assignment) =>
                  assignment.id === assignmentId ? { ...assignment, state } : assignment,
                ),
              },
            }
          : current,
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
