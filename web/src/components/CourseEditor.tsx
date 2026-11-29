import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import AddStudent from "@/components/AddStudent";
import AssignmentCard from "@/components/AssignmentCard";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { api } from "@/lib/api";
import { newDraft, planSave, toDraft, toFields, type Draft } from "@/lib/drafts";
import type { Assignment, Course } from "@/lib/types";
import { useUsername } from "@/Session";

type Props = {
  course: Course;
  assignments: Assignment[];
  onSaved: () => Promise<void>;
};

// Teacher view. Everything on the page is a draft until Save.
export default function CourseEditor({ course, assignments, onSaved }: Props) {
  const username = useUsername();
  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description ?? "");
  const [drafts, setDrafts] = useState<Draft[]>(() => assignments.map(toDraft));
  const [saving, setSaving] = useState(false);

  const detailsChanged = title.trim() !== course.title || (description.trim() || null) !== course.description;
  const plan = planSave(drafts, assignments);
  const dirty = detailsChanged || plan.create.length + plan.update.length + plan.remove.length > 0;

  const link = `${window.location.origin}/courses/${course.id}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy; select the link and copy it manually");
    }
  }

  async function save() {
    if (!title.trim()) return toast.error("The course needs a title");
    if (drafts.some((d) => !d.title.trim())) return toast.error("Every assignment needs a title");

    setSaving(true);
    try {
      if (detailsChanged) {
        await api.updateCourse(username, course.id, { title: title.trim(), description: description.trim() || null });
      }
      for (const d of plan.create) await api.createAssignment(username, course.id, toFields(d));
      for (const d of plan.update) await api.updateAssignment(username, d.id!, toFields(d));
      for (const a of plan.remove) await api.deleteAssignment(username, a.id);
      toast.success("Saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      // Reload either way so the page shows what the server actually has.
      await onSaved();
      setSaving(false);
    }
  }

  return (
    // Full-height column: the form area scrolls, the save footer stays pinned
    // to the bottom of the window no matter how many assignments there are.
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        {/* Wide screens: settings stay in a sticky rail while the assignment
            list, the part that actually gets long, scrolls beside it. */}
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          <aside className="flex flex-col gap-6 lg:sticky lg:top-0">
            <Card>
              <CardHeader>
                <CardTitle>Course details</CardTitle>
                <CardDescription>
                  Share this link so people can join:{" "}
                  <button type="button" onClick={copyLink} className="break-all text-left underline">
                    {link}
                  </button>
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="title">Title</Label>
                  <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </CardContent>
            </Card>

            <AddStudent courseId={course.id} />
          </aside>

          <section className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Assignments</h2>
              <Button variant="outline" size="sm" onClick={() => setDrafts([...drafts, newDraft()])}>
                <Plus /> Add assignment
              </Button>
            </div>
            {drafts.length === 0 && <p className="text-muted-foreground">No assignments yet.</p>}
            {drafts.length > 0 && (
              <div className="grid items-start gap-3 2xl:grid-cols-2">
                {drafts.map((d) => (
                  <AssignmentCard
                    key={d.key}
                    draft={d}
                    onChange={(next) => setDrafts(drafts.map((x) => (x.key === d.key ? next : x)))}
                    onRemove={() => setDrafts(drafts.filter((x) => x.key !== d.key))}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-3 border-t bg-background px-4 py-3 sm:px-6 lg:px-8">
        {dirty && !saving && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
        <Button onClick={save} disabled={!dirty || saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
