// Theme preference lives in localStorage so the pre-paint script in index.html
// and the running app agree on the same key and the same `.dark` class.
export const THEME_STORAGE_KEY = "lms.theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Fired in the tab that changed the theme; `storage` covers the other tabs. */
const THEME_EVENT = "lms:theme";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_PREFERENCES = ["light", "dark", "system"] as const;

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

// Mirrors the saved value for tabs where storage is blocked, so a click still
// takes effect instead of snapping back to the previous theme.
let memoryPreference: ThemePreference | null = null;

/** The saved preference, defaulting to `system` when storage is empty or blocked. */
export function readThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemePreference(stored)) return stored;
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
  return memoryPreference ?? "system";
}

function writeThemePreference(preference: ThemePreference) {
  memoryPreference = preference;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // The in-memory value still keeps this tab working for the session.
  }
}

export function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && window.matchMedia(DARK_QUERY).matches;
}

/** `system` defers to the OS; the explicit choices win over it. */
export function resolveTheme(
  preference: ThemePreference,
  prefersDark: boolean,
): ResolvedTheme {
  if (preference === "system") return prefersDark ? "dark" : "light";
  return preference;
}

/** Applies the resolved theme to `<html>`, the same way index.html does pre-paint. */
export function applyTheme(resolved: ResolvedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
}

/** Persists the choice and repaints immediately, before React re-renders. */
export function setThemePreference(preference: ThemePreference) {
  writeThemePreference(preference);
  applyTheme(resolveTheme(preference, systemPrefersDark()));
  window.dispatchEvent(new Event(THEME_EVENT));
}

/** Re-renders subscribers when the preference changes here or in another tab. */
export function subscribeToTheme(onStoreChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) onStoreChange();
  };

  window.addEventListener(THEME_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener(THEME_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}
