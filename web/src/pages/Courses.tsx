import { Plus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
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
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import type { CourseDto } from "@shared/model";
import { useUsername } from "@/session";

export default function CoursesPage() {
  const username = useUsername();
  const navigate = useNavigate();
  useDocumentTitle("Courses");
  const [courses, setCourses] = useState<CourseDto[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .listCourses(username)
      .then(setCourses)
      .catch((err) => {
        toast.error(errorMessage(err, "Could not load courses"));
        setCourses([]);
      });
  }, [username]);

  function cancel() {
    setCreating(false);
    setTitle("");
    setDescription("");
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const course = await api.createCourse(username, title.trim(), description.trim() || null);
      navigate(`/courses/${course.id}`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not create course"));
      setBusy(false);
    }
  }

  return (
    <Page>
      <div className="flex min-h-full flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Courses</h1>
          {!creating && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> New course
            </Button>
          )}
        </div>

        {creating && (
          <Card className="max-w-xl">
            <CardHeader>
              <CardTitle>New course</CardTitle>
              <CardDescription>You'll be its teacher. You can invite students once it exists.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={create} className="flex flex-col gap-4">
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

        {courses === null && <LoadingState label="Loading courses…" className="flex-1" />}
        {courses?.length === 0 && !creating && (
          <p className="text-muted-foreground">No courses yet. Create one to get started.</p>
        )}
        {courses && courses.length > 0 && (
          <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(17rem,1fr))]">
            {courses.map((course) => (
              <Link key={course.id} to={`/courses/${course.id}`}>
                <Card className="h-full transition-colors hover:bg-muted/50">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle>{course.title}</CardTitle>
                      <div className="flex shrink-0 gap-1">
                        {course.roles.map((role) => (
                          <Badge key={role} variant={role === "teacher" ? "default" : "secondary"}>
                            {role}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    {course.description && <CardDescription>{course.description}</CardDescription>}
                  </CardHeader>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </Page>
  );
}
