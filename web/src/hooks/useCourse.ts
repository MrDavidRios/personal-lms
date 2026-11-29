import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useSession, useUsername } from "@/session";
import type { AssignmentDto, CourseDto, CoursePreviewDto } from "@shared/model";

export type CourseState =
  | { status: "loading" }
  | {
      status: "member";
      course: CourseDto;
      assignments: AssignmentDto[];
      // The course can render even when its assignment request fails.
      assignmentsError: string | null;
      version: number;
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

    try {
      const assignments = await api.listAssignments(username, id);
      return { status: "member", course, assignments, assignmentsError: null, version: Date.now() };
    } catch (err) {
      return {
        status: "member",
        course,
        assignments: [],
        assignmentsError: errorMessage(err, "Could not load assignments"),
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

  return { state, refresh };
}
