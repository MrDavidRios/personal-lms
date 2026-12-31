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

export default function CoursesPage() {
  const username = useUsername();
  const navigate = useNavigate();
  useDocumentTitle("Courses");
  const [courses, setCourses] = useState<CourseDto[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listCourses(username)
      .then(setCourses)
      .catch((err: unknown) => {
        toast.error(errorMessage(err, "Could not load courses"));
        setCourses([]);
      });
  }, [username]);

  function cancel() {
    setCreating(false);
    setTitle("");
    setDescription("");
  }

  async function create(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const course = await api.createCourse(username, title.trim(), description.trim() || null);
      void navigate(`/courses/${course.id}`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not create course"));
      setBusy(false);
    }
  }

  function cancelImport() {
    setImporting(false);
    setImportFileName(null);
    setImportError(null);
  }

  // The OCW course ZIP is parsed in the browser; the server only stores the
  // prepared outline, so one bad ZIP never leaves a half-imported course.
  async function importZip(file: File) {
    setBusy(true);
    setImportFileName(file.name);
    setImportError(null);
    try {
      const { manifest, warnings } = parseOcwZip(new Uint8Array(await file.arrayBuffer()));
      const course = await api.importCourse(username, manifest);
      for (const warning of warnings) toast.warning(warning);
      const itemCount = manifest.assignments.length + manifest.readings.length;
      toast.success(`Imported ${manifest.topics.length} topics and ${itemCount} items`);
      void navigate(`/courses/${course.id}`);
    } catch (err) {
      setImportError(errorMessage(err, "Could not import this course ZIP"));
      setImportFileName(null);
      setBusy(false);
    }
  }

  function handleZip(file: File) {
    void importZip(file);
  }

  return (
    <Page>
      <div className="flex min-h-full flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Courses</h1>
          {!creating && !importing && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload /> Import from MIT OCW
              </Button>
              <Button onClick={() => setCreating(true)}>
                <Plus /> New course
              </Button>
            </div>
          )}
        </div>

        {creating && (
          <Card className="max-w-xl">
            <CardHeader>
              <CardTitle>New course</CardTitle>
              <CardDescription>You'll be its teacher. You can invite students once it exists.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => { void create(e); }} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="course-title">Title</Label>
                  <Input
                    id="course-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    autoFocus
                  />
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
                  <Button type="button" variant="ghost" onClick={cancel} disabled={busy}>
                    Cancel
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {importing && (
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
                    onFile={handleZip}
                  />
                </div>
                {busy && (
                  <p role="status" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" />
                    <span className="truncate">Importing {importFileName ?? "course"}…</span>
                  </p>
                )}
                {importError && (
                  <p role="alert" className="text-sm text-destructive">
                    {importError}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <Button type="button" variant="ghost" onClick={cancelImport} disabled={busy}>
                    Cancel
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {courses === null && <LoadingState label="Loading courses…" className="flex-1" />}
        {courses?.length === 0 && !creating && !importing && (
          <p className="text-muted-foreground">No courses yet. Create one to get started.</p>
        )}
        {courses && courses.length > 0 && (
          <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(18rem,1fr))]">
            {courses.map((course) => (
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
