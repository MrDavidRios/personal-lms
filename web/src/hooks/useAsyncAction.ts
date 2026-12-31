import { useCallback, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errors";

type Options = {
  /** Fallback shown in a toast when the action throws. */
  fallback?: string;
  /** Custom error handling instead of the fallback toast. */
  onError?: (err: unknown) => void;
};

/**
 * Tracks one in-flight async action and contains its errors. `run` never
 * rejects, so event handlers can call it without leaking an unhandled promise.
 */
export function useAsyncAction(options: Options = {}) {
  const [pending, setPending] = useState(false);
  const { fallback, onError } = options;

  const run = useCallback(
    async (action: () => Promise<void>): Promise<boolean> => {
      setPending(true);
      try {
        await action();
        return true;
      } catch (err) {
        if (onError) onError(err);
        else toast.error(errorMessage(err, fallback ?? "Something went wrong"));
        return false;
      } finally {
        setPending(false);
      }
    },
    [fallback, onError],
  );

  return { pending, run };
}
