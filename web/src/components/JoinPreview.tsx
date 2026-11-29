import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { api } from "@/lib/api";
import type { CoursePreview } from "@/lib/types";
import { useUsername } from "@/Session";

export default function JoinPreview({ preview, onJoined }: { preview: CoursePreview; onJoined: () => void }) {
  const username = useUsername();
  const [busy, setBusy] = useState(false);

  async function join() {
    setBusy(true);
    try {
      const { joined, role } = await api.joinCourse(username, preview.id);
      if (joined) toast.success("You joined the course");
      else if (role === "teacher") toast.success("You already teach this course");
      else toast.success("You're already in this course");
      onJoined();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not join");
      setBusy(false);
    }
  }

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle>{preview.title}</CardTitle>
        <CardDescription>
          {preview.teachers.length ? `Taught by ${preview.teachers.join(", ")}` : "No teacher listed"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={join} disabled={busy}>
          Join course
        </Button>
      </CardContent>
    </Card>
  );
}
