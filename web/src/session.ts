import { createContext, useContext } from "react";

export type Session = {
  username: string | null;
  signIn: (username: string) => Promise<void>;
  signOut: () => void;
};

export const SessionContext = createContext<Session | null>(null);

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
