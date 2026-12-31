import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EditorSettingsCard } from "@/components/EditorSettingsCard";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useUsername } from "@/session";

/** Teacher-only destructive action shown in the course editor sidebar. */
export default function DeleteCourse({ courseId, title }: { courseId: string; title: string }) {
  const username = useUsername();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = title.trim() || "Untitled course";

  async function remove() {
    setBusy(true);
    try {
      await api.deleteCourse(username, courseId);
      setOpen(false);
      toast.success(`Deleted “${name}”`);
      void navigate("/", { replace: true });
    } catch (err) {
      toast.error(errorMessage(err, "Could not delete course"));
      setBusy(false);
    }
  }

  return (
    <>
      <EditorSettingsCard title="Danger zone" description="Permanently delete this course and everything in it.">
        <Button
          type="button"
          variant="destructive"
          className="self-start"
          onClick={() => setOpen(true)}
        >
          <Trash2 aria-hidden="true" /> Delete course
        </Button>
      </EditorSettingsCard>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete “${name}”?`}
        description="This permanently deletes the course, its topics and assignments, and every student's progress and reminders. This cannot be undone."
        confirmLabel="Delete course"
        busyLabel="Deleting…"
        busy={busy}
        onConfirm={() => void remove()}
      />
    </>
  );
}
