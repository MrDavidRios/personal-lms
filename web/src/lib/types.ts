export type Role = "teacher" | "student";
export type Kind = "reading" | "homework" | "project";
export type ReminderBefore = "1w" | "3d" | "24h" | "1h";

export type Course = {
  id: string;
  title: string;
  description: string | null;
  role: Role;
};

export type Assignment = {
  id: string;
  title: string;
  description: string | null;
  link: string | null;
  kind: Kind;
  startDate: string | null;
  dueDate: string | null;
  remindAtStart: boolean;
  remindBefore: ReminderBefore[];
};

export type CoursePreview = {
  id: string;
  title: string;
  teachers: string[];
  enrolled: boolean;
};
