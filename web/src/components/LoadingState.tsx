import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

// Centered spinner for full-page loading states, with a screen-reader label.
export function LoadingState({ label, className }: { label: string; className?: string }) {
  return (
    <div role="status" className={cn("flex items-center justify-center", className)}>
      <LoaderCircle aria-hidden="true" className="size-12 text-primary motion-safe:animate-spin" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
