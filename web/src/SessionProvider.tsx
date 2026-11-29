import { useCallback, useMemo, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { SessionContext } from "@/session";

const KEY = "lms.username";

function readStored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

// The API identifies people by username alone, so "signing in" creates the user
// if needed and remembers the name in this browser.
export function SessionProvider({ children }: { children: ReactNode }) {
  const [username, setUsername] = useState<string | null>(readStored);

  const signIn = useCallback(async (name: string) => {
    const trimmed = name.trim();
    await api.signIn(trimmed);
    try {
      localStorage.setItem(KEY, trimmed);
    } catch {
      /* storage unavailable; the session lasts until reload */
    }
    setUsername(trimmed);
  }, []);

  const signOut = useCallback(() => {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    setUsername(null);
  }, []);

  const value = useMemo(() => ({ username, signIn, signOut }), [username, signIn, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
