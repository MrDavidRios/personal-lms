import { useTheme } from "@/hooks/useTheme"
import { useBottomBarHeight } from "@/hooks/useBottomBar"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

// Sonner's own defaults, raised by the height of any visible bottom bar.
const DESKTOP_BOTTOM_OFFSET = 24
const MOBILE_BOTTOM_OFFSET = 16

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()
  const bottomBarHeight = useBottomBarHeight()
  const style: React.CSSProperties & Record<`--${string}`, string> = {
    "--normal-bg": "var(--popover)",
    "--normal-text": "var(--popover-foreground)",
    "--normal-border": "var(--border)",
    "--border-radius": "var(--radius)",
  }
  const offsets = bottomBarHeight > 0
    ? {
        offset: { bottom: DESKTOP_BOTTOM_OFFSET + bottomBarHeight },
        mobileOffset: { bottom: MOBILE_BOTTOM_OFFSET + bottomBarHeight },
      }
    : {}

  return (
    <Sonner
      theme={resolvedTheme}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={style}
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...offsets}
      {...props}
    />
  )
}

export { Toaster }
