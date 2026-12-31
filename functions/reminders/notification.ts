import type { AssignmentKind } from "../../src/db/schema";

// The title tells the reader what kind of work is due before they open the app,
// so a reading nudge does not look like homework on the lock screen. `satisfies`
// makes a new assignment kind a compile error instead of an undefined title.
const TITLES = {
	lecture: "Lecture reminder",
	reading: "Remember to read",
	homework: "Homework reminder",
	project: "Project reminder",
	exam: "Exam reminder",
} satisfies Record<AssignmentKind, string>;

export function notificationTitle(kind: AssignmentKind): string {
	return TITLES[kind];
}
