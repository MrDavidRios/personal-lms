import type { ReactNode } from "react";
import { CollapsibleCard } from "@/components/CollapsibleCard";
import { useMediaQuery } from "@/hooks/useMediaQuery";

type Props = {
  title: string;
  description: string;
  children: ReactNode;
};

// Below lg the settings start collapsed so the assignment list stays close at
// hand; from lg up there is room for them, so they are always laid out open and
// the card stops being a disclosure.
const DESKTOP = "(min-width: 1024px)";

export function EditorSettingsCard({ title, description, children }: Props) {
  const desktop = useMediaQuery(DESKTOP);

  return (
    <CollapsibleCard title={title} description={description} collapsible={!desktop} flat>
      {children}
    </CollapsibleCard>
  );
}
