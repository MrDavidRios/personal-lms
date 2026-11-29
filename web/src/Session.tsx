import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { api } from "@/lib/api";

const KEY = "lms.username";

function readStored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

type Session = {
  username: string | null;
  signIn: (username: string) => Promise<void>;
  signOut: () => void;
};

const SessionContext = createContext<Session | null>(null);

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

export function useSession(): Session {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

// For pages that only render when signed in.
export function useUsername(): string {
  const { username } = useSession();
  if (!username) throw new Error("not signed in");
  return username;
}
