import { Upload } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { cn } from "cn";

type FileDropzoneProps = {
  id: string;
  onFile: (file: File) => void;
  accept?: string;
  disabled?: boolean;
  title?: string;
  hint?: string;
  className?: string;
};

/**
 * A label-backed file picker: the whole tile opens the native picker on click
 * or keyboard activation, and also accepts a dropped file. The real input
 * stays in the DOM (visually hidden) so form semantics and focus work as usual.
 */
function FileDropzone({
  id,
  onFile,
  accept,
  disabled = false,
  title = "Choose a file or drag it here",
  hint,
  className,
}: FileDropzoneProps) {
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const hintId = hint ? `${id}-hint` : undefined;

  function choose(file: File | undefined) {
    if (file && !disabled) onFile(file);
  }

  function handleDragEnter(event: DragEvent<HTMLLabelElement>) {
    if (disabled) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>) {
    if (disabled) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }

  function handleDragLeave(event: DragEvent<HTMLLabelElement>) {
    if (disabled) return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  }

  return (
    <label
      htmlFor={id}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-dragging={dragging || undefined}
      className={cn(
        "group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/30 px-6 py-7 text-center transition-colors duration-200 outline-none",
        "hover:border-ring/70 hover:bg-muted/50",
        "has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
        "has-[:disabled]:pointer-events-none has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60",
        dragging && "border-ring bg-primary/10 ring-3 ring-ring/40 hover:border-ring hover:bg-primary/10",
        className,
      )}
    >
      <input
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        aria-describedby={hintId}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Reset so the same file can be chosen again after a failed import.
          event.target.value = "";
          choose(file);
        }}
      />
      <span
        aria-hidden="true"
        className="flex size-10 items-center justify-center rounded-full bg-primary/15 text-primary transition-colors duration-200 group-hover:bg-primary/25"
      >
        <Upload className="size-5" />
      </span>
      <span className="text-sm font-medium">{title}</span>
      {hint && (
        <span id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </span>
      )}
    </label>
  );
}

export { FileDropzone };
