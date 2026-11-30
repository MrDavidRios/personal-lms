import { useEffect, useSyncExternalStore } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  DARK_QUERY,
  applyTheme,
  readThemePreference,
  resolveTheme,
  setThemePreference,
  subscribeToTheme,
} from "@/lib/theme";

/**
 * Reads the saved theme preference and keeps `<html>` in sync with it.
 * Replaces next-themes: no provider, and nothing renders a `<script>` into the
 * React tree (React 19 warns about that), because index.html already applies
 * the theme before first paint.
 */
export function useTheme() {
  const theme = useSyncExternalStore(
    subscribeToTheme,
    readThemePreference,
    () => "system" as const,
  );
  const prefersDark = useMediaQuery(DARK_QUERY);
  const resolvedTheme = resolveTheme(theme, prefersDark);

  useEffect(() => {
    applyTheme(resolvedTheme);
  }, [resolvedTheme]);

  return { theme, resolvedTheme, setTheme: setThemePreference };
}
