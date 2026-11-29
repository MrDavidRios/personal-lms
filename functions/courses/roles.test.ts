import { expect, test } from "bun:test";
import { orderedRoles } from "./roles";

test("roles are listed teacher first", () => {
  expect(orderedRoles(["student", "teacher"])).toEqual(["teacher", "student"]);
  expect(orderedRoles(["student"])).toEqual(["student"]);
  expect(orderedRoles(["teacher"])).toEqual(["teacher"]);
});

test("a single role is not repeated and unknown values are dropped", () => {
  expect(orderedRoles(["teacher", "teacher"])).toEqual(["teacher"]);
  expect(orderedRoles(["owner", "student"])).toEqual(["student"]);
  expect(orderedRoles([])).toEqual([]);
});
