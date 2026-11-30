import { describe, expect, test } from "bun:test";
import { isThemePreference, readThemePreference, resolveTheme } from "./theme";

describe("resolveTheme", () => {
  test("an explicit preference wins over the OS", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  test("system follows the OS", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});

describe("isThemePreference", () => {
  test("accepts the three stored values", () => {
    for (const value of ["light", "dark", "system"]) {
      expect(isThemePreference(value)).toBe(true);
    }
  });

  test("rejects anything else", () => {
    for (const value of ["Light", "sepia", "", null, undefined, 1, {}]) {
      expect(isThemePreference(value)).toBe(false);
    }
  });
});

test("defaults to system when nothing is saved", () => {
  expect(readThemePreference()).toBe("system");
});
