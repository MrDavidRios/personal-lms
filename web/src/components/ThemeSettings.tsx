import { Monitor, Moon, Settings, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/Button";
import { MenuPicker } from "@/components/ui/MenuPicker";
import { cn } from "@/lib/utils";

const THEME_OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

export function ThemeSettings({
  side = "right",
  className,
}: {
  side?: "right" | "bottom";
  className?: string;
}) {
  const { theme = "system", setTheme } = useTheme();

  return (
    <MenuPicker
      value={theme}
      onValueChange={setTheme}
      options={THEME_OPTIONS}
      label="Theme"
      align="end"
      side={side}
      sideOffset={8}
      contentClassName="w-44"
      trigger={
        <Button
          variant="ghost"
          size="icon"
          aria-label="Settings"
          title="Settings"
          className={cn(
            "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-expanded:bg-sidebar-accent aria-expanded:text-sidebar-accent-foreground",
            className,
          )}
        >
          <Settings className="size-5" />
        </Button>
      }
    />
  );
}
