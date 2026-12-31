import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import type { CoursePreviewDto } from "@shared/model";
import { useUsername } from "@/session";

export default function JoinPreview({ preview, onJoined }: { preview: CoursePreviewDto; onJoined: () => void | Promise<void> }) {
  const username = useUsername();
  const { pending: busy, run } = useAsyncAction({ fallback: "Could not join" });

  function join() {
    void run(async () => {
      const { joined, roles } = await api.joinCourse(username, preview.id);
      if (joined) toast.success("You joined as a student");
      else if (roles.includes("student")) toast.success("You're already a student here");
      else toast.success("You already teach this course");
      await onJoined();
    });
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
