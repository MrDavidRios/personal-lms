import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

// The shell owns the viewport height, so pages scroll inside it. Page padding
// lives here rather than on <main> so full-bleed bars (like the save footer)
// can reach the edges of the content area.
export function Page({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("relative h-full overflow-y-auto overscroll-contain px-4 py-6 sm:px-6 lg:px-8", className)}>{children}</div>
  );
}
