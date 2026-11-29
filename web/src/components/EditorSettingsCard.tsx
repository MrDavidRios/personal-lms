import type { ReactNode } from "react";
import { CollapsibleCard } from "@/components/CollapsibleCard";

type Props = {
  title: string;
  description: string;
  children: ReactNode;
};

// Settings start open on desktop and collapsed on smaller screens, so the
// assignment list stays close at hand without hiding settings on wide layouts.
function startsOpen() {
  return typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
}

export function EditorSettingsCard({ title, description, children }: Props) {
  return (
    <CollapsibleCard title={title} description={description} defaultOpen={startsOpen}>
      {children}
    </CollapsibleCard>
  );
}
