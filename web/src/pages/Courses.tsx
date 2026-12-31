import { Loader2, Plus, Upload } from "lucide-react";
import { useEffect, useState, type SyntheticEvent } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { FileDropzone } from "@/components/FileDropzone";
import { LoadingState } from "@/components/LoadingState";
import { Page } from "@/components/Page";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { parseOcwZip } from "@/lib/ocw";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import type { CourseDto } from "@shared/model";
import { useUsername } from "@/session";

// Stable per-course color so the fallback tile does not change between renders.
function fallbackColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue} 55% 42%)`;
}

function CourseThumbnail({ id, url, title }: { id: string; url: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <div
        aria-hidden="true"
        style={{ backgroundColor: fallbackColor(id) }}
        className="aspect-video w-full"
      />
    );
  }
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      title={title}
      onError={() => setFailed(true)}
      className="aspect-video w-full object-cover"
    />
  );
}

type CourseLoadState =
  | { status: "loading" }
  | { status: "loaded"; courses: CourseDto[] }
  | { status: "error"; message: string };

type PageMode = "list" | "creating" | "importing";

function CreateCourseCard({ username, onCancel }: { username: string; onCancel: () => void }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const { pending: busy, run } = useAsyncAction({ fallback: "Could not create course" });

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    void run(async () => {
      const course = await api.createCourse(username, trimmed, description.trim() || null);
      void navigate(`/courses/${course.id}`);
    });
  }

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>New course</CardTitle>
        <CardDescription>You'll be its teacher. You can invite students once it exists.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="course-title">Title</Label>
            <Input id="course-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="course-description">Description</Label>
            <Textarea
              id="course-description"
              className="max-h-[180px] resize-none overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={busy || !title.trim()}>
              Create course
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ImportCourseCard({ username, onCancel }: { username: string; onCancel: () => void }) {
  const navigate = useNavigate();
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { pending: busy, run } = useAsyncAction({
    onError: (err) => {
      setError(errorMessage(err, "Could not import this course ZIP"));
      setFileName(null);
    },
  });

  // The OCW course ZIP is parsed in the browser; the server only stores the
  // prepared outline, so one bad ZIP never leaves a half-imported course.
  function importZip(file: File) {
    setFileName(file.name);
    setError(null);
    void run(async () => {
      const { manifest, warnings } = parseOcwZip(new Uint8Array(await file.arrayBuffer()));
      const course = await api.importCourse(username, manifest);
      for (const warning of warnings) toast.warning(warning);
      const itemCount = manifest.assignments.length + manifest.readings.length;
      toast.success(`Imported ${manifest.topics.length} topics and ${itemCount} items`);
      void navigate(`/courses/${course.id}`);
    });
  }

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Import from MIT OpenCourseWare</CardTitle>
        <CardDescription>
          On the OCW course page, choose <span className="font-medium">Download course</span> to save
          its ZIP, then choose that file here. Lectures, assignments, labs, and exams become topics
          and assignments you can track.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="ocw-zip">Course ZIP</Label>
            <FileDropzone
              id="ocw-zip"
              accept=".zip,application/zip"
              disabled={busy}
              title="Drop a course ZIP here, or click to browse"
              hint="MIT OpenCourseWare export · .zip"
              onFile={importZip}
            />
          </div>
          {busy && (
            <p role="status" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" />
              <span className="truncate">Importing {fileName ?? "course"}…</span>
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function CoursesPage() {
  const username = useUsername();
  useDocumentTitle("Courses");
  const [load, setLoad] = useState<CourseLoadState>({ status: "loading" });
  const [mode, setMode] = useState<PageMode>("list");

  useEffect(() => {
    let cancelled = false;
    api
      .listCourses(username)
      .then((courses) => {
        if (!cancelled) setLoad({ status: "loaded", courses });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = errorMessage(err, "Could not load courses");
        toast.error(message);
        setLoad({ status: "error", message });
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  return (
    <Page>
      <div className="flex min-h-full flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Courses</h1>
          {mode === "list" && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => setMode("importing")}>
                <Upload /> Import from MIT OCW
              </Button>
              <Button onClick={() => setMode("creating")}>
                <Plus /> New course
              </Button>
            </div>
          )}
        </div>

        {mode === "creating" && <CreateCourseCard username={username} onCancel={() => setMode("list")} />}
        {mode === "importing" && <ImportCourseCard username={username} onCancel={() => setMode("list")} />}

        {load.status === "loading" && <LoadingState label="Loading courses…" className="flex-1" />}
        {load.status === "error" && (
          <p role="alert" className="text-sm text-destructive">
            {load.message}
          </p>
        )}
        {load.status === "loaded" && load.courses.length === 0 && mode === "list" && (
          <p className="text-muted-foreground">No courses yet. Create one to get started.</p>
        )}
        {load.status === "loaded" && load.courses.length > 0 && (
          <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(18rem,1fr))]">
            {load.courses.map((course) => (
              <Link key={course.id} to={`/courses/${course.id}`}>
                <Card className="h-full gap-0 overflow-hidden p-0 transition-colors hover:bg-muted/50">
                  <CourseThumbnail id={course.id} url={course.thumbnailUrl} title={course.title} />
                  <div className="flex flex-col gap-2 px-4 py-3">
                    <CardTitle className="line-clamp-2">{course.title}</CardTitle>
                    <div className="flex gap-1">
                      {course.roles.map((role) => (
                        <Badge key={role} variant={role === "teacher" ? "default" : "secondary"}>
                          {role}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </Page>
  );
}
