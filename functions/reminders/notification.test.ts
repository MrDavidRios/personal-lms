import { describe, expect, test } from "bun:test";
import { notificationTitle } from "./notification";

describe("notificationTitle", () => {
	test("a lecture says it is a lecture", () => {
		expect(notificationTitle("lecture")).toBe("Lecture reminder");
	});

	test("a reading gets a reading nudge", () => {
		expect(notificationTitle("reading")).toBe("Remember to read");
	});

	test("homework says it is homework", () => {
		expect(notificationTitle("homework")).toBe("Homework reminder");
	});

	test("a project says it is a project", () => {
		expect(notificationTitle("project")).toBe("Project reminder");
	});
});
