import * as React from "react"
import { cn } from "cn"

type Props = Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string
  onChange: (value: string) => void
}

// An input dressed as plain text, so a heading can be edited in place without a
// separate field below it. Edits commit on every keystroke like the rest of the
// editor; Enter and Escape end editing, and Escape puts back the value the
// field had when editing began.
function EditableText({ value, onChange, className, onFocus, onKeyDown, ...props }: Props) {
  const valueAtFocus = React.useRef(value)

  return (
    <input
      type="text"
      data-slot="editable-text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onFocus={(e) => {
        valueAtFocus.current = e.currentTarget.value
        onFocus?.(e)
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e)
        if (e.defaultPrevented) return
        // IMEs use both keys to control a composition, so leave those alone.
        if (e.nativeEvent.isComposing) return
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault()
          if (e.key === "Escape") onChange(valueAtFocus.current)
          e.currentTarget.blur()
        }
      }}
      className={cn(
        "pointer-events-auto min-w-0 max-w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 font-medium transition-colors outline-none",
        "field-sizing-content text-ellipsis hover:border-input",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "placeholder:font-normal placeholder:text-muted-foreground",
        className,
      )}
      {...props}
    />
  )
}

export { EditableText }
