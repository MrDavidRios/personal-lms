import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useUsername } from "@/session";

export default function AddStudent({ courseId }: { courseId: string }) {
  const username = useUsername();
  const [student, setStudent] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: FormEvent) {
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
    <Card>
      <CardHeader>
        <CardTitle>Add a student</CardTitle>
        <CardDescription>Enter the username of someone who has signed in before.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={add} className="flex gap-2">
          <Input
            value={student}
            onChange={(e) => setStudent(e.target.value)}
            placeholder="username"
            aria-label="Student username"
          />
          <Button type="submit" disabled={busy || !student.trim()}>
            Add
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
