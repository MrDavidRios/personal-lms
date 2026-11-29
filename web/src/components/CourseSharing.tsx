import { Copy, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { EditorSettingsCard } from "@/components/EditorSettingsCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useUsername } from "@/session";

export default function CourseSharing({ courseId }: { courseId: string }) {
  const username = useUsername();
  const [student, setStudent] = useState("");
  const [busy, setBusy] = useState(false);
  const link = `${window.location.origin}/courses/${courseId}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy; select the link and copy it manually");
    }
  }

  async function addStudent(e: FormEvent) {
    e.preventDefault();
    const name = student.trim();
    if (!name) return;
    setBusy(true);
    try {
      const { enrolled, role } = await api.addStudent(username, courseId, name);
      if (enrolled) toast.success(`${name} was added`);
      else if (role === "teacher") toast.success(`${name} already teaches this course`);
      else toast.success(`${name} is already a student`);
      setStudent("");
    } catch (err) {
      toast.error(errorMessage(err, "Could not add student"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorSettingsCard title="Sharing & students" description="Invite people with a link or add an existing user.">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="course-invite-link">Invite link</Label>
          <div className="flex gap-2">
            <Input
              id="course-invite-link"
              value={link}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0"
            />
            <Button type="button" variant="outline" size="icon" onClick={copyLink} aria-label="Copy invite link">
              <Copy />
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div>
            <Label htmlFor="student-username">Add a student</Label>
            <p id="student-username-help" className="mt-1 text-xs text-muted-foreground">
              Use the username of someone who has signed in before.
            </p>
          </div>
          <form onSubmit={addStudent} className="flex gap-2">
            <Input
              id="student-username"
              value={student}
              onChange={(e) => setStudent(e.target.value)}
              placeholder="username"
              aria-describedby="student-username-help"
              autoComplete="off"
            />
            <Button type="submit" disabled={busy || !student.trim()}>
              <UserPlus /> Add
            </Button>
          </form>
        </div>
      </div>
    </EditorSettingsCard>
  );
}
