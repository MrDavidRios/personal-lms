export const ROLES = ["teacher", "student"] as const;
export type Role = (typeof ROLES)[number];

export const ASSIGNMENT_KINDS = ["lecture", "reading", "homework", "project", "exam"] as const;
export type AssignmentKind = (typeof ASSIGNMENT_KINDS)[number];
// Kinds that can own readings. Readings themselves are informational children
// and never stand on their own or act as parents. Exams cover quizzes and exams.
export const PARENT_KINDS = ["lecture", "homework", "project", "exam"] as const;
export type ParentKind = (typeof PARENT_KINDS)[number];

export const PROGRESS_STATES = ["incomplete", "complete"] as const;
export type ProgressState = (typeof PROGRESS_STATES)[number];

export const REMINDER_BEFORE_VALUES = ["1w", "3d", "24h", "1h"] as const;
export type ReminderBefore = (typeof REMINDER_BEFORE_VALUES)[number];

// HTTP contracts. Dates cross the API boundary as ISO-8601 strings, not Date
// objects or database row values.
export type CourseDetailsDto = {
  id: string;
  title: string;
  description: string | null;
  // Where the course came from, e.g. an MIT OpenCourseWare URL. Null for
  // courses created by hand.
  sourceUrl: string | null;
  // Absolute URL of the image shown on the course tile. Null when unset.
  thumbnailUrl: string | null;
};

export type CourseDto = CourseDetailsDto & {
  // A person can hold both roles in a course; the teacher role is listed first.
  roles: Role[];
};

export type UnitDto = {
  id: string;
  title: string;
  position: number;
};

export type CoursePreviewDto = {
  id: string;
  title: string;
  teachers: string[];
  enrolled: boolean;
};

// A labeled resource on an assignment. Lectures can carry several
// modalities at once, e.g. "Notes" and "Video".
export type AssignmentResource = {
  label: string;
  url: string;
};

export type AssignmentDto = {
  id: string;
  title: string;
  description: string | null;
  resources: AssignmentResource[];
  kind: AssignmentKind;
  startDate: string | null;
  dueDate: string | null;
  remindAtStart: boolean;
  remindBefore: ReminderBefore[];
  // Hidden from students; teachers still see and edit it.
  hidden: boolean;
  // Optional item: visible to students, but excluded from progress and reminders.
  extra: boolean;
  // Manual course order; lower values render first.
  position: number;
  unitId: string | null;
  // Units and lectures an exam covers. Empty for other kinds.
  unitIds: string[];
  lectureIds: string[];
  readingIds: string[];
  // The requesting user's progress. Null when they have never set it.
  state: ProgressState | null;
};

export type AssignmentFields = Omit<AssignmentDto, "id" | "state">;

export type AssignmentProgressDto = {
  id: string;
  state: ProgressState;
};

// What the browser sends after reading an MIT OpenCourseWare course ZIP.
// Units and assignments are already ordered; the importer derives positions.
export type OcwImportUnit = {
  title: string;
};

export type OcwImportReading = {
  title: string;
  description: string | null;
  resources: AssignmentResource[];
};

export type OcwImportAssignment = {
  title: string;
  kind: ParentKind;
  description: string | null;
  resources: AssignmentResource[];
  // Index into the manifest's units, or null for uncategorized.
  unitIndex: number | null;
  // Indexes into the manifest's readings: children nested under this item.
  readingIndexes: number[];
};

export type OcwImportManifest = {
  title: string;
  description: string | null;
  sourceUrl: string | null;
  thumbnailUrl: string | null;
  units: OcwImportUnit[];
  readings: OcwImportReading[];
  assignments: OcwImportAssignment[];
};
