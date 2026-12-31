import { Copy, UserPlus } from "lucide-react";
import { useState, type SyntheticEvent } from "react";
import { toast } from "sonner";
import { EditorSettingsCard } from "@/components/EditorSettingsCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useUsername } from "@/session";
import type { Role } from "@shared/model";

export default function CourseSharing({
  courseId,
  roles,
  onChanged,
}: {
  courseId: string;
  roles: Role[];
  onChanged: () => Promise<void>;
}) {
  const username = useUsername();
  const [student, setStudent] = useState("");
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState(false);
  const link = `${window.location.origin}/courses/${courseId}`;
  const isStudent = roles.includes("student");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy; select the link and copy it manually");
    }
  }

  async function addStudent(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = student.trim();
    if (!name) return;
    setBusy(true);
    try {
      const { enrolled, roles } = await api.addStudent(username, courseId, name);
      if (enrolled) toast.success(roles.includes("teacher") ? `${name} is now also a student` : `${name} was added`);
      else if (roles.includes("student")) toast.success(`${name} is already a student`);
      else toast.success(`${name} already teaches this course`);
      setStudent("");
    } catch (err) {
      toast.error(errorMessage(err, "Could not add student"));
    } finally {
      setBusy(false);
    }
  }

  async function joinAsStudent() {
    setJoining(true);
    try {
      const { joined } = await api.joinCourse(username, courseId);
      toast.success(joined ? "You're now also a student here" : "You're already a student here");
      await onChanged();
    } catch (err) {
      toast.error(errorMessage(err, "Could not join"));
    } finally {
      setJoining(false);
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
            <Button type="button" variant="outline" size="icon" onClick={() => { void copyLink(); }} aria-label="Copy invite link">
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
          <form onSubmit={(e) => { void addStudent(e); }} className="flex gap-2">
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

        {/* A teacher can hold both roles: the student row is what earns a seat
            in the member view and the reminders. */}
        <div className="flex flex-col gap-2 border-t pt-4">
          <span className="text-sm font-medium">Your own enrollment</span>
          {isStudent ? (
            <p className="text-xs text-muted-foreground">
              You are also a student here, so you get the student view and its reminders.
            </p>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Take the course yourself to see it as a student and receive its reminders.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => { void joinAsStudent(); }}
                disabled={joining}
              >
                Join as a student
              </Button>
            </div>
          )}
        </div>
      </div>
    </EditorSettingsCard>
  );
}
