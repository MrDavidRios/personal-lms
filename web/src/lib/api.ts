import type {
  AssignmentDto,
  AssignmentFields,
  CourseDetailsDto,
  CourseDto,
  CoursePreviewDto,
  Role,
  TopicDto,
} from "@shared/model";

// Each Neon function has its own URL. Set VITE_API_URL if they share one, or
// override a single function with VITE_USERS_URL / VITE_COURSES_URL / VITE_ASSIGNMENTS_URL.
const env = import.meta.env;
const trim = (url: string | undefined) => (url ?? "").replace(/\/+$/, "");
const shared = trim(env.VITE_API_URL);
const bases = {
  users: trim(env.VITE_USERS_URL) || shared,
  courses: trim(env.VITE_COURSES_URL) || shared,
  assignments: trim(env.VITE_ASSIGNMENTS_URL) || shared,
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Options = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: Record<string, string>;
  body?: Record<string, unknown>;
};

async function request<T>(base: keyof typeof bases, path: string, opts: Options = {}): Promise<T> {
  const query = opts.query ? `?${new URLSearchParams(opts.query)}` : "";
  const res = await fetch(`${bases[base]}${path}${query}`, {
    method: opts.method ?? "GET",
    headers: opts.body ? { "Content-Type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `request failed (${res.status})`);
  return data as T;
}

export const api = {
  signIn: (username: string) =>
    request<{ ok: true }>("users", "/users", { method: "POST", body: { username } }),

  listCourses: (username: string) =>
    request<{ courses: CourseDto[] }>("courses", "/courses", { query: { username } }).then((r) => r.courses),
  createCourse: (username: string, title: string, description: string | null) =>
    request<CourseDetailsDto>("courses", "/courses", { method: "POST", body: { username, title, description } }),
  getCourse: (username: string, id: string) =>
    request<CourseDto>("courses", `/courses/${id}`, { query: { username } }),
  updateCourse: (username: string, id: string, fields: { title?: string; description?: string | null }) =>
    request<CourseDetailsDto>("courses", `/courses/${id}`, { method: "PATCH", body: { username, ...fields } }),
  previewCourse: (username: string, id: string) =>
    request<CoursePreviewDto>("courses", `/courses/${id}/preview`, { query: { username } }),
  joinCourse: (username: string, id: string) =>
    request<{ joined: boolean; roles: Role[] }>("courses", `/courses/${id}/join`, { method: "POST", body: { username } }),
  addStudent: (username: string, id: string, studentUsername: string) =>
    request<{ enrolled: boolean; roles: Role[] }>("courses", `/courses/${id}/students`, {
      method: "POST",
      body: { username, studentUsername },
    }),

  listTopics: (username: string, courseId: string) =>
    request<{ topics: TopicDto[] }>("courses", `/courses/${courseId}/topics`, {
      query: { username },
    }).then((r) => r.topics),
  createTopic: (username: string, courseId: string, title: string) =>
    request<TopicDto>("courses", `/courses/${courseId}/topics`, {
      method: "POST",
      body: { username, title },
    }),
  updateTopic: (
    username: string,
    courseId: string,
    topicId: string,
    fields: { title?: string; position?: number },
  ) =>
    request<TopicDto>("courses", `/courses/${courseId}/topics/${topicId}`, {
      method: "PATCH",
      body: { username, ...fields },
    }),
  deleteTopic: (username: string, courseId: string, topicId: string) =>
    request<void>("courses", `/courses/${courseId}/topics/${topicId}`, {
      method: "DELETE",
      query: { username },
    }),

  listAssignments: (username: string, courseId: string) =>
    request<{ assignments: AssignmentDto[] }>("assignments", `/courses/${courseId}/assignments`, {
      query: { username },
    }).then((r) => r.assignments),
  createAssignment: (username: string, courseId: string, fields: AssignmentFields) =>
    request<AssignmentDto>("assignments", `/courses/${courseId}/assignments`, {
      method: "POST",
      body: { username, ...fields },
    }),
  updateAssignment: (username: string, id: string, fields: AssignmentFields) =>
    request<AssignmentDto>("assignments", `/assignments/${id}`, { method: "PATCH", body: { username, ...fields } }),
  deleteAssignment: (username: string, id: string) =>
    request<void>("assignments", `/assignments/${id}`, { method: "DELETE", query: { username } }),
};
