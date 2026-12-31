import { z } from "zod";
import {
  assignmentDtoSchema,
  assignmentProgressSchema,
  courseDetailsSchema,
  courseDtoSchema,
  coursePreviewSchema,
  roleSchema,
  unitSchema,
} from "@shared/schemas";
import type {
  AssignmentDto,
  AssignmentFields,
  AssignmentProgressDto,
  CourseDetailsDto,
  CourseDto,
  CoursePreviewDto,
  OcwImportManifest,
  ProgressState,
  Role,
  UnitDto,
} from "@shared/model";

// Each Neon function has its own URL. Set VITE_API_URL if they share one, or
// override a single function with VITE_USERS_URL / VITE_COURSES_URL / VITE_ASSIGNMENTS_URL.
const env = import.meta.env;
const trim = (url: string | undefined) => (url ?? "").replace(/\/+$/, "");
const shared = trim(env["VITE_API_URL"]);
const bases = {
  users: trim(env["VITE_USERS_URL"]) || shared,
  courses: trim(env["VITE_COURSES_URL"]) || shared,
  assignments: trim(env["VITE_ASSIGNMENTS_URL"]) || shared,
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Options = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string>;
  body?: Record<string, unknown>;
};

const voidSchema = z.undefined();
const okSchema = z.object({ ok: z.literal(true) });
const coursesResponseSchema = z.object({ courses: z.array(courseDtoSchema) });
const joinResponseSchema = z.object({ joined: z.boolean(), roles: z.array(roleSchema) });
const enrollResponseSchema = z.object({ enrolled: z.boolean(), roles: z.array(roleSchema) });
const unitsResponseSchema = z.object({ units: z.array(unitSchema) });
const assignmentsResponseSchema = z.object({ assignments: z.array(assignmentDtoSchema) });
const errorResponseSchema = z.object({ error: z.string() });

async function request<T>(
  base: keyof typeof bases,
  path: string,
  schema: z.ZodType<T>,
  opts: Options = {},
): Promise<T> {
  const query = opts.query ? `?${new URLSearchParams(opts.query)}` : "";
  const init: RequestInit = { method: opts.method ?? "GET" };
  if (opts.body) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${bases[base]}${path}${query}`, init);
  if (res.status === 204) return schema.parse(undefined);
  const raw: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = errorResponseSchema.safeParse(raw);
    throw new ApiError(res.status, error.success ? error.data.error : `request failed (${res.status})`);
  }
  return schema.parse(raw);
}

export const api = {
  signIn: (username: string) =>
    request("users", "/users", okSchema, { method: "POST", body: { username } }),

  listCourses: (username: string) =>
    request("courses", "/courses", coursesResponseSchema, { query: { username } }).then((r) => r.courses),
  createCourse: (username: string, title: string, description: string | null) =>
    request("courses", "/courses", courseDetailsSchema, { method: "POST", body: { username, title, description } }),
  importCourse: (username: string, manifest: OcwImportManifest) =>
    request("courses", "/courses/import", courseDetailsSchema, {
      method: "POST",
      body: { username, manifest },
    }),
  getCourse: (username: string, id: string) =>
    request("courses", `/courses/${id}`, courseDtoSchema, { query: { username } }),
  updateCourse: (
    username: string,
    id: string,
    fields: { title?: string; description?: string | null; thumbnailUrl?: string | null },
  ) =>
    request("courses", `/courses/${id}`, courseDetailsSchema, { method: "PATCH", body: { username, ...fields } }),
  deleteCourse: (username: string, id: string) =>
    request("courses", `/courses/${id}`, voidSchema, { method: "DELETE", query: { username } }),
  previewCourse: (username: string, id: string) =>
    request("courses", `/courses/${id}/preview`, coursePreviewSchema, { query: { username } }),
  joinCourse: (username: string, id: string) =>
    request("courses", `/courses/${id}/join`, joinResponseSchema, { method: "POST", body: { username } }),
  addStudent: (username: string, id: string, studentUsername: string) =>
    request("courses", `/courses/${id}/students`, enrollResponseSchema, {
      method: "POST",
      body: { username, studentUsername },
    }),

  listUnits: (username: string, courseId: string) =>
    request("courses", `/courses/${courseId}/units`, unitsResponseSchema, {
      query: { username },
    }).then((r) => r.units),
  createUnit: (username: string, courseId: string, title: string, position?: number) =>
    request("courses", `/courses/${courseId}/units`, unitSchema, {
      method: "POST",
      body: { username, title, ...(position === undefined ? {} : { position }) },
    }),
  updateUnit: (
    username: string,
    courseId: string,
    unitId: string,
    fields: { title?: string; position?: number },
  ) =>
    request("courses", `/courses/${courseId}/units/${unitId}`, unitSchema, {
      method: "PATCH",
      body: { username, ...fields },
    }),
  deleteUnit: (username: string, courseId: string, unitId: string) =>
    request("courses", `/courses/${courseId}/units/${unitId}`, voidSchema, {
      method: "DELETE",
      query: { username },
    }),

  listAssignments: (username: string, courseId: string) =>
    request("assignments", `/courses/${courseId}/assignments`, assignmentsResponseSchema, {
      query: { username },
    }).then((r) => r.assignments),
  createAssignment: (username: string, courseId: string, fields: AssignmentFields) =>
    request("assignments", `/courses/${courseId}/assignments`, assignmentDtoSchema, {
      method: "POST",
      body: { username, ...fields },
    }),
  updateAssignment: (username: string, id: string, fields: AssignmentFields) =>
    request("assignments", `/assignments/${id}`, assignmentDtoSchema, { method: "PATCH", body: { username, ...fields } }),
  deleteAssignment: (username: string, id: string) =>
    request("assignments", `/assignments/${id}`, voidSchema, { method: "DELETE", query: { username } }),

  setProgress: (username: string, assignmentId: string, state: ProgressState) =>
    request("assignments", `/assignments/${assignmentId}/progress`, assignmentProgressSchema, {
      method: "PUT",
      body: { username, state },
    }),
};

export type { AssignmentDto, AssignmentProgressDto, CourseDetailsDto, CourseDto, CoursePreviewDto, Role, UnitDto };
