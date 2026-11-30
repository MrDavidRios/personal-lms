export const ROLES = ["teacher", "student"] as const;
export type Role = (typeof ROLES)[number];

export const ASSIGNMENT_KINDS = ["reading", "homework", "project"] as const;
export type AssignmentKind = (typeof ASSIGNMENT_KINDS)[number];

export const REMINDER_BEFORE_VALUES = ["1w", "3d", "24h", "1h"] as const;
export type ReminderBefore = (typeof REMINDER_BEFORE_VALUES)[number];

// HTTP contracts. Dates cross the API boundary as ISO-8601 strings, not Date
// objects or database row values.
export type CourseDetailsDto = {
  id: string;
  title: string;
  description: string | null;
};

export type CourseDto = CourseDetailsDto & {
  // A person can hold both roles in a course; the teacher role is listed first.
  roles: Role[];
};

export type TopicDto = {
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

export type AssignmentDto = {
  id: string;
  title: string;
  description: string | null;
  link: string | null;
  kind: AssignmentKind;
  startDate: string | null;
  dueDate: string | null;
  remindAtStart: boolean;
  remindBefore: ReminderBefore[];
  topicId: string | null;
  readingIds: string[];
};

export type AssignmentFields = Omit<AssignmentDto, "id">;
